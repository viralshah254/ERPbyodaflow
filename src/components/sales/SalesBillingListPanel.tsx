"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { DataTable, type DataTableSortState } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { LIST_TABLE_STATIC_CLASS } from "@/components/layout/page-shell";
import { CustomerLink } from "@/components/customers/CustomerLink";
import { DocumentNumber } from "@/components/docs/document-number";
import { currentMonthExportRangeYmd, formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { isBakeryTemplate } from "@/config/industry";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { useAuthStore } from "@/stores/auth-store";
import { useOperatingProfile } from "@/lib/fmcg/operating-profile";
import {
  fetchDocumentListPageApi,
  exportDocumentListApi,
  type DocumentListSource,
} from "@/lib/api/documents";
import { fetchSalesOrderListFiltersApi, type SalesOrderListFilterOptions } from "@/lib/api/sales-docs";
import { isApiConfigured } from "@/lib/api/client";
import type { DocListRow } from "@/lib/types/documents";
import { getSavedViews, saveView, deleteSavedView } from "@/lib/saved-views";
import type { SavedView } from "@/components/ui/saved-views-dropdown";
import type { FilterChip } from "@/components/ui/filter-chips";
import { toast } from "sonner";
import * as Icons from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { readListFilters, writeListFilters } from "@/lib/list-filters";
import { COMPLAINT_CREDIT_REASONS } from "@/lib/api/returns-policy";
import { fetchPartySitesApi } from "@/lib/api/party-sites";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { useHistorySystem } from "@/lib/org/history-system";
import { ListTotalsBar } from "@/components/ui/list-totals-bar";

const PAGE_SIZE = 25;

/**
 * Default: everything (live documents and Sage history, newest first; Sage documents dated after today
 * only appear in a search, a date range or "Sage history"). Not remembered between visits.
 */
const SOURCE_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "Live + Sage", value: "" },
  { label: "Live only", value: "live" },
  { label: "Sage history", value: "sage" },
];

/** The same choice for a company whose history came from Tally. */
const TALLY_SOURCE_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "Live + Tally", value: "" },
  { label: "Live only", value: "erp" },
  { label: "Tally history", value: "tally" },
];

const EMPTY_FILTER_OPTIONS: SalesOrderListFilterOptions = {
  routes: [],
  warehouses: [],
  salesReps: [],
};

/** Stable default — inline `= []` is a new array every render and retriggers loadPage. */
const EMPTY_DOCUMENT_IDS: string[] = [];

/** v5: ship-to visible; ICU + date + route warehouse + sales rep. */
const COLUMN_STORAGE_PREFIX = "erp.sales-billing-columns.v5.";
const DEFAULT_HIDDEN_COLUMNS: string[] = [];

function readHiddenColumns(scope: string): string[] {
  if (typeof window === "undefined") return [...DEFAULT_HIDDEN_COLUMNS];
  try {
    const raw = window.localStorage.getItem(`${COLUMN_STORAGE_PREFIX}${scope}`);
    if (raw == null) return [...DEFAULT_HIDDEN_COLUMNS];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [...DEFAULT_HIDDEN_COLUMNS];
  } catch {
    return [...DEFAULT_HIDDEN_COLUMNS];
  }
}

function BillingColumnMenu({
  columns,
  hidden,
  onToggle,
}: {
  columns: { id: string; label: string; locked: boolean }[];
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" type="button">
          <Icons.Columns3 className="mr-1.5 h-4 w-4" />
          Columns
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-2">
        <p className="px-2 pb-1 pt-1 text-xs font-medium text-muted-foreground">Show in the list</p>
        <ul className="space-y-0.5">
          {columns.map((column) => {
            const checked = column.locked || !hidden.has(column.id);
            return (
              <li key={column.id}>
                <button
                  type="button"
                  disabled={column.locked}
                  aria-pressed={checked}
                  onClick={() => onToggle(column.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
                    column.locked ? "text-muted-foreground" : "hover:bg-muted",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    disabled={column.locked}
                    tabIndex={-1}
                    className="pointer-events-none"
                    aria-hidden
                  />
                  {column.label}
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Bakery credit notes: returned notes (RT, customer complaints) vs credit notes converted from an invoice (CN). */
const CREDIT_KIND_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "All credit notes", value: "" },
  { label: "Returned notes (RT)", value: "returns" },
  { label: "From invoices (CN)", value: "credits" },
];

const RETURN_REASON_OPTIONS: Array<{ label: string; value: string }> = [
  { label: "All reasons", value: "" },
  ...COMPLAINT_CREDIT_REASONS.map((reason) => ({ label: reason.label, value: reason.code })),
];

function creditKindValue(value: string | undefined): "" | "returns" | "credits" {
  return value === "returns" || value === "credits" ? value : "";
}

const INVOICE_STATUS = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "Pending", value: "PENDING_APPROVAL" },
  { label: "Posted", value: "POSTED" },
];

const CREDIT_STATUS = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "Pending", value: "PENDING_APPROVAL" },
  { label: "Posted", value: "POSTED" },
];

const DELIVERY_STATUS = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "In transit", value: "IN_TRANSIT" },
  { label: "Delivered", value: "DELIVERED" },
  { label: "Invoiced", value: "CONVERTED" },
];

const DELIVERY_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  CONVERTED: "Invoiced",
};

const LABEL_BY_TYPE = {
  invoice: "invoice",
  "credit-note": "credit note",
  "delivery-note": "delivery note",
} as const;

function repOptionValue(rep: { id: string; name: string }) {
  return rep.id || `name:${rep.name}`;
}

/** The list page scrolls inside a panel, not the window. */
function scrollParent(node: HTMLElement | null): HTMLElement | null {
  let current = node?.parentElement ?? null;
  while (current) {
    const overflow = getComputedStyle(current).overflowY;
    if (overflow === "auto" || overflow === "scroll" || overflow === "overlay") return current;
    current = current.parentElement;
  }
  return null;
}

/** Sales documents that share this list: same columns, filters and server sort. */
export type SalesBillingDocType = "invoice" | "credit-note" | "delivery-note";

type SalesBillingListPanelProps = {
  type: SalesBillingDocType;
  savedViewsScope?: string;
  initialStatus?: string;
  /** Limit to these document ids (e.g. invoices for one vehicle load). */
  documentIds?: string[];
};

export function SalesBillingListPanel({
  type,
  savedViewsScope,
  initialStatus = "",
  documentIds = EMPTY_DOCUMENT_IDS,
}: SalesBillingListPanelProps) {
  const router = useRouter();
  const scope = savedViewsScope ?? `sales-${type}`;
  const label = LABEL_BY_TYPE[type];
  const isDelivery = type === "delivery-note";
  const templateId = useOrgContextStore((s) => s.templateId);
  const orgId = useAuthStore((s) => s.org?.orgId);
  const routeColumns = useOperatingProfile(orgId).routeCollectionsEnabled || isBakeryTemplate(templateId);
  const showIcu = isFmcgOrg(templateId) && !isDelivery;
  const statusOptions = type === "invoice" ? INVOICE_STATUS : isDelivery ? DELIVERY_STATUS : CREDIT_STATUS;
  /** Bakery credit notes split into returned notes (RT) and credit notes from invoices (CN). */
  const returnedNotes = type === "credit-note" && isBakeryTemplate(templateId);
  const filterStorageScope = `${scope}:${orgId ?? "anon"}`;
  /** Credit notes (and returned notes) can be narrowed to one customer branch. */
  const branchFilter = type === "credit-note";

  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState(initialStatus);
  const [routeFilter, setRouteFilter] = React.useState("");
  const [warehouseFilter, setWarehouseFilter] = React.useState("");
  const [salesRepId, setSalesRepId] = React.useState("");
  const [salesRepName, setSalesRepName] = React.useState("");
  const [createdFrom, setCreatedFrom] = React.useState("");
  const [createdTo, setCreatedTo] = React.useState("");
  const sourceOptions = useHistorySystem() === "Tally" ? TALLY_SOURCE_OPTIONS : SOURCE_OPTIONS;
  const [sourceFilter, setSourceFilter] = React.useState<"" | Exclude<DocumentListSource, "all">>("");
  const [creditKind, setCreditKind] = React.useState<"" | "returns" | "credits">("");
  const [returnReasonFilter, setReturnReasonFilter] = React.useState("");
  const [shipToSiteId, setShipToSiteId] = React.useState("");
  /** "Branch · Customer", for the picker and the filter chip. */
  const [shipToLabel, setShipToLabel] = React.useState("");
  const [filterOptions, setFilterOptions] = React.useState<SalesOrderListFilterOptions>(EMPTY_FILTER_OPTIONS);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [currentViewId, setCurrentViewId] = React.useState<string | null>(null);
  const [savedViews, setSavedViews] = React.useState<SavedView[]>(() => getSavedViews(scope));
  const [rows, setRows] = React.useState<DocListRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [appendError, setAppendError] = React.useState(false);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [hiddenColumnIds, setHiddenColumnIds] = React.useState<string[]>([...DEFAULT_HIDDEN_COLUMNS]);
  const [filtersReady, setFiltersReady] = React.useState(false);
  const [sort, setSort] = React.useState<DataTableSortState>(null);
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  const generation = React.useRef(0);
  const loadingMoreLock = React.useRef(false);

  React.useEffect(() => {
    const saved = readListFilters(filterStorageScope);
    setSearch(saved.q ?? "");
    setDebouncedSearch(saved.q ?? "");
    setStatusFilter(initialStatus.trim() || saved.status || "");
    setRouteFilter(saved.routeId ?? "");
    setWarehouseFilter(saved.warehouseId ?? "");
    setSalesRepId(saved.salesRepId ?? "");
    setSalesRepName(saved.salesRep ?? "");
    setCreatedFrom(saved.createdFrom ?? "");
    setCreatedTo(saved.createdTo ?? "");
    setCreditKind(creditKindValue(saved.creditKind));
    setReturnReasonFilter(saved.returnReason ?? "");
    setShipToSiteId(saved.shipToSiteId ?? "");
    setShipToLabel(saved.shipToSite ?? "");
    setFiltersReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once per org/scope; URL status uses the effect below
  }, [filterStorageScope]);

  React.useEffect(() => {
    if (initialStatus.trim()) setStatusFilter(initialStatus);
  }, [initialStatus]);

  React.useEffect(() => {
    if (!filtersReady) return;
    writeListFilters(filterStorageScope, {
      q: search,
      status: statusFilter,
      routeId: routeFilter,
      warehouseId: warehouseFilter,
      salesRepId,
      salesRep: salesRepName,
      createdFrom,
      createdTo,
      creditKind,
      returnReason: returnReasonFilter,
      shipToSiteId,
      shipToSite: shipToSiteId ? shipToLabel : "",
    });
  }, [
    filtersReady,
    creditKind,
    returnReasonFilter,
    shipToSiteId,
    shipToLabel,
    filterStorageScope,
    search,
    statusFilter,
    routeFilter,
    warehouseFilter,
    salesRepId,
    salesRepName,
    createdFrom,
    createdTo,
  ]);

  React.useEffect(() => {
    setHiddenColumnIds(readHiddenColumns(scope));
  }, [scope]);

  const toggleColumn = React.useCallback(
    (id: string) => {
      if (id === "number") return;
      setHiddenColumnIds((current) => {
        const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
        window.localStorage.setItem(`${COLUMN_STORAGE_PREFIX}${scope}`, JSON.stringify(next));
        return next;
      });
    },
    [scope],
  );

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const loadPage = React.useCallback(
    async (mode: "replace" | "append", cursor?: string) => {
      const gen = mode === "replace" ? ++generation.current : generation.current;
      if (mode === "replace") {
        setLoading(true);
        setLoadingMore(false);
        setAppendError(false);
        setRows([]);
        setSelectedIds([]);
      } else {
        setLoadingMore(true);
      }
      try {
        const page = await fetchDocumentListPageApi(type, {
          limit: documentIds.length ? Math.min(100, Math.max(documentIds.length, PAGE_SIZE)) : PAGE_SIZE,
          cursor: mode === "append" ? cursor : undefined,
          search: debouncedSearch.trim() || undefined,
          status: statusFilter || undefined,
          ids: documentIds.length ? documentIds : undefined,
          createdFrom: createdFrom || undefined,
          createdTo: createdTo || undefined,
          routeId: routeColumns ? routeFilter || undefined : undefined,
          warehouseId: routeColumns ? warehouseFilter || undefined : undefined,
          salesRepId: routeColumns ? salesRepId || undefined : undefined,
          salesRep: routeColumns ? salesRepName || undefined : undefined,
          sortBy: sort?.columnId,
          sortDir: sort?.dir,
          source: isDelivery ? undefined : sourceFilter || undefined,
          creditKind: returnedNotes ? creditKind || undefined : undefined,
          returnReason: returnedNotes ? returnReasonFilter || undefined : undefined,
          shipToSiteId: branchFilter ? shipToSiteId || undefined : undefined,
        });
        if (gen !== generation.current) return;
        setRows((current) => {
          if (mode !== "append") return page.items;
          const seen = new Set(current.map((row) => row.id));
          return [...current, ...page.items.filter((row) => !seen.has(row.id))];
        });
        setNextCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setAppendError(false);
      } catch (error) {
        if (gen !== generation.current) return;
        if (mode === "append") setAppendError(true);
        else toast.error(error instanceof Error ? error.message : `Failed to load ${label}s.`);
      } finally {
        if (gen !== generation.current) return;
        if (mode === "replace") setLoading(false);
        else setLoadingMore(false);
      }
    },
    [
      type,
      label,
      isDelivery,
      documentIds,
      debouncedSearch,
      statusFilter,
      createdFrom,
      createdTo,
      sourceFilter,
      routeColumns,
      routeFilter,
      warehouseFilter,
      salesRepId,
      salesRepName,
      sort,
      returnedNotes,
      creditKind,
      returnReasonFilter,
      branchFilter,
      shipToSiteId,
    ],
  );

  React.useEffect(() => {
    if (!filtersReady) return;
    void loadPage("replace");
  }, [loadPage, filtersReady]);

  const previousOrgId = React.useRef(orgId);
  React.useEffect(() => {
    if (previousOrgId.current === orgId) return;
    previousOrgId.current = orgId;
    setFiltersReady(false);
    setFilterOptions(EMPTY_FILTER_OPTIONS);
  }, [orgId]);

  React.useEffect(() => {
    if (!routeColumns) return;
    let active = true;
    void fetchSalesOrderListFiltersApi()
      .then((options) => {
        if (active) setFilterOptions(options);
      })
      .catch(() => {
        if (active) toast.error("Could not load route, warehouse, and sales rep filters.");
      });
    return () => {
      active = false;
    };
  }, [routeColumns, orgId]);

  const [totalsKey, setTotalsKey] = React.useState(0);
  const handleRefresh = React.useCallback(() => {
    setTotalsKey((key) => key + 1);
    void loadPage("replace");
  }, [loadPage]);

  const loadMore = React.useCallback(() => {
    if (loadingMoreLock.current || !hasMore || !nextCursor || loading || loadingMore || appendError) return;
    loadingMoreLock.current = true;
    void loadPage("append", nextCursor).finally(() => {
      loadingMoreLock.current = false;
    });
  }, [appendError, hasMore, loadPage, loading, loadingMore, nextCursor]);

  React.useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loading || loadingMore || appendError) return;
    const root = scrollParent(node);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root, rootMargin: "240px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [appendError, hasMore, loadMore, loading, loadingMore, rows.length]);

  const filterChips: FilterChip[] = React.useMemo(() => {
    const chips: FilterChip[] = [];
    if (statusFilter) {
      const opt = statusOptions.find((o) => o.value === statusFilter);
      chips.push({ id: "status", label: "Status", value: opt?.label ?? statusFilter });
    }
    if (sourceFilter) {
      chips.push({ id: "source", label: "Showing", value: sourceOptions.find((o) => o.value === sourceFilter)?.label ?? sourceFilter });
    }
    if (returnedNotes && creditKind) {
      chips.push({ id: "creditKind", label: "Type", value: CREDIT_KIND_OPTIONS.find((o) => o.value === creditKind)?.label ?? creditKind });
    }
    if (returnedNotes && returnReasonFilter) {
      chips.push({ id: "returnReason", label: "Reason", value: RETURN_REASON_OPTIONS.find((o) => o.value === returnReasonFilter)?.label ?? returnReasonFilter });
    }
    if (createdFrom) chips.push({ id: "createdFrom", label: "Created from", value: createdFrom });
    if (createdTo) chips.push({ id: "createdTo", label: "Created to", value: createdTo });
    if (branchFilter && shipToSiteId) {
      chips.push({ id: "branch", label: "Branch", value: shipToLabel || "Selected branch" });
    }
    if (routeFilter) {
      const route = filterOptions.routes.find((row) => row.id === routeFilter);
      chips.push({ id: "route", label: "Route", value: route?.name ?? routeFilter });
    }
    if (warehouseFilter) {
      const store = filterOptions.warehouses.find((row) => row.id === warehouseFilter);
      chips.push({ id: "warehouse", label: "Warehouse", value: store?.name ?? warehouseFilter });
    }
    if (salesRepId || salesRepName) {
      const rep = filterOptions.salesReps.find((row) => row.id === salesRepId && row.id);
      chips.push({ id: "salesRep", label: "Sales rep", value: rep?.name ?? (salesRepName || salesRepId) });
    }
    if (search.trim()) chips.push({ id: "q", label: "Search", value: search.trim() });
    if (documentIds.length) {
      chips.push({
        id: "ids",
        label: "This vehicle",
        value: `${documentIds.length} ${label}${documentIds.length === 1 ? "" : "s"}`,
      });
    }
    return chips;
  }, [
    statusFilter,
    statusOptions,
    sourceFilter,
    sourceOptions,
    createdFrom,
    createdTo,
    search,
    routeFilter,
    warehouseFilter,
    salesRepId,
    salesRepName,
    filterOptions,
    branchFilter,
    shipToSiteId,
    shipToLabel,
    documentIds.length,
    label,
    returnedNotes,
    creditKind,
    returnReasonFilter,
  ]);

  const columns = React.useMemo(
    () => [
      {
        id: "number",
        header: "Number",
        sticky: true,
        accessor: (r: DocListRow) => <DocumentNumber value={r.number ?? "—"} className="font-medium" />,
        sortValue: (r: DocListRow) => r.number || null,
      },
      ...(showIcu
        ? [
            {
              id: "cuInvoiceNumber",
              header: "ICU",
              accessor: (r: DocListRow) => {
                const value = r.cuInvoiceNumber || r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber;
                if (!value?.trim()) return <span className="text-muted-foreground">—</span>;
                return <span className="font-mono text-xs">{value}</span>;
              },
              sortValue: (r: DocListRow) =>
                r.cuInvoiceNumber || r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber || null,
            },
          ]
        : []),
      {
        id: "date",
        header: "Date",
        accessor: (r: DocListRow) => {
          const label = formatNairobiDate(r.date) || "—";
          return <span className="whitespace-nowrap text-muted-foreground">{label}</span>;
        },
        sortValue: (r: DocListRow) => r.date || r.createdAt || null,
        defaultSortDir: "desc" as const,
      },
      {
        id: "party",
        header: "Customer",
        accessor: (r: DocListRow) => <CustomerLink id={r.partyId} name={r.party} />,
        sortValue: (r: DocListRow) => r.party?.trim() || null,
      },
      {
        id: "shipTo",
        header: "Ship to",
        accessor: (r: DocListRow) =>
          r.shipTo?.trim() ? (
            <span className="block max-w-[16rem] truncate" title={r.shipTo}>
              {r.shipTo}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        sortValue: (r: DocListRow) => r.shipTo?.trim() || null,
      },
      ...(routeColumns
        ? [
            {
              id: "salesRep",
              header: "Sales rep",
              accessor: (r: DocListRow) =>
                r.salesRepName?.trim() ? (
                  <span className="block max-w-[12rem] truncate" title={r.salesRepName}>
                    {r.salesRepName}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
              sortValue: (r: DocListRow) => r.salesRepName?.trim() || null,
            },
            {
              id: "routeWarehouse",
              header: "Route warehouse",
              accessor: (r: DocListRow) => {
                const route = r.routeName?.trim() || "";
                const warehouse = r.sourceWarehouse?.trim() || r.warehouse?.trim() || "";
                const label =
                  route && warehouse && route !== warehouse
                    ? `${route} · ${warehouse}`
                    : route || warehouse;
                return label ? (
                  <span className="block max-w-[14rem] truncate" title={label}>
                    {label}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                );
              },
              sortValue: (r: DocListRow) => {
                const route = r.routeName?.trim() || "";
                const warehouse = r.sourceWarehouse?.trim() || r.warehouse?.trim() || "";
                return route && warehouse && route !== warehouse
                  ? `${route} · ${warehouse}`
                  : route || warehouse || null;
              },
            },
          ]
        : []),
      {
        id: "total",
        header: "Total",
        accessor: (r: DocListRow) =>
          r.total != null
            ? formatMoney(Number(r.total), r.currency ?? "KES", {
                decimals: Number(r.total) % 1 === 0 ? 0 : 2,
              })
            : "—",
        sortValue: (r: DocListRow) => (r.total != null ? Number(r.total) : null),
        defaultSortDir: "desc" as const,
      },
      ...(returnedNotes
        ? [
            {
              id: "returnReason",
              header: "Reason",
              accessor: (r: DocListRow) =>
                r.returnReasonLabel?.trim() ? (
                  <span className="whitespace-nowrap">{r.returnReasonLabel}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
              sortValue: (r: DocListRow) => r.returnReasonLabel?.trim() || null,
            },
            {
              id: "customerReturnNumber",
              header: "Return no.",
              accessor: (r: DocListRow) =>
                r.customerReturnNumber?.trim() ? (
                  <span className="font-mono text-xs">{r.customerReturnNumber}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
              sortValue: (r: DocListRow) => r.customerReturnNumber?.trim() || null,
            },
          ]
        : []),
      ...(isDelivery
        ? [
            {
              id: "status",
              header: "Status",
              accessor: (r: DocListRow) => (
                <StatusBadge status={r.status} label={DELIVERY_STATUS_LABELS[r.status] ?? r.status} />
              ),
              sortValue: (r: DocListRow) => r.status || null,
            },
          ]
        : []),
    ],
    [routeColumns, showIcu, isDelivery, returnedNotes],
  );

  const hiddenColumns = React.useMemo(() => new Set(hiddenColumnIds), [hiddenColumnIds]);
  const visibleColumns = React.useMemo(
    () => columns.filter((column) => column.id === "number" || !hiddenColumns.has(column.id)),
    [columns, hiddenColumns],
  );
  const columnChoices = React.useMemo(
    () =>
      columns
        .filter((column) => column.header)
        .map((column) => ({
          id: column.id,
          label: column.header,
          locked: column.id === "number",
        })),
    [columns],
  );

  const handleClearFilters = () => {
    setStatusFilter("");
    setRouteFilter("");
    setWarehouseFilter("");
    setSalesRepId("");
    setSalesRepName("");
    setCreatedFrom("");
    setCreatedTo("");
    setSourceFilter("");
    setCreditKind("");
    setReturnReasonFilter("");
    setShipToSiteId("");
    setShipToLabel("");
    setSearch("");
  };

  const handleRemoveFilterChip = (id: string) => {
    if (id === "status") setStatusFilter("");
    if (id === "source") setSourceFilter("");
    if (id === "creditKind") setCreditKind("");
    if (id === "returnReason") setReturnReasonFilter("");
    if (id === "branch") {
      setShipToSiteId("");
      setShipToLabel("");
    }
    if (id === "route") setRouteFilter("");
    if (id === "warehouse") setWarehouseFilter("");
    if (id === "salesRep") {
      setSalesRepId("");
      setSalesRepName("");
    }
    if (id === "createdFrom") setCreatedFrom("");
    if (id === "createdTo") setCreatedTo("");
    if (id === "q") setSearch("");
    if (id === "ids") router.replace(`/docs/${type}`);
  };

  const selectSalesRep = (value: string) => {
    if (!value) {
      setSalesRepId("");
      setSalesRepName("");
      return;
    }
    const rep = filterOptions.salesReps.find((row) => repOptionValue(row) === value);
    setSalesRepId(rep?.id ?? "");
    setSalesRepName(rep?.name ?? "");
  };

  const salesRepValue = salesRepId || (salesRepName ? `name:${salesRepName}` : "");

  const handleSaveView = () => {
    const v = saveView(scope, {
      name: `View ${savedViews.length + 1}`,
      filters: {
        q: search,
        status: statusFilter,
        routeId: routeFilter,
        warehouseId: warehouseFilter,
        salesRepId,
        salesRep: salesRepName,
        createdFrom,
        createdTo,
        creditKind,
        returnReason: returnReasonFilter,
        shipToSiteId,
        shipToSite: shipToSiteId ? shipToLabel : "",
      },
    });
    setSavedViews(getSavedViews(scope));
    setCurrentViewId(v.id);
  };

  const handleSelectView = (id: string) => {
    const v = savedViews.find((x) => x.id === id);
    if (v?.filters) {
      setSearch((v.filters.q as string) ?? "");
      setStatusFilter((v.filters.status as string) ?? "");
      setRouteFilter((v.filters.routeId as string) ?? "");
      setWarehouseFilter((v.filters.warehouseId as string) ?? "");
      setSalesRepId((v.filters.salesRepId as string) ?? "");
      setSalesRepName((v.filters.salesRep as string) ?? "");
      setCreatedFrom((v.filters.createdFrom as string) ?? "");
      setCreatedTo((v.filters.createdTo as string) ?? "");
      setCreditKind(creditKindValue(v.filters.creditKind as string | undefined));
      setReturnReasonFilter((v.filters.returnReason as string) ?? "");
      setShipToSiteId((v.filters.shipToSiteId as string) ?? "");
      setShipToLabel((v.filters.shipToSite as string) ?? "");
    }
    setCurrentViewId(id);
  };

  const handleDeleteView = (id: string) => {
    deleteSavedView(scope, id);
    setSavedViews(getSavedViews(scope));
    if (currentViewId === id) setCurrentViewId(null);
  };

  return (
    <div className="flex flex-col gap-3">
      <DataTableToolbar
        className="shrink-0 rounded-xl border bg-card/80 shadow-sm backdrop-blur-sm"
        searchPlaceholder={isDelivery ? "Search by number or customer" : "Search by number, party..."}
        searchValue={search}
        onSearchChange={setSearch}
        searchInputProps={{
          spellCheck: false,
          autoComplete: "off",
          className: "font-mono text-sm tracking-tight",
        }}
        filters={[
          {
            id: "status",
            label: "Status",
            options: statusOptions,
            value: statusFilter,
            onChange: setStatusFilter,
          },
          // Delivery notes have no imported history to choose between.
          ...(returnedNotes
            ? [
                {
                  id: "creditKind",
                  label: "Type",
                  options: CREDIT_KIND_OPTIONS,
                  value: creditKind,
                  onChange: (value: string) => setCreditKind(creditKindValue(value)),
                },
                {
                  id: "returnReason",
                  label: "Reason",
                  options: RETURN_REASON_OPTIONS,
                  value: returnReasonFilter,
                  onChange: setReturnReasonFilter,
                },
              ]
            : []),
          ...(isDelivery
            ? []
            : [
                {
                  id: "source",
                  label: "Showing",
                  options: sourceOptions,
                  value: sourceFilter,
                  onChange: (value: string) =>
                    setSourceFilter(sourceOptions.some((o) => o.value === value) ? (value as typeof sourceFilter) : ""),
                },
              ]),
          ...(routeColumns
            ? [
                {
                  id: "route",
                  label: "Route",
                  options: [
                    { label: "All routes", value: "" },
                    ...filterOptions.routes.map((route) => ({ label: route.name, value: route.id })),
                  ],
                  value: routeFilter,
                  onChange: setRouteFilter,
                },
                {
                  id: "warehouse",
                  label: "Warehouse",
                  options: [
                    { label: "All warehouses", value: "" },
                    ...filterOptions.warehouses.map((store) => ({ label: store.name, value: store.id })),
                  ],
                  value: warehouseFilter,
                  onChange: setWarehouseFilter,
                },
                {
                  id: "salesRep",
                  label: "Sales rep",
                  options: [
                    { label: "All sales reps", value: "" },
                    ...filterOptions.salesReps.map((rep) => ({ label: rep.name, value: repOptionValue(rep) })),
                  ],
                  value: salesRepValue,
                  onChange: selectSalesRep,
                  triggerClassName: "max-w-[12rem]",
                },
              ]
            : []),
        ]}
        activeFiltersCount={filterChips.length}
        onClearFilters={handleClearFilters}
        filterChips={filterChips}
        onRemoveFilterChip={handleRemoveFilterChip}
        savedViews={savedViews}
        currentViewId={currentViewId}
        onSelectView={handleSelectView}
        onSaveCurrentView={handleSaveView}
        onDeleteView={handleDeleteView}
        actions={
          <>
            {branchFilter ? (
              <div className="w-[15rem]">
                <AsyncSearchableSelect
                  value={shipToSiteId}
                  selectedOption={shipToSiteId ? { id: shipToSiteId, label: shipToLabel || "Selected branch" } : null}
                  onValueChange={(value) => {
                    setShipToSiteId(value);
                    if (!value) setShipToLabel("");
                  }}
                  onOptionSelect={(option) => setShipToLabel(option ? branchOptionLabel(option) : "")}
                  loadOptions={loadBranchOptions}
                  allowClear
                  placeholder="All branches"
                  searchPlaceholder="Search branch or customer"
                  emptyMessage="No branch matches."
                  triggerClassName="h-8 min-h-8 py-1 text-sm"
                  minDropdownWidth={320}
                />
              </div>
            ) : null}
            <DateRangeFilter label="Created" from={createdFrom} to={createdTo} onChange={(range) => { setCreatedFrom(range.from); setCreatedTo(range.to); }} />
            <BillingColumnMenu columns={columnChoices} hidden={hiddenColumns} onToggle={toggleColumn} />
            <Button variant="outline" size="sm" className="h-8" onClick={handleRefresh} disabled={loading}>
              <Icons.RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </>
        }
        onExport={() => {
          if (!isApiConfigured()) {
            toast.error("API is not configured.");
            return;
          }
          let from = createdFrom.trim();
          let to = createdTo.trim();
          if (!documentIds.length && (!from || !to)) {
            const range = currentMonthExportRangeYmd();
            from = range.from;
            to = range.to;
            setCreatedFrom(from);
            setCreatedTo(to);
            toast.message(`Exporting ${from} to ${to}.`);
          }
          const reasonSlug = returnedNotes && returnReasonFilter ? `-${returnReasonFilter.toLowerCase()}` : "";
          const exportName =
            returnedNotes && creditKind === "returns"
              ? `returned-notes${reasonSlug}`
              : `${type}s${reasonSlug}`;
          exportDocumentListApi(
            type,
            `${exportName}-${new Date().toISOString().slice(0, 10)}.csv`,
            (msg) => toast.error(msg),
            {
              search: debouncedSearch.trim() || undefined,
              status: statusFilter || undefined,
              createdFrom: from || undefined,
              createdTo: to || undefined,
              routeId: routeColumns ? routeFilter || undefined : undefined,
              warehouseId: routeColumns ? warehouseFilter || undefined : undefined,
              salesRepId: routeColumns ? salesRepId || undefined : undefined,
              salesRep: routeColumns ? salesRepName || undefined : undefined,
              ids: documentIds.length ? documentIds : undefined,
              source: sourceFilter || undefined,
              creditKind: returnedNotes ? creditKind || undefined : undefined,
              returnReason: returnedNotes ? returnReasonFilter || undefined : undefined,
              shipToSiteId: branchFilter ? shipToSiteId || undefined : undefined,
              sortBy: sort?.columnId,
              sortDir: sort?.dir,
            },
          );
        }}
      />
      <ListTotalsBar
        path={`/api/documents/${type}`}
        enabled={filtersReady}
        refreshKey={totalsKey}
        params={{
          totalsBy: "created",
          search: debouncedSearch,
          status: statusFilter,
          ids: documentIds.join(","),
          createdFrom,
          createdTo,
          routeId: routeColumns ? routeFilter : "",
          warehouseId: routeColumns ? warehouseFilter : "",
          salesRepId: routeColumns ? salesRepId : "",
          salesRep: routeColumns ? salesRepName : "",
          source: isDelivery ? "" : sourceFilter,
          creditKind: returnedNotes ? creditKind : "",
          returnReason: returnedNotes ? returnReasonFilter : "",
          shipToSiteId: branchFilter ? shipToSiteId : "",
        }}
        onPickMonth={(range) => { setCreatedFrom(range.from); setCreatedTo(range.to); }}
      />
      <div className={LIST_TABLE_STATIC_CLASS}>
        {loading && rows.length === 0 ? (
          <SkeletonDataTable
            rows={8}
            columnWidths={[
              "w-24",
              "w-28",
              "w-36",
              "w-36",
              ...(routeColumns ? ["w-28", "w-32"] : []),
              "w-24",
              ...(returnedNotes ? ["w-20", "w-24"] : []),
              ...(isDelivery ? ["w-20"] : []),
            ]}
          />
        ) : (
          <DataTable<DocListRow>
            data={rows}
            columns={visibleColumns}
            sort={sort}
            onSortChange={setSort}
            disableClientSort
            onRowClick={(row) => router.push(`/docs/${type}/${row.id}`)}
            emptyMessage={`No ${label}s found.`}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            scrollMode="natural"
            size="compact"
            className="border-0 shadow-none"
            searchable={false}
          />
        )}
        <div ref={sentinelRef} className="flex min-h-8 items-center justify-center" aria-live="polite">
          {loadingMore ? (
            <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Loading more {label}s
            </span>
          ) : appendError ? (
            <button
              type="button"
              className="text-xs text-muted-foreground underline underline-offset-2"
              onClick={() => setAppendError(false)}
            >
              Could not load more. Try again.
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Branches across customers, matched on branch name, code or town; each shows its customer. */
async function loadBranchOptions(query: string, page?: { cursor: string | null }) {
  const result = await fetchPartySitesApi({
    search: query.trim() || undefined,
    limit: 40,
    cursor: page?.cursor ?? undefined,
    withDetails: true,
  });
  return {
    options: result.items.map(
      (site): AsyncSearchableSelectOption => ({
        id: site.id,
        label: site.name,
        description: [site.partyName, site.status === "INACTIVE" ? "Inactive" : ""].filter(Boolean).join(" · ") || undefined,
      }),
    ),
    nextCursor: result.nextCursor,
  };
}

function branchOptionLabel(option: AsyncSearchableSelectOption): string {
  const customer = option.description?.replace(/ · Inactive$/, "");
  return customer ? `${option.label} · ${customer}` : option.label;
}
