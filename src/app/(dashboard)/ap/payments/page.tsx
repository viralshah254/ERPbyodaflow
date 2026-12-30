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
import { Label } from "@/components/ui/label";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { TableLinearProgress } from "@/components/ui/table-linear-progress";
import { TablePagination } from "@/components/ui/table-pagination";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { APPaymentRow } from "@/lib/types/ap";
import { downloadApPaymentReceiptPdfApi, fetchApPaymentsPageApi } from "@/lib/api/payments";
import { downloadCsv } from "@/lib/export/csv";
import { formatActivityExact, formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { allocationLabel, allocationSummary } from "@/lib/finance/allocation-label";
import { supplierAllocationsHref } from "@/lib/finance/allocation-links";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as Icons from "lucide-react";
import { PaymentDetailSheet } from "@/components/finance/PaymentDetailSheet";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { ListTotalsBar } from "@/components/ui/list-totals-bar";

const SEARCH_DEBOUNCE_MS = 400;
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

function listDateLabel(ymd?: string): string {
  if (!ymd) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ymd;
}

function printReceipt(row: Pick<APPaymentRow, "id" | "number">) {
  void downloadApPaymentReceiptPdfApi(row.id, `${row.number}.pdf`, (message) => toast.error(message));
}

export default function APPaymentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [pageOffset, setPageOffset] = React.useState(0);
  const [pageSize, setPageSize] = React.useState<number>(25);
  const [hasMore, setHasMore] = React.useState(false);
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [fetching, setFetching] = React.useState(false);
  const hasLoadedOnce = React.useRef(false);
  const [payments, setPayments] = React.useState<APPaymentRow[]>([]);
  const canEdit = useOrgContextStore((s) => s.featureFlags.paymentEditing === true);
  const [selectedPayment, setSelectedPayment] = React.useState<APPaymentRow | null>(null);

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
        const page = await fetchApPaymentsPageApi({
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
        toast.error((error as Error).message || "Failed to load AP payments.");
        setPayments([]);
        setHasMore(false);
      } finally {
        setInitialLoading(false);
        setFetching(false);
      }
    },
    [dateFrom, dateTo, debouncedSearch, pageSize]
  );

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
    if (searchParams.get("record") !== "1") return;
    const next = new URLSearchParams();
    for (const key of ["supplierId", "supplierName", "billNumber", "amount"]) {
      const value = searchParams.get(key);
      if (value) next.set(key, value);
    }
    const query = next.toString();
    router.replace(query ? `/ap/payments/pay?${query}` : "/ap/payments/pay");
  }, [router, searchParams]);

  const columns = React.useMemo(
    () => [
      {
        id: "number",
        header: "Number",
        accessor: (r: APPaymentRow) => <span className="font-medium">{r.number}</span>,
        sticky: true,
      },
      {
        id: "date",
        header: "Date",
        accessor: (r: APPaymentRow) => {
          const label = listDateLabel(r.date);
          const exact = formatActivityExact(r.date);
          return (
            <span className="whitespace-nowrap text-muted-foreground" title={exact || undefined}>
              {label}
            </span>
          );
        },
        sortValue: (r: APPaymentRow) => r.date.slice(0, 10),
      },
      {
        id: "chequeNumber",
        header: "Cheque",
        accessor: (r: APPaymentRow) => r.chequeNumber || "—",
      },
      {
        id: "chequeDate",
        header: "Cheque date",
        accessor: (r: APPaymentRow) => (r.chequeDate ? listDateLabel(r.chequeDate) : "—"),
        sortValue: (r: APPaymentRow) => r.chequeDate ?? null,
      },
      { id: "party", header: "Paid to", accessor: "party" as keyof APPaymentRow },
      {
        id: "settled",
        header: "Bills paid",
        accessor: (r: APPaymentRow) => {
          if (r.status === "CANCELLED") return "Cancelled";
          if (r.counterAccountName) return r.counterAccountName;
          const summary = allocationSummary(r.allocations);
          return (
            <span className="block max-w-[12rem] truncate" title={summary.full || undefined}>
              {summary.text}
            </span>
          );
        },
      },
      {
        id: "releasedBy",
        header: "Released by",
        accessor: (r: APPaymentRow) => r.releasedBy || "—",
      },
      {
        id: "amount",
        header: "Amount",
        accessor: (r: APPaymentRow) => formatMoney(r.amount, r.currency || "KES"),
      },
      {
        id: "status",
        header: "Status",
        accessor: (r: APPaymentRow) => (
          <span className="rounded bg-muted px-1.5 py-0 text-[11px] font-medium leading-5">{r.status}</span>
        ),
      },
      {
        id: "receipt",
        header: "",
        accessor: (r: APPaymentRow) =>
          r.status === "POSTED" || r.status === "ALLOCATED" ? (
            <span className="flex items-center gap-0.5">
              {r.partyId && !r.counterAccountName ? (
                <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" asChild>
                  <Link
                    href={supplierAllocationsHref(r.partyId)}
                    onClick={(event) => event.stopPropagation()}
                  >
                    Allocate
                  </Link>
                </Button>
              ) : null}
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
            </span>
          ) : null,
      },
    ],
    []
  );

  const handleExport = () => {
    void downloadCsv(
      `ap-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      payments.map((row) => ({
        number: row.number,
        date: row.date,
        supplier: row.party,
        amount: row.amount,
        status: row.status,
      }))
    );
  };

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="AP Payments"
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "AP Payments" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex flex-wrap items-center gap-1.5 [@container_(min-width:40rem)]:flex-nowrap">
            <Button variant="outline" size="sm" className="h-8 shrink-0" asChild>
              <Link href="/ap/bills">
                <Icons.FileText className="mr-1.5 h-3.5 w-3.5" />
                AP Bills
              </Link>
            </Button>
            <Button variant="outline" size="sm" className="h-8 shrink-0" asChild>
              <Link href="/ap/payments/pay/allocate">
                <Icons.Link2 className="mr-1.5 h-3.5 w-3.5" />
                Allocations
              </Link>
            </Button>
            <Button size="sm" className="h-8 shrink-0" asChild>
              <Link href="/ap/payments/pay">
                <Icons.Plus className="mr-1.5 h-3.5 w-3.5" />
                Pay suppliers
              </Link>
            </Button>
          </div>
        }
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <DataTableToolbar
          className="shrink-0 gap-2 p-2"
          searchPlaceholder="Search number, supplier…"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          actions={
            <>
              <DateRangeFilter label="Paid" from={dateFrom} to={dateTo} onChange={(range) => { setDateFrom(range.from); setDateTo(range.to); }} />
            </>
          }
          onExport={handleExport}
        />
        <ListTotalsBar
          path="/api/ap/payments"
          label="Paid"
          params={{ search: debouncedSearch, dateFrom, dateTo }}
          onPickMonth={(range) => { setDateFrom(range.from); setDateTo(range.to); }}
        />
        {initialLoading ? (
          <SkeletonDataTable
            rows={pageSize}
            columnWidths={["w-24", "w-20", "w-20", "w-24", "w-36", "w-28", "w-24", "w-24", "w-20", "w-16"]}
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
              <DataTable<APPaymentRow>
                dataScope="page"
                data={payments}
                columns={columns}
                emptyMessage="No payments yet."
                onRowClick={(row) => setSelectedPayment(row)}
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

      {canEdit && selectedPayment ? (
        <PaymentDetailSheet
          key={selectedPayment.id}
          side="AP"
          paymentId={selectedPayment.id}
          onClose={() => setSelectedPayment(null)}
          onSaved={() => {
            setSelectedPayment(null);
            void loadPage(pageOffset);
          }}
        />
      ) : null}
      <Sheet open={!canEdit && !!selectedPayment} onOpenChange={(open) => !open && setSelectedPayment(null)}>
        <SheetContent side="right" className="w-full">
          {selectedPayment ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedPayment.number}</SheetTitle>
                <SheetDescription>Supplier payment details and linked bills</SheetDescription>
              </SheetHeader>
              {selectedPayment.status === "POSTED" || selectedPayment.status === "ALLOCATED" ? (
                <Button className="mt-4" onClick={() => printReceipt(selectedPayment)}>
                  <Icons.Printer className="mr-2 h-4 w-4" aria-hidden />
                  Print receipt
                </Button>
              ) : null}
              <div className="mt-6 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-muted-foreground">Date</p>
                    <p className="font-medium">{formatNairobiDate(selectedPayment.date)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Status</p>
                    <p className="font-medium">{selectedPayment.status}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Supplier</p>
                    <p className="font-medium">{selectedPayment.party}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Amount</p>
                    <p className="font-medium">{formatMoney(selectedPayment.amount, selectedPayment.currency || "KES")}</p>
                  </div>
                  {selectedPayment.paymentMethod ? (
                    <div>
                      <p className="text-muted-foreground">Method</p>
                      <p className="font-medium">{selectedPayment.paymentMethod.replace(/_/g, " ")}</p>
                    </div>
                  ) : null}
                  {selectedPayment.appliedAmount != null ? (
                    <div>
                      <p className="text-muted-foreground">Applied</p>
                      <p className="font-medium">{formatMoney(selectedPayment.appliedAmount, selectedPayment.currency || "KES")}</p>
                    </div>
                  ) : null}
                  {selectedPayment.openAmount != null ? (
                    <div>
                      <p className="text-muted-foreground">Open</p>
                      <p className="font-medium">{formatMoney(selectedPayment.openAmount, selectedPayment.currency || "KES")}</p>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label>Linked bills</Label>
                  <div className="rounded border divide-y">
                    {(selectedPayment.allocations ?? []).length === 0 ? (
                      <div className="p-3 text-sm text-muted-foreground">
                        No bill allocations recorded for this payment.
                      </div>
                    ) : (
                      (selectedPayment.allocations ?? []).map((allocation) => (
                        <div
                          key={`${allocation.documentId}-${allocation.amount}`}
                          className="flex items-center justify-between gap-3 p-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{allocationLabel(allocation)}</p>
                            <p className="text-xs text-muted-foreground">
                              Allocated {formatMoney(allocation.amount, selectedPayment.currency || "KES")}
                            </p>
                          </div>
                          {(allocation.documentType === "bill" || !allocation.documentType) &&
                          !allocation.documentId.startsWith("opening:") ? (
                            <Button variant="outline" size="sm" asChild>
                              <Link href={`/docs/bill/${allocation.documentId}`}>
                                <Icons.FileText className="mr-2 h-4 w-4" />
                                View bill
                              </Link>
                            </Button>
                          ) : null}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
