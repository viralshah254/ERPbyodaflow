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
import { type OverdueInvoiceRow } from "@/lib/types/treasury";
import { CustomerLink } from "@/components/customers/CustomerLink";
import { fetchCollectionsApi } from "@/lib/api/treasury-ops";
import { DualCurrencyAmount } from "@/components/ui/dual-currency-amount";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import { useCopilotStore } from "@/stores/copilot-store";
import { useCopilotFeatureEnabled } from "@/lib/copilot-feature";
import { ExplainThis } from "@/components/copilot/ExplainThis";
import Link from "next/link";
import { downloadCsv } from "@/lib/export/csv";
import { toast } from "sonner";
import * as Icons from "lucide-react";

export default function CollectionsPage() {
  const baseCurrency = useBaseCurrency();
  const copilotEnabled = useCopilotFeatureEnabled();
  const openWithPrompt = useCopilotStore((s) => s.openDrawerWithPrompt);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [rows, setRows] = React.useState<OverdueInvoiceRow[]>([]);

  React.useEffect(() => {
    setLoading(true);
    fetchCollectionsApi()
      .then(setRows)
      .catch((error) => toast.error((error as Error).message || "Failed to load collections."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = React.useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.number.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const columns = React.useMemo(
    () => [
      { id: "number", header: "Invoice", accessor: (r: OverdueInvoiceRow) => <span className="font-medium">{r.number}</span>, sticky: true },
      {
        id: "customerName",
        header: "Customer",
        accessor: (r: OverdueInvoiceRow) => <CustomerLink id={r.customerId} name={r.customerName} />,
      },
      {
        id: "outstanding",
        header: "Outstanding",
        accessor: (r: OverdueInvoiceRow) => (
          <DualCurrencyAmount
            amount={r.outstanding}
            currency={r.currency}
            exchangeRate={r.exchangeRate}
            baseCurrency={baseCurrency}
          />
        ),
      },
      { id: "dueDate", header: "Due date", accessor: "dueDate" as keyof OverdueInvoiceRow },
      { id: "daysOverdue", header: "Days overdue", accessor: (r: OverdueInvoiceRow) => r.daysOverdue },
      {
        id: "actions",
        header: "",
        accessor: (r: OverdueInvoiceRow) => (
          <Button variant="ghost" size="sm" asChild>
            <Link
              href={`/ar/payments/receive?customerId=${encodeURIComponent(r.customerId)}&customerName=${encodeURIComponent(r.customerName)}&invoiceId=${encodeURIComponent(r.id)}&invoiceNumber=${encodeURIComponent(r.number)}&amount=${encodeURIComponent(String(r.outstanding))}`}
            >
              Record receipt
            </Link>
          </Button>
        ),
      },
    ],
    [baseCurrency]
  );

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Collections"
        description="Overdue invoices — reminders, record receipt"
        breadcrumbs={[
          { label: "Treasury", href: "/treasury/overview" },
          { label: "Collections" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex items-center gap-2">
            <ExplainThis prompt="Suggest collection actions and prioritization." label="Explain collections" />
            {copilotEnabled ? (
              <Button variant="outline" size="sm" onClick={() => openWithPrompt("Send reminder for overdue invoice. Draft email.")}>
                <Icons.Mail className="mr-2 h-4 w-4" />
                Send reminder (Copilot)
              </Button>
            ) : null}
            <Button size="sm" variant="outline" asChild>
              <Link href="/ar/receipts">
                <Icons.Receipt className="mr-2 h-4 w-4" />
                Collect receipts AR
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/ar/payments">
                <Icons.CreditCard className="mr-2 h-4 w-4" />
                Record receipt
              </Link>
            </Button>
          </div>
        }
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <DataTableToolbar
          className="shrink-0"
          searchPlaceholder="Search by invoice, customer..."
          searchValue={search}
          onSearchChange={setSearch}
          onExport={() =>
            downloadCsv(
              `collections-${new Date().toISOString().slice(0, 10)}.csv`,
              filtered.map((r) => ({
                number: r.number,
                customerName: r.customerName,
                outstanding: r.outstanding,
                currency: r.currency,
                dueDate: r.dueDate,
                daysOverdue: r.daysOverdue,
              }))
            )
          }
        />
        <div className={LIST_TABLE_SURFACE_CLASS}>
          <div className="shrink-0 border-b px-4 py-3">
            <h3 className="text-sm font-semibold">Overdue invoices</h3>
            <p className="text-xs text-muted-foreground">
              {copilotEnabled
                ? "Send reminder (Copilot prefill). Record receipt opens the settlement for that invoice."
                : "Record receipt opens the settlement for that invoice."}
            </p>
          </div>
          <DataTable<OverdueInvoiceRow>
            data={filtered}
            columns={columns}
            emptyMessage={loading ? "Loading overdue invoices..." : "No overdue invoices."}
            scrollMode="fill"
            size="comfortable"
            className="min-h-0 flex-1 border-0" searchable={false}
          />
        </div>
      </div>
    </PageShell>
  );
}
