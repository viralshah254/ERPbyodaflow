import type {
  Employee,
  PayRun,
  PayRunLine,
  Payslip,
  CalculatedLine,
  StatBreakdown,
  LeavePolicy,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
} from "@/lib/payroll/types";
import { apiRequest, requireLiveApi } from "./client";
import type { StatutoryConfig } from "@/lib/types/payroll";

type BackendEmployee = {
  id: string;
  branchId?: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  department?: string;
  jobTitle?: string;
  salary?: number;
  payBasis?: "SALARY" | "PIECEWORK";
  pieceworkRate?: number;
  hourlyCostRate?: number;
  contractDailyRate?: number;
  currency?: string;
  employmentType?: string;
  taxCountry?: string;
  taxId?: string;
  nssfNumber?: string;
  shifNumber?: string;
  residency?: string;
  startDate?: string;
  endDate?: string;
};

type BackendPayRunLine = {
  employeeId: string;
  piecework?: { quantity: number; rate: number };
  employeeName?: string;
  employmentType?: string;
  taxCountry?: string;
  grossPay: number;
  deductions?: number;
  netPay: number;
  currency?: string;
  manualDeductionLines?: { label: string; amount: number }[];
  statBreakdown?: {
    paye?: number;
    nssfEmployee?: number;
    nssfEmployer?: number;
    nssfTierIEmployee?: number;
    nssfTierIIEmployee?: number;
    nssfTierIEmployer?: number;
    nssfTierIIEmployer?: number;
    shif?: number;
    ahl?: number;
    lst?: number;
    wht?: number;
    payeTaxableIncome?: number;
    payePersonalRelief?: number;
    payeTaxBeforeRelief?: number;
  };
  unpaidLeaveDays?: number;
};

type BackendPayRun = {
  id: string;
  payrollOrigin?: "ERP"; createdBy?: string; approvedBy?: string; disbursementStatus?: "READY";
  hrSignature?: string; hrSignedAt?: string;
  paymentRef?: string; cancelReason?: string; cancelledAt?: string;
  hrSource?: unknown;
  branchId?: string;
  number: string;
  periodStart: string;
  periodEnd: string;
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "POSTED" | "CANCELLED";
  totalGross: number;
  totalDeductions?: number;
  totalNet: number;
  totalEmployerNssf?: number;
  currency?: string;
  lines?: BackendPayRunLine[];
  createdAt?: string;
};

type BackendPayslip = {
  id: string;
  payRunId: string;
  employeeId: string;
  employeeName: string;
  grossPay: number;
  deductions?: number;
  netPay: number;
  currency?: string;
  periodStart?: string;
  periodEnd?: string;
  employmentType?: string;
  statBreakdown?: BackendPayRunLine["statBreakdown"];
  manualDeductionLines?: { label: string; amount: number }[];
  nssfEmployer?: number;
};

function mapEmploymentType(raw?: string): Employee["employmentType"] {
  if (raw === "CONSULTANT") return "CONSULTANT";
  if (raw === "CASUAL") return "CASUAL";
  return "FULL_TIME";
}

function mapStatBreakdownFromBackend(s: NonNullable<BackendPayRunLine["statBreakdown"]>): StatBreakdown {
  return {
    paye: s.paye ?? 0,
    nssfEmployee: s.nssfEmployee ?? 0,
    nssfEmployer: s.nssfEmployer ?? 0,
    nssfTierIEmployee: s.nssfTierIEmployee,
    nssfTierIIEmployee: s.nssfTierIIEmployee,
    nssfTierIEmployer: s.nssfTierIEmployer,
    nssfTierIIEmployer: s.nssfTierIIEmployer,
    shif: s.shif ?? 0,
    ahl: s.ahl ?? 0,
    lst: s.lst ?? 0,
    wht: s.wht ?? 0,
    payeTaxableIncome: s.payeTaxableIncome,
    payePersonalRelief: s.payePersonalRelief,
    payeTaxBeforeRelief: s.payeTaxBeforeRelief,
  };
}

function monthFromDate(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit" }).format(date)
    : value.slice(0, 7);
}

function mapPayRunStatus(status: BackendPayRun["status"]): PayRun["status"] {
  if (status === "PENDING_APPROVAL") return "SUBMITTED";
  if (status === "POSTED") return "PROCESSED";
  return status;
}

function mapEmployee(item: BackendEmployee): Employee {
  return {
    id: item.id,
    name: [item.firstName, item.lastName].filter(Boolean).join(" ").trim() || item.employeeNumber,
    department: item.department,
    role: item.jobTitle,
    branch: item.branchId,
    employmentType: mapEmploymentType(item.employmentType),
    taxCountry: (item.taxCountry === "UG" ? "UG" : "KE") as Employee["taxCountry"],
    taxId: item.taxId,
    nssfNo: item.nssfNumber,
    shifNo: item.shifNumber,
    residency: item.residency as Employee["residency"],
    salaryType: "MONTHLY",
    baseSalary: item.salary ?? 0,
    payBasis: item.payBasis || "SALARY", pieceworkRate: item.pieceworkRate,
    hourlyCostRate: item.hourlyCostRate,
    contractDailyRate: item.contractDailyRate,
    currency: item.currency ?? "KES",
    startDate: item.startDate,
    endDate: item.endDate,
    allowances: [],
    deductions: [],
  };
}

function mapPayRun(item: BackendPayRun): PayRun {
  return {
    id: item.id,
    number: item.number,
    payrollOrigin: item.payrollOrigin, createdBy: item.createdBy, approvedBy: item.approvedBy, disbursementStatus: item.disbursementStatus,
    hrSignature: item.hrSignature, hrSignedAt: item.hrSignedAt,
    paymentRef: item.paymentRef, cancelReason: item.cancelReason, cancelledAt: item.cancelledAt,
    month: monthFromDate(item.periodStart),
    branch: item.branchId,
    currency: item.currency ?? "KES",
    status: mapPayRunStatus(item.status),
    lineCount: item.lines?.length ?? 0,
    totalGross: item.totalGross,
    totalDeductions: item.totalDeductions,
    totalNet: item.totalNet,
    totalEmployerNssf: item.totalEmployerNssf,
    createdAt: item.createdAt,
  };
}

function mapPayRunLines(item: BackendPayRun, employees: Employee[]): PayRunLine[] {
  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));
  return (item.lines ?? []).map((line, index) => {
    const employee = employeeMap.get(line.employeeId);
    const statutoryTotal = line.deductions ?? line.grossPay - line.netPay;
    return {
      id: `${item.id}-${line.employeeId}-${index}`,
      employeeId: line.employeeId,
      piecework: line.piecework,
      employeeName: employee?.name ?? line.employeeName ?? line.employeeId,
      employmentType: line.employmentType as PayRunLine["employmentType"],
      taxCountry: line.taxCountry as PayRunLine["taxCountry"],
      gross: line.grossPay,
      statutoryTotal,
      net: line.netPay,
      currency: line.currency ?? item.currency ?? "KES",
      statBreakdown: line.statBreakdown ? {
        paye: line.statBreakdown.paye ?? 0,
        nssfEmployee: line.statBreakdown.nssfEmployee ?? 0,
        nssfEmployer: line.statBreakdown.nssfEmployer ?? 0,
        nssfTierIEmployee: line.statBreakdown.nssfTierIEmployee,
        nssfTierIIEmployee: line.statBreakdown.nssfTierIIEmployee,
        nssfTierIEmployer: line.statBreakdown.nssfTierIEmployer,
        nssfTierIIEmployer: line.statBreakdown.nssfTierIIEmployer,
        shif: line.statBreakdown.shif ?? 0,
        ahl: line.statBreakdown.ahl ?? 0,
        lst: line.statBreakdown.lst ?? 0,
        wht: line.statBreakdown.wht ?? 0,
        payeTaxableIncome: line.statBreakdown.payeTaxableIncome,
        payePersonalRelief: line.statBreakdown.payePersonalRelief,
        payeTaxBeforeRelief: line.statBreakdown.payeTaxBeforeRelief,
      } : undefined,
      manualDeductionLines: line.manualDeductionLines,
      unpaidLeaveDays: line.unpaidLeaveDays,
    };
  });
}

export async function fetchEmployeesApi(): Promise<Employee[]> {
  requireLiveApi("Payroll employees");
  const data = await apiRequest<{ items: BackendEmployee[] }>("/api/payroll/employees");
  return data.items.map(mapEmployee);
}

export async function fetchEmployeeByIdApi(id: string): Promise<Employee | null> {
  requireLiveApi("Payroll employee detail");
  try {
    const data = await apiRequest<BackendEmployee>(`/api/payroll/employees/${encodeURIComponent(id)}`);
    return mapEmployee(data);
  } catch {
    return null;
  }
}

export async function createEmployeeApi(payload: {
  firstName: string;
  lastName: string;
  department?: string;
  branch?: string;
  baseSalary: number;
  payBasis?: "SALARY" | "PIECEWORK";
  pieceworkRate?: number;
  hourlyCostRate?: number;
  contractDailyRate?: number;
  currency?: string;
  employmentType?: "FULL_TIME" | "CONSULTANT" | "CASUAL";
  taxCountry?: "KE" | "UG";
  taxId?: string;
  nssfNumber?: string;
  shifNumber?: string;
  residency?: "RESIDENT" | "EAC_NON_RESIDENT" | "NON_RESIDENT";
  jobTitle?: string;
}): Promise<void> {
  requireLiveApi("Payroll employee creation");
  await apiRequest("/api/payroll/employees", {
    method: "POST",
    body: {
      employeeNumber: `EMP-${Date.now()}`,
      firstName: payload.firstName || "Employee",
      lastName: payload.lastName || "-",
      department: payload.department,
      jobTitle: payload.jobTitle,
      startDate: new Date().toISOString(),
      salary: payload.baseSalary,
      payBasis: payload.payBasis, pieceworkRate: payload.pieceworkRate,
      hourlyCostRate: payload.hourlyCostRate,
      contractDailyRate: payload.contractDailyRate,
      currency: payload.currency ?? "KES",
      branchId: payload.branch,
      employmentType: payload.employmentType ?? "FULL_TIME",
      taxCountry: payload.taxCountry ?? "KE",
      taxId: payload.taxId,
      nssfNumber: payload.nssfNumber,
      shifNumber: payload.shifNumber,
      residency: payload.residency,
    },
  });
}

export async function updateEmployeeApi(
  id: string,
  patch: Partial<{
    firstName: string;
    lastName: string;
    department: string;
    jobTitle: string;
    salary: number;
    payBasis: "SALARY" | "PIECEWORK";
    pieceworkRate: number;
    hourlyCostRate: number;
    contractDailyRate: number;
    currency: string;
    employmentType: "FULL_TIME" | "CONSULTANT" | "CASUAL";
    taxCountry: "KE" | "UG";
    taxId: string;
    nssfNumber: string;
    shifNumber: string;
    residency: "RESIDENT" | "EAC_NON_RESIDENT" | "NON_RESIDENT";
    status: "ACTIVE" | "INACTIVE" | "TERMINATED";
  }>
): Promise<void> {
  requireLiveApi("Payroll employee update");
  await apiRequest(`/api/payroll/employees/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
  });
}

export async function fetchPayRunsApi(): Promise<PayRun[]> {
  requireLiveApi("Payroll runs");
  const data = await apiRequest<{ items: BackendPayRun[] }>("/api/payroll/pay-runs");
  return data.items.map(mapPayRun);
}

export async function fetchPayRunDetailApi(
  id: string
): Promise<{ run: PayRun; lines: PayRunLine[] } | null> {
  requireLiveApi("Payroll run detail");
  const [run, employees] = await Promise.all([
    apiRequest<BackendPayRun>(`/api/payroll/pay-runs/${id}`),
    fetchEmployeesApi(),
  ]);
  return {
    run: mapPayRun(run),
    lines: mapPayRunLines(run, employees),
  };
}

export async function calculatePayRunLinesApi(payload: {
  periodStart: string;
  autoUnpaidLeave?: boolean;
  employees: { employeeId: string; grossPay?: number; adjustments?: number; unpaidLeaveDays?: number; outputQuantity?: number }[];
}): Promise<CalculatedLine[]> {
  requireLiveApi("Payroll tax calculation");
  const data = await apiRequest<{ lines: CalculatedLine[] }>("/api/payroll/pay-runs/calculate", {
    method: "POST",
    body: payload,
  });
  return data.lines;
}

export async function createPayRunApi(payload: {
  selection?: { department?: string; workforceType?: string };
  periodStart: string;
  periodEnd: string;
  branchId?: string;
  currency: string;
  lines: {
    employeeId: string;
    outputQuantity?: number;
    grossPay: number;
    deductions?: number;
    statBreakdown?: StatBreakdown;
    manualDeductionLines?: { label: string; amount: number }[];
    employmentType?: string;
    taxCountry?: string;
    unpaidLeaveDays?: number;
  }[];
}): Promise<{ id: string; number?: string }> {
  requireLiveApi("Payroll run creation");
  return apiRequest<{ id: string; number?: string }>("/api/payroll/pay-runs", {
    method: "POST",
    body: payload,
  });
}

export async function submitPayRunForApprovalApi(id: string): Promise<void> {
  requireLiveApi("Payroll approval submission");
  await apiRequest(`/api/payroll/pay-runs/${id}/action`, {
    method: "POST",
    body: { action: "request-approval" },
  });
}

export async function approvePayRunApi(id: string): Promise<void> {
  requireLiveApi("Payroll approval");
  await apiRequest(`/api/payroll/pay-runs/${id}/action`, {
    method: "POST",
    body: { action: "approve" },
  });
}

export async function postPayRunJournalApi(id: string): Promise<void> {
  requireLiveApi("Payroll journal posting");
  await apiRequest(`/api/payroll/pay-runs/${id}/post-journal`, {
    method: "POST",
    body: {},
  });
}

export async function recordHrPayrollSignatureApi(
  id: string,
  input: { signature: string; gross: number; net: number; deductions: number },
): Promise<void> {
  requireLiveApi("Payroll HR signature");
  await apiRequest(`/api/payroll/pay-runs/${id}/hr-signature`, {
    method: "POST",
    body: input,
  });
}

export async function fetchPayslipsApi(payRunId?: string): Promise<Payslip[]> {
  requireLiveApi("Payroll payslips");
  const data = await apiRequest<{ items: BackendPayslip[] }>("/api/payroll/payslips", {
    params: payRunId ? { payRunId } : undefined,
  });
  return data.items.map((item) => ({
    id: item.id,
    payRunId: item.payRunId,
    employeeId: item.employeeId,
    employeeName: item.employeeName,
    month: monthFromDate(item.periodStart),
    gross: item.grossPay,
    statutory: item.deductions ?? item.grossPay - item.netPay,
    net: item.netPay,
    currency: item.currency ?? "KES",
    employmentType: mapEmploymentType(item.employmentType),
    statBreakdown: item.statBreakdown ? mapStatBreakdownFromBackend(item.statBreakdown) : undefined,
    manualDeductionLines: item.manualDeductionLines,
    nssfEmployer: item.nssfEmployer,
  }));
}

export async function fetchPayrollStatutoriesApi(country?: "KE" | "UG"): Promise<StatutoryConfig[]> {
  requireLiveApi("Payroll statutories");
  const params = country ? { country } : undefined;
  const data = await apiRequest<{ items?: StatutoryConfig[] } | Record<string, unknown>>(
    "/api/payroll/statutories",
    { params }
  );
  // New endpoint returns rich object, not {items:[]}
  if ("items" in data && Array.isArray(data.items)) return data.items as StatutoryConfig[];
  return [];
}

export async function fetchPayrollStatutoriesRawApi(country: "KE" | "UG" = "KE") {
  requireLiveApi("Payroll statutories reference");
  return apiRequest<Record<string, unknown>>("/api/payroll/statutories", {
    params: { country },
  });
}

export type PayrollSettings = {
  currency: string;
  payFrequency: "MONTHLY" | "BIWEEKLY" | "WEEKLY";
  defaultTaxCountry?: "KE" | "UG";
};

export async function fetchPayrollSettingsApi(): Promise<PayrollSettings> {
  requireLiveApi("Payroll settings");
  const data = await apiRequest<Partial<PayrollSettings>>("/api/settings/payroll");
  return {
    currency: data.currency ?? "KES",
    payFrequency: (data.payFrequency as PayrollSettings["payFrequency"]) ?? "MONTHLY",
    defaultTaxCountry: (data.defaultTaxCountry as "KE" | "UG") ?? "KE",
  };
}

export async function savePayrollSettingsApi(patch: Partial<PayrollSettings>): Promise<PayrollSettings> {
  requireLiveApi("Save payroll settings");
  const body: Record<string, string> = {};
  if (patch.currency != null) body.currency = patch.currency;
  if (patch.payFrequency != null) body.payFrequency = patch.payFrequency;
  if (patch.defaultTaxCountry != null) body.defaultTaxCountry = patch.defaultTaxCountry;
  const data = await apiRequest<PayrollSettings>("/api/settings/payroll", {
    method: "PATCH",
    body,
  });
  return data;
}

// ---------------------------------------------------------------------------
// Leave Management API
// ---------------------------------------------------------------------------

export async function initLeaveBalanceApi(payload: {
  employeeId: string;
  year?: number;
  annualEntitled: number;
}): Promise<void> {
  requireLiveApi("Leave balance init");
  await apiRequest("/api/payroll/leave/balances/init", {
    method: "POST",
    body: payload,
  });
}

export async function fetchLeavePoliciesApi(): Promise<LeavePolicy[]> {
  requireLiveApi("Leave policies");
  const data = await apiRequest<{ items: LeavePolicy[] }>("/api/payroll/leave/policies");
  return data.items ?? [];
}

export async function createLeavePolicyApi(payload: Omit<LeavePolicy, "id">): Promise<{ id: string }> {
  requireLiveApi("Create leave policy");
  return apiRequest<{ id: string }>("/api/payroll/leave/policies", {
    method: "POST",
    body: payload,
  });
}

export async function updateLeavePolicyApi(id: string, patch: Partial<Omit<LeavePolicy, "id">>): Promise<void> {
  requireLiveApi("Update leave policy");
  await apiRequest(`/api/payroll/leave/policies/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
  });
}

function toQueryParams(p?: Record<string, string | number | undefined>): Record<string, string> | undefined {
  if (!p || Object.keys(p).length === 0) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) {
    if (v !== undefined && v !== null) out[k] = String(v);
  }
  return Object.keys(out).length ? out : undefined;
}

export async function fetchLeaveBalancesApi(params?: { employeeId?: string; year?: number }): Promise<LeaveBalance[]> {
  requireLiveApi("Leave balances");
  const data = await apiRequest<{ items: LeaveBalance[] }>("/api/payroll/leave/balances", {
    params: toQueryParams(params),
  });
  return data.items ?? [];
}

export async function fetchLeaveRequestsApi(params?: {
  employeeId?: string;
  status?: string;
  type?: string;
  year?: number;
  month?: number;
}): Promise<LeaveRequest[]> {
  requireLiveApi("Leave requests");
  const data = await apiRequest<{ items: LeaveRequest[] }>("/api/payroll/leave/requests", {
    params: toQueryParams(params),
  });
  return data.items ?? [];
}

export async function createLeaveRequestApi(payload: {
  employeeId: string;
  type: LeaveType;
  extraLabel?: string;
  startDate: string;
  endDate: string;
  days?: number;
  notes?: string;
}): Promise<{ id: string }> {
  requireLiveApi("Create leave request");
  return apiRequest<{ id: string }>("/api/payroll/leave/requests", {
    method: "POST",
    body: payload,
  });
}

export async function approveLeaveRequestApi(id: string): Promise<void> {
  requireLiveApi("Approve leave request");
  await apiRequest(`/api/payroll/leave/requests/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: {},
  });
}

export async function rejectLeaveRequestApi(id: string, reason?: string): Promise<void> {
  requireLiveApi("Reject leave request");
  await apiRequest(`/api/payroll/leave/requests/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    body: { reason },
  });
}

export async function cancelLeaveRequestApi(id: string): Promise<void> {
  requireLiveApi("Cancel leave request");
  await apiRequest(`/api/payroll/leave/requests/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: {},
  });
}

export async function fetchLeaveCalendarApi(params: { year: number; month?: number }) {
  requireLiveApi("Leave calendar");
  return apiRequest<{
    events: {
      id: string;
      employeeId: string;
      employeeName: string;
      type: LeaveType;
      extraLabel?: string;
      startDate: string;
      endDate: string;
      days: number;
      isPaid: boolean;
    }[];
  }>("/api/payroll/leave/calendar", { params: toQueryParams(params) });
}

// ─── P9 Tax Deduction Cards ───────────────────────────────────────────────────

export interface P9MonthRow {
  month: number;
  basicSalary: number;
  benefitsInKind: number;
  valueOfQuarters: number;
  totalGross: number;
  pension: number;
  prmf: number;
  ahl: number;
  shif: number;
  ownerOccupiedInterest: number;
  chargeablePay: number;
  personalRelief: number;
  insuranceRelief: number;
  taxBeforeRelief: number;
  netPaye: number;
}

export interface P9CertRow {
  id: string;
  employeeId: string;
  employeeName: string;
  employeePin: string;
  taxYear: number;
  monthsCovered: number;
  totalChargeablePay: number;
  totalTax: number;
  generatedAt: string;
  lastUpdatedByPayRunId: string;
}

export interface P9CertDetail extends P9CertRow {
  employerName: string;
  employerPin: string;
  months: P9MonthRow[];
}

export async function fetchP9ListApi(year?: number): Promise<{ year: number; items: P9CertRow[] }> {
  requireLiveApi("P9 tax certificates");
  return apiRequest<{ year: number; items: P9CertRow[] }>("/api/payroll/p9", {
    params: year ? { year: String(year) } : undefined,
  });
}

export async function fetchP9ByEmployeeApi(employeeId: string, year?: number): Promise<P9CertDetail> {
  requireLiveApi("P9 certificate detail");
  return apiRequest<P9CertDetail>(`/api/payroll/p9/${encodeURIComponent(employeeId)}`, {
    params: year ? { year: String(year) } : undefined,
  });
}

export async function generateP9Api(year?: number): Promise<{ year: number; generated: number }> {
  requireLiveApi("P9 regeneration");
  return apiRequest<{ year: number; generated: number }>("/api/payroll/p9/generate", {
    method: "POST",
    body: year ? { year } : {},
  });
}

export async function regenerateP9ForEmployeeApi(employeeId: string, year?: number): Promise<{ generated: boolean }> {
  requireLiveApi("P9 regeneration");
  return apiRequest<{ generated: boolean }>(
    `/api/payroll/p9/${encodeURIComponent(employeeId)}/regenerate`,
    { method: "POST", body: {}, params: year ? { year: String(year) } : undefined }
  );
}

/** Returns the URL string for downloading a P9 PDF — use with downloadFile() or as href. */
export function p9PdfUrl(employeeId: string, year: number): string {
  return `/api/payroll/p9/${encodeURIComponent(employeeId)}/pdf?year=${year}`;
}

export async function undoPayRunApi(id: string, reason: string): Promise<void> {
  requireLiveApi("Pay run undo");
  await apiRequest(`/api/payroll/pay-runs/${id}/undo`, { method: "POST", body: { reason } });
}

export async function releaseErpPayrollApi(id: string): Promise<void> {
  requireLiveApi("Payroll disbursement submission");
  await apiRequest(`/api/payroll/pay-runs/${id}/release`, { method: "POST", body: {} });
}

export async function fetchErpPayrollCapabilitiesApi(): Promise<{ workflowVersion: string; latestCompletedMonth: string; undo?: boolean }> {
  return apiRequest("/api/payroll/capabilities");
}
