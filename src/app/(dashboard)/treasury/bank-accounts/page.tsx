"use client";

import * as React from "react";
import {
  LIST_PAGE_BODY_CLASS,
  LIST_PAGE_SHELL_CLASS,
  LIST_TABLE_SURFACE_CLASS,
  PageShell,
} from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  fetchBankAccountsApi,
  createBankAccountApi,
  updateBankAccountApi,
  deleteBankAccountApi,
} from "@/lib/api/treasury-ops";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { BankAccountRow } from "@/lib/types/treasury";
import { fetchFinanceAccountsApi, type FinanceAccount } from "@/lib/api/finance";
import { ReturnToBanner } from "@/components/finance/ReturnToBanner";
import { ExplainThis } from "@/components/copilot/ExplainThis";
import { downloadCsv } from "@/lib/export/csv";
import { statementReadyBankAccount } from "@/lib/finance/bank-account-label";
import { toast } from "sonner";
import * as Icons from "lucide-react";

export default function BankAccountsPage() {
  const [search, setSearch] = React.useState("");
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<BankAccountRow | null>(null);
  const [form, setForm] = React.useState({
    name: "",
    accountNumber: "",
    bank: "",
    branch: "",
    currency: "KES",
    glAccountId: "",
    active: true,
  });
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [rows, setRows] = React.useState<BankAccountRow[]>([]);
  const [accounts, setAccounts] = React.useState<FinanceAccount[]>([]);
  const refresh = React.useCallback(async () => setRows(await fetchBankAccountsApi()), []);
  const filtered = React.useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.bank.toLowerCase().includes(q) ||
        r.accountNumber.toLowerCase().includes(q)
    );
  }, [rows, search]);
  const coa = React.useMemo(() => accounts.filter((account) => account.type === "ASSET"), [accounts]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: "",
      accountNumber: "",
      bank: "",
      branch: "",
      currency: "KES",
      glAccountId: "",
      active: true,
    });
    setDrawerOpen(true);
  };

  const openEdit = (r: BankAccountRow) => {
    setEditing(r);
    setForm({
      name: r.name,
      accountNumber: r.accountNumber,
      bank: r.bank,
      branch: r.branch ?? "",
      currency: r.currency,
      glAccountId: r.glAccountId ?? "",
      active: r.active,
    });
    setDrawerOpen(true);
  };

  const columns = React.useMemo(
    () => [
      { id: "name", header: "Name", accessor: (r: BankAccountRow) => <span className="font-medium">{statementReadyBankAccount(r).name}</span>, sticky: true },
      { id: "accountNumber", header: "Account", accessor: (r: BankAccountRow) => {
        const ready = statementReadyBankAccount({ name: r.name, accountNumber: r.accountNumber, bankName: r.bank });
        return ready.accountNumberMissing ? <span className="text-muted-foreground">Not on the statement</span> : ready.accountNumber;
      } },
      { id: "bank", header: "Bank", accessor: (r: BankAccountRow) => statementReadyBankAccount({ name: r.name, accountNumber: r.accountNumber, bankName: r.bank }).bank },
      { id: "statement", header: "Reconciled with", accessor: (r: BankAccountRow) => statementReadyBankAccount(r).usesStatement ? "Bank statement" : "Cash register" },
      { id: "currency", header: "Currency", accessor: "currency" as keyof BankAccountRow },
      { id: "gl", header: "GL account", accessor: (r: BankAccountRow) => r.glAccountCode ? `${r.glAccountCode} — ${r.glAccountName ?? ""}` : "—" },
      { id: "active", header: "Active", accessor: (r: BankAccountRow) => (r.active ? "Yes" : "No") },
    ],
    []
  );

  React.useEffect(() => {
    setLoading(true);
    Promise.all([refresh(), fetchFinanceAccountsApi().then(setAccounts)])
      .catch((error) => toast.error((error as Error).message || "Failed to load bank accounts."))
      .finally(() => setLoading(false));
  }, [refresh]);

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Bank accounts"
        description="Manage bank accounts, GL mapping"
        breadcrumbs={[
          { label: "Treasury", href: "/treasury/overview" },
          { label: "Bank accounts" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex items-center gap-2">
            <ExplainThis prompt="Explain bank account setup and GL mapping." label="Explain bank accounts" />
            <Button size="sm" onClick={openCreate}>
              <Icons.Plus className="mr-2 h-4 w-4" />
              Add account
            </Button>
          </div>
        }
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <ReturnToBanner />
        <DataTableToolbar
          className="shrink-0"
          searchPlaceholder="Search by name, bank, account..."
          searchValue={search}
          onSearchChange={setSearch}
          onExport={() =>
            downloadCsv(
              `bank-accounts-${new Date().toISOString().slice(0, 10)}.csv`,
              filtered.map((row) => ({
                name: row.name,
                accountNumber: row.accountNumber,
                bank: row.bank,
                currency: row.currency,
                glAccountCode: row.glAccountCode ?? "",
                active: row.active,
              }))
            )
          }
        />
        <div className={LIST_TABLE_SURFACE_CLASS}>
          <div className="shrink-0 border-b px-4 py-3">
            <h3 className="text-sm font-semibold">Accounts</h3>
            <p className="text-xs text-muted-foreground">
              The bank column is the institution. The account column is the number on the statement. Petty cash and the travel float stay on this register and are not imported as bank statements.
            </p>
          </div>
          <DataTable<BankAccountRow>
            data={filtered}
            columns={columns}
            onRowClick={(row) => openEdit(row)}
            emptyMessage={loading ? "Loading bank accounts..." : "No bank accounts."}
            scrollMode="fill"
            size="comfortable"
            className="min-h-0 flex-1 border-0" searchable={false}
          />
        </div>
      </div>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full">
          <SheetHeader>
            <SheetTitle>{editing ? "Edit account" : "Add account"}</SheetTitle>
            <SheetDescription>Manage live bank accounts and GL mapping.</SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label>Account name</Label>
              <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Operating KES" />
            </div>
            <div className="space-y-2">
              <Label>Account number</Label>
              <Input value={form.accountNumber} onChange={(e) => setForm((p) => ({ ...p, accountNumber: e.target.value }))} placeholder="Number printed on the statement" />
            </div>
            <div className="space-y-2">
              <Label>Bank</Label>
              <Input value={form.bank} onChange={(e) => setForm((p) => ({ ...p, bank: e.target.value }))} placeholder="e.g. KCB" />
            </div>
            <div className="space-y-2">
              <Label>Branch</Label>
              <Input value={form.branch} onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))} placeholder="Optional" />
            </div>
            <div className="space-y-2">
              <Label>Currency</Label>
              <Select value={form.currency} onValueChange={(v) => setForm((p) => ({ ...p, currency: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="KES">KES</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>GL account</Label>
              <Select value={form.glAccountId} onValueChange={(v) => setForm((p) => ({ ...p, glAccountId: v }))}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {coa.map((r) => (
                    <SelectItem key={r.id} value={r.id}>{r.code} — {r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="active" checked={form.active} onCheckedChange={(c) => setForm((p) => ({ ...p, active: c === true }))} />
              <Label htmlFor="active">Active</Label>
            </div>
          </div>
          <SheetFooter className="mt-6">
            {editing ? (
              <Button
                variant="outline"
                className="mr-auto text-destructive hover:text-destructive"
                disabled={saving || deleting}
                onClick={() => setConfirmDelete(true)}
              >
                <Icons.Trash2 className="mr-2 h-4 w-4" />
                {deleting ? "Deleting..." : "Delete"}
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => setDrawerOpen(false)}>Cancel</Button>
            <Button
              disabled={saving}
              onClick={async () => {
                const glAccount = coa.find((r) => r.id === form.glAccountId);
                try {
                  setSaving(true);
                  if (editing) {
                    await updateBankAccountApi(editing.id, {
                      name: form.name,
                      accountNumber: form.accountNumber,
                      bank: form.bank,
                      branch: form.branch || undefined,
                      currency: form.currency,
                      glAccountId: form.glAccountId || undefined,
                      glAccountCode: glAccount?.code,
                      glAccountName: glAccount?.name,
                      active: form.active,
                    });
                    toast.success("Account updated.");
                  } else {
                    await createBankAccountApi({
                      name: form.name,
                      accountNumber: form.accountNumber,
                      bank: form.bank,
                      branch: form.branch || undefined,
                      currency: form.currency,
                      glAccountId: form.glAccountId || undefined,
                      glAccountCode: glAccount?.code,
                      glAccountName: glAccount?.name,
                      active: form.active,
                    });
                    toast.success("Account created.");
                  }
                  setDrawerOpen(false);
                  await refresh();
                } catch (error) {
                  toast.error((error as Error).message || "Failed to save account.");
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Saving..." : editing ? "Save" : "Create"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${editing?.name ?? "this account"}?`}
        description="Only an account with no payments, statements or reconciliations can be deleted. One that has been used can be deactivated instead."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!editing) return;
          try {
            setDeleting(true);
            await deleteBankAccountApi(editing.id);
            toast.success("Account deleted.");
            setDrawerOpen(false);
            await refresh();
          } catch (error) {
            toast.error((error as Error).message || "Failed to delete account.");
          } finally {
            setDeleting(false);
          }
        }}
      />
    </PageShell>
  );
}
