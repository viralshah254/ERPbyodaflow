"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DataTable, type DataTableSortState } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { fetchSalesDocumentsPageApi, fetchSalesOrderListFiltersApi, type SalesOrderListFilterOptions } from "@/lib/api/sales-docs";
import type { SalesDocRow } from "@/lib/types/sales";
import { exportDocumentListApi } from "@/lib/api/documents";
import { isApiConfigured } from "@/lib/api/client";
import { getSavedViews, saveView, deleteSavedView } from "@/lib/saved-views";
import type { SavedView } from "@/components/ui/saved-views-dropdown";
import type { FilterChip } from "@/components/ui/filter-chips";
import { toast } from "sonner";
import { documentActionApi } from "@/lib/api/documents";
import { DualCurrencyAmount } from "@/components/ui/dual-currency-amount";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { LIST_TABLE_STATIC_CLASS } from "@/components/layout/page-shell";
import { cn } from "@/lib/utils";
import { currentMonthExportRangeYmd, formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { isOdaflowSalesOrder } from "@/lib/odaflow/sales-order-source";
import { modernTradeArrival } from "@/lib/odaflow/queue-display";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { isBakeryTemplate } from "@/config/industry";
import { CustomerLink } from "@/components/customers/CustomerLink";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { useAuthStore } from "@/stores/auth-store";
import { useOperatingProfile } from "@/lib/fmcg/operating-profile";
import { readListFilters, writeListFilters } from "@/lib/list-filters";
import * as Icons from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { ListTotalsBar } from "@/components/ui/list-totals-bar";

const PAGE_SIZE = 25;

const EMPTY_FILTER_OPTIONS: SalesOrderListFilterOptions = {
  routes: [],
  warehouses: [],
  salesReps: [],
};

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

const STATUS_OPTIONS = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "Pending", value: "PENDING_APPROVAL" },
  { label: "Approved", value: "APPROVED" },
  { label: "Partially fulfilled", value: "PARTIALLY_FULFILLED" },
  { label: "Fulfilled", value: "FULFILLED" },
];

const CHANNEL_OPTIONS = [
  { label: "All channels", value: "" },
  { label: "WhatsApp", value: "whatsapp" },
];

const FMCG_CHANNEL_OPTIONS = [
  ...CHANNEL_OPTIONS,
  { label: "Modern trade (email)", value: "email_lpo" },
  { label: "Direct order", value: "direct" },
  { label: "Distributor", value: "distributor" },
  { label: "Van sales", value: "van_sales" },
];

const SFA_CHANNEL_VALUES = new Set(["email_lpo", "direct", "distributor", "van_sales"]);

function salesOrderTypeLabel(row: SalesDocRow): string | null {
  if (row.odaflowChannel === "direct") return "Direct order";
  if (row.odaflowChannel === "distributor") return "Distributor";
  if (row.odaflowChannel === "van_sales") return "Van sales";
  const arrival = modernTradeArrival({
    channel: row.odaflowChannel,
    orderTitle: row.odaflowOrderTitle,
    purchaseOrderNumber: row.number,
  });
  if (arrival === "email_lpo") return "Modern trade (email)";
  return null;
}

function isOdaflowStyleSalesOrder(r: SalesDocRow): boolean {
  return isOdaflowSalesOrder(r);
}

/** v4: ship-to visible after Customer (as on invoices); type off by default. */
const COLUMN_STORAGE_PREFIX = "erp.sales-order-columns.v4.";
const DEFAULT_HIDDEN_COLUMNS = ["type"];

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

function SalesOrderColumnMenu({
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

type SalesOrdersListPanelProps = {
  /** Saved views scope — use a distinct key when embedding under Documents vs Sales. */
  savedViewsScope?: string;
  /** Opens the list already filtered, for example from the document center. */
  initialStatus?: string;
};

export function SalesOrdersListPanel({
  savedViewsScope = "sales-orders",
  initialStatus = "",
}: SalesOrdersListPanelProps) {
  const router = useRouter();
  const baseCurrency = useBaseCurrency();
  const templateId = useOrgContextStore((s) => s.templateId);
  const industryCategory = useOrgContextStore((s) => s.industryCategory);
  const orgId = useAuthStore((s) => s.org?.orgId);
  const routeColumns = useOperatingProfile(orgId).routeCollectionsEnabled || isBakeryTemplate(templateId);
  const fmcg = industryCategory === "FMCG" || (industryCategory !== "SEAFOOD" && isFmcgOrg(templateId));
  const dense = fmcg;
  const filterStorageScope = `${savedViewsScope}:${orgId ?? "anon"}`;
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState(initialStatus);
  const [channelFilter, setChannelFilter] = React.useState("");
  const [routeFilter, setRouteFilter] = React.useState("");
  const [warehouseFilter, setWarehouseFilter] = React.useState("");
  const [salesRepId, setSalesRepId] = React.useState("");
  const [salesRepName, setSalesRepName] = React.useState("");
  const [createdFrom, setCreatedFrom] = React.useState("");
  const [createdTo, setCreatedTo] = React.useState("");
  const [filterOptions, setFilterOptions] = React.useState<SalesOrderListFilterOptions>(EMPTY_FILTER_OPTIONS);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [currentViewId, setCurrentViewId] = React.useState<string | null>(null);
  const [savedViews, setSavedViews] = React.useState<SavedView[]>(() => getSavedViews(savedViewsScope));
  const [rows, setRows] = React.useState<SalesDocRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [appendError, setAppendError] = React.useState(false);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [actionLoadingId, setActionLoadingId] = React.useState<string | null>(null);
  const [hiddenColumnIds, setHiddenColumnIds] = React.useState<string[]>([]);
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
    setChannelFilter(saved.channel ?? "");
    setRouteFilter(saved.routeId ?? "");
    setWarehouseFilter(saved.warehouseId ?? "");
    setSalesRepId(saved.salesRepId ?? "");
    setSalesRepName(saved.salesRep ?? "");
    setCreatedFrom(saved.createdFrom ?? "");
    setCreatedTo(saved.createdTo ?? "");
    setFiltersReady(true);
    // initialStatus only seeds the first hydrate for this org/scope; URL changes use the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: do not re-wipe filters when URL status is cleared
  }, [filterStorageScope]);

  React.useEffect(() => {
    if (initialStatus.trim()) setStatusFilter(initialStatus);
  }, [initialStatus]);

  React.useEffect(() => {
    if (!filtersReady) return;
    writeListFilters(filterStorageScope, {
      q: search,
      status: statusFilter,
      channel: channelFilter,
      routeId: routeFilter,
      warehouseId: warehouseFilter,
      salesRepId,
      salesRep: salesRepName,
      createdFrom,
      createdTo,
    });
  }, [
    filtersReady,
    filterStorageScope,
    search,
    statusFilter,
    channelFilter,
    routeFilter,
    warehouseFilter,
    salesRepId,
    salesRepName,
    createdFrom,
    createdTo,
  ]);

  React.useEffect(() => {
    setHiddenColumnIds(readHiddenColumns(savedViewsScope));
  }, [savedViewsScope]);

  const toggleColumn = React.useCallback((id: string) => {
    if (id === "number" || id === "actions") return;
    setHiddenColumnIds((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      window.localStorage.setItem(`${COLUMN_STORAGE_PREFIX}${savedViewsScope}`, JSON.stringify(next));
      return next;
    });
  }, [savedViewsScope]);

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
        const page = await fetchSalesDocumentsPageApi("sales-order", {
          limit: PAGE_SIZE,
          cursor: mode === "append" ? cursor : undefined,
          search: debouncedSearch.trim() || undefined,
          status: statusFilter || undefined,
          orderChannels: channelFilter === "whatsapp" ? "WHATSAPP,COOLCATCH_WA" : undefined,
          sfaIntake:
            fmcg && SFA_CHANNEL_VALUES.has(channelFilter)
              ? (channelFilter as "email_lpo" | "direct" | "distributor" | "van_sales")
              : undefined,
          routeId: routeColumns ? routeFilter || undefined : undefined,
          warehouseId: routeColumns ? warehouseFilter || undefined : undefined,
          salesRepId: routeColumns ? salesRepId || undefined : undefined,
          salesRep: routeColumns ? salesRepName || undefined : undefined,
          createdFrom: createdFrom || undefined,
          createdTo: createdTo || undefined,
          sortBy: sort?.columnId,
          sortDir: sort?.dir,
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
        else toast.error(error instanceof Error ? error.message : "Failed to load sales orders.");
      } finally {
        if (gen !== generation.current) return;
        if (mode === "replace") setLoading(false);
        else setLoadingMore(false);
      }
    },
    [
      debouncedSearch,
      statusFilter,
      channelFilter,
      fmcg,
      routeColumns,
      routeFilter,
      warehouseFilter,
      salesRepId,
      salesRepName,
      createdFrom,
      createdTo,
      sort,
    ]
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
      const opt = STATUS_OPTIONS.find((o) => o.value === statusFilter);
      chips.push({ id: "status", label: "Status", value: opt?.label ?? statusFilter });
    }
    if (channelFilter) {
      const opt = (fmcg ? FMCG_CHANNEL_OPTIONS : CHANNEL_OPTIONS).find((o) => o.value === channelFilter);
      chips.push({ id: "channel", label: "Channel", value: opt?.label ?? channelFilter });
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
    if (createdFrom) chips.push({ id: "createdFrom", label: "Created from", value: createdFrom });
    if (createdTo) chips.push({ id: "createdTo", label: "Created to", value: createdTo });
    if (search.trim()) chips.push({ id: "q", label: "Search", value: search.trim() });
    return chips;
  }, [
    statusFilter,
    channelFilter,
    fmcg,
    search,
    routeFilter,
    warehouseFilter,
    salesRepId,
    salesRepName,
    createdFrom,
    createdTo,
    filterOptions,
  ]);

  const columns = React.useMemo(
    () => [
      {
        id: "number",
        header: "Number",
        accessor: (r: SalesDocRow) => (
          <span className="font-medium whitespace-nowrap">{r.number}</span>
        ),
        sortValue: (r: SalesDocRow) => r.number || null,
        sticky: true,
      },
      {
        id: "date",
        header: "Date",
        accessor: (r: SalesDocRow) => (
          <span className="text-muted-foreground whitespace-nowrap">
            {formatNairobiDate(r.date) || "—"}
          </span>
        ),
        sortValue: (r: SalesDocRow) => r.date || r.createdAt || null,
        defaultSortDir: "desc" as const,
      },
      {
        id: "party",
        header: "Customer",
        accessor: (r: SalesDocRow) => (
          <CustomerLink
            id={r.partyId}
            name={r.party}
            className="block max-w-[16rem] truncate"
          />
        ),
        sortValue: (r: SalesDocRow) => r.party?.trim() || null,
      },
      {
        id: "shipTo",
        header: "Ship to",
        accessor: (r: SalesDocRow) =>
          r.shipTo?.trim() ? (
            <span className="block max-w-[16rem] truncate" title={r.shipTo}>
              {r.shipTo}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        sortValue: (r: SalesDocRow) => r.shipTo?.trim() || null,
      },
      ...(routeColumns
        ? [
            {
              id: "salesRep",
              header: "Sales rep",
              accessor: (r: SalesDocRow) =>
                r.salesRepName?.trim() ? (
                  <span className="block max-w-[12rem] truncate" title={r.salesRepName}>
                    {r.salesRepName}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
              sortValue: (r: SalesDocRow) => r.salesRepName?.trim() || null,
            },
            {
              id: "routeWarehouse",
              header: "Route warehouse",
              accessor: (r: SalesDocRow) => {
                const route = r.routeName?.trim() || "";
                const warehouse = r.sourceWarehouse?.trim() || "";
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
              sortValue: (r: SalesDocRow) => {
                const route = r.routeName?.trim() || "";
                const warehouse = r.sourceWarehouse?.trim() || "";
                return route && warehouse && route !== warehouse
                  ? `${route} · ${warehouse}`
                  : route || warehouse || null;
              },
            },
          ]
        : []),
      ...(fmcg
        ? [
            {
              id: "type",
              header: "Type",
              accessor: (r: SalesDocRow) => {
                const type = salesOrderTypeLabel(r);
                const placedBy = routeColumns ? "" : r.odaflowSalesRepName?.trim();
                if (!type && !placedBy) return <span className="text-muted-foreground">—</span>;
                const detail = [type, placedBy ? `Placed by ${placedBy}` : null]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <p className="max-w-[14rem] truncate" title={detail}>
                    {detail}
                  </p>
                );
              },
              sortValue: (r: SalesDocRow) => salesOrderTypeLabel(r) || r.odaflowSalesRepName?.trim() || null,
            },
          ]
        : []),
      {
        id: "total",
        header: "Total",
        accessor: (r: SalesDocRow) =>
          r.total != null ? (
            <DualCurrencyAmount
              amount={r.total}
              currency={r.currency ?? baseCurrency}
              exchangeRate={r.exchangeRate}
              baseCurrency={baseCurrency}
              align="right"
              size="sm"
              className={dense ? "text-xs font-medium" : undefined}
            />
          ) : (
            "—"
          ),
        sortValue: (r: SalesDocRow) => (r.total != null ? Number(r.total) : null),
        defaultSortDir: "desc" as const,
      },
      {
        id: "actions",
        header: "",
        sortable: false as const,
        accessor: (r: SalesDocRow) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
              <Button variant="ghost" size="sm" className={dense ? "h-6 w-6 p-0" : "h-7 w-7 p-0"}>
                <Icons.MoreHorizontal className={dense ? "h-3.5 w-3.5" : "h-4 w-4"} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuItem asChild>
                <Link href={`/docs/sales-order/${r.id}`}>
                  <Icons.Eye className="mr-2 h-4 w-4" />
                  View
                </Link>
              </DropdownMenuItem>
              {isOdaflowStyleSalesOrder(r) && r.odaflowSourcePdfUrl ? (
                <DropdownMenuItem asChild>
                  <a href={r.odaflowSourcePdfUrl} target="_blank" rel="noopener noreferrer">
                    <Icons.FileText className="mr-2 h-4 w-4" />
                    Original SFA PDF
                  </a>
                </DropdownMenuItem>
              ) : null}
              {r.status === "PENDING_APPROVAL" && (
                <DropdownMenuItem
                  disabled={actionLoadingId === r.id}
                  onClick={async () => {
                    setActionLoadingId(r.id);
                    try {
                      await documentActionApi("sales-order", r.id, "approve");
                      setRows((current) =>
                        current.map((row) => (row.id === r.id ? { ...row, status: "APPROVED" } : row))
                      );
                      toast.success(`${r.number} approved.`);
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setActionLoadingId(null);
                    }
                  }}
                >
                  <Icons.Check className="mr-2 h-4 w-4 text-emerald-500" />
                  Approve
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [actionLoadingId, baseCurrency, dense, fmcg, routeColumns]
  );

  const hiddenColumns = React.useMemo(() => new Set(hiddenColumnIds), [hiddenColumnIds]);
  const visibleColumns = React.useMemo(
    () => columns.filter((column) => column.id === "number" || column.id === "actions" || !hiddenColumns.has(column.id)),
    [columns, hiddenColumns],
  );
  const columnChoices = React.useMemo(
    () => columns
      .filter((column) => column.id !== "actions" && column.header)
      .map((column) => ({
        id: column.id,
        label: column.header,
        locked: column.id === "number",
      })),
    [columns],
  );

  const handleClearFilters = () => {
    setStatusFilter("");
    setChannelFilter("");
    setRouteFilter("");
    setWarehouseFilter("");
    setSalesRepId("");
    setSalesRepName("");
    setCreatedFrom("");
    setCreatedTo("");
    setSearch("");
  };

  const handleRemoveFilterChip = (id: string) => {
    if (id === "status") setStatusFilter("");
    if (id === "channel") setChannelFilter("");
    if (id === "route") setRouteFilter("");
    if (id === "warehouse") setWarehouseFilter("");
    if (id === "salesRep") {
      setSalesRepId("");
      setSalesRepName("");
    }
    if (id === "createdFrom") setCreatedFrom("");
    if (id === "createdTo") setCreatedTo("");
    if (id === "q") setSearch("");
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
    const v = saveView(savedViewsScope, {
      name: `View ${savedViews.length + 1}`,
      filters: {
        q: search,
        status: statusFilter,
        channel: channelFilter,
        routeId: routeFilter,
        warehouseId: warehouseFilter,
        salesRepId,
        salesRep: salesRepName,
        createdFrom,
        createdTo,
      },
    });
    setSavedViews(getSavedViews(savedViewsScope));
    setCurrentViewId(v.id);
  };

  const handleSelectView = (id: string) => {
    const v = savedViews.find((x) => x.id === id);
    if (v?.filters) {
      setSearch((v.filters.q as string) ?? "");
      setStatusFilter((v.filters.status as string) ?? "");
      const savedChannel = (v.filters.channel as string) || (v.filters.type as string) || "";
      setChannelFilter(savedChannel === "field" ? "" : savedChannel);
      setRouteFilter((v.filters.routeId as string) ?? "");
      setWarehouseFilter((v.filters.warehouseId as string) ?? "");
      setSalesRepId((v.filters.salesRepId as string) ?? "");
      setSalesRepName((v.filters.salesRep as string) ?? "");
      setCreatedFrom((v.filters.createdFrom as string) ?? "");
      setCreatedTo((v.filters.createdTo as string) ?? "");
    }
    setCurrentViewId(id);
  };

  const handleDeleteView = (id: string) => {
    deleteSavedView(savedViewsScope, id);
    setSavedViews(getSavedViews(savedViewsScope));
    if (currentViewId === id) setCurrentViewId(null);
  };

  return (
    <div className={dense ? "flex flex-col gap-2" : "flex flex-col gap-4"}>
      <DataTableToolbar
        className={dense ? "shrink-0 p-2" : "shrink-0"}
        searchPlaceholder="Search by purchase order, number, or customer"
        searchValue={search}
        onSearchChange={setSearch}
        filters={[
          {
            id: "status",
            label: "Status",
            options: STATUS_OPTIONS,
            value: statusFilter,
            onChange: (v) => setStatusFilter(v),
          },
          {
            id: "channel",
            label: "Channel",
            options: fmcg ? FMCG_CHANNEL_OPTIONS : CHANNEL_OPTIONS,
            value: channelFilter,
            onChange: (v) => setChannelFilter(v),
            triggerClassName: "max-w-[13rem]",
          },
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
                  onChange: (value: string) => setRouteFilter(value),
                },
                {
                  id: "warehouse",
                  label: "Warehouse",
                  options: [
                    { label: "All warehouses", value: "" },
                    ...filterOptions.warehouses.map((store) => ({ label: store.name, value: store.id })),
                  ],
                  value: warehouseFilter,
                  onChange: (value: string) => setWarehouseFilter(value),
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
            <DateRangeFilter label="Created" from={createdFrom} to={createdTo} onChange={(range) => { setCreatedFrom(range.from); setCreatedTo(range.to); }} />
            <SalesOrderColumnMenu columns={columnChoices} hidden={hiddenColumns} onToggle={toggleColumn} />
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
          if (!from || !to) {
            const range = currentMonthExportRangeYmd();
            from = range.from;
            to = range.to;
            setCreatedFrom(from);
            setCreatedTo(to);
            toast.message(`Exporting ${from} to ${to}.`);
          }
          const fileName = `sales-orders-${new Date().toISOString().slice(0, 10)}.csv`;
          exportDocumentListApi("sales-order", fileName, (msg) => toast.error(msg), {
            search: debouncedSearch.trim() || undefined,
            status: statusFilter || undefined,
            createdFrom: from || undefined,
            createdTo: to || undefined,
            routeId: routeColumns ? routeFilter || undefined : undefined,
            warehouseId: routeColumns ? warehouseFilter || undefined : undefined,
            salesRepId: routeColumns ? salesRepId || undefined : undefined,
            salesRep: routeColumns ? salesRepName || undefined : undefined,
            orderChannels: channelFilter === "whatsapp" ? "WHATSAPP,COOLCATCH_WA" : undefined,
            sfaIntake:
              fmcg && SFA_CHANNEL_VALUES.has(channelFilter)
                ? channelFilter
                : undefined,
            sortBy: sort?.columnId,
            sortDir: sort?.dir,
          });
        }}
      />
      <ListTotalsBar
        path="/api/sales/orders"
        enabled={filtersReady}
        refreshKey={totalsKey}
        params={{
          search: debouncedSearch,
          status: statusFilter,
          orderChannels: channelFilter === "whatsapp" ? "WHATSAPP,COOLCATCH_WA" : "",
          sfaIntake: fmcg && SFA_CHANNEL_VALUES.has(channelFilter) ? channelFilter : "",
          createdFrom,
          createdTo,
          routeId: routeColumns ? routeFilter : "",
          warehouseId: routeColumns ? warehouseFilter : "",
          salesRepId: routeColumns ? salesRepId : "",
          salesRep: routeColumns ? salesRepName : "",
        }}
        onPickMonth={(range) => { setCreatedFrom(range.from); setCreatedTo(range.to); }}
      />
      <div className={LIST_TABLE_STATIC_CLASS}>
        {loading && rows.length === 0 ? (
          <SkeletonDataTable
            rows={8}
            columnWidths={[
              "w-20",
              "w-24",
              "w-36",
              "w-36",
              ...(routeColumns ? ["w-28", "w-32"] : []),
              "w-28",
              "w-24",
              "w-8",
            ]}
          />
        ) : (
          <DataTable<SalesDocRow>
            data={rows}
            columns={visibleColumns}
            sort={sort}
            onSortChange={setSort}
            disableClientSort
            onRowClick={(row) => router.push(`/docs/sales-order/${row.id}`)}
            emptyMessage="No sales orders yet."
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            scrollMode="natural"
            size={dense ? "dense" : "compact"}
            className="border-0 shadow-none"
            searchable={false}
          />
        )}
        <div ref={sentinelRef} className="flex min-h-8 items-center justify-center" aria-live="polite">
          {loadingMore ? (
            <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Loading more orders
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
