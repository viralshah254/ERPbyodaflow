"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { fetchProductsPageApi } from "@/lib/api/products";
import type { ProductRow } from "@/lib/types/masters";
import { productMatchesSearch, preferExactProductIdentifiers } from "@/lib/products/product-search";
import { displayItemCode, isNumericItemCode, numericItemCodeSort } from "@/lib/products/item-code";
import { barcodeItemId, barcodeProductDetails } from "@/lib/products/barcode-identity";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { ItemCodeMark } from "@/components/products/ItemCodeMark";
import { productTypeLabel } from "@/lib/products/product-type";
import {
  defaultPickerTypeFilter,
  matchesPickerTypeFilter,
  pickerListQuery,
  type PickerTypeFilter,
} from "@/lib/products/picker-type-filter";
import { toast } from "sonner";
import * as Icons from "lucide-react";
import { cn } from "@/lib/utils";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import { Label } from "@/components/ui/label";

const TYPE_FILTER_OPTIONS: Array<{ value: PickerTypeFilter; label: string }> = [
  { value: "", label: "All types" },
  { value: "FINISHED", label: "Finished goods" },
  { value: "RAW", label: "Purchased / raw" },
  { value: "BOTH", label: "Stock (buy & sell)" },
];

/** Bakery and manufacturer plants: finished goods, raw materials, packaging, semi-finished. */
const PLANT_TYPE_FILTER_OPTIONS: Array<{ value: PickerTypeFilter; label: string }> = [
  { value: "", label: "All types" },
  { value: "FINISHED", label: "Finished goods" },
  { value: "RAW", label: "Raw materials" },
  { value: "PACKAGING", label: "Packaging" },
  { value: "SEMI", label: "Semi-finished" },
];

export type CatalogAddItem = {
  product: ProductRow;
  qty: number;
  asNewLine: boolean;
};

type DocumentProductPickerSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** purchasable | sellable | all — matches document line filter. */
  productFilter?: "purchasable" | "sellable" | "all";
  fmcgOrg?: boolean;
  /** Plant catalogues. Type filter uses item role, including packaging. */
  plantCatalogue?: boolean;
  /** Finished goods with numeric or alphanumeric identifiers. Hides raw, packaging, and semi-finished. */
  sheetFinishedGoods?: boolean;
  /** Catalog already loaded for the lines step. */
  products?: ProductRow[];
  loading?: boolean;
  priceLabel?: (product: ProductRow) => string;
  groupKey?: (product: ProductRow) => string;
  groupLabel?: (key: string) => string;
  groupOptions?: Array<{ key: string; label: string }>;
  existingProductIds?: string[];
  onAddMany?: (items: CatalogAddItem[]) => void;
  /** @deprecated Prefer onAddMany. Kept so older callers still compile. */
  onConfirm?: (products: ProductRow[]) => void;
};

const PAGE_SIZE = 100;

function rowQty(map: Record<string, string>, id: string): number {
  const raw = map[id];
  const n = raw == null || raw === "" ? 1 : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function DocumentProductPickerSheet({
  open,
  onOpenChange,
  productFilter = "sellable",
  fmcgOrg = false,
  plantCatalogue = false,
  sheetFinishedGoods = false,
  products = [],
  loading: catalogLoading = false,
  priceLabel,
  groupKey,
  groupLabel,
  groupOptions = [],
  existingProductIds = [],
  onAddMany,
  onConfirm,
}: DocumentProductPickerSheetProps) {
  /** Top Food identifies products by barcode: one id, then unit and type (feature flag docLinesQtyFirst). */
  const barcodeIdentity = useOrgContextStore((s) => s.featureFlags.docLinesQtyFirst === true);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<PickerTypeFilter>(() =>
    defaultPickerTypeFilter(productFilter, plantCatalogue)
  );
  const typeOptions = (sheetFinishedGoods || productFilter === "sellable")
    ? [{ value: "FINISHED" as const, label: "Finished goods" }]
    : plantCatalogue
      ? PLANT_TYPE_FILTER_OPTIONS
      : TYPE_FILTER_OPTIONS;
  const [categoryKey, setCategoryKey] = React.useState<string | null>(null);
  const [remoteItems, setRemoteItems] = React.useState<ProductRow[]>([]);
  const [cursor, setCursor] = React.useState<string | null>("0");
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [selected, setSelected] = React.useState<Map<string, ProductRow>>(new Map());
  const [qtyById, setQtyById] = React.useState<Record<string, string>>({});
  const [highlight, setHighlight] = React.useState(0);
  const [addedIds, setAddedIds] = React.useState<Set<string>>(new Set());
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const [dragOffset, setDragOffset] = React.useState({ x: 0, y: 0 });
  const dragOffsetRef = React.useRef(dragOffset);
  dragOffsetRef.current = dragOffset;
  const sentinelRef = React.useRef<HTMLDivElement | null>(null);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const loadGen = React.useRef(0);
  const pagingRef = React.useRef(false);
  const autoPages = React.useRef(0);
  const existing = React.useMemo(() => new Set(existingProductIds), [existingProductIds]);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => window.clearTimeout(id);
  }, [search]);

  React.useEffect(() => {
    if (!open) return;
    setSearch("");
    setDebouncedSearch("");
    setTypeFilter(sheetFinishedGoods ? "FINISHED" : defaultPickerTypeFilter(productFilter, plantCatalogue));
    setCategoryKey(null);
    setSelected(new Map());
    setQtyById({});
    setRemoteItems([]);
    setCursor("0");
    setHasMore(false);
    setHighlight(0);
    setAddedIds(new Set());
    setDragOffset({ x: 0, y: 0 });
    const focusId = window.setTimeout(() => searchRef.current?.focus(), 30);
    return () => window.clearTimeout(focusId);
  }, [open, productFilter, plantCatalogue, sheetFinishedGoods]);

  const loadPage = React.useCallback(
    async (opts: { reset: boolean; cursor: string | null; search: string }) => {
      if (!opts.reset && pagingRef.current) return;
      const gen = ++loadGen.current;
      pagingRef.current = true;
      if (opts.reset) setLoading(true);
      else setLoadingMore(true);
      try {
        const query = pickerListQuery({
          productFilter,
          plantCatalogue,
          typeFilter: sheetFinishedGoods ? "FINISHED" : typeFilter,
        });
        const page = await fetchProductsPageApi({
          search: opts.search || undefined,
          status: "ACTIVE",
          purchasable: sheetFinishedGoods ? undefined : query.purchasable,
          sellable: sheetFinishedGoods ? true : query.sellable,
          productType: sheetFinishedGoods ? undefined : query.productType,
          itemRole: sheetFinishedGoods ? "FINISHED" : query.itemRole,
          sortBy: sheetFinishedGoods ? "itemCode" : undefined,
          limit: PAGE_SIZE,
          cursor: opts.cursor ?? "0",
          includeStock: false,
        });
        if (gen !== loadGen.current) return;
        setRemoteItems((prev) => (opts.reset ? page.items : [...prev, ...page.items]));
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      } catch (e) {
        if (gen !== loadGen.current) return;
        toast.error(e instanceof Error ? e.message : "Failed to load products.");
        if (opts.reset) {
          setRemoteItems([]);
          setHasMore(false);
          setCursor(null);
        }
      } finally {
        if (gen === loadGen.current) {
          pagingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [plantCatalogue, productFilter, typeFilter, sheetFinishedGoods]
  );

  React.useEffect(() => {
    if (!open) return;
    autoPages.current = 0;
    void loadPage({ reset: true, cursor: "0", search: debouncedSearch });
  }, [open, debouncedSearch, typeFilter, loadPage]);

  const merged = React.useMemo(() => {
    const byId = new Map<string, ProductRow>();
    for (const p of products) byId.set(p.id, p);
    for (const p of remoteItems) byId.set(p.id, p);
    return [...byId.values()];
  }, [products, remoteItems]);

  const visible = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const ranked = preferExactProductIdentifiers(merged.filter((p) => {
      if (!matchesPickerTypeFilter(p, typeFilter, plantCatalogue)) return false;
      if (categoryKey && groupKey && groupKey(p) !== categoryKey) return false;
      if (!tokens.length) return true;
      // Remote results already satisfy the server's identifier/alias search.
      // Do not discard them with a different substring matcher.
      return remoteItems.some((item) => item.id === p.id) || productMatchesSearch(p, q);
    }), q);
    if (!sheetFinishedGoods) return ranked;
    return ranked.sort((a, b) => numericItemCodeSort(a) - numericItemCodeSort(b) || a.name.localeCompare(b.name));
  }, [merged, debouncedSearch, typeFilter, categoryKey, groupKey, plantCatalogue, remoteItems, sheetFinishedGoods]);

  React.useEffect(() => {
    autoPages.current = 0;
  }, [categoryKey]);

  React.useEffect(() => {
    if (!open || loading || loadingMore || !hasMore || cursor == null) return;
    if (visible.length >= 8 || autoPages.current >= 20) return;
    autoPages.current += 1;
    void loadPage({ reset: false, cursor, search: debouncedSearch });
  }, [open, loading, loadingMore, hasMore, cursor, visible.length, debouncedSearch, loadPage]);

  React.useEffect(() => {
    const root = listRef.current;
    const sentinel = sentinelRef.current;
    if (!open || !root || !sentinel || !hasMore || loading || loadingMore) return;
    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (cursor == null) return;
        void loadPage({ reset: false, cursor, search: debouncedSearch });
      },
      { root, rootMargin: "160px" }
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [open, hasMore, loading, loadingMore, cursor, debouncedSearch, loadPage]);

  React.useEffect(() => {
    setHighlight((i) => Math.min(i, Math.max(visible.length - 1, 0)));
  }, [visible.length]);

  const flashAdded = (id: string) => {
    setAddedIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => {
      setAddedIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 1200);
  };

  const emit = (items: CatalogAddItem[]) => {
    if (!items.length) return;
    if (onAddMany) onAddMany(items);
    else onConfirm?.(items.map((item) => item.product));
    for (const item of items) flashAdded(item.product.id);
  };

  const addOne = (product: ProductRow, asNewLine: boolean) => {
    // A scanner can send Enter before the debounce/request settles. Never add
    // the previous query's highlighted product.
    if (loading || search.trim() !== debouncedSearch) {
      toast.info("Searching products. Select a result when the search is ready.");
      return;
    }
    emit([{ product, qty: rowQty(qtyById, product.id), asNewLine }]);
  };

  const toggle = (product: ProductRow) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(product.id)) next.delete(product.id);
      else next.set(product.id, product);
      return next;
    });
  };

  const selectedCount = selected.size;

  const addSelected = () => {
    if (selectedCount === 0) {
      toast.error("Select at least one product.");
      return;
    }
    emit(
      [...selected.values()].map((product) => ({
        product,
        qty: rowQty(qtyById, product.id),
        asNewLine: false,
      }))
    );
    setSelected(new Map());
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((i) => Math.min(i + 1, Math.max(visible.length - 1, 0)));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const product = visible[highlight];
      if (product) addOne(product, false);
    }
  };

  const showChips = !debouncedSearch && groupOptions.length > 0;

  const beginDrag = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = dragOffsetRef.current;
    const panel = contentRef.current?.getBoundingClientRect();
    const width = panel?.width ?? 480;
    const height = panel?.height ?? 320;
    const move = (pointer: PointerEvent) => {
      const margin = 8;
      const nextX = origin.x + pointer.clientX - startX;
      const nextY = origin.y + pointer.clientY - startY;
      const maxX = Math.max(0, (window.innerWidth - width) / 2 - margin);
      const maxY = Math.max(0, (window.innerHeight - height) / 2 - margin);
      setDragOffset({
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          ref={contentRef}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex h-[min(85vh,40rem)] w-[calc(100%-2rem)] max-w-3xl flex-col gap-3 overflow-hidden rounded-lg border bg-background p-5 shadow-lg",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
          )}
          style={{ transform: `translate(calc(-50% + ${dragOffset.x}px), calc(-50% + ${dragOffset.y}px))` }}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            searchRef.current?.focus();
          }}
        >
          <button
            type="button"
            className="flex w-full cursor-grab items-center justify-center gap-1.5 rounded-md border border-dashed border-border/70 bg-muted/30 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted/50 active:cursor-grabbing"
            aria-label="Drag to move this panel"
            onPointerDown={beginDrag}
          >
            <Icons.GripHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Drag to move
          </button>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <Dialog.Title className="text-lg font-semibold">Add products</Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                Click a row or its checkbox to select products, then use Add lines. The dialog stays open so you can keep browsing.
                {fmcgOrg ? " Set quantity on each row before you add." : ""}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Close">
                <Icons.X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
            <div className="relative">
              <Icons.Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (!e.target.value.trim()) setCategoryKey(null);
                }}
                onKeyDown={onSearchKeyDown}
                placeholder="Search name, product code, SKU or barcode…"
                className="pl-9"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-product-type-filter" className="sr-only">
                Product type
              </Label>
              <select
                id="doc-product-type-filter"
                className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as PickerTypeFilter)}
              >
                {typeOptions.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {showChips ? (
            <div className="flex flex-wrap gap-1.5">
              {groupOptions.map((opt) => {
                const active = categoryKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs",
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:bg-muted/60"
                    )}
                    onClick={() => setCategoryKey(active ? null : opt.key)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            ref={listRef}
            className="min-h-0 flex-1 overflow-y-auto rounded-md border"
          >
            {(loading || catalogLoading) && visible.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">Loading products…</p>
            ) : visible.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {hasMore || loadingMore
                  ? "Loading products…"
                  : `No products match${debouncedSearch ? ` “${debouncedSearch}”` : ""}${
                      categoryKey && groupLabel ? ` in ${groupLabel(categoryKey)}` : ""
                    }.`}
              </p>
            ) : (
              <ul>
                {visible.map((p, index) => {
                  const checked = selected.has(p.id);
                  const onOrder = existing.has(p.id);
                  const justAdded = addedIds.has(p.id);
                  const itemId = barcodeIdentity ? barcodeItemId(p) : displayItemCode(p);
                  const meta = barcodeIdentity ? barcodeProductDetails(p) : [
                    p.code ? `Code ${p.code}` : undefined,
                    p.sku ? `SKU ${p.sku}` : undefined,
                    p.barcode ? `Barcode ${p.barcode}` : undefined,
                    p.size?.trim(),
                    groupKey && groupLabel ? groupLabel(groupKey(p)) : fmcgOrg ? (p.categoryName ?? p.category)?.trim() : p.productFamily?.trim(),
                    typeFilter ? undefined : productTypeLabel(p.productType),
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li
                      key={p.id}
                      role="option"
                      aria-selected={checked}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 border-b px-2 py-2 last:border-b-0 hover:bg-muted/30",
                        index === highlight && "bg-muted/60",
                        checked && "bg-muted/20",
                        justAdded && "bg-primary/10"
                      )}
                      onMouseEnter={() => setHighlight(index)}
                      onClick={(event) => {
                        const target = event.target instanceof Element ? event.target : null;
                        if (target?.closest("[data-stop-row-click]")) return;
                        toggle(p);
                      }}
                    >
                      <div data-stop-row-click="" className="shrink-0">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggle(p)}
                          aria-label={`Select ${p.name}`}
                        />
                      </div>
                      <div className="flex min-w-0 flex-1 items-start gap-2 text-left">
                        {barcodeIdentity || isNumericItemCode(itemId) ? (
                          <ItemCodeMark code={itemId} className="mt-0.5" />
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-sm font-medium leading-snug", CAPS_ON_PRODUCT_CLASS)}>{p.name}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{meta}</span>
                        </span>
                      </div>
                      {priceLabel?.(p) ? (
                        <span className="hidden shrink-0 text-sm tabular-nums sm:block">
                          {priceLabel(p)}
                        </span>
                      ) : null}
                      <span className="shrink-0 text-xs text-muted-foreground">Qty</span>
                      <Input
                        data-stop-row-click=""
                        className="h-8 w-16 shrink-0 tabular-nums"
                        inputMode="decimal"
                        aria-label={`Quantity for ${p.name}`}
                        value={qtyById[p.id] ?? "1"}
                        onChange={(e) =>
                          setQtyById((prev) => ({ ...prev, [p.id]: e.target.value.replace(/[^\d.]/g, "") }))
                        }
                        onClick={(e) => e.stopPropagation()}
                      />
                      {onOrder ? (
                        <Button
                          type="button"
                          data-stop-row-click=""
                          variant="ghost"
                          size="sm"
                          className="shrink-0 px-2 text-xs"
                          onClick={() => addOne(p, true)}
                        >
                          Add as new line
                        </Button>
                      ) : (
                        <span className="w-[7.5rem] shrink-0 text-right text-xs text-muted-foreground">
                          {justAdded ? "Added" : ""}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div ref={sentinelRef} className="h-1" />
            {loadingMore ? (
              <p className="px-3 py-2 text-center text-xs text-muted-foreground">Loading more…</p>
            ) : null}
            {!loading && !loadingMore && hasMore ? (
              <div className="p-2 text-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (cursor == null) return;
                    void loadPage({ reset: false, cursor, search: debouncedSearch });
                  }}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {selectedCount === 0 ? "Select rows, then Add lines" : `${selectedCount} selected`}
              {selectedCount > 0 ? (
                <button
                  type="button"
                  className="ml-2 underline underline-offset-2 hover:text-foreground"
                  onClick={() => setSelected(new Map())}
                >
                  Clear
                </button>
              ) : null}
            </span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Done
              </Button>
              <Button type="button" disabled={selectedCount === 0} onClick={addSelected}>
                Add {selectedCount > 0 ? `${selectedCount} ` : ""}
                {selectedCount === 1 ? "line" : "lines"}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
