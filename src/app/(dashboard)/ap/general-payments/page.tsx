"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { LIST_PAGE_BODY_CLASS, LIST_PAGE_SHELL_CLASS, LIST_TABLE_SCROLL_BODY_CLASS, LIST_TABLE_SURFACE_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ExceptionBanner } from "@/components/operational/ExceptionBanner";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { TableLinearProgress } from "@/components/ui/table-linear-progress";
import { TablePagination } from "@/components/ui/table-pagination";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fetchFinanceAccountsApi, type FinanceAccount } from "@/lib/api/finance";
import { downloadApPaymentReceiptPdfApi, fetchGeneralPaymentsApi, type GeneralPaymentMethod, type GeneralPaymentRow } from "@/lib/api/payments";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import type { BankAccountRow } from "@/lib/types/treasury";
import { downloadCsv } from "@/lib/export/csv";
import { formatNairobiDate, todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useCanWriteFinance } from "@/lib/rbac/use-write-guard";
import { cashBookSetupIssues, withReturnTo } from "@/lib/finance/general-payment-notice";

function printReceipt(row: Pick<GeneralPaymentRow, "id" | "number">) {
  void downloadApPaymentReceiptPdfApi(row.id, `${row.number}.pdf`, (message) => toast.error(message));
}

const METHOD_LABEL: Record<GeneralPaymentMethod, string> = {
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CASH: "Cash",
  MPESA: "M-Pesa",
};

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
const EXPORT_LIMIT = 500;

export default function GeneralPaymentsPage() {
  const router = useRouter();
  const canWrite = useCanWriteFinance();
  const [rows, setRows] = React.useState<GeneralPaymentRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [fetching, setFetching] = React.useState(false);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [pageSize, setPageSize] = React.useState<number>(25);
  const [pageOffset, setPageOffset] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const latestRequest = React.useRef(0);
  const [selected, setSelected] = React.useState<GeneralPaymentRow | null>(null);
  const [accounts, setAccounts] = React.useState<FinanceAccount[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<BankAccountRow[]>([]);

  const loadSetup = React.useCallback(async () => {
    const [ledger, banks] = await Promise.all([fetchFinanceAccountsApi(), fetchBankAccountsApi()]);
    setAccounts(ledger);
    setBankAccounts(banks);
  }, []);

  React.useEffect(() => {
    const id = window.setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const loadPage = React.useCallback(
    async (offset: number) => {
      const request = ++latestRequest.current;
      setFetching(true);
      try {
        // One extra row tells whether there is a next page.
        const found = await fetchGeneralPaymentsApi({ search, dateFrom, dateTo, limit: pageSize + 1, offset });
        if (request !== latestRequest.current) return;
        setRows(found.slice(0, pageSize));
        setHasMore(found.length > pageSize);
        setPageOffset(offset);
      } catch (e) {
        if (request === latestRequest.current) toast.error((e as Error).message || "Failed to load general payments.");
      } finally {
        if (request === latestRequest.current) {
          setLoading(false);
          setFetching(false);
        }
      }
    },
    [dateFrom, dateTo, pageSize, search]
  );

  React.useEffect(() => {
    void loadPage(0);
  }, [loadPage]);

  // Setup only drives the banners; the list shows without it.
  React.useEffect(() => {
    void loadSetup().catch(() => undefined);
  }, [loadSetup]);

  // The user fixes accounts in another tab; pick the change up when they come back.
  React.useEffect(() => {
    const onFocus = () => {
      void loadSetup().catch(() => undefined);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadSetup]);

  const setupIssues = React.useMemo(() => cashBookSetupIssues({ bankAccounts, accounts }), [bankAccounts, accounts]);

  const exportCsv = async () => {
    try {
      const all = await fetchGeneralPaymentsApi({ search, dateFrom, dateTo, limit: EXPORT_LIMIT });
      downloadCsv(
        `general-payments-${todayNairobiYmd()}.csv`,
        all.map((row) => ({
          number: row.number,
          date: row.date,
          paidTo: row.payeeName,
          account: row.ledgerAccountName ? `${row.ledgerAccountCode ?? ""} ${row.ledgerAccountName}`.trim() : "",
          route: row.routeName ?? "",
          description: row.memo,
          paidFrom: row.bankAccountName ?? "",
          method: row.paymentMethod ?? "",
          reference: row.chequeNumber || row.mpesaTransactionNo || row.reference || "",
          currency: row.currency,
          amount: row.amount,
        }))
      );
      if (all.length === EXPORT_LIMIT) toast.info(`Exported the latest ${EXPORT_LIMIT} payments. Choose a shorter date range for the rest.`);
    } catch (e) {
      toast.error((e as Error).message || "Export failed.");
    }
  };

  const columns = React.useMemo(
    () => [
      { id: "number", header: "Number", accessor: (r: GeneralPaymentRow) => <span className="font-medium">{r.number}</span>, sticky: true },
      { id: "date", header: "Date", accessor: (r: GeneralPaymentRow) => formatNairobiDate(r.date), sortValue: (r: GeneralPaymentRow) => r.date },
      { id: "payee", header: "Paid to", accessor: (r: GeneralPaymentRow) => r.payeeName || "—" },
      {
        id: "ledger",
        header: "For",
        accessor: (r: GeneralPaymentRow) => (
          <span className="block max-w-[18rem] truncate" title={r.memo || undefined}>
            {r.ledgerAccountName ?? "—"}
            {r.memo ? <span className="text-muted-foreground"> · {r.memo}</span> : null}
          </span>
        ),
      },
      { id: "route", header: "Route", accessor: (r: GeneralPaymentRow) => r.routeName || "—" },
      { id: "from", header: "Paid from", accessor: (r: GeneralPaymentRow) => r.bankAccountName ?? "—" },
      { id: "method", header: "Method", accessor: (r: GeneralPaymentRow) => (r.paymentMethod ? METHOD_LABEL[r.paymentMethod] : "—") },
      {
        id: "ref",
        header: "Reference",
        accessor: (r: GeneralPaymentRow) => r.chequeNumber || r.mpesaTransactionNo || r.reference || "—",
      },
      { id: "amount", header: "Amount", accessor: (r: GeneralPaymentRow) => formatMoney(r.amount, r.currency || "KES") },
      {
        id: "receipt",
        header: "",
        accessor: (r: GeneralPaymentRow) =>
          r.status === "CANCELLED" ? null : (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-[11px]"
              onClick={(event) => {
                event.stopPropagation();
                printReceipt(r);
              }}
            >
              Receipt
            </Button>
          ),
      },
    ],
    []
  );

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="General Payments"
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "General Payments" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="h-8" asChild>
              <Link href="/ap/payments">
                <Icons.CreditCard className="mr-1.5 h-3.5 w-3.5" />
                Supplier payments
              </Link>
            </Button>
            {canWrite ? (
              <Button size="sm" className="h-8" asChild>
                <Link href="/ap/general-payments/new">
                  <Icons.Plus className="mr-1.5 h-3.5 w-3.5" />
                  Record payments
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        {!loading && canWrite
          ? setupIssues.map((issue) => (
              <ExceptionBanner
                key={issue.key}
                type={issue.severity}
                title={issue.title}
                description={issue.message}
                actions={[{ label: issue.label, variant: "default", onClick: () => router.push(withReturnTo(issue.href)) }]}
              />
            ))
          : null}
        <DataTableToolbar
          className="shrink-0 gap-2 p-2"
          searchPlaceholder="Search number, payee, route, description…"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          actions={
            <>
              <label className="flex h-8 items-center gap-1 text-xs text-muted-foreground">
                <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">From</span>
                <Input type="date" aria-label="From date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-8 w-[8.5rem] px-2 text-xs" />
              </label>
              <label className="flex h-8 items-center gap-1 text-xs text-muted-foreground">
                <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">to</span>
                <Input type="date" aria-label="To date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-8 w-[8.5rem] px-2 text-xs" />
              </label>
            </>
          }
          onExport={() => void exportCsv()}
        />
        {loading ? (
          <SkeletonDataTable rows={pageSize} columnWidths={["w-20", "w-20", "w-36", "w-48", "w-24", "w-28", "w-24", "w-24", "w-24", "w-16"]} />
        ) : (
          <div className={LIST_TABLE_SURFACE_CLASS}>
            <TableLinearProgress active={fetching} />
            <div className={cn(LIST_TABLE_SCROLL_BODY_CLASS, fetching && "pointer-events-none opacity-60")}>
              <DataTable<GeneralPaymentRow>
                dataScope="page"
                data={rows}
                columns={columns}
                emptyMessage={search || dateFrom || dateTo ? "No general payments match." : "No general payments yet. Press Record payments to add the first."}
                onRowClick={(row) => setSelected(row)}
                scrollMode="fill"
                size="dense"
                className="min-h-0 flex-1 border-0 shadow-none"
                searchable={false}
              />
            </div>
          </div>
        )}
        <TablePagination
          className="shrink-0"
          pageOffset={pageOffset}
          pageSize={pageSize}
          itemCount={loading ? 0 : rows.length}
          hasMore={hasMore}
          loading={loading}
          busy={fetching}
          entityLabel="payments"
          onPrevious={() => void loadPage(Math.max(0, pageOffset - pageSize))}
          onNext={() => void loadPage(pageOffset + pageSize)}
          pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
          onPageSizeChange={setPageSize}
        />
      </div>

      <Sheet open={!!selected} onOpenChange={(next) => !next && setSelected(null)}>
        <SheetContent side="right" className="w-full sm:max-w-[480px]">
          {selected ? (
            <>
              <SheetHeader>
                <SheetTitle>{selected.number}</SheetTitle>
                <SheetDescription>General payment details</SheetDescription>
              </SheetHeader>
              {selected.status !== "CANCELLED" ? (
                <Button className="mt-4" onClick={() => printReceipt(selected)}>
                  <Icons.Printer className="mr-2 h-4 w-4" aria-hidden />
                  Print receipt
                </Button>
              ) : null}
              <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
                {(
                  [
                    ["Date", formatNairobiDate(selected.date)],
                    ["Amount", formatMoney(selected.amount, selected.currency || "KES")],
                    ["Paid to", selected.payeeName || "—"],
                    ["Paid for", selected.ledgerAccountName ? `${selected.ledgerAccountCode ?? ""} ${selected.ledgerAccountName}`.trim() : "—"],
                    ["Route", selected.routeName || "—"],
                    ["Paid from", selected.bankAccountName ?? "—"],
                    ["Method", selected.paymentMethod ? METHOD_LABEL[selected.paymentMethod] : "—"],
                    ["Cheque no.", selected.chequeNumber || "—"],
                    ["M-Pesa code", selected.mpesaTransactionNo || "—"],
                    ["Reference", selected.reference || "—"],
                    ["Status", selected.status],
                  ] as Array<[string, string]>
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium">{value}</dd>
                  </div>
                ))}
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Description</dt>
                  <dd className="font-medium">{selected.memo || "—"}</dd>
                </div>
              </dl>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
