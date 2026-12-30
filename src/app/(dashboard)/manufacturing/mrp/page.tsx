"use client";

import * as React from "react";
import Link from "next/link";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { TableLinearProgress } from "@/components/ui/table-linear-progress";
import { TablePagination } from "@/components/ui/table-pagination";
import {
  applyManufacturingMrp,
  fetchManufacturingMrpPage,
  type ManufacturingMrpSuggestion,
  type ManufacturingMrpSummary,
  type ManufacturingPlanRun,
} from "@/lib/api/manufacturing";
import { useCanWriteManufacturing } from "@/lib/rbac/use-write-guard";
import { manufacturingAreaLabel } from "@/lib/terminology";
import { displayMrpReason, productionTerms, productionVoice } from "@/lib/manufacturing/production-language";
import { toastWithUnitFix, type UnitConversionNotice } from "@/lib/manufacturing/unit-conversion-notice";
import { useOrgContextStore, useTerminology } from "@/stores/orgContextStore";
import type { FilterChip } from "@/components/ui/filter-chips";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as Icons from "lucide-react";

const SEARCH_DEBOUNCE_MS = 400;
const PAGE_SIZE = 25;

const TYPE_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Make", value: "WORK_ORDER" },
  { label: "Buy", value: "PURCHASE" },
];

const emptySummary: ManufacturingMrpSummary = {
  workOrderSuggestions: 0,
  purchaseSuggestions: 0,
  totalShortageQty: 0,
};

export default function MrpPage() {
  const terminology = useTerminology();
  const templateId = useOrgContextStore((state) => state.templateId);
  const terms = productionTerms(templateId);
  const plant = productionVoice(templateId) === "plant";
  const areaLabel = manufacturingAreaLabel(terminology);
  const canWrite = useCanWriteManufacturing();
  const toMinimum = useOrgContextStore((state) => state.featureFlags.minimumStockPlanning === true);
  const [applying, setApplying] = React.useState<"all" | string | null>(null);

  /** Ticked rows, kept while moving between pages. A make row's id ends in ":wo", a buy row's starts with "buy:". */
  const [selected, setSelected] = React.useState<string[]>([]);
  const selectedMake = selected.filter((id) => !id.startsWith("buy:"));
  const selectedBuy = selected.filter((id) => id.startsWith("buy:"));

  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("");
  const [rows, setRows] = React.useState<ManufacturingMrpSuggestion[]>([]);
  const [summary, setSummary] = React.useState<ManufacturingMrpSummary>(emptySummary);
  const [planRun, setPlanRun] = React.useState<ManufacturingPlanRun | null>(null);
  const [totalCount, setTotalCount] = React.useState<number | null>(null);
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [fetching, setFetching] = React.useState(false);
  const [pageOffset, setPageOffset] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [unitNotice, setUnitNotice] = React.useState<UnitConversionNotice | null>(null);
  const hasLoadedOnce = React.useRef(false);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [search]);

  const loadPage = React.useCallback(
    async (offset: number) => {
      const isFirstLoad = !hasLoadedOnce.current;
      if (isFirstLoad) setInitialLoading(true);
      else setFetching(true);
      try {
        const page = await fetchManufacturingMrpPage({
          limit: PAGE_SIZE,
          cursor: String(offset),
          search: debouncedSearch.trim() || undefined,
          type: (typeFilter as "" | "WORK_ORDER" | "PURCHASE") || undefined,
        });
        setRows(page.suggestions ?? []);
        setSummary(page.summary ?? emptySummary);
        setPlanRun(page.planRun ?? null);
        setTotalCount(typeof page.totalCount === "number" ? page.totalCount : null);
        setPageOffset(page.offset ?? offset);
        setHasMore(!!page.hasMore);
        setUnitNotice(null);
        hasLoadedOnce.current = true;
      } catch (error) {
        const notice = toastWithUnitFix(error, "Failed to load MRP plan.");
        setUnitNotice(notice);
      } finally {
        setInitialLoading(false);
        setFetching(false);
      }
    },
    [debouncedSearch, typeFilter]
  );

  React.useEffect(() => {
    hasLoadedOnce.current = false;
    setPageOffset(0);
    void loadPage(0);
  }, [loadPage]);

  const handleRefresh = React.useCallback(() => {
    void loadPage(pageOffset);
  }, [loadPage, pageOffset]);

  const goToPreviousPage = () => {
    if (pageOffset <= 0 || initialLoading || fetching) return;
    void loadPage(Math.max(0, pageOffset - PAGE_SIZE));
  };

  const goToNextPage = () => {
    if (!hasMore || initialLoading || fetching) return;
    void loadPage(pageOffset + PAGE_SIZE);
  };

  const searchPending = search.trim() !== debouncedSearch.trim();
  const tableBusy = fetching || searchPending;

  const filterChips: FilterChip[] = React.useMemo(() => {
    const chips: FilterChip[] = [];
    if (typeFilter) {
      const opt = TYPE_OPTIONS.find((o) => o.value === typeFilter);
      chips.push({ id: "type", label: "Type", value: opt?.label ?? typeFilter });
    }
    if (search.trim()) chips.push({ id: "q", label: "Search", value: search.trim() });
    return chips;
  }, [typeFilter, search]);

  const handleClearFilters = () => {
    setSearch("");
    setTypeFilter("");
  };

  const handleRemoveFilterChip = (id: string) => {
    if (id === "type") setTypeFilter("");
    if (id === "q") setSearch("");
  };

  const raiseWorkOrders = React.useCallback(
    async (suggestionIds?: string[]) => {
      setApplying(suggestionIds?.length === 1 ? suggestionIds[0] : "all");
      try {
        const result = await applyManufacturingMrp(suggestionIds, planRun?.id);
        const created = result.created ?? [];
        const fresh = created.filter((row) => !row.reused).length;
        const reused = created.length - fresh;
        const purchaseRows = result.purchases ?? [];
        const purchaseFresh = purchaseRows.filter((row) => !row.reused).length;
        const purchaseReused = purchaseRows.length - purchaseFresh;
        const left = result.purchasesNotRaised?.length ?? 0;
        if (created.length === 0 && purchaseRows.length === 0 && left === 0) {
          toast.info("Nothing was raised.");
        } else {
          const parts = [
            fresh ? `${fresh} new draft work order${fresh === 1 ? "" : "s"}` : "",
            reused ? `${reused} existing work order draft${reused === 1 ? "" : "s"} reused` : "",
            purchaseFresh ? `${purchaseFresh} draft purchase request${purchaseFresh === 1 ? "" : "s"}` : "",
            purchaseReused ? `${purchaseReused} existing purchase request${purchaseReused === 1 ? "" : "s"} reused` : "",
            left ? `${left} buy suggestion${left === 1 ? "" : "s"} left for purchasing` : "",
          ].filter(Boolean);
          toast.success(parts.join(". ") + ".");
        }
        if (result.planRun) setPlanRun(result.planRun);
        setSelected((ids) => ids.filter((id) => !suggestionIds?.includes(id)));
        await loadPage(pageOffset);
      } catch (error) {
        const notice = toastWithUnitFix(error, "Could not raise work orders.");
        if (notice) setUnitNotice(notice);
      } finally {
        setApplying(null);
      }
    },
    [loadPage, pageOffset, planRun?.id],
  );

  const columns = React.useMemo(
    () => [
      {
        id: "type",
        header: "Type",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <Badge variant={r.type === "WORK_ORDER" ? "default" : "secondary"}>
            {r.type === "WORK_ORDER" ? "Make" : "Buy"}
          </Badge>
        ),
        sticky: true,
      },
      {
        id: "item",
        header: "Item",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <span
            className="block max-w-[min(360px,45vw)] truncate font-medium text-sm"
            title={r.productSku ? `${r.productSku} - ${r.productName}` : r.productName}
          >
            {r.productSku ? `${r.productSku} - ${r.productName}` : r.productName}
          </span>
        ),
      },
      ...(toMinimum
        ? [
            {
              id: "minimum",
              header: "Minimum",
              accessor: (r: ManufacturingMrpSuggestion) => (
                <span className="tabular-nums text-sm">{r.minimumQty ? r.minimumQty.toLocaleString() : "—"}</span>
              ),
            },
          ]
        : []),
      {
        id: "required",
        header: "Required",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <span className="tabular-nums text-sm">{toMinimum ? r.requiredQty.toLocaleString() : r.requiredQty}</span>
        ),
      },
      {
        id: "onHand",
        header: "On hand",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <span className="tabular-nums text-sm">{toMinimum ? r.onHandQty.toLocaleString() : r.onHandQty}</span>
        ),
      },
      {
        id: "incoming",
        header: toMinimum ? "On order" : "Incoming",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <span className="tabular-nums text-sm">{toMinimum ? r.incomingQty.toLocaleString() : r.incomingQty}</span>
        ),
      },
      {
        id: "shortage",
        header: toMinimum ? "Make / buy" : "Shortage",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <span className="tabular-nums text-sm font-semibold text-destructive">{toMinimum ? r.shortageQty.toLocaleString() : r.shortageQty}</span>
        ),
      },
      {
        id: "reason",
        header: "Reason",
        accessor: (r: ManufacturingMrpSuggestion) => (
          <span className="block max-w-[min(420px,50vw)] truncate text-sm text-muted-foreground" title={r.reason}>
            {displayMrpReason(r.reason, templateId)}
          </span>
        ),
      },
      {
        id: "action",
        header: "",
        accessor: (r: ManufacturingMrpSuggestion) =>
          r.type === "WORK_ORDER" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite || applying != null}
              onClick={() => void raiseWorkOrders([r.id])}
            >
              {applying === r.id ? "Raising…" : "Raise work order"}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={!canWrite || applying != null}
              onClick={() => void raiseWorkOrders([r.id])}
            >
              {applying === r.id ? "Raising…" : "Raise requisition"}
            </Button>
          ),
      },
    ],
    [applying, canWrite, raiseWorkOrders, templateId, toMinimum]
  );

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="MRP"
        description={toMinimum ? "What to make and what to buy to keep every item at its minimum stock level." : "What to make and what to buy so open orders can be packed."}
        breadcrumbs={[
          { label: areaLabel, href: "/manufacturing/boms" },
          { label: "MRP" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild><Link href="/inventory/replenishment-policy">Store policies</Link></Button>
            {/* With hundreds of items below minimum, one click would raise hundreds of drafts. Only ticked rows are raised. */}
            {canWrite && toMinimum && selected.length > 0 ? (
              <>
                <Button size="sm" variant="ghost" disabled={applying != null} onClick={() => setSelected([])}>Clear {selected.length} selected</Button>
                {selectedMake.length > 0 ? (
                  <Button size="sm" disabled={applying != null} onClick={() => void raiseWorkOrders(selectedMake)}>
                    {applying ? "Raising…" : `Generate ${selectedMake.length} work order${selectedMake.length === 1 ? "" : "s"}`}
                  </Button>
                ) : null}
                {selectedBuy.length > 0 ? (
                  <Button size="sm" variant="outline" disabled={applying != null} onClick={() => void raiseWorkOrders(selectedBuy)}>
                    {applying ? "Raising…" : `Raise ${selectedBuy.length} requisition${selectedBuy.length === 1 ? "" : "s"}`}
                  </Button>
                ) : null}
              </>
            ) : null}
            {canWrite && !toMinimum && (summary.workOrderSuggestions > 0 || summary.purchaseSuggestions > 0) ? (
              <Button size="sm" disabled={applying != null} onClick={() => void raiseWorkOrders()}>
                {applying === "all" ? "Raising…" : summary.workOrderSuggestions === 0 ? "Raise purchase drafts" : summary.purchaseSuggestions === 0 ? "Raise work order drafts" : "Raise drafts"}
              </Button>
            ) : null}
            <Button variant="outline" size="sm" asChild>
              <Link href="/manufacturing/boms">Formulas</Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
        {!initialLoading && (
          <div className="flex flex-wrap gap-3">
            <div className="rounded-lg border bg-card px-4 py-3 text-sm shadow-sm">
              <span className="text-muted-foreground">Make suggestions</span>
              <p className="text-lg font-semibold tabular-nums">{summary.workOrderSuggestions}</p>
            </div>
            <div className="rounded-lg border bg-card px-4 py-3 text-sm shadow-sm">
              <span className="text-muted-foreground">Buy suggestions</span>
              <p className="text-lg font-semibold tabular-nums">{summary.purchaseSuggestions}</p>
            </div>
            <div className="rounded-lg border bg-card px-4 py-3 text-sm shadow-sm">
              <span className="text-muted-foreground">Products short</span>
              <p className="text-lg font-semibold tabular-nums">{summary.workOrderSuggestions + summary.purchaseSuggestions}</p>
            </div>
            {planRun ? (
              <div className="rounded-lg border bg-card px-4 py-3 text-sm shadow-sm">
                <span className="text-muted-foreground">Plan version</span>
                <p className="text-lg font-semibold tabular-nums">{planRun.number}</p>
                <p className="text-xs text-muted-foreground">
                  {planRun.status === "APPLIED"
                    ? "Drafts raised from this version"
                    : planRun.raisedCount > 0
                      ? `${planRun.raisedCount} of ${planRun.suggestionCount} raised`
                      : "Saved with these quantities"}
                </p>
              </div>
            ) : null}
            {totalCount != null && (
              <div className="rounded-lg border bg-card px-4 py-3 text-sm shadow-sm">
                <span className="text-muted-foreground">Matching rows</span>
                <p className="text-lg font-semibold tabular-nums">{totalCount}</p>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          <p className="text-sm text-muted-foreground max-w-3xl">
            {toMinimum
              ? "Tick the items you want, then generate their work orders or requisitions. Required is the minimum stock level plus open orders and anything needed for production. On order counts draft and open work orders, requisitions and purchase orders. "
              : "Open approved and partly shipped orders are netted against usable stock. Formula scrap is included in the required quantity. "}
            Items with a {terms.formula} become work orders. Items without one are purchases.
            Raising drafts uses {planRun ? `plan ${planRun.number}` : "the saved plan version"}, so a later stock
            movement does not change the batch you already saved.
          </p>
          {plant && summary.purchaseSuggestions > 0 ? (
            <p className="max-w-3xl rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
              {summary.purchaseSuggestions} shortages have no blend formula, so this plan would buy them. If the plant makes an item, add its blend formula before raising a purchase draft.{" "}
              <Link href="/manufacturing/boms/new" className="font-medium text-primary underline-offset-2 hover:underline">Add a blend formula</Link>
            </p>
          ) : null}
          {unitNotice ? (
            <div className="max-w-3xl rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
              <p className="font-medium">{unitNotice.message}</p>
              <p className="mt-1 text-muted-foreground">{unitNotice.description}</p>
              {unitNotice.href ? (
                <Link href={unitNotice.href} className="mt-2 inline-block font-medium text-primary underline-offset-2 hover:underline">
                  Open product units
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>

        <DataTableToolbar className="shrink-0 rounded-xl border bg-card/80 shadow-sm backdrop-blur-sm"
          searchPlaceholder="Search SKU, name, or reason…"
          searchValue={search}
          onSearchChange={setSearch}
          searchInputProps={{
            spellCheck: false,
            autoComplete: "off",
          }}
          filters={[
            {
              id: "type",
              label: "Type",
              options: TYPE_OPTIONS,
              value: typeFilter,
              onChange: setTypeFilter,
            },
          ]}
          activeFiltersCount={filterChips.length}
          onClearFilters={handleClearFilters}
          filterChips={filterChips}
          onRemoveFilterChip={handleRemoveFilterChip}
          actions={
            <Button
              variant="outline"
              size="sm"
              disabled={initialLoading || fetching}
              onClick={handleRefresh}
            >
              <Icons.RefreshCw
                className={cn("h-4 w-4 mr-1.5", (initialLoading || fetching) && "animate-spin")}
              />
              Refresh
            </Button>
          }
        />

        {initialLoading ? (
          <SkeletonDataTable
            rows={PAGE_SIZE}
            columnWidths={["w-20", "w-44", "w-20", "w-20", "w-20", "w-20", "w-48"]}
          />
        ) : (
          <div className="relative rounded-xl border bg-card shadow-sm">
            <TableLinearProgress active={tableBusy} />
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col transition-opacity duration-200",
                tableBusy && "pointer-events-none opacity-60"
              )}
            >
              <DataTable dataScope="page"
                data={rows}
                selectable={toMinimum && canWrite}
                selectedIds={selected}
                onSelectionChange={setSelected}
                columns={columns}
                emptyMessage={
                  unitNotice
                    ? "MRP stays empty until this product's units are fixed."
                    : !search.trim() && !typeFilter
                      ? (toMinimum ? "Nothing to make or buy. Every item is at or above its minimum." : "Nothing to make or buy. Open order quantities are covered by stock on hand.")
                      : "No shortages match your filters."
                }
                scrollMode="natural"
                size="comfortable" searchable={false}
                />
            </div>
          </div>
        )}

        {rows.length > 0 || search.trim() || typeFilter ? (
          <TablePagination
            sticky
            pageOffset={pageOffset}
            pageSize={PAGE_SIZE}
            itemCount={initialLoading ? 0 : rows.length}
            hasMore={hasMore}
            loading={initialLoading || fetching}
            busy={searchPending}
            onPrevious={goToPreviousPage}
            onNext={goToNextPage}
            entityLabel="shortages"
          />
        ) : null}
      </div>
    </PageShell>
  );
}
