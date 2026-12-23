"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AsyncSearchableSelect,
  type AsyncSearchableSelectOption,
} from "@/components/ui/async-searchable-select";
import { OdaflowSourceCard } from "@/components/integrations/OdaflowSourceCard";
import { cn } from "@/lib/utils";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import { OdaflowMappingConflictDialog } from "@/components/integrations/OdaflowMappingConflictDialog";
import {
  OdaflowQueueShipToSelect,
  QUEUE_SHIP_TO_CUSTOMER_ADDRESS,
} from "@/components/integrations/OdaflowQueueShipToSelect";
import {
  createSalesOrderFromQueueItem,
  fetchOdaflowQueueItem,
  ignoreQueueItem,
  restoreQueueItem,
  lookupOdaflowErmByEntityId,
  type OdaflowErmLookupMapping,
  type OdaflowQueueItem,
  type OdaflowQueueOrderPreview,
} from "@/lib/api/odaflow-integration";
import { formatNairobiDate } from "@/lib/format/nairobi-datetime";
import {
  filterConflictingProductMappings,
  isSfaProductId,
  hasSameCatalogConflict,
  sfaProductKindFromOrderChannel,
} from "@/lib/odaflow-mapping-utils";
import { isNewCustomerApprovalHold, summarizeQueueWarning } from "@/lib/odaflow/queue-display";
import {
  clearOdaflowQueueOrderDraft,
  readOdaflowQueueOrderDraft,
  writeOdaflowQueueOrderDraft,
  type QueueDraftExtraLine,
  type QueueDraftOption,
} from "@/lib/odaflow/queue-order-draft";
import { fetchPartiesApi } from "@/lib/api/parties";
import { fetchProductsPageApi } from "@/lib/api/products";
import { fetchProductPackagingWithBaseUomBatchApi } from "@/lib/api/product-master";
import { nameWithSize, packBreakdown, packDefinitions } from "@/lib/products/pack-breakdown";
import { lpoPickerQueries, rankForLpoLine } from "@/lib/products/lpo-line-picker";
import type { ProductPackaging } from "@/lib/products/pricing-types";
import type { PartyRow, ProductRow } from "@/lib/types/masters";

function packingValue(raw?: string | null, unit?: string | null): string {
  const text = raw?.trim();
  if (text) return text;
  const orderUnit = unit?.trim();
  if (orderUnit && !/^pcs$/i.test(orderUnit)) return orderUnit;
  return "PCS";
}

const PIECE_UNIT = /^(PCS|PC|PIECES?|EA|EACH|UNITS?)$/;

/**
 * Unit the quantity is in. An order in pieces becomes the ERP product's own base unit
 * (Chandarana's 20 of a PLU spice is 20 KG), so show that unit, and follow the picked product.
 * undefined while loading; null when the product has no base unit.
 */
function lineQtyUnit(
  orderUnit: string | undefined,
  productId: string | undefined,
  baseUomByProduct: Record<string, string | null>
): string | null | undefined {
  const unit = (orderUnit || "PCS").trim().toUpperCase();
  if (!productId || !PIECE_UNIT.test(unit)) return unit;
  return productId in baseUomByProduct ? baseUomByProduct[productId] : undefined;
}

function PackagingLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-8 items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:underline dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
    >
      <Icons.AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      {children}
      <Icons.ExternalLink className="h-3 w-3 shrink-0" />
    </a>
  );
}

/**
 * Quantity in the product's base unit; packing is read from the ERP product's own packs,
 * biggest first (1 CARTON + 1 OUTER + 2 PCS, or 1 BAG + 5 KG). No base unit or no packs → ask for them, in a new tab.
 */
function LinePackBreakdown({
  productId,
  packaging,
  qty,
  qtyUnit,
  productBaseUom,
}: {
  productId?: string;
  packaging?: ProductPackaging[];
  qty: number;
  /** From lineQtyUnit. */
  qtyUnit: string | null | undefined;
  /** The product's own base unit; undefined while loading, null when it has none. */
  productBaseUom: string | null | undefined;
}) {
  if (!productId) {
    return <p className="flex h-8 items-center text-xs text-muted-foreground">Pick the ERP product to see packing</p>;
  }
  if (!packaging || qtyUnit === undefined || productBaseUom === undefined) {
    return (
      <p className="flex h-8 items-center gap-1.5 text-xs text-muted-foreground">
        <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading packing…
      </p>
    );
  }
  if (qtyUnit === null || productBaseUom === null) {
    return (
      <PackagingLink href={`/master/products/${encodeURIComponent(productId)}`}>
        This product has no base unit. Please update its packaging
      </PackagingLink>
    );
  }
  if (qtyUnit !== productBaseUom) {
    // The order is in a pack (e.g. CARTON); the ERP maps it on the sales order.
    return <p className="flex h-8 items-center font-mono text-sm">{qtyUnit}</p>;
  }
  const breakdown = packBreakdown(qty, packaging, qtyUnit);
  if (!breakdown) {
    return (
      <PackagingLink href={`/master/products/${encodeURIComponent(productId)}/packaging`}>
        Please add packaging to this product
      </PackagingLink>
    );
  }
  return (
    <div className="min-h-8">
      <p className="font-mono text-sm font-medium">{breakdown}</p>
      <p className="text-[11px] text-muted-foreground">{packDefinitions(packaging, qtyUnit)}</p>
    </div>
  );
}

type Props = {
  queueId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
  initialCustomerId?: string | null;
  initialCustomerName?: string | null;
  showPricingReminder?: boolean;
  onDeepLinkConsumed?: () => void;
};

type MappingConflictState =
  | {
      kind: "product";
      lineIndex: number;
      option: AsyncSearchableSelectOption;
      existingMappings: OdaflowErmLookupMapping[];
      conflictReason: "same_catalog" | "size_mismatch";
    }
  | {
      kind: "customer";
      option: AsyncSearchableSelectOption;
      existingMappings: OdaflowErmLookupMapping[];
    };

function suggestedDeliveryAddress(input: {
  channel?: string;
  customerName?: string;
  branchName?: string;
  deliveryAddress?: string;
}) {
  const branch = input.branchName?.trim();
  const address = input.deliveryAddress?.trim();
  if (input.channel === "modern_trade") return deliverToLabel(branch, address) ?? "";
  const customer = input.customerName?.trim() ?? "";
  if (customer && address && !address.toLowerCase().includes(customer.toLowerCase())) {
    return `${customer} — ${address}`;
  }
  return address || customer;
}

function deliverToLabel(branchName?: string, deliveryAddress?: string) {
  const branch = branchName?.trim();
  const address = deliveryAddress?.trim();
  if (branch && address) {
    if (address.toLowerCase().includes(branch.toLowerCase())) return address;
    return `${branch}, ${address}`;
  }
  return branch || address || undefined;
}

function channelLabel(channel?: string) {
  const map: Record<string, string> = {
    modern_trade: "Modern Trade",
    distributor: "Distributor",
    direct: "General Trade",
    van_sales: "Van Sales",
  };
  return channel ? (map[channel] ?? channel.replace(/_/g, " ")) : "—";
}

function buildCustomerCreateUrl(queueId: string, customerName?: string) {
  const params = new URLSearchParams({
    new: "1",
    returnTo: "/sales/odaflow-sync-queue",
    odaflowQueue: queueId,
  });
  if (customerName?.trim()) params.set("name", customerName.trim());
  return `/sales/customers?${params.toString()}`;
}

function buildProductCreateReturnUrl(queueId: string) {
  const params = new URLSearchParams({ open: queueId });
  return `/sales/odaflow-sync-queue?${params.toString()}`;
}

function productOptionDetail(product: Pick<ProductRow, "size" | "barcode">): string | undefined {
  const lines = [
    product.size?.trim() ? `Size ${product.size.trim()}` : null,
    product.barcode?.trim() ? `Barcode ${product.barcode.trim()}` : null,
  ].filter((line): line is string => Boolean(line));
  return lines.length ? lines.join("\n") : undefined;
}

function toProductOption(product: ProductRow): AsyncSearchableSelectOption {
  return {
    id: product.id,
    label: product.name,
    labelClassName: CAPS_ON_PRODUCT_CLASS,
    description: productOptionDetail(product),
  };
}

/**
 * Queued orders often keep a product id from before the SKU was recreated.
 * Use that id when it is still in the catalog; otherwise match the line barcode.
 */
async function resolveCatalogProduct(line: {
  erpProductId?: string;
  barcode?: string;
  productName?: string;
}, currentId?: string): Promise<AsyncSearchableSelectOption | null> {
  const id = (currentId || line.erpProductId || "").trim();
  if (id) {
    try {
      const page = await fetchProductsPageApi({ ids: [id], status: "ACTIVE", limit: 1 });
      const hit = page.items.find((product) => product.id === id);
      if (hit) return toProductOption(hit);
    } catch {
      /* try the barcode below */
    }
  }

  const barcode = line.barcode?.trim();
  if (!barcode) {
    return id
      ? { id, label: line.productName || id, labelClassName: CAPS_ON_PRODUCT_CLASS }
      : null;
  }

  try {
    const page = await fetchProductsPageApi({
      search: barcode,
      status: "ACTIVE",
      sellable: true,
      limit: 5,
    });
    const hit = page.items.find((product) => (product.barcode ?? "").trim() === barcode);
    return hit ? toProductOption(hit) : null;
  } catch {
    return id ? { id, label: line.productName || id, labelClassName: CAPS_ON_PRODUCT_CLASS } : null;
  }
}

export function OdaflowQueueOrderSheet({
  queueId,
  open,
  onOpenChange,
  onChanged,
  initialCustomerId,
  initialCustomerName,
  showPricingReminder = false,
  onDeepLinkConsumed,
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [item, setItem] = React.useState<OdaflowQueueItem | null>(null);
  const isRemoved = item?.status === "ignored";
  const [order, setOrder] = React.useState<OdaflowQueueOrderPreview | null>(null);
  const [erpPartyId, setErpPartyId] = React.useState<string | undefined>();
  const [selectedCustomer, setSelectedCustomer] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [lineProducts, setLineProducts] = React.useState<Record<number, AsyncSearchableSelectOption>>({});
  const [lineQty, setLineQty] = React.useState<Record<number, number>>({});
  const [linePacking, setLinePacking] = React.useState<Record<number, string>>({});
  const [saveMappings, setSaveMappings] = React.useState(true);
  const [deliveryDraft, setDeliveryDraft] = React.useState("");
  /** Ship-to branch picked for this customer; null keeps what Odaflow sent. */
  const [shipTo, setShipTo] = React.useState<{ partyId: string; option: AsyncSearchableSelectOption } | null>(null);
  /** A branch picked for another customer does not apply once the customer changes. */
  const shipToForCustomer = shipTo && shipTo.partyId === erpPartyId ? shipTo : null;
  const [mappingConflict, setMappingConflict] = React.useState<MappingConflictState | null>(null);
  /** Product line → ERP product id the user confirmed via "Change mapping anyway". */
  const [replacedProductLines, setReplacedProductLines] = React.useState<Record<number, string>>({});
  const [extraLines, setExtraLines] = React.useState<QueueDraftExtraLine[]>([]);
  /** PO lines the reviewer deleted because the customer did not order them. */
  const [removedLines, setRemovedLines] = React.useState<Set<number>>(() => new Set());
  /** False until this open has loaded the queue item and any saved draft. */
  const [draftHydrated, setDraftHydrated] = React.useState(false);
  const [pricingReminderDismissed, setPricingReminderDismissed] = React.useState(false);
  /** True while ERM conflict lookup runs after customer pick — keeps the UI responsive. */
  /** Line indexes currently checking product ERM conflicts. */
  const [checkingProductLines, setCheckingProductLines] = React.useState<Set<number>>(() => new Set());
  const deepLinkAppliedRef = React.useRef(false);
  /** ERP packaging per product id; undefined while loading. Drives the packing breakdown. */
  const [packagingByProduct, setPackagingByProduct] = React.useState<Record<string, ProductPackaging[]>>({});
  /** Each picked ERP product's own base unit; null when it has none. Drives the qty unit. */
  const [baseUomByProduct, setBaseUomByProduct] = React.useState<Record<string, string | null>>({});

  const setProductLineChecking = React.useCallback((lineIndex: number, busy: boolean) => {
    setCheckingProductLines((prev) => {
      const next = new Set(prev);
      if (busy) next.add(lineIndex);
      else next.delete(lineIndex);
      return next;
    });
  }, []);

  const applyCustomer = React.useCallback((option: AsyncSearchableSelectOption | null) => {
    setSelectedCustomer(option);
    setErpPartyId(option?.id);
  }, []);

  const applyProduct = React.useCallback((lineIndex: number, option: AsyncSearchableSelectOption | null) => {
    setLineProducts((prev) => {
      const next = { ...prev };
      if (option) next[lineIndex] = option;
      else delete next[lineIndex];
      return next;
    });
    setReplacedProductLines((prev) => {
      const confirmedId = prev[lineIndex];
      if (!confirmedId) return prev;
      if (option && option.id === confirmedId) return prev;
      const next = { ...prev };
      delete next[lineIndex];
      return next;
    });
  }, []);

  const confirmProductOverride = React.useCallback((lineIndex: number, option: AsyncSearchableSelectOption) => {
    setLineProducts((prev) => ({ ...prev, [lineIndex]: option }));
    setReplacedProductLines((prev) => ({ ...prev, [lineIndex]: option.id }));
  }, []);

  const load = React.useCallback(async () => {
    if (!queueId) return;
    setLoading(true);
    setDraftHydrated(false);
    try {
      const data = await fetchOdaflowQueueItem(queueId);
      const draft = readOdaflowQueueOrderDraft(queueId);
      setItem(data.item);
      setOrder(data.order);
      const replaced: Record<number, string> = {};
      for (const [index, productId] of Object.entries(draft?.replacedProductLines ?? {})) {
        replaced[Number(index)] = productId;
      }
      setReplacedProductLines(replaced);
      setExtraLines(draft?.extraLines ?? []);
      setRemovedLines(new Set(draft?.removedLines ?? []));
      const raw = (data.item.rawPayload ?? {}) as {
        channel?: string;
        customerName?: string;
        branchName?: string;
        deliveryAddress?: string;
      };
      const suggestedAddress = suggestedDeliveryAddress({
        channel: data.order?.channel ?? raw.channel,
        customerName: data.order?.customerName ?? raw.customerName,
        branchName: data.order?.branchName ?? raw.branchName,
        deliveryAddress: data.order?.deliveryAddress ?? raw.deliveryAddress,
      });
      setDeliveryDraft(draft ? draft.deliveryAddress : suggestedAddress);
      setShipTo(
        draft?.shipTo ??
          (data.order?.erpPartyId && data.order.erpPartySiteId
            ? {
                partyId: data.order.erpPartyId,
                option: { id: data.order.erpPartySiteId, label: data.order.erpPartySiteName ?? "Saved branch" },
              }
            : null)
      );
      if (data.order) {
        const draftCustomer = initialCustomerId ? null : draft?.customer;
        const customerId = initialCustomerId ?? draftCustomer?.id ?? data.order.erpPartyId;
        const customerLabel =
          (initialCustomerId ? initialCustomerName : draftCustomer?.label) ??
          initialCustomerName ??
          data.order.erpPartyName ??
          data.order.customerName;
        setErpPartyId(customerId);
        setSelectedCustomer(
          draftCustomer ?? (customerId && customerLabel ? { id: customerId, label: customerLabel } : null)
        );

        const qty: Record<number, number> = {};
        const packing: Record<number, string> = {};
        const products: Record<number, AsyncSearchableSelectOption> = {};
        await Promise.all(
          data.order.lines.map(async (line) => {
            qty[line.index] = line.qty;
            packing[line.index] = packingValue(line.packing, line.unit);
            if (line.needsProductMatch) {
              return;
            }
            const resolved = await resolveCatalogProduct(line, line.erpProductId);
            if (resolved) {
              products[line.index] = resolved;
              return;
            }
            if (line.erpProductId) {
              products[line.index] = {
                id: line.erpProductId,
                label: line.erpProductName ?? line.productName ?? line.erpProductId,
                labelClassName: CAPS_ON_PRODUCT_CLASS,
              };
            }
          })
        );
        if (draft) {
          for (const [index, option] of Object.entries(draft.lineProducts)) {
            products[Number(index)] = option;
          }
          for (const [index, savedQty] of Object.entries(draft.lineQty)) {
            qty[Number(index)] = savedQty;
          }
          for (const [index, savedPacking] of Object.entries(draft.linePacking)) {
            packing[Number(index)] = savedPacking;
          }
        }
        setLineQty(qty);
        setLinePacking(packing);
        setLineProducts(products);
      }
      setDraftHydrated(true);
      if (initialCustomerId || showPricingReminder) {
        onDeepLinkConsumed?.();
      }
    } catch {
      toast.error("Could not load order details");
      onOpenChange(false);
    } finally {
      setLoading(false);
    }
  }, [queueId, onOpenChange, initialCustomerId, initialCustomerName, showPricingReminder, onDeepLinkConsumed]);

  const selectedProductIds = React.useMemo(
    () => [...new Set(Object.values(lineProducts).map((opt) => opt?.id).filter((id): id is string => Boolean(id)))],
    [lineProducts]
  );

  const loadPackaging = React.useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    try {
      const { byProduct, baseUomByProduct: bases } = await fetchProductPackagingWithBaseUomBatchApi(ids);
      setPackagingByProduct((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = byProduct[id] ?? [];
        return next;
      });
      setBaseUomByProduct((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = bases[id] ?? null;
        return next;
      });
    } catch {
      // Packing is a display aid; the order can still be created without it.
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const missing = selectedProductIds.filter((id) => !(id in packagingByProduct));
    void loadPackaging(missing);
  }, [open, selectedProductIds, packagingByProduct, loadPackaging]);

  // Back from setting packaging in another tab: reload the products that had none.
  React.useEffect(() => {
    if (!open) return;
    const onFocus = () => {
      const empty = selectedProductIds.filter(
        (id) => baseUomByProduct[id] === null || (packagingByProduct[id] ?? []).every((r) => !(r.unitsPer > 1))
      );
      void loadPackaging(empty);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [open, selectedProductIds, packagingByProduct, baseUomByProduct, loadPackaging]);

  React.useEffect(() => {
    if (open && queueId) {
      deepLinkAppliedRef.current = false;
      void load();
    }
    if (!open) {
      setDraftHydrated(false);
      setItem(null);
      setOrder(null);
      setExtraLines([]);
      setRemovedLines(new Set());
      setLinePacking({});
      setPackagingByProduct({});
      setMappingConflict(null);
      setPricingReminderDismissed(false);
      setCheckingProductLines(new Set());
    }
  }, [open, queueId, load]);

  React.useEffect(() => {
    if (!open || !queueId || !draftHydrated) return;
    const lineProductDraft: Record<string, QueueDraftOption> = {};
    for (const [index, option] of Object.entries(lineProducts)) {
      if (!option?.id) continue;
      lineProductDraft[index] = {
        id: option.id,
        label: option.label,
        description: option.description,
      };
    }
    writeOdaflowQueueOrderDraft(queueId, {
      customer: selectedCustomer
        ? { id: selectedCustomer.id, label: selectedCustomer.label, description: selectedCustomer.description }
        : null,
      lineProducts: lineProductDraft,
      lineQty: Object.fromEntries(Object.entries(lineQty).map(([index, qty]) => [index, qty])),
      linePacking: Object.fromEntries(
        Object.entries(linePacking).map(([index, packing]) => [index, packingValue(packing)])
      ),
      deliveryAddress: deliveryDraft,
      shipTo: shipTo
        ? { partyId: shipTo.partyId, option: { id: shipTo.option.id, label: shipTo.option.label, description: shipTo.option.description } }
        : null,
      extraLines,
      removedLines: [...removedLines],
      replacedProductLines: Object.fromEntries(
        Object.entries(replacedProductLines).map(([index, productId]) => [index, productId])
      ),
    });
  }, [
    open,
    queueId,
    draftHydrated,
    selectedCustomer,
    lineProducts,
    lineQty,
    linePacking,
    deliveryDraft,
    shipTo,
    extraLines,
    removedLines,
    replacedProductLines,
  ]);

  React.useEffect(() => {
    if (!open || !initialCustomerId || deepLinkAppliedRef.current) return;
    deepLinkAppliedRef.current = true;
    applyCustomer({
      id: initialCustomerId,
      label: initialCustomerName ?? initialCustomerId,
    });
  }, [open, initialCustomerId, initialCustomerName, applyCustomer]);

  const loadCustomerOptions = React.useCallback(async (query: string): Promise<AsyncSearchableSelectOption[]> => {
    const rows: PartyRow[] = await fetchPartiesApi({
      role: "customer",
      search: query,
      status: "ACTIVE",
      limit: 20,
    });
    return rows.map((p) => ({
      id: p.id,
      label: p.name,
      description: p.code ? `Code ${p.code}` : undefined,
    }));
  }, []);

  /**
   * Typed text is searched as typed. With nothing typed, the LPO wording is tried as written,
   * then simplified (see lpo-line-picker.ts). Either way the line's size and JAR/POUCH come first.
   */
  const loadProductOptions = React.useCallback(
    async (
      typed: string,
      line: { productName?: string; packSize?: string }
    ): Promise<AsyncSearchableSelectOption[]> => {
      const fromLine = typed ? [] : lpoPickerQueries(line.productName, line.packSize);
      const queries = typed ? [typed] : fromLine.length ? fromLine : [""];
      for (const search of queries) {
        const page = await fetchProductsPageApi({
          search,
          status: "ACTIVE",
          sellable: true,
          includeBarcodedRaw: true,
          limit: 60,
        });
        if (page.items.length || search === queries[queries.length - 1]) {
          return rankForLpoLine(page.items as ProductRow[], line).map((p) => toProductOption(p));
        }
      }
      return [];
    },
    []
  );

  function checkCustomerMapping(option: AsyncSearchableSelectOption | null) {
    // An ERP customer that is already linked is the customer for this order.
    // Keep the pick. Do not clear it or ask for a new customer.
    applyCustomer(option);
  }

  async function checkProductMapping(lineIndex: number, option: AsyncSearchableSelectOption | null) {
    if (!option) {
      applyProduct(lineIndex, null);
      return;
    }
    const line = order?.lines.find((l) => l.index === lineIndex);
    const odaflowProductId = line?.odaflowProductId;
    // Optimistic: show the pick immediately.
    applyProduct(lineIndex, option);
    // Email LPO lines with no SFA product ("unmatched-line:N", or a supermarket item code) are saved
    // per chain as customer item codes, not as SFA product links, so an existing link is no conflict.
    if (!odaflowProductId || !isSfaProductId(odaflowProductId)) return;
    // Email LPO: the ERP catalog decides and the pick is remembered for this supermarket chain.
    // No SFA product link is saved, so there is nothing in SFA to override.
    if (order?.channel === "modern_trade") return;
    // SFA put the wrong size on this line (its 450G product on a 200G LPO line). The server saves no
    // link from such a line, so the reviewer's pick cannot override anything: nothing to warn about.
    if (line?.blockReason && /SFA matched a different pack size/i.test(line.blockReason)) return;
    // User already confirmed override for this line onto this ERP product — keep it.
    if (replacedProductLines[lineIndex] === option.id) return;

    setProductLineChecking(lineIndex, true);
    try {
      const { mappings } = await lookupOdaflowErmByEntityId({
        entityType: "product",
        entityId: option.id,
      });
      const currentKind = sfaProductKindFromOrderChannel(order?.channel);
      const conflicts = filterConflictingProductMappings(
        odaflowProductId,
        line?.packSize,
        currentKind,
        mappings,
        { name: line?.productName, barcode: line?.barcode }
      );
      if (conflicts.length > 0) {
        applyProduct(lineIndex, null);
        const sameCatalog = conflicts.some((m) =>
          hasSameCatalogConflict(currentKind, odaflowProductId, m)
        );
        setMappingConflict({
          kind: "product",
          lineIndex,
          option,
          existingMappings: conflicts,
          conflictReason: sameCatalog ? "same_catalog" : "size_mismatch",
        });
      }
    } catch {
      /* proceed without blocking — selection already applied */
    } finally {
      setProductLineChecking(lineIndex, false);
    }
  }

  const mappingCheckBusy = checkingProductLines.size > 0;
  const customerReady = Boolean(erpPartyId);
  const keptLines = order?.lines.filter((line) => !removedLines.has(line.index)) ?? [];
  const allProductsReady = keptLines.every((line) => Boolean(lineProducts[line.index]?.id));
  const extraLinesReady = extraLines.every((line) => Boolean(line.product?.id) && line.qty >= 1);
  const hasAnyLine = keptLines.length > 0 || extraLines.length > 0;
  const canSubmit =
    customerReady && allProductsReady && extraLinesReady && hasAnyLine && !submitting && !mappingCheckBusy;

  function setLineRemoved(lineIndex: number, removed: boolean) {
    setRemovedLines((prev) => {
      const next = new Set(prev);
      if (removed) next.add(lineIndex);
      else next.delete(lineIndex);
      return next;
    });
  }

  async function handleCreateSalesOrder() {
    if (!queueId || !order || !erpPartyId) return;
    setSubmitting(true);
    const lines = order.lines.filter((line) => !removedLines.has(line.index));
    const removedLineIndexes = [...removedLines].sort((a, b) => a - b);
    try {
      const resolvedProducts: Record<number, AsyncSearchableSelectOption> = { ...lineProducts };
      await Promise.all(
        lines.map(async (line) => {
          const live = await resolveCatalogProduct(line, resolvedProducts[line.index]?.id);
          if (live) resolvedProducts[line.index] = live;
        })
      );
      setLineProducts(resolvedProducts);

      const missing = lines.find((line) => !resolvedProducts[line.index]?.id);
      if (missing) {
        toast.error(`Product on line ${missing.index + 1} is not in your catalog. Pick it before creating the order.`);
        return;
      }

      const result = await createSalesOrderFromQueueItem(queueId, {
        erpPartyId,
        lineProducts: lines.map((line) => ({
          lineIndex: line.index,
          erpProductId: resolvedProducts[line.index]!.id,
        })),
        lineQty: lines.map((line) => ({ lineIndex: line.index, qty: lineQty[line.index] ?? line.qty })),
        linePacking: lines.map((line) => ({
          lineIndex: line.index,
          packing: packingValue(linePacking[line.index] ?? line.packing, line.unit),
        })),
        saveMappings,
        replaceProductMappingLines:
          saveMappings && Object.keys(replacedProductLines).length > 0
            ? Object.keys(replacedProductLines).map(Number).filter((index) => !removedLines.has(index))
            : undefined,
        deliveryAddress: deliveryDraft.trim(),
        ...(shipToForCustomer
          ? {
              erpPartySiteId:
                shipToForCustomer.option.id === QUEUE_SHIP_TO_CUSTOMER_ADDRESS ? null : shipToForCustomer.option.id,
            }
          : {}),
        extraLines: extraLines
          .filter((line) => line.product?.id)
          .map((line) => ({
            erpProductId: line.product!.id,
            qty: line.qty,
            packing: packingValue(line.packing),
          })),
        ...(removedLineIndexes.length ? { removedLineIndexes } : {}),
      });
      clearOdaflowQueueOrderDraft(queueId);
      toast.success("Sales order created");
      onOpenChange(false);
      onChanged?.();
      router.push(`/docs/sales-order/${result.erpDocumentId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create sales order");
      // The server may have saved the order without the removed lines (and with the added
      // ones), so line numbers moved. Start again from what it holds now.
      if (removedLineIndexes.length || extraLines.length) {
        clearOdaflowQueueOrderDraft(queueId);
        void load();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDismiss() {
    if (!queueId) return;
    try {
      await ignoreQueueItem(queueId);
      toast.success("Removed from list");
      onOpenChange(false);
      onChanged?.();
    } catch {
      toast.error("Could not remove item");
    }
  }

  async function handleRestore() {
    if (!queueId) return;
    try {
      await restoreQueueItem(queueId);
      toast.success("Back on the review list");
      onOpenChange(false);
      onChanged?.();
    } catch {
      toast.error("Could not restore item");
    }
  }

  function goCreateCustomer() {
    if (!queueId) return;
    onOpenChange(false);
    router.push(buildCustomerCreateUrl(queueId, order?.customerName));
  }

  function addExtraLine() {
    setExtraLines((prev) => [
      ...prev,
      { key: `extra-${Date.now()}-${prev.length}`, qty: 1, packing: "PCS", product: null },
    ]);
  }

  function goCreateProduct() {
    if (!queueId) return;
    onOpenChange(false);
    router.push(`/master/products?returnTo=${encodeURIComponent(buildProductCreateReturnUrl(queueId))}`);
  }

  const odaflowSource = order
    ? {
        orderTitle: order.orderTitle ?? `${channelLabel(order.channel)} Order`,
        odaflowChannel: order.channel,
        purchaseOrderNumber: order.purchaseOrderNumber,
        sfaCustomerName: order.customerName,
        deliveryAddress: deliverToLabel(order.branchName, order.deliveryAddress),
        salesRepName: order.salesRepName,
        salesRepPhone: order.salesRepPhone,
        sourcePdfUrl: order.documentUrl,
        externalOrderId: order.odaflowOrderId,
      }
    : null;

  const conflictLine =
    mappingConflict?.kind === "product"
      ? order?.lines.find((l) => l.index === mappingConflict.lineIndex)
      : undefined;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex h-full w-full max-w-none flex-col gap-0 overflow-hidden p-0 sm:w-[min(96vw,92rem)]"
        >
          <SheetHeader className="shrink-0 space-y-1 border-b px-6 py-4 pr-12">
            <SheetTitle>{order?.purchaseOrderNumber ?? item?.displayRef ?? "Odaflow order"}</SheetTitle>
            <SheetDescription>
              Match Odaflow customer and products to your ERP catalog. Saved matches are reused on future orders.
            </SheetDescription>
          </SheetHeader>

          {loading || !order ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Loading order…</div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
            <div className="grid lg:h-full lg:grid-cols-2 lg:overflow-hidden">
            <section
              aria-label="Match customer and products"
              className="space-y-6 border-b px-6 py-5 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r"
            >
              {showPricingReminder && initialCustomerId && !pricingReminderDismissed ? (
                <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-3 text-sm text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
                  <p className="font-medium flex items-start gap-2">
                    <Icons.Tags className="h-4 w-4 shrink-0 mt-0.5" />
                    Set a price tag for {initialCustomerName ?? "this customer"}
                  </p>
                  <p className="text-xs mt-1 text-sky-900/80 dark:text-sky-100/80">
                    New customers need a pricing tag before Odaflow orders price correctly in the ERP.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button type="button" size="sm" variant="default" asChild>
                      <Link href={`/sales/customers?id=${initialCustomerId}`}>Configure customer pricing</Link>
                    </Button>
                    <Button type="button" size="sm" variant="outline" asChild>
                      <Link href="/pricing/rules">Pricing rules</Link>
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setPricingReminderDismissed(true)}>
                      Dismiss
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Order date</p>
                  <p className="font-medium">{order.orderDate ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Currency</p>
                  <p className="font-medium">{order.currency ?? "KES"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Odaflow total</p>
                  <p className="font-medium">
                    {order.totalAmount != null
                      ? `${order.currency ?? "KES"} ${order.totalAmount.toLocaleString()}`
                      : "—"}
                  </p>
                </div>
              </div>

              {isRemoved ? (
                <div className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
                  Removed from the list
                  {item?.removedByName ? ` by ${item.removedByName}` : ""}
                  {item?.removedAt ? ` on ${formatNairobiDate(item.removedAt)}` : ""}. Odaflow resends of this
                  order are ignored. Restore it to review it again.
                </div>
              ) : null}

              {item?.blockReason && !(erpPartyId && isNewCustomerApprovalHold(item.blockReason)) && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30">
                  {summarizeQueueWarning(item.blockReason)}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className={order.customerNeedsMatch ? "text-amber-800 dark:text-amber-200" : undefined}>
                    ERP customer
                  </Label>
                  {queueId ? (
                    <Button type="button" variant="outline" size="sm" className="h-8" onClick={goCreateCustomer}>
                      <Icons.Plus className="mr-1.5 h-3.5 w-3.5" />
                      Add customer
                    </Button>
                  ) : null}
                </div>
                {order.customerName && !selectedCustomer ? (
                  <p className="text-xs text-muted-foreground">
                    Odaflow sent “{order.customerName}” — pick your matching customer below or add a new one.
                  </p>
                ) : null}
                <AsyncSearchableSelect
                  value={erpPartyId}
                  selectedOption={selectedCustomer}
                  onValueChange={(id) => {
                    if (!id) applyCustomer(null);
                  }}
                  onOptionSelect={(opt) => checkCustomerMapping(opt)}
                  loadOptions={loadCustomerOptions}
                  minSearchLength={0}
                  searchDebounceMs={200}
                  placeholder="Select customer"
                  searchPlaceholder="Search customers…"
                  emptyMessage="No customers found."
                  allowClear
                  disabled={submitting}
                  triggerClassName={order.customerNeedsMatch ? "border-amber-300" : undefined}
                  onCreateNew={goCreateCustomer}
                  createNewLabel="Add new customer"
                />
                <div className="space-y-2 pt-2">
                  <Label htmlFor="odaflow-ship-to">Ship to (branch)</Label>
                  <p className="text-xs text-muted-foreground">
                    {order.branchName
                      ? `Odaflow sent branch “${order.branchName}”. Pick the ERP branch the goods go to, or the customer address.`
                      : "Pick the branch / shipping address the goods go to. Leave empty to use what Odaflow sent."}
                  </p>
                  <OdaflowQueueShipToSelect
                    partyId={erpPartyId}
                    value={shipToForCustomer?.option ?? null}
                    disabled={submitting}
                    onPick={(option, deliveryText) => {
                      setShipTo(option && erpPartyId ? { partyId: erpPartyId, option } : null);
                      if (option && deliveryText) setDeliveryDraft(deliveryText);
                    }}
                  />
                </div>
                <div className="space-y-2 pt-2">
                  <Label htmlFor="odaflow-delivery-address">Delivery address</Label>
                  <p className="text-xs text-muted-foreground">
                    {order.channel === "modern_trade"
                      ? order.branchName
                        ? "The branch is where this order is delivered. The customer above is who the invoice goes to, unless this LPO is for head office."
                        : "Head office order. Delivery is the supermarket, not a branch."
                      : "Delivery is this customer's location. A map pin can be searched even when the place name is missing."}
                  </p>
                  <textarea
                    id="odaflow-delivery-address"
                    value={deliveryDraft}
                    onChange={(e) => setDeliveryDraft(e.target.value)}
                    rows={2}
                    className="flex min-h-[60px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    placeholder={
                      order.channel === "modern_trade" ? "Branch the goods go to" : "Customer location"
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>Order lines</Label>
                  <span className="text-xs text-muted-foreground">
                    {order.matchedLineCount}/{order.totalLineCount} matched · {keptLines.length + extraLines.length} item(s)
                    {removedLines.size > 0 ? ` · ${removedLines.size} removed` : ""}
                  </span>
                </div>
                <div className="space-y-3" data-arrow-nav="">
                  {order.lines.map((line) => {
                    if (removedLines.has(line.index)) {
                      return (
                        <div
                          key={line.index}
                          className="flex items-center justify-between gap-3 rounded-md border border-dashed bg-muted/40 p-3"
                        >
                          <div className="min-w-0">
                            <p className={cn("truncate font-medium text-muted-foreground line-through", CAPS_ON_PRODUCT_CLASS)}>
                              {nameWithSize(line.productName, line.packSize) || "Unknown product"}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Removed · not on the customer&apos;s PO. It will not go on the sales order.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0"
                            disabled={submitting}
                            onClick={() => setLineRemoved(line.index, false)}
                          >
                            <Icons.Undo2 className="mr-1.5 h-3.5 w-3.5" />
                            Undo
                          </Button>
                        </div>
                      );
                    }
                    // A product picked here settles the product issue; the line stops showing red.
                    const pickedHere = line.needsProductMatch && Boolean(lineProducts[line.index]?.id);
                    const showIssue = line.hasIssue && !(pickedHere && !line.needsPriceMatch);
                    return (
                    <div
                      key={line.index}
                      className={cn(
                        "space-y-3 rounded-md border p-3",
                        showIssue
                          ? "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/20"
                          : line.isAutoMatched || pickedHere
                            ? "border-green-200 bg-green-50/50 dark:border-green-900 dark:bg-green-950/15"
                            : "bg-background"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={cn("font-medium", CAPS_ON_PRODUCT_CLASS)}>
                          {nameWithSize(line.productName, line.packSize) || "Unknown product"}
                        </p>
                        {line.packSize && (
                          <p className="mt-0.5 text-xs text-muted-foreground">Size {line.packSize}</p>
                        )}
                        {line.odaflowProductId && order.channel !== "modern_trade" && (
                          <p className="mt-0.5 text-xs text-muted-foreground">Odaflow ID {line.odaflowProductId}</p>
                        )}
                        {line.barcode && (
                          <p className="text-xs text-muted-foreground">
                            {/^\d{8}$|^\d{12,13}$/.test(line.barcode.trim()) ? "Barcode" : "Customer item code"}{" "}
                            {line.barcode}
                          </p>
                        )}
                        {pickedHere ? (
                          <>
                            <p className="mt-1 text-xs text-green-700 dark:text-green-300">Product picked</p>
                            {line.needsPriceMatch && line.blockReason && (
                              <p className="mt-1 text-xs text-red-700 dark:text-red-300">{line.blockReason}</p>
                            )}
                          </>
                        ) : line.needsProductMatch ? (
                          <>
                            <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                              {line.blockReason ?? "Pick the matching product in your ERP catalog"}
                            </p>
                            {line.suggestions?.length ? (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {line.suggestions.map((suggestion) => (
                                  <Button
                                    key={suggestion.id}
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-auto whitespace-normal py-1 text-left text-xs"
                                    disabled={submitting}
                                    onClick={() =>
                                      void checkProductMapping(line.index, { id: suggestion.id, label: suggestion.name })
                                    }
                                  >
                                    {suggestion.name}
                                  </Button>
                                ))}
                              </div>
                            ) : null}
                          </>
                        ) : line.hasIssue && line.blockReason ? (
                          <p className="mt-1 text-xs text-red-700 dark:text-red-300">{line.blockReason}</p>
                        ) : line.isAutoMatched ? (
                          <p className="mt-1 text-xs text-green-700 dark:text-green-300">Matched automatically</p>
                        ) : null}
                      </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="shrink-0 text-muted-foreground hover:text-red-700"
                          disabled={submitting}
                          onClick={() => setLineRemoved(line.index, true)}
                          title="Not on the customer's PO? Remove it from this order."
                          aria-label={`Remove ${line.productName ?? "line"} from this order`}
                        >
                          <Icons.Trash2 className="mr-1.5 h-4 w-4" />
                          Remove
                        </Button>
                      </div>
                      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">Qty</p>
                          <div className="flex items-center gap-1.5">
                            <Input
                              data-arrow-field="qty"
                              type="number"
                              min={0}
                              step="any"
                              className="h-8 w-16"
                              value={lineQty[line.index] ?? line.qty}
                              onChange={(e) => {
                                const next = Number(e.target.value);
                                if (!Number.isFinite(next) || next < 0) return;
                                setLineQty((prev) => ({ ...prev, [line.index]: next }));
                              }}
                            />
                            <span className="text-xs font-medium text-muted-foreground">
                              {(() => {
                                const unit = lineQtyUnit(line.unit, lineProducts[line.index]?.id, baseUomByProduct);
                                if (unit === undefined) return "…";
                                if (unit === null) return <span className="text-red-600 dark:text-red-400">No unit</span>;
                                return unit;
                              })()}
                            </span>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">Packing</p>
                          <LinePackBreakdown
                            productId={lineProducts[line.index]?.id}
                            packaging={
                              lineProducts[line.index]?.id ? packagingByProduct[lineProducts[line.index]!.id] : undefined
                            }
                            qty={lineQty[line.index] ?? line.qty}
                            qtyUnit={lineQtyUnit(line.unit, lineProducts[line.index]?.id, baseUomByProduct)}
                            productBaseUom={
                              lineProducts[line.index]?.id ? baseUomByProduct[lineProducts[line.index]!.id] : undefined
                            }
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Your ERP product</p>
                        <AsyncSearchableSelect
                          value={lineProducts[line.index]?.id}
                          selectedOption={lineProducts[line.index] ?? null}
                          onValueChange={(id) => {
                            if (!id) applyProduct(line.index, null);
                          }}
                          onOptionSelect={(opt) => void checkProductMapping(line.index, opt)}
                          loadOptions={(query) =>
                            loadProductOptions(query.trim(), line)
                          }
                          minSearchLength={0}
                          searchDebounceMs={200}
                          placeholder="Select product"
                          searchPlaceholder="Name, size, or barcode"
                          emptyMessage="No products found."
                          allowClear
                          disabled={checkingProductLines.has(line.index) || submitting}
                          wrapLabels
                          showSelectedDescription
                          triggerClassName={
                            showIssue
                              ? "w-full border-red-300 dark:border-red-700"
                              : line.isAutoMatched || pickedHere
                                ? "w-full border-green-300 dark:border-green-700"
                                : "w-full"
                          }
                          onCreateNew={goCreateProduct}
                          createNewLabel="Create new product"
                        />
                        {checkingProductLines.has(line.index) ? (
                          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Icons.Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                            Checking product mapping…
                          </p>
                        ) : null}
                      </div>
                    </div>
                    );
                  })}
                  {extraLines.map((extra) => (
                    <div key={extra.key} className="space-y-3 rounded-md border bg-background p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium">Added item</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">Not on the Odaflow order</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="shrink-0"
                          disabled={submitting}
                          onClick={() => setExtraLines((prev) => prev.filter((line) => line.key !== extra.key))}
                          aria-label="Remove added item"
                        >
                          <Icons.Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">Qty</p>
                          <Input
                            data-arrow-field="qty"
                            type="number"
                            min={1}
                            className="h-8 w-16"
                            value={extra.qty}
                            onChange={(e) =>
                              setExtraLines((prev) =>
                                prev.map((line) =>
                                  line.key === extra.key
                                    ? { ...line, qty: Math.max(1, Number(e.target.value) || 1) }
                                    : line
                                )
                              )
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">Packing</p>
                          <Input
                            data-arrow-field="packing"
                            className="h-8"
                            value={packingValue(extra.packing)}
                            onChange={(e) =>
                              setExtraLines((prev) =>
                                prev.map((line) =>
                                  line.key === extra.key ? { ...line, packing: e.target.value } : line
                                )
                              )
                            }
                            placeholder="PCS"
                            aria-label="Packing for added item"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Your ERP product</p>
                        <AsyncSearchableSelect
                          value={extra.product?.id}
                          selectedOption={extra.product}
                          onValueChange={(id) => {
                            if (!id) {
                              setExtraLines((prev) =>
                                prev.map((line) => (line.key === extra.key ? { ...line, product: null } : line))
                              );
                            }
                          }}
                          onOptionSelect={(opt) =>
                            setExtraLines((prev) =>
                              prev.map((line) =>
                                line.key === extra.key
                                  ? {
                                      ...line,
                                      product: opt
                                        ? { id: opt.id, label: opt.label, description: opt.description }
                                        : null,
                                    }
                                  : line
                              )
                            )
                          }
                          loadOptions={(query) => loadProductOptions(query.trim(), {})}
                          minSearchLength={0}
                          searchDebounceMs={200}
                          placeholder="Select product"
                          searchPlaceholder="Name, size, or barcode"
                          emptyMessage="No products found."
                          allowClear
                          disabled={submitting}
                          wrapLabels
                          showSelectedDescription
                          triggerClassName="w-full"
                          onCreateNew={goCreateProduct}
                          createNewLabel="Create new product"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addExtraLine} disabled={submitting}>
                  <Icons.Plus className="mr-1.5 h-4 w-4" />
                  Add item
                </Button>
              </div>

              <div className="flex items-start gap-2">
                <Checkbox
                  id="save-mappings"
                  checked={saveMappings}
                  onCheckedChange={(v) => setSaveMappings(v === true)}
                />
                <Label htmlFor="save-mappings" className="cursor-pointer font-normal leading-snug">
                  Remember these customer and product matches for future Odaflow orders
                </Label>
              </div>
            </section>

            <section
              aria-label="Original SFA order"
              className="flex min-h-[28rem] flex-col bg-muted/20 p-4 lg:h-full lg:min-h-0 lg:overflow-hidden"
            >
              {odaflowSource ? (
                <OdaflowSourceCard
                  info={odaflowSource}
                  compact
                  showPdfLink={false}
                  pdfFill
                  className="flex min-h-0 flex-1 flex-col"
                />
              ) : (
                <p className="text-sm text-muted-foreground">No original order to preview.</p>
              )}
              {odaflowSource && !odaflowSource.sourcePdfUrl ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  No PDF was attached from Odaflow for this order.
                </p>
              ) : null}
            </section>
            </div>
            </div>
          )}

          <SheetFooter className="shrink-0 gap-3 border-t px-6 py-4 sm:items-center sm:justify-between">
            {order && !canSubmit && !loading ? (
              <p className="text-xs text-muted-foreground sm:mr-auto">
                {mappingCheckBusy
                  ? "Checking your selection against existing mappings…"
                  : "Select the ERP customer and every product above to continue."}
              </p>
            ) : (
              <span className="hidden sm:block sm:mr-auto" />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {isRemoved ? (
                <Button type="button" variant="outline" onClick={() => void handleRestore()} disabled={submitting}>
                  Restore to list
                </Button>
              ) : (
                <Button type="button" variant="ghost" onClick={() => void handleDismiss()} disabled={submitting}>
                  Remove from list
                </Button>
              )}
              <Button type="button" onClick={() => void handleCreateSalesOrder()} disabled={!canSubmit || isRemoved}>
                {submitting ? (
                  <>
                    <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating…
                  </>
                ) : mappingCheckBusy ? (
                  <>
                    <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Checking…
                  </>
                ) : (
                  "Create sales order"
                )}
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <OdaflowMappingConflictDialog
        open={mappingConflict != null}
        onOpenChange={(next) => {
          if (!next) setMappingConflict(null);
        }}
        kind={mappingConflict?.kind === "customer" ? "customer" : "product"}
        erpLabel={
          mappingConflict?.kind === "customer"
            ? mappingConflict.option.label
            : (mappingConflict?.option.label ?? "")
        }
        odaflowLabel={
          mappingConflict?.kind === "customer"
            ? (order?.customerName ?? "Unknown customer")
            : (conflictLine?.productName ?? "Unknown product")
        }
        odaflowPackSize={mappingConflict?.kind === "product" ? conflictLine?.packSize : undefined}
        odaflowBarcode={mappingConflict?.kind === "product" ? conflictLine?.barcode : undefined}
        productConflictReason={
          mappingConflict?.kind === "product" ? mappingConflict.conflictReason : undefined
        }
        existingMappings={mappingConflict?.existingMappings ?? []}
        onConfirmLink={() => {
          if (!mappingConflict) return;
          if (mappingConflict.kind === "customer") {
            applyCustomer(mappingConflict.option);
          } else {
            confirmProductOverride(mappingConflict.lineIndex, mappingConflict.option);
          }
          setMappingConflict(null);
        }}
        onSearchAgain={() => {
          if (!mappingConflict) return;
          if (mappingConflict.kind === "customer") {
            applyCustomer(null);
          } else {
            applyProduct(mappingConflict.lineIndex, null);
          }
          setMappingConflict(null);
        }}
        onCreateNew={
          mappingConflict?.kind === "product"
            ? () => {
                setMappingConflict(null);
                goCreateProduct();
              }
            : () => {
                setMappingConflict(null);
                goCreateCustomer();
              }
        }
      />
    </>
  );
}
