import { apiRequest, requireLiveApi } from "@/lib/api/client";
import type { WrongScan } from "@/lib/warehouse/pack-scan";

const WAREHOUSE_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  PICKED: "Picked",
  PACKED: "Packed",
  DISPATCHED: "Dispatched",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  READY: "Ready to pick",
  DRAFT: "Draft",
  IN_TRANSIT: "In transit",
  CONVERTED: "Invoiced",
  DELIVERED: "Delivered",
  POSTED: "Posted",
  APPROVED: "Approved",
};

/** Readable warehouse and delivery-note status for lists and task headers. */
export function warehouseStatusLabel(status?: string | null): string {
  const raw = status?.trim();
  if (!raw) return "—";
  const known = WAREHOUSE_STATUS_LABELS[raw.toUpperCase()];
  if (known) return known;
  return raw
    .toLowerCase()
    .split("_")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(" ");
}

/** Pick and pack status, showing a pending task that was saved part-way as a draft. */
export function pickPackStatusLabel(task: { status?: string | null; draftSavedAt?: string }): string {
  const pending = task.status?.trim().toUpperCase() === "PENDING";
  return pending && task.draftSavedAt ? "Draft" : warehouseStatusLabel(task.status);
}

export type WarehousePickPackRow = {
  id: string;
  number: string;
  reference: string;
  sourceDocumentId?: string;
  sourceDocumentType?: "delivery-note" | "sales-order";
  sourceDocumentNumber?: string;
  sourceDocumentStatus?: string;
  salesOrderId?: string;
  /** Set when the sales order is confirmed and pick and pack has not started. */
  readySalesOrderId?: string;
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  /** True when on-hand already excludes other picked or packed tasks. */
  availabilityIncludesOtherPicks?: boolean;
  invoiceId?: string;
  invoiceNumber?: string;
  customer?: string;
  warehouseId?: string;
  status: string;
  createdAt?: string;
  cartonsCount?: number;
  packingNote?: string;
  courier?: string;
  trackingRef?: string;
  batchLabel?: string;
  vehicleId?: string;
  vehicleCode?: string;
  vehicleMode?: "LEASED" | "SPOT_HIRE";
  outboundTripId?: string;
  /** Set when a pending task was saved as a draft; what was packed so far is in lines.pickedQty. */
  draftSavedAt?: string;
  draftSavedByName?: string;
  draftWrongScans?: WrongScan[];
  /** When true, fulfilment warehouse is main stock only (Cool Catch); PATCH pick-pack warehouse is rejected. */
  coolCatchFulfilmentLocked?: boolean;
  /** Server hint when pick lines do not align with StockLevel data (see copy in UI). */
  stockLookupHint?: string;
  /** Product IDs on pick lines with no StockLevel documents — use to compare with Inventory. */
  productIdsWithoutStockLevels?: string[];
  /** Optional better ACTIVE fulfilment site by available-stock coverage (non-destructive hint). */
  suggestedFulfilmentWarehouseId?: string;
  suggestedFulfilmentWarehouseLabel?: string;
  lines: Array<{
    id: string;
    productId: string;
    variantId?: string;
    sku?: string;
    productName?: string;
    /** Qty to pick/issue in warehouse base UOM (PCS for FMCG). */
    quantity: number;
    pickedQty?: number;
    /** Sales/DN UOM (e.g. CARTON) — display; stock uses `quantity`. */
    documentUnit?: string;
    documentQuantity?: number;
    unitsPer?: number;
    baseUom?: string;
    lotSplits?: Array<{ lotId: string; lotNumber: string; quantity: number; expiryDate?: string }>;
    /** Product barcode used by pack scanning. */
    barcode?: string;
    /** Packaging-row barcodes; a scan of one of these adds one pack. */
    packBarcodes?: Array<{ barcode: string; unitsPer?: number }>;
    /** True when pack UOM has no unitsPer > 1 on packaging (FMCG). */
    packagingConversionMissing?: boolean;
    suggestedBin?: string;
    locationId?: string;
    /** Available quantity at fulfilment warehouse (on-hand minus reserved). */
    onHandWarehouse?: number;
    /** Available at suggested bin when locationId is set. */
    onHandBin?: number;
    /** Available in canonical MAIN / primary stock warehouse (may differ from fulfilment warehouse). */
    onHandPrimaryWarehouse?: number;
    /** Sum of available quantity across all warehouses (display only). */
    onHandOrgWide?: number;
    /** Extra line added at pick time — can be removed while PENDING. */
    addedAtPickPack?: boolean;
    /** Server-computed: show remove control while PENDING. */
    canRemove?: boolean;
  }>;
  /** Resolved primary stock warehouse (code MAIN); used for MAIN stock column. */
  primaryStockWarehouseId?: string;
};

export type WarehousePutawayRow = {
  id: string;
  grnNumber: string;
  sourceDocumentId?: string;
  sourceDocumentStatus?: string;
  date?: string;
  warehouse?: string;
  warehouseId?: string;
  poRef?: string;
  status: string;
  lines: Array<{
    id: string;
    productId?: string;
    sku?: string;
    productName?: string;
    receivedQty: number;
    receivedWeightKg?: number | null;
    putawayQty: number;
    allocatedBins?: Array<{ binCode: string; qty: number }>;
  }>;
};

export type WarehouseCycleCountRow = {
  id: string;
  number: string;
  warehouseId?: string;
  warehouse?: string;
  status: string;
  requiresApproval?: boolean;
  submittedBy?: string;
  approvedBy?: string;
  lines: Array<{
    id: string;
    productId: string;
    sku?: string;
    productName?: string;
    locationId?: string;
    locationCode?: string;
    systemQty: number;
    countedQty: number;
    variance: number;
    unitCost?: number;
    varianceValue?: number;
    lotNumber?: string;
  }>;
};

export type WarehouseLocationStockRow = {
  id: string;
  productId: string;
  sku?: string;
  productName: string;
  warehouseId: string;
  locationId?: string;
  locationCode?: string;
  locationName?: string;
  quantity: number;
  reservedQuantity: number;
  updatedAt?: string;
};

export async function fetchPickPackTasks(filters?: {
  status?: string;
  sourceDocumentId?: string;
  warehouseId?: string;
}): Promise<WarehousePickPackRow[]> {
  requireLiveApi("Pick-pack tasks");
  const payload = await apiRequest<{ items: WarehousePickPackRow[] }>("/api/warehouse/pick-pack", {
    params: filters,
  });
  return payload.items ?? [];
}

export type PickPackPage = {
  items: WarehousePickPackRow[];
  limit: number;
  offset: number;
  hasMore: boolean;
  totalCount: number;
  pageSizeOptions: number[];
  /** True when the server already added confirmed sales orders that are ready to pick. */
  includesReadySalesOrders?: boolean;
};

/** Packed notes for dispatch. One page from the server, no client-side slice. */
export async function fetchPickPackPage(filters: {
  status?: string;
  search?: string;
  limit: number;
  offset: number;
  includeReadySalesOrders?: boolean;
}): Promise<PickPackPage> {
  requireLiveApi("Pick-pack tasks");
  const params: Record<string, string> = {
    limit: String(filters.limit),
    offset: String(filters.offset),
  };
  if (filters.status) params.status = filters.status;
  if (filters.search?.trim()) params.search = filters.search.trim();
  if (filters.includeReadySalesOrders) params.includeReadySalesOrders = "1";
  const page = await apiRequest<Partial<PickPackPage>>("/api/warehouse/pick-pack", { params });
  const items = page.items ?? [];
  return {
    items,
    limit: page.limit ?? filters.limit,
    offset: page.offset ?? filters.offset,
    hasMore: Boolean(page.hasMore),
    totalCount: typeof page.totalCount === "number" ? page.totalCount : items.length,
    pageSizeOptions: page.pageSizeOptions?.length ? page.pageSizeOptions : [20, 25, 30, 50],
    includesReadySalesOrders: page.includesReadySalesOrders === true,
  };
}

export async function fetchPickPackTask(id: string): Promise<WarehousePickPackRow> {
  requireLiveApi("Pick-pack task detail");
  return apiRequest<WarehousePickPackRow>(`/api/warehouse/pick-pack/${encodeURIComponent(id)}`);
}

export type StagePickPackStockResponse = {
  transferId: string;
  number: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  lines: Array<{ productId: string; sku?: string; need: number; moved: number }>;
};

export async function stagePickPackStock(
  id: string,
  body?: { fromWarehouseId?: string }
): Promise<StagePickPackStockResponse> {
  requireLiveApi("Stage pick-pack stock");
  return apiRequest<StagePickPackStockResponse>(`/api/warehouse/pick-pack/${encodeURIComponent(id)}/stage-stock`, {
    method: "POST",
    body: body?.fromWarehouseId ? { fromWarehouseId: body.fromWarehouseId } : {},
  });
}

export type PickPackActionResult = {
  id: string;
  status: string;
  invoiceId?: string;
  invoiceNumber?: string;
  invoiceCreated?: boolean;
  invoiceError?: string;
  kraWarning?: string;
  /** Dispatch went through but the transporter charge was not saved. */
  transporterWarning?: string;
  alreadyDispatched?: boolean;
};

export async function runPickPackAction(
  id: string,
  payload: {
    action: "pick" | "pack" | "dispatch" | "complete";
    cartonsCount?: number;
    packingNote?: string;
    courier?: string;
    trackingRef?: string;
    lines?: Array<{ lineId: string; pickedQty?: number; locationId?: string }>;
    vehicleId?: string | null;
    vehicleMode?: "LEASED" | "SPOT_HIRE";
    carrier?: string;
    batchLabel?: string;
    /** External transporter (supplier). The waybill goes in trackingRef. */
    transporterPartyId?: string;
    /** What the transporter charges for this note, before VAT. */
    transportCost?: number;
  }
): Promise<PickPackActionResult> {
  return apiRequest<PickPackActionResult>(`/api/warehouse/pick-pack/${encodeURIComponent(id)}/action`, {
    method: "POST",
    body: payload,
  });
}

/** Keep what has been packed so far; the task stays pending and no stock moves. */
export async function savePickPackDraft(
  id: string,
  body: {
    lines: Array<{ lineId: string; pickedQty: number }>;
    cartonsCount: number;
    packingNote: string;
    wrongScans?: WrongScan[];
  }
): Promise<{ draftSavedAt: string; draftSavedByName?: string }> {
  requireLiveApi("Pick-pack draft");
  return apiRequest(`/api/warehouse/pick-pack/${encodeURIComponent(id)}/draft`, { method: "POST", body });
}

export async function patchPickPackWarehouse(id: string, warehouseId: string): Promise<void> {
  requireLiveApi("Pick-pack fulfilment warehouse");
  await apiRequest(`/api/warehouse/pick-pack/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { warehouseId },
  });
}

/** Persist dispatch draft fields (waybill, batch, vehicle) before Mark dispatched. */
export async function patchPickPackDispatchDraft(
  id: string,
  body: {
    trackingRef?: string;
    courier?: string;
    batchLabel?: string;
    vehicleId?: string | null;
    vehicleMode?: "LEASED" | "SPOT_HIRE";
  }
): Promise<void> {
  requireLiveApi("Pick-pack dispatch draft");
  await apiRequest(`/api/warehouse/pick-pack/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export async function patchPickPackLines(
  id: string,
  body: {
    updates?: Array<{
      lineId: string;
      productId?: string;
      quantity?: number;
      pickedQty?: number;
      locationId?: string;
      remove?: boolean;
    }>;
    addLines?: Array<{
      productId: string;
      quantity: number;
      pickedQty?: number;
      substituteForLineId?: string;
    }>;
    replaceLineWithBreakdown?: {
      lineId: string;
      breakdown: Array<{ productId: string; quantity: number }>;
    };
  }
): Promise<void> {
  requireLiveApi("Pick-pack line edits");
  await apiRequest(`/api/warehouse/pick-pack/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export async function fetchPutawayTasks(filters?: { status?: string; sourceDocumentId?: string }): Promise<WarehousePutawayRow[]> {
  requireLiveApi("Putaway tasks");
  const payload = await apiRequest<{ items: WarehousePutawayRow[] }>("/api/warehouse/putaway", {
    params: filters,
  });
  return payload.items ?? [];
}

export async function fetchPutawayTask(id: string): Promise<WarehousePutawayRow | null> {
  requireLiveApi("Putaway task detail");
  try {
    return await apiRequest<WarehousePutawayRow>(`/api/warehouse/putaway/${encodeURIComponent(id)}`);
  } catch {
    return null;
  }
}

export async function updatePutawayTask(id: string, lines: Array<{ lineId: string; putawayQty?: number; toLocationId?: string }>): Promise<void> {
  await apiRequest(`/api/warehouse/putaway/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { lines },
  });
}

export async function confirmPutawayTask(id: string): Promise<void> {
  await apiRequest(`/api/warehouse/putaway/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
  });
}

export async function fetchCycleCountTasks(warehouseId?: string): Promise<WarehouseCycleCountRow[]> {
  requireLiveApi("Cycle count tasks");
  const payload = await apiRequest<{ items: WarehouseCycleCountRow[] }>("/api/warehouse/cycle-counts", {
    params: warehouseId ? { warehouseId } : undefined,
  });
  return payload.items ?? [];
}

export async function fetchCycleCountTask(id: string): Promise<WarehouseCycleCountRow | null> {
  requireLiveApi("Cycle count task detail");
  try {
    return await apiRequest<WarehouseCycleCountRow>(`/api/warehouse/cycle-counts/${encodeURIComponent(id)}`);
  } catch {
    return null;
  }
}

export async function createCycleCountTask(payload: { warehouseId: string; locationId?: string }): Promise<{ id: string; number: string }> {
  return apiRequest("/api/warehouse/cycle-counts", {
    method: "POST",
    body: payload,
  });
}

export async function updateCycleCountTaskLine(id: string, lineId: string, countedQty: number): Promise<void> {
  await apiRequest(`/api/warehouse/cycle-counts/${encodeURIComponent(id)}/lines/${encodeURIComponent(lineId)}`, {
    method: "PATCH",
    body: { countedQty },
  });
}

export async function submitCycleCountTask(id: string): Promise<{ id: string; status: string }> {
  return apiRequest(`/api/warehouse/cycle-counts/${encodeURIComponent(id)}/submit`, {
    method: "POST",
  });
}

export async function approveCycleCountTask(id: string): Promise<void> {
  await apiRequest(`/api/warehouse/cycle-counts/${encodeURIComponent(id)}/approve`, { method: "POST" });
}
export async function cancelCycleCountTask(id: string): Promise<void> {
  await apiRequest(`/api/warehouse/cycle-counts/${encodeURIComponent(id)}/cancel`, { method: "POST" });
}

export async function fetchLocationStock(warehouseId?: string): Promise<WarehouseLocationStockRow[]> {
  requireLiveApi("Warehouse location stock");
  const payload = await apiRequest<{ items: WarehouseLocationStockRow[] }>("/api/warehouse/location-stock", {
    params: warehouseId ? { warehouseId } : undefined,
  });
  return payload.items ?? [];
}
