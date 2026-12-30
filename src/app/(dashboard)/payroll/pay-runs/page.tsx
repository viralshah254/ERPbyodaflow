"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LIST_PAGE_BODY_CLASS, LIST_PAGE_SHELL_CLASS, LIST_TABLE_SURFACE_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  calculatePayRunLinesApi,
  fetchErpPayrollCapabilitiesApi,
  createPayRunApi,
  fetchEmployeesApi,
  fetchPayRunsApi,
  submitPayRunForApprovalApi,
} from "@/lib/api/payroll";
import { canUndoPayRun, UndoPayRunDialog } from "@/components/payroll/undo-pay-run-dialog";
import { downloadCsv } from "@/lib/export/csv";
import type { CalculatedLine, Employee, PayRun } from "@/lib/payroll/types";
import { formatMoney } from "@/lib/money";
import { ExplainThis } from "@/components/copilot/ExplainThis";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "sonner";
import * as Icons from "lucide-react";

function statusVariant(s: string): "default" | "secondary" | "outline" {
  if (s === "APPROVED" || s === "PROCESSED") return "secondary";
  if (s === "DRAFT" || s === "SUBMITTED") return "outline";
  return "default";
}

function employmentLabel(t: string) {
  if (t === "CONSULTANT") return "Consultant";
  if (t === "CASUAL") return "Casual";
  return "Full-time";
}

function fmt(n: number, currency: string) {
  return formatMoney(n, currency);
}

export default function PayRunsPage() {
  const router = useRouter();
  const branches = useAuthStore((state) => state.branches);
  const currentBranch = useAuthStore((state) => state.currentBranch);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [month, setMonth] = React.useState("");
  const [branchId, setBranchId] = React.useState("");
  const [department, setDepartment] = React.useState("ALL");
  const [workforceType, setWorkforceType] = React.useState("ALL");
  const [outputQuantities, setOutputQuantities] = React.useState<Record<string, number>>({});
  const currentNairobiMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit" }).format(new Date());
  const [currentYear, currentMonth] = currentNairobiMonth.split("-").map(Number);
  const latestCompletedMonth = new Date(Date.UTC(currentYear!, currentMonth! - 2, 1)).toISOString().slice(0, 7);
  const [currency, setCurrency] = React.useState("KES");
  const [loading, setLoading] = React.useState(true);
  const [workflowReady, setWorkflowReady] = React.useState(false);
  const [undoSupported, setUndoSupported] = React.useState(false);
  const [undoRun, setUndoRun] = React.useState<PayRun | null>(null);
  const permissions = useAuthStore(state => state.permissions);
  const [calculating, setCalculating] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [runs, setRuns] = React.useState<PayRun[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [calculatedLines, setCalculatedLines] = React.useState<CalculatedLine[] | null>(null);
  /** Deduction amount for CASUAL employees (manual); keyed by employeeId */
  const [casualDeductions, setCasualDeductions] = React.useState<Record<string, number>>({});
  const [autoUnpaidLeave, setAutoUnpaidLeave] = React.useState(true);
  const [expandedLineId, setExpandedLineId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setMonth(latestCompletedMonth);
  }, [latestCompletedMonth]);

  React.useEffect(() => {
    if (!branchId) {
      setBranchId(currentBranch?.branchId ?? branches[0]?.branchId ?? "");
    }
  }, [branchId, branches, currentBranch]);

  const refreshData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [payRuns, payrollEmployees, capabilities] = await Promise.all([
        fetchPayRunsApi(),
        fetchEmployeesApi(),
        fetchErpPayrollCapabilitiesApi().catch(() => null),
      ]);
      setWorkflowReady(capabilities?.workflowVersion === "erp-only-completed-month-v1");
      setUndoSupported(capabilities?.undo === true);
      setRuns(payRuns);
      setEmployees(payrollEmployees);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void refreshData(); }, [refreshData]);

  const branchNameById = React.useMemo(
    () => new Map(branches.map((branch) => [branch.branchId, branch.name])),
    [branches]
  );

  const departments = [...new Set(employees.map(employee => employee.department).filter((value): value is string => Boolean(value)))].sort();
  const filteredEmployees = employees.filter(employee => (!branchId || employee.branch === branchId)
    && (department === "ALL" || employee.department === department)
    && (workforceType === "ALL" || workforceType === "PIECEWORK" && employee.payBasis === "PIECEWORK"
      || workforceType === "PERMANENT" && employee.employmentType === "FULL_TIME" && employee.payBasis !== "PIECEWORK"
      || workforceType === "CASUAL" && employee.employmentType === "CASUAL" && employee.payBasis !== "PIECEWORK"));
  React.useEffect(() => { setCalculatedLines(null); }, [month, branchId, department, workforceType, outputQuantities]);

  const handleAutoCalculate = async () => {
    if (!workflowReady) { toast.error("The connected backend needs the ERP-only payroll update."); return; }
    if (!month || month > latestCompletedMonth || !filteredEmployees.length) {
      toast.info("Select a month and ensure employees exist for the branch.");
      return;
    }
    if (filteredEmployees.some(employee => employee.payBasis === "PIECEWORK" && !(outputQuantities[employee.id]! > 0))) { toast.error("Enter completed output for every selected pieceworker."); return; }
    setCalculating(true);
    try {
      const lines = await calculatePayRunLinesApi({
        periodStart: `${month}-01`,
        autoUnpaidLeave,
        employees: filteredEmployees.map((e) => ({
          employeeId: e.id,
          outputQuantity: e.payBasis === "PIECEWORK" ? outputQuantities[e.id] : undefined,
          grossPay: e.baseSalary > 0 ? e.baseSalary : e.contractDailyRate ? e.contractDailyRate * 20 : 0,
        })),
      });
      setCalculatedLines(lines);
      setCasualDeductions((prev) => {
        const next: Record<string, number> = {};
        for (const line of lines) {
          if (line.requiresManualDeductions) next[line.employeeId] = prev[line.employeeId] ?? 0;
        }
        return next;
      });
      if (lines.length > 0) {
        setCurrency(lines[0].currency ?? "KES");
      }
      toast.success(`Calculated taxes for ${lines.length} employee(s).`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCalculating(false);
    }
  };

  const summaryLines = calculatedLines ?? [];
  const effectiveDeduction = (l: CalculatedLine) =>
    l.requiresManualDeductions ? (casualDeductions[l.employeeId] ?? 0) : l.totalEmployeeDeductions;
  const effectiveNet = (l: CalculatedLine) => Math.round((l.grossPay - effectiveDeduction(l)) * 100) / 100;

  const totalGross = summaryLines.reduce((s, l) => s + l.grossPay, 0);
  const totalNet = summaryLines.reduce((s, l) => s + effectiveNet(l), 0);
  const totalDeductions = summaryLines.reduce((s, l) => s + effectiveDeduction(l), 0);
  const totalEmployerNssf = summaryLines.reduce((s, l) => s + l.totalEmployerCost, 0);

  const handleCreate = async (andSubmit = false) => {
    if (!workflowReady) { toast.error("The connected backend needs the ERP-only payroll update."); return; }
    if (!month || month > latestCompletedMonth) { toast.info("Choose a completed payroll month."); return; }
    if (!summaryLines.length) { toast.info("Click Auto-calculate taxes first."); return; }
    setSaving(true);
    try {
      const [y, m] = month.split("-").map((v) => parseInt(v, 10));
      const lastDay = new Date(y, m, 0).getDate();
      const periodEnd = `${month}-${String(lastDay).padStart(2, "0")}`;
      const payload = {
        periodStart: `${month}-01`,
        periodEnd,
        selection: { department: department === "ALL" ? undefined : department, workforceType },
        branchId,
        currency,
        lines: summaryLines.map((l) => {
          const ded = effectiveDeduction(l);
          const manual =
            l.requiresManualDeductions && ded > 0
              ? [{ label: "Manual deductions", amount: ded }]
              : undefined;
          return {
            employeeId: l.employeeId,
            outputQuantity: l.piecework?.quantity,
            grossPay: l.grossPay,
            deductions: ded,
            statBreakdown: l.statBreakdown,
            manualDeductionLines: manual,
            employmentType: l.employmentType,
            taxCountry: l.taxCountry,
            unpaidLeaveDays: l.unpaidLeaveDays > 0 ? l.unpaidLeaveDays : undefined,
          };
        }),
      };
      const created = await createPayRunApi(payload);
      if (andSubmit) await submitPayRunForApprovalApi(created.id);
      setCreateOpen(false);
      setCalculatedLines(null);
      await refreshData();
      toast.success(andSubmit ? "Pay run created and sent for approval." : "Pay run created.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const columns = React.useMemo(
    () => [
      { id: "number", header: "Number", accessor: (r: PayRun) => <span className="font-medium">{r.number}</span>, sticky: true },
      { id: "month", header: "Month", accessor: "month" as keyof PayRun },
      {
        id: "branch",
        header: "Branch",
        accessor: (r: PayRun) => branchNameById.get(r.branch ?? "") ?? r.branch ?? "—",
      },
      { id: "totalGross", header: "Period gross", accessor: (r: PayRun) => formatMoney(r.totalGross, r.currency) },
      { id: "totalNet", header: "Net", accessor: (r: PayRun) => formatMoney(r.totalNet, r.currency) },
      {
        id: "employerNssf",
        header: "Employer NSSF",
        accessor: (r: PayRun) => r.totalEmployerNssf ? formatMoney(r.totalEmployerNssf, r.currency) : "—",
      },
      {
        id: "status",
        header: "Status",
        accessor: (r: PayRun) => (
          <Badge variant={statusVariant(r.status)}>{r.status.replace("_", " ")}{r.disbursementStatus === "READY" ? " · Disbursement ready" : ""}</Badge>
        ),
      },
      {
        id: "undo",
        header: "",
        accessor: (r: PayRun) => canUndoPayRun(r, permissions, undoSupported) ? (
          <Button variant="outline" size="sm" onClick={(event) => { event.stopPropagation(); setUndoRun(r); }}>
            <Icons.Undo2 className="mr-2 h-4 w-4" />
            Undo
          </Button>
        ) : null,
      },
    ],
    [branchNameById, permissions, undoSupported]
  );

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Pay runs"
        description="Create a pay run with auto-calculated Kenya & Uganda statutory deductions. Gross pay is the amount for that calendar month, prorated when someone joins or leaves mid-month (Employees shows full monthly contract)."
        breadcrumbs={[
          { label: "Payroll", href: "/payroll/overview" },
          { label: "Pay runs" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex gap-2">
            <ExplainThis prompt="Explain pay run flow, PAYE, NSSF, SHIF, AHL for Kenya and Uganda payroll." label="Explain" />
            <Button size="sm" disabled={!workflowReady || !permissions.includes("finance.write")} onClick={() => setCreateOpen(true)}>
              <Icons.Plus className="mr-2 h-4 w-4" />
              New pay run
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/payroll/overview">Overview</Link>
            </Button>
          </div>
        }
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <DataTableToolbar className="shrink-0"
          searchPlaceholder="Search runs..."
          onExport={() =>
            downloadCsv(
              `pay-runs-${new Date().toISOString().slice(0, 10)}.csv`,
              runs.map((run) => ({
                number: run.number,
                month: run.month,
                branch: run.branch ?? "",
                currency: run.currency,
                status: run.status,
                totalGross: run.totalGross,
                totalNet: run.totalNet,
              }))
            )
          }
        />
        <div className={LIST_TABLE_SURFACE_CLASS}>
          <div className="shrink-0 border-b px-4 py-3">
            <h3 className="text-sm font-semibold">Pay runs</h3>
            <p className="text-xs text-muted-foreground">Statutory taxes auto-calculated per jurisdiction. “Period gross” may be lower than the employee’s monthly contract if they were not employed for the full month. Click a run to view / approve / post.</p>
          </div>
          <DataTable<PayRun>
              data={runs}
              columns={columns}
              onRowClick={(r) => router.push(`/payroll/pay-runs/${r.id}`)}
              emptyMessage={loading ? "Loading pay runs..." : "No pay runs yet."}
              scrollMode="fill"
              size="comfortable"
              className="min-h-0 flex-1 border-0"
              />
        </div>
      </div>

      <UndoPayRunDialog run={undoRun} onClose={() => setUndoRun(null)} onUndone={refreshData} />

      <Sheet open={createOpen} onOpenChange={(o) => { setCreateOpen(o); if (!o) { setCalculatedLines(null); setCasualDeductions({}); } }}>
        <SheetContent side="right" className="w-full overflow-y-auto">
          <SheetHeader>
            <SheetTitle>New pay run</SheetTitle>
            <SheetDescription>
              Choose a completed month, branch, department and team. A different ERP approver must review the run, including any piecework output.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-6 space-y-4">
            {!workflowReady && <p role="alert" className="text-sm text-destructive">The connected backend needs the ERP-only payroll update before calculating or saving a run.</p>}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="create-payrun-month">Month</Label>
                <Input id="create-payrun-month" type="month" min="2000-01" max={latestCompletedMonth} value={month} onChange={(e) => setMonth(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Branch</Label>
                <Select value={branchId} onValueChange={(v) => { setBranchId(v); setCalculatedLines(null); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.branchId} value={b.branchId}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <p className="text-sm text-muted-foreground">Current and future months cannot be run. Earlier completed months remain available.</p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Department</Label><Select value={department} onValueChange={setDepartment}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">All departments</SelectItem>{departments.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Payroll team</Label><Select value={workforceType} onValueChange={setWorkforceType}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">All teams</SelectItem><SelectItem value="PERMANENT">Permanent</SelectItem><SelectItem value="CASUAL">Casual (excluding piecework)</SelectItem><SelectItem value="PIECEWORK">Piecework</SelectItem></SelectContent></Select></div>
            </div>
            {filteredEmployees.filter(employee => employee.payBasis === 'PIECEWORK').map(employee => <div key={employee.id} className="rounded-lg border p-3 space-y-2"><Label htmlFor={`output-${employee.id}`}>{employee.name} — completed output × {formatMoney(employee.pieceworkRate || 0, employee.currency)} per unit</Label><Input id={`output-${employee.id}`} type="number" min="0" step="any" value={outputQuantities[employee.id] ?? ''} onChange={event => setOutputQuantities(previous => ({ ...previous, [employee.id]: Number(event.target.value) }))} /><p className="text-xs text-muted-foreground">Output and the configured rate are included in the independent payroll approval.</p></div>)}
            <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3">
              <Icons.Users className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="flex flex-col gap-2 flex-1 sm:flex-row sm:items-center">
                <span className="text-sm text-muted-foreground">
                  {filteredEmployees.length} employee(s) in selected branch
                </span>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={autoUnpaidLeave}
                    onCheckedChange={(c) => {
                      setAutoUnpaidLeave(c === true);
                      setCalculatedLines(null);
                    }}
                  />
                  <span>Load unpaid leave days from approved leave</span>
                </label>
              </div>
              <div className="ml-auto shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleAutoCalculate}
                  disabled={calculating || !filteredEmployees.length || !month || month > latestCompletedMonth}
                >
                  {calculating ? (
                    <Icons.Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Icons.Calculator className="mr-2 h-3.5 w-3.5" />
                  )}
                  Auto-calculate taxes
                </Button>
              </div>
            </div>

            {calculatedLines && calculatedLines.length > 0 && (
              <div className="space-y-3">
                <p className="text-sm font-medium">Tax breakdown per employee</p>
                <div className="divide-y rounded-lg border text-sm">
                  {calculatedLines.map((line) => {
                    const ed = effectiveDeduction(line);
                    const en = effectiveNet(line);
                    return (
                    <div key={line.employeeId} className="p-3">
                      <div
                        className="flex flex-wrap items-center gap-2 cursor-pointer"
                        onClick={() => setExpandedLineId(expandedLineId === line.employeeId ? null : line.employeeId)}
                      >
                        <div className="flex-1 min-w-[140px]">
                          <span className="font-medium">{line.employeeName}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {employmentLabel(line.employmentType)} · {line.taxCountry}
                          </span>
                          {(line.prorationFactor != null && line.prorationFactor < 1) ||
                          (line.employmentType === "CONSULTANT" && line.consultantBillableWeekdays != null) ? (
                            <div className="text-[11px] text-amber-700 dark:text-amber-500 mt-0.5 space-y-0.5">
                              {line.prorationFactor != null && line.prorationFactor < 1 ? (
                                <div>
                                  Prorated {Math.round(line.prorationFactor * 1000) / 10}% of month
                                  {line.employedCalendarDaysInMonth != null && line.daysInMonth != null
                                    ? ` (${line.employedCalendarDaysInMonth}/${line.daysInMonth} calendar days employed)`
                                    : null}
                                </div>
                              ) : null}
                              {line.employmentType === "CONSULTANT" && line.consultantBillableWeekdays != null ? (
                                <div>Consultant: {line.consultantBillableWeekdays} weekday(s) billed in period</div>
                              ) : null}
                            </div>
                          ) : null}
                          {(line.unpaidLeaveDays ?? 0) > 0 ? (
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              Unpaid leave: {line.unpaidLeaveDays} day(s)
                              {line.autoUnpaidLeaveDays != null && line.autoUnpaidLeaveDays > 0 ? (
                                <> ({line.autoUnpaidLeaveDays} from leave module)</>
                              ) : null}
                              {line.explicitUnpaidLeaveDays != null && line.explicitUnpaidLeaveDays > 0 ? (
                                <> (+{line.explicitUnpaidLeaveDays} manual)</>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        <span className="text-muted-foreground">{fmt(line.grossPay, line.currency)}</span>
                        <span className="text-red-500">−{fmt(ed, line.currency)}</span>
                        <span className="font-semibold text-green-600">{fmt(en, line.currency)}</span>
                        <Icons.ChevronDown className={`h-4 w-4 transition-transform shrink-0 ${expandedLineId === line.employeeId ? "rotate-180" : ""}`} />
                      </div>
                      {line.requiresManualDeductions && (
                        <div className="mt-2 flex items-center gap-2 text-sm">
                          <Label htmlFor={`casual-ded-${line.employeeId}`} className="text-muted-foreground shrink-0">Manual deductions</Label>
                          <Input
                            id={`casual-ded-${line.employeeId}`}
                            type="number"
                            min={0}
                            step={0.01}
                            className="max-w-[140px] h-8"
                            value={casualDeductions[line.employeeId] ?? ""}
                            onChange={(e) => {
                              const v = e.target.value === "" ? 0 : Number(e.target.value);
                              setCasualDeductions((prev) => ({ ...prev, [line.employeeId]: Number.isFinite(v) ? Math.max(0, v) : 0 }));
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </div>
                      )}
                      {expandedLineId === line.employeeId && (
                        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground border-t pt-3">
                          {(line.statBreakdown.payeTaxableIncome ?? 0) > 0 && line.employmentType === "FULL_TIME" && line.taxCountry === "KE" && (
                            <><span>PAYE taxable pay</span><span className="text-right">{fmt(line.statBreakdown.payeTaxableIncome ?? 0, line.currency)}</span></>
                          )}
                          {(line.statBreakdown.payePersonalRelief ?? 0) > 0 && line.employmentType === "FULL_TIME" && (
                            <><span>Personal relief</span><span className="text-right">{fmt(line.statBreakdown.payePersonalRelief ?? 0, line.currency)}</span></>
                          )}
                          {(line.statBreakdown.payeTaxBeforeRelief ?? 0) > 0 && line.statBreakdown.paye > 0 && (
                            <><span>PAYE (before relief)</span><span className="text-right">{fmt(line.statBreakdown.payeTaxBeforeRelief ?? 0, line.currency)}</span></>
                          )}
                          {line.statBreakdown.paye > 0 && (
                            <><span>PAYE</span><span className="text-right">{fmt(line.statBreakdown.paye, line.currency)}</span></>
                          )}
                          {(line.statBreakdown.nssfTierIEmployee ?? 0) > 0 && (
                            <><span>NSSF Tier I (employee)</span><span className="text-right">{fmt(line.statBreakdown.nssfTierIEmployee ?? 0, line.currency)}</span></>
                          )}
                          {(line.statBreakdown.nssfTierIIEmployee ?? 0) > 0 && (
                            <><span>NSSF Tier II (employee)</span><span className="text-right">{fmt(line.statBreakdown.nssfTierIIEmployee ?? 0, line.currency)}</span></>
                          )}
                          {line.statBreakdown.nssfEmployee > 0 && !(line.statBreakdown.nssfTierIEmployee || line.statBreakdown.nssfTierIIEmployee) && (
                            <><span>NSSF (employee)</span><span className="text-right">{fmt(line.statBreakdown.nssfEmployee, line.currency)}</span></>
                          )}
                          {line.statBreakdown.nssfEmployer > 0 && (
                            <><span className="text-amber-600">NSSF (employer cost)</span><span className="text-right text-amber-600">{fmt(line.statBreakdown.nssfEmployer, line.currency)}</span></>
                          )}
                          {line.statBreakdown.shif > 0 && (
                            <><span>SHIF</span><span className="text-right">{fmt(line.statBreakdown.shif, line.currency)}</span></>
                          )}
                          {line.statBreakdown.ahl > 0 && (
                            <><span>AHL (housing levy)</span><span className="text-right">{fmt(line.statBreakdown.ahl, line.currency)}</span></>
                          )}
                          {line.statBreakdown.lst > 0 && (
                            <><span>LST</span><span className="text-right">{fmt(line.statBreakdown.lst, line.currency)}</span></>
                          )}
                          {line.statBreakdown.wht > 0 && (
                            <><span>WHT</span><span className="text-right">{fmt(line.statBreakdown.wht, line.currency)}</span></>
                          )}
                          {line.requiresManualDeductions && ed > 0 && (
                            <><span>Manual deductions</span><span className="text-right">{fmt(ed, line.currency)}</span></>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>

                <div className="rounded-lg bg-muted/60 p-3 grid grid-cols-2 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Total gross</span>
                  <span className="text-right font-medium">{fmt(totalGross, currency)}</span>
                  <span className="text-muted-foreground">Total employee deductions</span>
                  <span className="text-right text-red-500">{fmt(totalDeductions, currency)}</span>
                  <span className="text-muted-foreground">Total net pay</span>
                  <span className="text-right font-semibold text-green-600">{fmt(totalNet, currency)}</span>
                  <span className="text-muted-foreground text-amber-600">Total employer NSSF</span>
                  <span className="text-right text-amber-600">{fmt(totalEmployerNssf, currency)}</span>
                </div>
              </div>
            )}
          </div>

          <SheetFooter className="mt-6 flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={() => { setCreateOpen(false); setCalculatedLines(null); setCasualDeductions({}); }}>
              Cancel
            </Button>
            <Button
              onClick={() => handleCreate(false)}
              disabled={saving || !calculatedLines?.length}
            >
              {saving && <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create draft
            </Button>
            <Button
              variant="secondary"
              onClick={() => handleCreate(true)}
              disabled={saving || !calculatedLines?.length}
            >
              Create &amp; request approval
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
