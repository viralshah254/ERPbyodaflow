"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LIST_PAGE_BODY_CLASS,
  LIST_PAGE_SHELL_CLASS,
  LIST_TABLE_SCROLL_BODY_CLASS,
  LIST_TABLE_SURFACE_CLASS,
  PageShell,
} from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { TableLinearProgress } from "@/components/ui/table-linear-progress";
import { TablePagination } from "@/components/ui/table-pagination";
import type { PaymentRow } from "@/lib/types/ar";
import { CustomerLink } from "@/components/customers/CustomerLink";
import {
  downloadArReceiptPdfApi,
  exportArPaymentsCsvApi,
  fetchArPaymentsPageApi,
  submitArPaymentApi,
} from "@/lib/api/payments";
import { ArStatementReviewSheet } from "@/components/finance/ArStatementReviewSheet";
import { ArChequeBatchSheet } from "@/components/finance/ArChequeBatchSheet";
import type { BankAccountRow } from "@/lib/types/treasury";
import { PaymentDetailSheet } from "@/components/finance/PaymentDetailSheet";
import { ArReconciliationSheet } from "@/components/finance/ArReconciliationSheet";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import { useCopilotStore } from "@/stores/copilot-store";
import { useCopilotFeatureEnabled } from "@/lib/copilot-feature";
import { currentMonthExportRangeYmd, formatActivityExact } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { allocationSummary } from "@/lib/finance/allocation-label";
import { isApiConfigured } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as Icons from "lucide-react";
import { DocumentHubUploadButton } from "@/components/documents/DocumentHubUploadButton";
import { isFmcgTemplateId } from "@/lib/fmcg/sfa-customer";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { ListTotalsBar } from "@/components/ui/list-totals-bar";

const SEARCH_DEBOUNCE_MS = 400;
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

function methodDetail(row: PaymentRow): string {
  if (row.paymentMethod === "CHEQUE") {
    return ["Cheque", row.chequeNumber, row.chequeDate].filter(Boolean).join(" · ");
  }
  if (row.paymentMethod === "MPESA") return row.mpesaTransactionNo ? `M-Pesa ${row.mpesaTransactionNo}` : "M-Pesa";
  if (row.paymentMethod === "CASH") return "Cash";
  return row.bankAccountName || row.reference || "Bank transfer";
}

function listDateLabel(ymd?: string): string {
  if (!ymd) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ymd;
}

export default function ARPaymentsPage() {
  const canReviewStatements = useHasPermission("finance.bank.read");
  const canRecord = useHasPermission("finance.write", "finance.receipts.write");
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateId = useOrgContextStore((s) => s.templateId);
  const canOpen = useOrgContextStore((s) => s.featureFlags.paymentEditing === true);
  const [openPaymentId, setOpenPaymentId] = React.useState<string | null>(null);
  const issueReceipt = isFmcgTemplateId(templateId);
  const copilotEnabled = useCopilotFeatureEnabled();
  const openWithPrompt = useCopilotStore((s) => s.openDrawerWithPrompt);
  const [searchInput, setSearchInput] = React.useState(() => searchParams.get("paymentSearch") ?? "");
  const [debouncedSearch, setDebouncedSearch] = React.useState(searchInput);
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [pendingAdviceId, setPendingAdviceId] = React.useState(() => searchParams.get("adviceId") ?? "");
  const [pageOffset, setPageOffset] = React.useState(0);
  const [pageSize, setPageSize] = React.useState<number>(25);
  const [hasMore, setHasMore] = React.useState(false);
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [fetching, setFetching] = React.useState(false);
  const hasLoadedOnce = React.useRef(false);
  const statementReference = searchParams.get("statementReference") || undefined;
  const [statementOpen, setStatementOpen] = React.useState(() => Boolean(statementReference));
  const [batchOpen, setBatchOpen] = React.useState(() => searchParams.has("adviceId"));
  const [batchPayment, setBatchPayment] = React.useState<PaymentRow>();
  const [selectedPaymentId, setSelectedPaymentId] = React.useState<string | null>(() => searchParams.get("reconcile"));
  const [submittingId, setSubmittingId] = React.useState<string | null>(null);
  const [payments, setPayments] = React.useState<PaymentRow[]>([]);
  const [bankAccountOptions, setBankAccountOptions] = React.useState<BankAccountRow[]>([]);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const loadPage = React.useCallback(
    async (offset: number) => {
      const isFirstLoad = !hasLoadedOnce.current;
      if (isFirstLoad) setInitialLoading(true);
      else setFetching(true);
      try {
        const page = await fetchArPaymentsPageApi({
          limit: pageSize,
          cursor: String(offset),
          search: debouncedSearch || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        });
        setPayments(page.items);
        setPageOffset(page.offset);
        setHasMore(page.hasMore);
        hasLoadedOnce.current = true;
      } catch (error) {
        toast.error((error as Error).message || "Failed to load AR payments.");
        setPayments([]);
        setHasMore(false);
      } finally {
        setInitialLoading(false);
        setFetching(false);
      }
    },
    [dateFrom, dateTo, debouncedSearch, pageSize]
  );

  const refreshData = React.useCallback(async () => {
    await loadPage(pageOffset);
  }, [loadPage, pageOffset]);

  React.useEffect(() => {
    void loadPage(0);
  }, [loadPage]);

  const goToPreviousPage = React.useCallback(() => {
    void loadPage(Math.max(0, pageOffset - pageSize));
  }, [loadPage, pageOffset, pageSize]);

  const goToNextPage = React.useCallback(() => {
    void loadPage(pageOffset + pageSize);
  }, [loadPage, pageOffset, pageSize]);

  React.useEffect(() => {
    fetchBankAccountsApi()
      .then(setBankAccountOptions)
      .catch(() => setBankAccountOptions([]));
  }, []);

  React.useEffect(() => {
    if (searchParams.get("receive") !== "1") return;
    const next = new URLSearchParams();
    for (const key of ["customerId", "customerName", "invoiceNumber", "amount"]) {
      const value = searchParams.get(key);
      if (value) next.set(key, value);
    }
    const query = next.toString();
    router.replace(query ? `/ar/receipts?${query}` : "/ar/receipts");
  }, [router, searchParams]);

  const columns = React.useMemo(
    () => [
      {
        id: "number",
        header: "Number",
        accessor: (r: PaymentRow) => <span className="font-medium">{r.number}</span>,
        sticky: true,
      },
      {
        id: "date",
        header: "Date",
        accessor: (r: PaymentRow) => {
          const label = listDateLabel(r.date);
          const exact = formatActivityExact(r.createdAt ?? r.date);
          return (
            <span className="whitespace-nowrap text-muted-foreground" title={exact || undefined}>
              {label}
            </span>
          );
        },
      },
      {
        id: "customerName",
        header: "Customer",
        accessor: (r: PaymentRow) => <CustomerLink id={r.customerId} name={r.customerName} />,
      },
      {
        id: "amount",
        header: "Amount",
        accessor: (r: PaymentRow) => formatMoney(r.amount, r.currency || "KES"),
      },
      {
        id: "status",
        header: "Status",
        accessor: (r: PaymentRow) => (
          <span className="rounded bg-muted px-1.5 py-0 text-[11px] font-medium leading-5">{r.status}</span>
        ),
      },
      {
        id: "methodDetail",
        header: "Method",
        accessor: (r: PaymentRow) => (
          <span className="block max-w-[10rem] truncate" title={methodDetail(r)}>
            {methodDetail(r)}
          </span>
        ),
      },
      {
        id: "applied",
        header: "Invoices",
        accessor: (r: PaymentRow) => {
          const summary = allocationSummary(r.allocations);
          return (
            <span className="block max-w-[12rem] truncate" title={summary.full || undefined}>
              {summary.text}
            </span>
          );
        },
      },
      {
        id: "unapplied",
        header: "Unapplied",
        accessor: (r: PaymentRow) => formatMoney(r.openAmount ?? 0, r.currency || "KES"),
      },
      {
        id: "actions",
        header: "",
        accessor: (r: PaymentRow) => (
          <div className="flex flex-wrap gap-0.5" onClick={(event) => event.stopPropagation()}>
            {canRecord && r.status === "DRAFT" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-[11px]"
                disabled={submittingId === r.id}
                onClick={async () => {
                  setSubmittingId(r.id);
                  try {
                    await submitArPaymentApi(r.id);
                    await refreshData();
                    toast.success(`Payment ${r.number} submitted.`);
                  } catch (e) {
                    toast.error((e as Error).message);
                  } finally {
                    setSubmittingId(null);
                  }
                }}
              >
                {submittingId === r.id ? "…" : "Submit"}
              </Button>
            )}
            {canRecord && (r.status === "POSTED" || r.status === "ALLOCATED") && (
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => setSelectedPaymentId(r.id)}>
                Reconcile
              </Button>
            )}
            {(r.status === "POSTED" || r.status === "ALLOCATED") && r.customerId ? (
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" asChild>
                <Link
                  href={`/ar/receipts/allocate?customer=${encodeURIComponent(r.customerId)}`}
                  title={`Open ${r.customerName || "this customer"}'s allocations`}
                >
                  Allocate
                </Link>
              </Button>
            ) : null}
            {canRecord && r.paymentMethod === "CHEQUE" && (r.status === "POSTED" || r.status === "ALLOCATED") && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-[11px]"
                onClick={() => {
                  setBatchPayment(r);
                  setBatchOpen(true);
                }}
              >
                Advice
              </Button>
            )}
            {issueReceipt && (r.status === "POSTED" || r.status === "ALLOCATED") && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-[11px]"
                onClick={() => {
                  void downloadArReceiptPdfApi(r.id, `${r.number}.pdf`, (message) => toast.error(message));
                }}
              >
                Receipt
              </Button>
            )}
          </div>
        ),
      },
    ],
    [canRecord, issueReceipt, refreshData, submittingId]
  );

  const handleDraftReminder = () => {
    openWithPrompt(
      "Draft a payment reminder for the overdue invoices on this customer's account. Include invoice numbers, amounts, and the due dates."
    );
  };

  const clearPendingAdvice = () => {
    setPendingAdviceId("");
    if (!searchParams.has("adviceId")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("adviceId");
    next.delete("paymentSearch");
    const query = next.toString();
    router.replace(query ? `/ar/payments?${query}` : "/ar/payments", { scroll: false });
  };

  const handleExport = () => {
    if (!isApiConfigured()) {
      toast.error("API is not configured.");
      return;
    }
    let from = dateFrom.trim();
    let to = dateTo.trim();
    if (!from || !to) {
      const range = currentMonthExportRangeYmd();
      from = range.from;
      to = range.to;
      setDateFrom(from);
      setDateTo(to);
      toast.message(`Exporting ${listDateLabel(from)} to ${listDateLabel(to)}.`);
    }
    void exportArPaymentsCsvApi(
      `ar-payments-${from}-to-${to}.csv`,
      (message) => toast.error(message),
      {
        search: debouncedSearch || undefined,
        dateFrom: from,
        dateTo: to,
      }
    );
  };

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="AR Payments"
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "AR Payments" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex flex-wrap items-center gap-1.5 [@container_(min-width:40rem)]:flex-nowrap">
            {canReviewStatements && (
              <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={() => setStatementOpen(true)}>
                Statements
              </Button>
            )}
            {canRecord && <DocumentHubUploadButton label="Scan cheque" />}
            {copilotEnabled ? (
              <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={handleDraftReminder}>
                <Icons.Sparkles className="mr-1.5 h-3.5 w-3.5" />
                Reminder
              </Button>
            ) : null}
            {canRecord && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 shrink-0"
                onClick={() => {
                  setBatchPayment(undefined);
                  setBatchOpen(true);
                }}
              >
                Reconcile cheques
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-8 shrink-0" asChild>
              <Link href="/ar/receipts/allocate">
                <Icons.Link2 className="mr-1.5 h-3.5 w-3.5" />
                Allocate
              </Link>
            </Button>
            {canRecord ? (
              <Button size="sm" className="h-8 shrink-0" asChild>
                <Link href="/ar/receipts">
                  <Icons.Plus className="mr-1.5 h-3.5 w-3.5" />
                  Collect receipts
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="h-8 shrink-0" asChild>
                <Link href="/ar/receipts">Collect receipts</Link>
              </Button>
            )}
          </div>
        }
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <DataTableToolbar
          className="shrink-0 gap-2 p-2"
          searchPlaceholder="Search number, customer…"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          actions={
            <>
              <DateRangeFilter label="Received" from={dateFrom} to={dateTo} onChange={(range) => { setDateFrom(range.from); setDateTo(range.to); }} />
            </>
          }
          onExport={handleExport}
        />
        <ListTotalsBar
          path="/api/ar/payments"
          label="Received"
          params={{ search: debouncedSearch, dateFrom, dateTo }}
          onPickMonth={(range) => { setDateFrom(range.from); setDateTo(range.to); }}
        />
        {initialLoading ? (
          <SkeletonDataTable
            rows={pageSize}
            columnWidths={["w-24", "w-20", "w-36", "w-24", "w-20", "w-28", "w-28", "w-24", "w-20"]}
          />
        ) : (
          <div className={LIST_TABLE_SURFACE_CLASS}>
            <TableLinearProgress active={fetching} />
            <div
              className={cn(
                LIST_TABLE_SCROLL_BODY_CLASS,
                fetching && "pointer-events-none opacity-60",
              )}
            >
              <DataTable<PaymentRow>
                dataScope="page"
                data={payments}
                columns={columns}
                emptyMessage="No payments yet."
                onRowClick={canOpen ? (row) => setOpenPaymentId(row.id) : undefined}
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
          itemCount={initialLoading ? 0 : payments.length}
          hasMore={hasMore}
          loading={initialLoading}
          busy={fetching}
          entityLabel="payments"
          onPrevious={goToPreviousPage}
          onNext={goToNextPage}
          pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
          onPageSizeChange={setPageSize}
        />
      </div>

      {canReviewStatements && statementOpen && (
        <ArStatementReviewSheet
          accounts={bankAccountOptions}
          initialReference={statementReference}
          onClose={() => setStatementOpen(false)}
          onSaved={() => {
            void refreshData();
          }}
        />
      )}
      {canRecord && batchOpen && (
        <ArChequeBatchSheet
          initialPayment={batchPayment}
          initialAdviceId={pendingAdviceId || undefined}
          bankAccounts={bankAccountOptions}
          onClose={() => {
            setBatchOpen(false);
            clearPendingAdvice();
          }}
          onSaved={() => {
            clearPendingAdvice();
            void refreshData();
          }}
        />
      )}
      {openPaymentId && (
        <PaymentDetailSheet
          key={openPaymentId}
          side="AR"
          paymentId={openPaymentId}
          onClose={() => setOpenPaymentId(null)}
          onSaved={() => {
            setOpenPaymentId(null);
            void refreshData();
          }}
        />
      )}
      {canRecord && selectedPaymentId && (
        <ArReconciliationSheet
          key={selectedPaymentId}
          paymentId={selectedPaymentId}
          onClose={() => setSelectedPaymentId(null)}
          onSaved={() => {
            clearPendingAdvice();
            setSelectedPaymentId(null);
            void refreshData();
          }}
        />
      )}
    </PageShell>
  );
}
