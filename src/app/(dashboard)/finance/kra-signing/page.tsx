"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import * as Icons from "lucide-react";
import { toast } from "sonner";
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
import { StatusBadge } from "@/components/ui/status-badge";
import { TablePagination } from "@/components/ui/table-pagination";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KraSigningBadge } from "@/components/kra/KraSigningBadge";
import { KraPurchaseCuPanel } from "@/components/kra/KraPurchaseCuPanel";
import {
  CopyableCode,
  DateRangePills,
  FilteredEmpty,
  StatTiles,
  type DateRange,
  type StatTileItem,
} from "@/components/kra/kra-monitor-ui";
import {
  fetchIncotexMonitorApi,
  retryIncotexQueueApi,
  type CustomerPinFilter,
  type IncotexMonitorRow,
  type IncotexMonitorStatusFilter,
} from "@/lib/api/incotex";
import { retryEtimsQueueApi, retryKraDocumentApi, retryKraQueueApi } from "@/lib/api/kra-integration";
import { downloadCsv } from "@/lib/export/csv";
import { formatMoney } from "@/lib/money";
import {
  docTypeLabel,
  canRetryKraSigning,
  isCustomerPinKraSkip,
  kraRetryButtonLabel,
  type IncotexSignableDocType,
} from "@/lib/kra/kra-signing";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 400;
const EXPORT_PAGE_SIZE = 500;
const EXPORT_MAX_ROWS = 20_000;

type MonitorTab = "sales" | "purchases";
type ProviderFilter = "all" | "incotex" | "etims_oscu";

const KRA_STATUS_LABEL: Record<string, string> = {
  pending: "In queue",
  signed: "Signed",
  failed: "Declined",
  skipped: "Skipped",
};

/** Status tiles double as the KRA status filter. */
const STATUS_TILES: Array<Omit<StatTileItem, "count" | "hint"> & { id: IncotexMonitorStatusFilter }> = [
  { id: "all", label: "All documents", tone: "neutral", icon: "FileStack" },
  { id: "signed", label: "Signed", tone: "success", icon: "ShieldCheck" },
  { id: "pending", label: "In queue", tone: "info", icon: "Clock" },
  { id: "failed", label: "Declined", tone: "danger", icon: "ShieldAlert" },
  { id: "not_sent", label: "Not sent", tone: "warning", icon: "SendHorizontal" },
  { id: "skipped", label: "Skipped", tone: "muted", icon: "SkipForward" },
];

const TYPE_OPTIONS = [
  { label: "All types", value: "all" },
  { label: "Invoices", value: "invoice" },
  { label: "Credit notes", value: "credit-note" },
  { label: "Debit notes", value: "debit-note" },
];

const PROVIDER_OPTIONS = [
  { label: "All providers", value: "all" },
  { label: "Incotex", value: "incotex" },
  { label: "eTIMS OSCU", value: "etims_oscu" },
];

const PIN_OPTIONS = [
  { label: "All PIN statuses", value: "all" },
  { label: "PIN on file", value: "present" },
  { label: "Missing PIN now", value: "missing" },
  { label: "Missing PIN recorded", value: "recorded" },
];

function fmtSignedAt(value?: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function fmtDate(value?: string): string {
  if (!value) return "—";
  const d = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function KraSigningMonitorPage() {
  const router = useRouter();
  const canSales = useHasPermission("finance.read", "sales.invoices.read");
  const canPurchases = useHasPermission("purchasing.bills.read");
  const [tab, setTab] = React.useState<MonitorTab>("sales");
  const [range, setRange] = React.useState<DateRange>({ from: "", to: "" });

  // ?tab=purchases (old KRA CU numbers links) opens the purchases tab.
  React.useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab");
    if (wanted === "purchases" && canPurchases) setTab("purchases");
    else if (!canSales && canPurchases) setTab("purchases");
  }, [canSales, canPurchases]);

  const [statusFilter, setStatusFilter] = React.useState<IncotexMonitorStatusFilter>("all");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [providerFilter, setProviderFilter] = React.useState<ProviderFilter>("all");
  const [pinFilter, setPinFilter] = React.useState<CustomerPinFilter>("all");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [customerPinEnabled, setCustomerPinEnabled] = React.useState(false);
  const [rows, setRows] = React.useState<IncotexMonitorRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [pageOffset, setPageOffset] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [counts, setCounts] = React.useState<Record<string, number> | null>(null);
  const [retryingId, setRetryingId] = React.useState<string | null>(null);
  const [retryingQueue, setRetryingQueue] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  /** Every filter except KRA status: the tiles count across these. */
  const baseQuery = React.useMemo(() => ({
    typeKey: typeFilter as IncotexSignableDocType | "all",
    provider: providerFilter,
    customerPin: pinFilter,
    search: debouncedSearch || undefined,
    dateFrom: range.from || undefined,
    dateTo: range.to || undefined,
  }), [typeFilter, providerFilter, pinFilter, debouncedSearch, range]);

  const monitorQuery = React.useMemo(() => ({ ...baseQuery, status: statusFilter }), [baseQuery, statusFilter]);

  const loadPage = React.useCallback(async (offset: number) => {
    if (!canSales) return;
    setLoading(true);
    try {
      const result = await fetchIncotexMonitorApi({ ...monitorQuery, limit: PAGE_SIZE, offset });
      setCustomerPinEnabled(result.customerPinEnabled === true);
      setRows(result.items);
      setTotal(result.total);
      setPageOffset(offset);
    } catch (e) {
      toast.error((e as Error).message || "Failed to load KRA signing monitor.");
    } finally {
      setLoading(false);
    }
  }, [monitorQuery, canSales]);

  const loadCounts = React.useCallback(async () => {
    if (!canSales) return;
    setCounts(null);
    try {
      const results = await Promise.all(
        STATUS_TILES.map((t) => fetchIncotexMonitorApi({ ...baseQuery, status: t.id, limit: 1, offset: 0 }).then((r) => [t.id, r.total] as const))
      );
      setCounts(Object.fromEntries(results));
    } catch {
      setCounts({});
    }
  }, [baseQuery, canSales]);

  React.useEffect(() => { void loadPage(0); }, [loadPage]);
  React.useEffect(() => { void loadCounts(); }, [loadCounts]);

  const refreshAll = React.useCallback(async () => {
    await Promise.all([loadPage(pageOffset), loadCounts()]);
  }, [loadPage, loadCounts, pageOffset]);

  const activeFilters =
    (statusFilter !== "all" ? 1 : 0) +
    (typeFilter !== "all" ? 1 : 0) +
    (providerFilter !== "all" ? 1 : 0) +
    (pinFilter !== "all" ? 1 : 0) +
    (searchInput.trim() ? 1 : 0);

  const clearFilters = () => {
    setStatusFilter("all");
    setTypeFilter("all");
    setProviderFilter("all");
    setPinFilter("all");
    setSearchInput("");
  };

  const handleRetryRow = React.useCallback(async (row: IncotexMonitorRow) => {
    setRetryingId(row.id);
    try {
      const { kraSigning } = await retryKraDocumentApi(row.typeKey, row.id);
      await refreshAll();
      if (kraSigning.status === "signed") toast.success(`${row.number} signed with KRA.`);
      else if (kraSigning.status === "failed") toast.error(kraSigning.errorMessage || `${row.number} declined again.`);
      else toast.message(`${row.number} queued for signing.`);
    } catch (e) {
      toast.error((e as Error).message || "Retry failed.");
    } finally {
      setRetryingId(null);
    }
  }, [refreshAll]);

  const handleRetryQueue = async () => {
    setRetryingQueue(true);
    try {
      const { retried } =
        providerFilter === "etims_oscu"
          ? await retryEtimsQueueApi()
          : providerFilter === "incotex"
            ? await retryIncotexQueueApi()
            : await retryKraQueueApi();
      await refreshAll();
      toast.success(`Retried ${retried} declined document(s).`);
    } catch (e) {
      toast.error((e as Error).message || "Retry queue failed.");
    } finally {
      setRetryingQueue(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    const toastId = toast.loading("Preparing export…");
    try {
      const all: IncotexMonitorRow[] = [];
      let grandTotal = 0;
      for (let offset = 0; offset < EXPORT_MAX_ROWS; offset += EXPORT_PAGE_SIZE) {
        const page = await fetchIncotexMonitorApi({ ...monitorQuery, limit: EXPORT_PAGE_SIZE, offset });
        grandTotal = page.total;
        all.push(...page.items);
        if (page.items.length < EXPORT_PAGE_SIZE || all.length >= page.total) break;
        toast.loading(`Preparing export… ${all.length.toLocaleString()} of ${page.total.toLocaleString()}`, { id: toastId });
      }
      if (!all.length) {
        toast.message("Nothing to export for these filters.", { id: toastId });
        return;
      }
      downloadCsv(
        `kra-signing-${range.from || "start"}-to-${range.to || new Date().toISOString().slice(0, 10)}.csv`,
        all.map((r) => ({
          type: docTypeLabel(r.typeKey),
          number: r.number,
          cuNumber: r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber || "",
          cuSerialNumber: r.kraSigning?.cuSerialNumber ?? "",
          date: r.date,
          customer: r.party ?? "",
          ...(customerPinEnabled ? { customerPin: r.customerPinOnFile ? "On file" : "Missing" } : {}),
          total: r.total ?? "",
          currency: r.currency ?? "KES",
          erpStatus: r.documentStatus,
          kraStatus: r.kraSigning ? KRA_STATUS_LABEL[r.kraSigning.status] ?? r.kraSigning.status : "Not sent",
          provider: r.kraSigning?.provider === "etims_oscu" ? "eTIMS OSCU" : r.kraSigning ? "Incotex" : "",
          signedAt: r.kraSigning?.signedAt ?? "",
          error: r.kraSigning?.errorMessage ?? "",
          verifyUrl: r.kraSigning?.verifyUrl ?? "",
        }))
      );
      if (grandTotal > all.length) {
        toast.message(`Exported the first ${all.length.toLocaleString()} of ${grandTotal.toLocaleString()}. Narrow the dates to export the rest.`, { id: toastId });
      } else {
        toast.success(`Exported ${all.length.toLocaleString()} record(s).`, { id: toastId });
      }
    } catch (e) {
      toast.error((e as Error).message || "Export failed.", { id: toastId });
    } finally {
      setExporting(false);
    }
  };

  const tiles: StatTileItem[] = React.useMemo(() => {
    const all = counts?.all ?? 0;
    return STATUS_TILES.map((t) => {
      const count = counts ? counts[t.id] ?? 0 : null;
      const hint =
        count == null || t.id === "all"
          ? t.id === "all" && counts && all > 0
            ? `${Math.round(((counts.signed ?? 0) / all) * 100)}% signed`
            : undefined
          : all > 0 && count > 0
            ? `${Math.round((count / all) * 100)}% of documents`
            : t.id === "failed" && count === 0
              ? "Nothing to fix"
              : undefined;
      return { ...t, count, hint };
    });
  }, [counts]);

  const declinedCount = counts?.failed ?? 0;

  const columns = React.useMemo(
    () => [
      {
        id: "number",
        header: "Document",
        sticky: true,
        sortValue: (r: IncotexMonitorRow) => r.number,
        accessor: (r: IncotexMonitorRow) => (
          <div className="min-w-0">
            <div className="font-medium text-foreground">{r.number}</div>
            <div className="text-xs text-muted-foreground">{docTypeLabel(r.typeKey)}</div>
          </div>
        ),
      },
      {
        id: "date",
        header: "Date",
        sortValue: (r: IncotexMonitorRow) => r.date,
        accessor: (r: IncotexMonitorRow) => <span className="whitespace-nowrap tabular-nums">{fmtDate(r.date)}</span>,
      },
      {
        id: "party",
        header: "Customer",
        sortValue: (r: IncotexMonitorRow) => r.party ?? "",
        accessor: (r: IncotexMonitorRow) => (
          <div className="min-w-0 max-w-[16rem]">
            <div className="truncate" title={r.party ?? ""}>{r.party || "—"}</div>
            {customerPinEnabled && r.customerPinOnFile === false ? (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-1.5 py-px text-[11px] font-medium text-amber-700 dark:text-amber-400">
                <Icons.UserX className="h-3 w-3" /> KRA PIN missing
              </span>
            ) : customerPinEnabled && r.customerPinMissingAt ? (
              <div className="text-[11px] text-muted-foreground">PIN was missing {r.customerPinMissingAt.slice(0, 10)}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "total",
        header: "Total",
        className: "text-right",
        sortValue: (r: IncotexMonitorRow) => Number(r.total ?? 0),
        accessor: (r: IncotexMonitorRow) => (
          <span className="whitespace-nowrap font-medium tabular-nums">
            {r.total != null ? formatMoney(Number(r.total), r.currency ?? "KES") : "—"}
          </span>
        ),
      },
      {
        id: "cuInvoiceNumber",
        header: "CU number",
        sortValue: (r: IncotexMonitorRow) => r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber || "",
        accessor: (r: IncotexMonitorRow) => {
          const cu = r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber;
          const signedAt = r.kraSigning?.status === "signed" ? fmtSignedAt(r.kraSigning.signedAt) : "";
          return (
            <div className="min-w-0 max-w-[14rem]">
              <CopyableCode value={cu} />
              {signedAt ? <div className="text-[11px] text-muted-foreground">Signed {signedAt}</div> : null}
            </div>
          );
        },
      },
      {
        id: "kraSigning",
        header: "KRA status",
        sortValue: (r: IncotexMonitorRow) => r.kraSigning?.status ?? "not_sent",
        accessor: (r: IncotexMonitorRow) => {
          const error = r.kraSigning?.status === "failed" && !isCustomerPinKraSkip(r.kraSigning) ? r.kraSigning.errorMessage : undefined;
          return (
            <div className="flex min-w-0 max-w-[18rem] flex-col items-start gap-1">
              <KraSigningBadge kraSigning={r.kraSigning} documentStatus={r.documentStatus} compact className="items-start" />
              {error ? <div className="line-clamp-2 text-xs text-destructive" title={error}>{error}</div> : null}
            </div>
          );
        },
      },
      {
        id: "documentStatus",
        header: "ERP status",
        sortValue: (r: IncotexMonitorRow) => r.documentStatus,
        accessor: (r: IncotexMonitorRow) => <StatusBadge status={r.documentStatus} />,
      },
      {
        id: "actions",
        header: "",
        accessor: (r: IncotexMonitorRow) =>
          r.documentStatus === "POSTED" && (r.typeKey !== "invoice" || r.customerPinOnFile !== false) && canRetryKraSigning(r.kraSigning) ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7"
              disabled={retryingId === r.id}
              onClick={(e) => {
                e.stopPropagation();
                void handleRetryRow(r);
              }}
            >
              {retryingId === r.id ? (
                <Icons.Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Icons.Send className="mr-1 h-3.5 w-3.5" />
              )}
              {retryingId === r.id ? "Sending…" : kraRetryButtonLabel(r.kraSigning)}
            </Button>
          ) : (
            <Icons.ChevronRight className="ml-auto h-4 w-4 text-muted-foreground/50" />
          ),
      },
    ],
    [retryingId, customerPinEnabled, handleRetryRow]
  );

  const hasMore = pageOffset + rows.length < total;
  const showEmpty = !loading && rows.length === 0;

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="KRA signing monitor"
        description={tab === "purchases"
          ? "Supplier bills with the CU number typed on them, checked against the KRA purchase file."
          : "Every invoice, credit note and debit note sent to KRA, with its CU number."}
        breadcrumbs={[{ label: "Finance", href: "/finance" }, { label: "KRA signing" }]}
        sticky
        actions={tab === "sales" && canSales ? (
          <Button
            variant={declinedCount > 0 ? "default" : "outline"}
            disabled={retryingQueue || loading || declinedCount === 0}
            onClick={() => void handleRetryQueue()}
          >
            <Icons.RotateCw className={cn("mr-2 h-4 w-4", retryingQueue && "animate-spin")} />
            {declinedCount > 0 ? `Retry ${declinedCount.toLocaleString()} declined` : "Nothing to retry"}
          </Button>
        ) : undefined}
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <Tabs value={tab} onValueChange={(value) => setTab(value as MonitorTab)} className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="h-9">
              {canSales ? (
                <TabsTrigger value="sales" className="gap-1.5 px-3">
                  <Icons.Receipt className="h-4 w-4" /> Sales
                  {counts?.all != null ? <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{counts.all.toLocaleString()}</span> : null}
                </TabsTrigger>
              ) : null}
              {canPurchases ? (
                <TabsTrigger value="purchases" className="gap-1.5 px-3">
                  <Icons.ShoppingCart className="h-4 w-4" /> Purchases
                </TabsTrigger>
              ) : null}
            </TabsList>
            <DateRangePills value={range} onChange={setRange} />
          </div>

          {canSales ? (
            <TabsContent value="sales" className="mt-0 flex min-h-0 flex-1 flex-col gap-4 data-[state=inactive]:hidden">
              <StatTiles
                items={tiles}
                activeId={statusFilter}
                onSelect={(id) => setStatusFilter((current) => (current === id && id !== "all" ? "all" : (id as IncotexMonitorStatusFilter)))}
              />
              <DataTableToolbar
                className="shrink-0"
                searchPlaceholder="Search number, customer, CU"
                searchValue={searchInput}
                onSearchChange={setSearchInput}
                activeFiltersCount={activeFilters}
                onClearFilters={clearFilters}
                filters={[
                  { id: "type", label: "Document type", options: TYPE_OPTIONS, value: typeFilter, onChange: setTypeFilter },
                  { id: "provider", label: "Provider", options: PROVIDER_OPTIONS, value: providerFilter, onChange: (v: string) => setProviderFilter(v as ProviderFilter) },
                  ...(customerPinEnabled ? [{
                    id: "customer-pin",
                    label: "Customer KRA PIN",
                    options: PIN_OPTIONS,
                    value: pinFilter,
                    onChange: (value: string) => setPinFilter(value as CustomerPinFilter),
                  }] : []),
                ]}
                actions={
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" className="h-8" disabled={loading} onClick={() => void refreshAll()} aria-label="Refresh">
                      <Icons.RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                    </Button>
                    <Button variant="outline" size="sm" className="h-8" disabled={exporting || loading || total === 0} onClick={() => void handleExport()}>
                      {exporting ? <Icons.Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Icons.Download className="mr-1.5 h-4 w-4" />}
                      Export{total ? ` ${total.toLocaleString()}` : ""}
                    </Button>
                  </div>
                }
              />
              <div className={LIST_TABLE_SURFACE_CLASS}>
                {showEmpty ? (
                  <FilteredEmpty
                    title={activeFilters || range.from || range.to ? "No documents match these filters" : "Nothing sent to KRA yet"}
                    description={activeFilters || range.from || range.to ? "Try a wider date range or clear a filter." : "Posted invoices, credit notes and debit notes appear here as they are signed."}
                    onClear={activeFilters ? clearFilters : undefined}
                  />
                ) : (
                  <DataTable<IncotexMonitorRow>
                    dataScope="page"
                    data={rows}
                    columns={columns}
                    scrollMode="fill"
                    maxVisibleRows={PAGE_SIZE}
                    searchable={false}
                    className={cn("min-h-0 flex-1 border-0 transition-opacity", loading && rows.length > 0 && "opacity-60")}
                    onRowClick={(row) => router.push(`/docs/${row.typeKey}/${row.id}`)}
                    emptyMessage="Loading…"
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Click a row to open the document. Hover a CU number to copy it.
                </p>
                <TablePagination
                  className="shrink-0"
                  pageOffset={pageOffset}
                  pageSize={PAGE_SIZE}
                  itemCount={rows.length}
                  hasMore={hasMore}
                  loading={loading}
                  totalCount={total}
                  onPrevious={() => {
                    if (pageOffset <= 0 || loading) return;
                    void loadPage(Math.max(0, pageOffset - PAGE_SIZE));
                  }}
                  onNext={() => {
                    if (!hasMore || loading) return;
                    void loadPage(pageOffset + PAGE_SIZE);
                  }}
                  entityLabel="documents"
                />
              </div>
            </TabsContent>
          ) : null}

          {canPurchases ? (
            <TabsContent value="purchases" className="mt-0 data-[state=inactive]:hidden">
              {tab === "purchases" ? <KraPurchaseCuPanel dateFrom={range.from} dateTo={range.to} /> : null}
            </TabsContent>
          ) : null}
        </Tabs>
      </div>
    </PageShell>
  );
}
