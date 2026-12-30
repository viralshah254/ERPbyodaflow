import { apiRequest, fetchApiBinary, requireLiveApi } from "./client";
import { mergePdfBlobs, printPdfBlob, printPdfFromApi } from "@/lib/print-pdf";
import { fileToBase64 } from "./documents";

export type JoySalesOrder = {
  id: string;
  number: string;
  date?: string;
  partyId?: string;
  total?: number;
  lineCount?: number;
};

export type JoyPickLine = {
  productId: string;
  name: string;
  sku?: string;
  unit?: string;
  orderedQty: number;
  pickedQty: number;
  allocations?: Array<{ salesOrderId: string; salesOrderNumber?: string; orderedQty: number; pickedQty: number }>;
};

export type JoyPickList = {
  id: string;
  number?: string;
  date: string;
  routeName: string;
  vehicleNumber: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  status: "DRAFT" | "TRANSFERRED";
  lines: JoyPickLine[];
  dispatchNoteId?: string;
  transferId?: string;
  emailedTo?: string;
};

export const ROUTE_WHERE_NOW = [
  "Still on the vehicle",
  "Back in the route warehouse",
  "Returned to dispatch",
  "Damaged",
] as const;

export type JoyTallyLine = {
  productId: string;
  name: string;
  picked: number;
  invoiceQty: number;
  deliveryQty: number;
  shortQty: number;
  gap: number;
};

export async function fetchJoySalesOrders(): Promise<JoySalesOrder[]> {
  requireLiveApi("Route pick lists");
  const payload = await apiRequest<{ items: JoySalesOrder[] }>("/api/joy-dispatch/sales-orders");
  return payload.items ?? [];
}

export async function fetchJoyPickLists(): Promise<JoyPickList[]> {
  requireLiveApi("Route pick lists");
  const payload = await apiRequest<{ items: JoyPickList[] }>("/api/joy-dispatch/pick-lists");
  return payload.items ?? [];
}

export async function createJoyPickList(input: {
  salesOrderIds: string[];
  date: string;
  routeName: string;
  vehicleNumber: string;
  toWarehouseId: string;
  fromWarehouseId?: string;
}): Promise<JoyPickList> {
  requireLiveApi("Route pick lists");
  return apiRequest("/api/joy-dispatch/pick-lists", { method: "POST", body: input });
}

export async function saveJoyPickedQuantities(
  id: string,
  lines: Array<{ productId: string; pickedQty: number }>
): Promise<JoyPickList> {
  requireLiveApi("Route pick lists");
  return apiRequest(`/api/joy-dispatch/pick-lists/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { lines },
  });
}

export async function verifyJoyPickList(id: string): Promise<{ dispatchNote?: { id: string; number?: string } }> {
  requireLiveApi("Route pick lists");
  return apiRequest(`/api/joy-dispatch/pick-lists/${encodeURIComponent(id)}/verify`, { method: "POST", body: {} });
}

export async function recordJoyShort(id: string, input: { productId: string; quantity: number; whereNow: string; requestId: string }) {
  requireLiveApi("Route pick lists");
  return apiRequest(`/api/joy-dispatch/pick-lists/${encodeURIComponent(id)}/short`, { method: "POST", body: input });
}

export async function recordJoyDamage(
  id: string,
  input: { lines: Array<{ productId: string; quantity: number }>; toWarehouseId?: string; reason?: string; requestId: string }
) {
  requireLiveApi("Route pick lists");
  return apiRequest(`/api/joy-dispatch/pick-lists/${encodeURIComponent(id)}/damage`, { method: "POST", body: input });
}

export async function emailJoyDispatchNote(id: string, to: string) {
  requireLiveApi("Route pick lists");
  return apiRequest<{ sent: boolean }>(`/api/joy-dispatch/pick-lists/${encodeURIComponent(id)}/email`, {
    method: "POST",
    body: { to },
  });
}

export async function fetchJoyPickListTally(id: string): Promise<{ lines: JoyTallyLine[] }> {
  requireLiveApi("Route pick lists");
  return apiRequest(`/api/joy-dispatch/pick-lists/${encodeURIComponent(id)}/tally`);
}

export type JoyMovement = {
  productId?: string;
  quantity?: number;
  type?: string;
  reference?: string;
  documentType?: string;
  otherSide?: string;
};

export type JoyMovementSummary = {
  warehouseId: string;
  from: string;
  to: string;
  inbound: JoyMovement[];
  outbound: JoyMovement[];
  onHand: number;
  reason: string;
};

export type JoyRouteOrderLine = { lineId: string; productId: string; name: string; unit?: string; quantity: number };
export type JoyRouteOrder = {
  id: string;
  number: string;
  customerName: string;
  branchName: string;
  shipTo?: string;
  salesRepName?: string;
  orderedAt?: string;
  lines: JoyRouteOrderLine[];
};
/** `availableQty` and `shortQty` are set only when the pick store cannot cover the orders yet. */
export type JoyRouteProduct = {
  productId: string;
  sku?: string;
  name: string;
  unit?: string;
  orderedQty: number;
  availableQty?: number;
  shortQty?: number;
  /** Pieces in one crate saved on the product. Null when the product has no crate size. */
  piecesPerCrate?: number | null;
};
export type JoyWaitingRoute = {
  warehouseId: string;
  warehouseName: string;
  /** Store these orders are picked from: chosen on the order, else the dispatch store. */
  sourceWarehouseId?: string;
  sourceWarehouseName?: string;
  orderCount: number;
  orders: JoyRouteOrder[];
  /** Reps already on these orders. The loader note starts with them. */
  salesReps?: LoadSalesRep[];
  products: JoyRouteProduct[];
};

export type LoadSalesRep = { id: string; name: string; phone?: string };

export type JoyLoadNoteStatus = "OPEN" | "AWAITING_FINANCE" | "CONFIRMED" | "INVOICING" | "INVOICED" | "CANCELLED";
/** "both" sends the invoice with the delivery note. "delivery_note" leaves the invoice on standby. */
/** A second invoice from extra stock on the truck: the customer took it after all. May carry several products. */
export type JoySecondInvoice = {
  invoiceId: string;
  invoiceNumber?: string;
  /** Missing for a customer who is not on the load: they get a row of their own on the route list. */
  salesOrderId?: string;
  salesOrderNumber?: string;
  partyId?: string;
  customerName?: string;
  shipTo?: string;
  /** The delivery note that goes with it: the order's original one again (REUSED) or one made for it (NEW). */
  deliveryNote?: "REUSED" | "NEW";
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  amount: number;
  recordedAt?: string;
  stockIssued: true;
  invoiceStatus?: string;
  invoiceDate?: string;
  kraSigning?: { status?: string; provider?: string; signedAt?: string };
  lines: Array<{ productId: string; name: string; unit?: string; quantity: number }>;
};

export type JoyLoadDocumentPlan = "both" | "delivery_note";
export type JoyLoadStockLine = { productId: string; neededQty: number; availableQty: number; shortQty: number };
export type JoyLoadAllocation = {
  salesOrderId: string;
  salesOrderNumber: string;
  customerName: string;
  branchName?: string;
  shipTo?: string;
  salesRepName?: string;
  lineId: string;
  orderedQty: number;
  invoiceQty: number;
  /** Left off this order's documents because the pick store had none. */
  outOfStockQty?: number;
  /** What went out to the customer on the delivered delivery note (Naivas). Set when it was marked delivered. */
  deliveredQty?: number;
  /** Delivered minus what the goods received note kept: it stays on the truck as extra stock to account for. */
  truckCutQty?: number;
  /** The delivery note that showed the larger quantity, when the cut was found from one. */
  truckCutFrom?: { deliveryNoteId: string; deliveryNoteNumber?: string; deliveryNoteQty: number };
};
/** Unique sales orders on a pick list, customers A–Z from the API. */
export type JoyLoadNoteOrder = {
  id: string;
  number: string;
  customerName: string;
  branchName?: string;
  shipTo?: string;
  salesRepName?: string;
};
export type JoyLoadNote = {
  id: string;
  number: string;
  date: string;
  createdAt?: string;
  status: JoyLoadNoteStatus;
  truck: string;
  salesReps?: LoadSalesRep[];
  routeWarehouseId: string;
  routeWarehouseName: string;
  fulfilmentWarehouseName: string;
  fulfilmentWarehouseId?: string;
  /** The orders chose the pick store, so it is not the dispatch store. */
  fulfilmentFromOrder?: boolean;
  salesOrderIds: string[];
  /** Customers A–Z with ship-to for the invoices / delivery notes list. */
  orders?: JoyLoadNoteOrder[];
  lines: Array<{
    productId: string;
    sku?: string;
    name: string;
    unit?: string;
    orderedQty: number;
    loadedQty?: number;
    /** Left out of the load because the pick store had none. */
    outOfStockQty?: number;
    /** Pieces in one crate for this pick list. Null leaves crates blank on the printout. */
    piecesPerCrate?: number | null;
    /** True when this pick list leaves the crate cell blank on purpose. */
    crateSkipped?: boolean;
    /** Pieces in one crate stored on the product, for the next load. */
    savedPiecesPerCrate?: number | null;
    allocations: JoyLoadAllocation[];
  }>;
  results: Array<{
    salesOrderId: string;
    invoiceId?: string;
    invoiceNumber?: string;
    invoiceStatus?: string;
    /** Invoice business date (YYYY-MM-DD) for Post & Sign. */
    invoiceDate?: string;
    kraSigning?: { status?: string; provider?: string; signedAt?: string };
    deliveryNoteId?: string;
    deliveryNoteNumber?: string;
    creditNoteId?: string;
    creditNoteNumber?: string;
    stockIssued?: boolean;
    /** The customer takes the delivery note first (Naivas): the invoice waits for their goods received note. */
    deliveryNoteFirst?: boolean;
    /** When the delivery note went out with the goods. Later edits from the goods received note count as extra. */
    deliveredAt?: string;
    deliveredByName?: string;
    /** Its delivery note was cancelled after the stock left: the goods are extra stock on the route to account for. */
    cancelledDeliveryNote?: { id: string; number?: string; at: string; byName?: string };
  }>;
  documentPlan?: JoyLoadDocumentPlan;
  mappingIssues?: Array<{
    productId: string;
    productSku?: string;
    productName?: string;
    description?: string;
    unit: string;
    orders: Array<{ id: string; number: string }>;
  }>;
  valuationIssues?: Array<{ productId: string; name: string; sku?: string }>;
  /** Pick-store stock against what the note still needs. Set until the stock is issued. */
  stock?: JoyLoadStockLine[];
  /** Its stock has to be transferred before delivery notes and invoices can be made. */
  transferRequired?: boolean;
  /** Its one transfer is done: Transfer stock is no longer offered. */
  transferDone?: boolean;
  /** The posted transfer, so its note (with any pick list changes) can be printed any time. */
  stockTransfer?: { id: string; number: string };
  lastError?: string;
  loadedAt?: string;
  invoicedAt?: string;
  departedAt?: string;
  /** Stock on the truck that is on no delivery note or invoice, per product. */
  surplusLines?: JoyLoadSurplusLine[];
  /** What was done with that extra stock. */
  surplus?: JoyLoadSurplusEntry[];
  /** Second invoices to customers from that extra stock, one per invoice, for the route list. */
  secondInvoices?: JoySecondInvoice[];
  /** Delivery notes made from the sales order screen, for orders this pick list has no documents for. */
  outsideDeliveryNotes?: Array<{ salesOrderId: string; deliveryNoteId: string; deliveryNoteNumber?: string; status: string }>;
  /** Credited invoices on this pick list: their credit notes and the invoice that replaced them. */
  invoiceCorrections?: Array<{
    salesOrderId: string;
    invoiceId: string;
    creditNotes: Array<{ id: string; number: string }>;
    correctedInvoice?: { id: string; number: string; status: string; signed: boolean };
  }>;
  /** Goods received notes kept for delivery-note-first customers (Naivas). */
  goodsReceivedNotes?: JoyGoodsReceivedNote[];
  /**
   * Extra stock is accounted for only once every order has its signed invoice (or its delivery note, on a load
   * that sends delivery notes first). Until then it shows, but cannot be recorded.
   */
  accounting?: JoyLoadAccountingReadiness;
  /** Truck stock put back after an older order cut lowered it, with the delivery note that showed it. */
  truckRestored?: Array<{
    productId: string;
    quantity: number;
    restoredAt: string;
    sources: Array<{ salesOrderId: string; salesOrderNumber?: string; deliveryNoteId: string; deliveryNoteNumber?: string; deliveryNoteQty: number; orderQty: number }>;
  }>;
};
export type JoyLoadSurplusOutcome = "RETURNED" | "DAMAGED" | "REP_BILLED" | "REINVOICED" | "CUSTOMER_BILLED";
export type JoyLoadAccountingReadiness = {
  ready: boolean;
  waiting: Array<{ salesOrderId: string; salesOrderNumber: string; customerName: string; needs: "SIGNED_INVOICE" | "DOCUMENTS" }>;
};
export type JoyLoadSurplusLine = {
  productId: string;
  name: string;
  unit?: string;
  loadedQty: number;
  onDocumentsQty: number;
  accountedQty: number;
  /** Credited back into the route store from customers on this load. */
  creditedQty?: number;
  credits?: Array<{ creditNoteId: string; creditNoteNumber: string; customerName?: string; invoiceNumber?: string; quantity: number }>;
  outstandingQty: number;
};
export type JoyLoadSurplusEntry = {
  id: string;
  productId: string;
  name: string;
  unit?: string;
  quantity: number;
  outcome: JoyLoadSurplusOutcome;
  reason?: string;
  warehouseId?: string;
  warehouseName?: string;
  transferId?: string;
  transferNumber?: string;
  salesRepId?: string;
  salesRepName?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  amount?: number;
  /** CUSTOMER_BILLED: the order the second invoice is for, and its first documents. */
  salesOrderId?: string;
  salesOrderNumber?: string;
  customerName?: string;
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  firstInvoiceId?: string;
  firstInvoiceNumber?: string;
  /** CUSTOMER_BILLED on an order: the delivery note on the second invoice, the original again or a new one. */
  secondDeliveryNote?: "REUSED" | "NEW";
  secondDeliveryNoteId?: string;
  secondDeliveryNoteNumber?: string;
  /** CUSTOMER_BILLED to a customer not on the load: where it went. */
  partyId?: string;
  shipTo?: string;
  shipToSiteId?: string;
  recordedBy: string;
  recordedByName?: string;
  recordedAt: string;
};
export type JoySurplusStores = {
  returnStores: Array<{ id: string; name: string; code?: string }>;
  damagedStores: Array<{ id: string; name: string; code?: string }>;
  defaultReturnStoreId?: string;
  defaultDamagedStoreId?: string;
};
export type JoyLoadNotes = {
  trucks: string[];
  dispatchWarehouseName: string;
  dispatchWarehouseId?: string;
  /** Active stores a route load can be picked from. */
  stores?: Array<{ id: string; name: string }>;
  waiting: JoyWaitingRoute[];
  notes: JoyLoadNote[];
};

const LOADS = "Loading notes";

export async function fetchJoyLoadNotes(): Promise<JoyLoadNotes> {
  requireLiveApi(LOADS);
  return apiRequest("/api/joy-dispatch/load-notes");
}

export type JoyProductOrderSortBy = "customer" | "shipTo" | "salesOrder";
export type JoyProductOrderSortDir = "asc" | "desc";

export type JoyProductOrderRow = {
  salesOrderId: string;
  number: string;
  customer: string;
  shipTo?: string;
  salesRep?: string;
  lineId: string;
  quantity: number;
  locked: boolean;
  lockReason?: string;
};

/** Customer rows for one product. Sorted on the server (customer / ship-to / sales order). */
/** One pick list for its page, whatever its age. */
export async function fetchJoyLoadNoteDetail(
  id: string,
): Promise<{ note: JoyLoadNote; dispatchWarehouseName: string; dispatchWarehouseId?: string }> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}`);
}

export type JoyLoadSection = "trucks" | "finance" | "extra" | "all";
export type JoyLoadListView = "notes" | "orders";
export type JoyLoadListQuery = {
  view: JoyLoadListView;
  section: JoyLoadSection;
  from?: string;
  to?: string;
  q?: string;
  salesRep?: string;
  route?: string;
  sort?: string;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};
export type JoyLoadNoteRow = {
  id: string;
  number: string;
  date?: string;
  createdAt?: string;
  truck: string;
  routeName: string;
  stage: string;
  status: string;
  departedAt?: string;
  orderCount: number;
  customers: string[];
  salesReps: string[];
  invoiceCount: number;
  deliveryNoteCount: number;
  /** Extra on the truck to account for now: every order has its signed invoice or delivery note. */
  extraQty: number;
  /** Extra on the truck while orders still wait for documents. */
  extraPendingQty?: number;
  /** Orders still waiting for a signed invoice or delivery note. */
  waitingOrders?: number;
  routeCloseStatus?: string;
};
export type JoyLoadOrderRow = {
  noteId: string;
  noteNumber: string;
  date?: string;
  truck: string;
  routeName: string;
  stage: string;
  salesOrderId: string;
  salesOrderNumber: string;
  customerName: string;
  shipTo?: string;
  salesRep?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  creditNoteNumber?: string;
  /** Second invoices on this order, from extra stock on the truck. */
  extraInvoices?: Array<{ id: string; number: string }>;
  extraQty: number;
};
export type JoyLoadListPage<T> = {
  view: JoyLoadListView;
  section: JoyLoadSection;
  sort: string;
  dir: "asc" | "desc";
  items: T[];
  page: number;
  pageSize: number;
  pages: number;
  total: number;
  counts: Record<JoyLoadSection, number>;
  facets: { salesReps: string[]; routes: string[] };
  truncated: boolean;
};

/** Route loads by date: searched, filtered, sorted and paged on the server. */
export async function searchJoyLoadNotes(
  query: JoyLoadListQuery,
): Promise<JoyLoadListPage<JoyLoadNoteRow> | JoyLoadListPage<JoyLoadOrderRow>> {
  requireLiveApi(LOADS);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return apiRequest(`/api/joy-dispatch/load-notes-search?${params.toString()}`);
}

export async function fetchJoyProductOrders(input: {
  productId: string;
  noteId?: string;
  warehouseId?: string;
  sourceWarehouseId?: string;
  sortBy?: JoyProductOrderSortBy;
  sortDir?: JoyProductOrderSortDir;
}): Promise<{ items: JoyProductOrderRow[]; sortBy: JoyProductOrderSortBy; sortDir: JoyProductOrderSortDir }> {
  requireLiveApi(LOADS);
  const params = new URLSearchParams();
  params.set("productId", input.productId);
  if (input.noteId) params.set("noteId", input.noteId);
  if (input.warehouseId) params.set("warehouseId", input.warehouseId);
  if (input.sourceWarehouseId) params.set("sourceWarehouseId", input.sourceWarehouseId);
  if (input.sortBy) params.set("sortBy", input.sortBy);
  if (input.sortDir) params.set("sortDir", input.sortDir);
  return apiRequest(`/api/joy-dispatch/product-orders?${params.toString()}`);
}

export type JoyHandoffLoadNote = {
  id: string;
  number: string;
  status: JoyLoadNoteStatus;
  routeWarehouseId: string;
  /** Documents exist and the truck has not been marked as left. */
};

export async function fetchJoyLoadNoteForOrder(
  salesOrderId: string
): Promise<{ note: JoyHandoffLoadNote | null }> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/by-order/${encodeURIComponent(salesOrderId)}`);
}

export async function fetchJoyLoadNoteForDeliveryNote(
  deliveryNoteId: string
): Promise<{ note: JoyHandoffLoadNote | null }> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/by-delivery-note/${encodeURIComponent(deliveryNoteId)}`);
}

export async function createJoyLoadNote(input: {
  warehouseId: string;
  truck: string;
  sourceWarehouseId?: string;
  salesRepIds?: string[];
  crateSizes?: Array<{ productId: string; piecesPerCrate: number | null }>;
}): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest("/api/joy-dispatch/load-notes", { method: "POST", body: input });
}

/** Saves pieces-per-crate on the products. The next load starts from these counts. */
export async function saveJoyCrateSizes(
  items: Array<{ productId: string; piecesPerCrate: number }>,
): Promise<{ saved: number }> {
  requireLiveApi(LOADS);
  return apiRequest("/api/joy-dispatch/crate-sizes", { method: "PUT", body: { items } });
}

/** Writes the quantity onto that sales order, and onto the pick list while it is still open. */
export async function setJoyOrderLineQuantity(
  salesOrderId: string,
  lineId: string,
  quantity: number,
): Promise<{ salesOrderId: string; lineId: string; quantity: number; salesOrderUpdated?: boolean }> {
  requireLiveApi(LOADS);
  return apiRequest(
    `/api/joy-dispatch/sales-orders/${encodeURIComponent(salesOrderId)}/lines/${encodeURIComponent(lineId)}`,
    { method: "PUT", body: { quantity } },
  );
}

/** Crate sizes for this pick list. Set saveOnProduct to also keep filled counts on the products. */
export async function setJoyLoadCrateSizes(
  id: string,
  items: Array<{ productId: string; piecesPerCrate: number | null }>,
  saveOnProduct = false,
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/crate-sizes`, {
    method: "PUT",
    body: { items, saveOnProduct },
  });
}

/** Blank `toWarehouseId` moves the orders back to the dispatch store. */
export async function setJoyRouteSourceStore(input: {
  warehouseId: string; sourceWarehouseId?: string; toWarehouseId: string;
}): Promise<{ moved: number }> {
  requireLiveApi(LOADS);
  return apiRequest("/api/joy-dispatch/waiting-routes/source-store", { method: "PUT", body: input });
}

export async function setJoyLoadSalesReps(id: string, salesRepIds: string[]): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/sales-reps`, { method: "PUT", body: { salesRepIds } });
}

export async function allocateJoyLoad(
  id: string,
  allocations: Array<{ salesOrderId: string; lineId: string; quantity: number }>,
  documents: JoyLoadDocumentPlan = "both"
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/allocate`, { method: "POST", body: { allocations, documents } });
}

export async function createJoyDeliveryNotes(
  id: string,
  salesOrderId?: string,
  opts?: { date?: string },
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/delivery-notes`, {
    method: "POST",
    body: {
      ...(salesOrderId ? { salesOrderId } : {}),
      ...(opts?.date ? { date: opts.date } : {}),
    },
  });
}

export async function generateJoyInvoices(
  id: string,
  salesOrderId?: string,
  opts?: { date?: string },
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/invoices`, {
    method: "POST",
    body: {
      ...(salesOrderId ? { salesOrderId } : {}),
      ...(opts?.date ? { date: opts.date } : {}),
    },
  });
}

/** Invoices for the confirmed load, with delivery notes unless the route sends invoices only. */
/** Send the route without what the pick store does not have. Orders that already have documents keep theirs. */
export async function leaveOutJoyShortStock(id: string): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/leave-out-short`, { method: "POST" });
}

/** Stores for extra truck stock: sellable stores for returns, damaged stores, and the defaults. */
export async function fetchJoySurplusStores(): Promise<JoySurplusStores> {
  requireLiveApi(LOADS);
  return apiRequest("/api/joy-dispatch/surplus-stores");
}

/** Which delivery note goes with a second invoice on an order: the original one again, or a new one. */
export type JoySecondDeliveryNoteChoice = "REUSE" | "NEW";

/** Account for extra stock of one product on the truck: returned, damaged, or billed to a sales rep. */
export async function accountForJoyLoadSurplus(
  id: string,
  input: {
    productId: string;
    reason?: string;
    entries: Array<{
      outcome: JoyLoadSurplusOutcome;
      quantity: number;
      warehouseId?: string;
      salesRepId?: string;
      salesOrderId?: string;
      /** CUSTOMER_BILLED: the order's original delivery note on the second invoice, or a new delivery note for it. */
      deliveryNote?: JoySecondDeliveryNoteChoice;
    }>;
  },
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/surplus`, { method: "POST", body: input });
}

/**
 * The customer took several products of the extra stock: one invoice for all of them. With salesOrderId it is a
 * second invoice on their order on this load; with partyId it goes to a customer not on the load, at their own
 * price list, shipped to shipTo (a branch picked, or typed; empty means the customer's name).
 */
export async function invoiceJoyLoadSurplusToCustomer(
  id: string,
  input: {
    salesOrderId?: string;
    partyId?: string;
    shipTo?: string;
    shipToSiteId?: string;
    /** With salesOrderId: the order's original delivery note on the invoice, or a new delivery note for it. */
    deliveryNote?: JoySecondDeliveryNoteChoice;
    reason?: string;
    lines: Array<{ productId: string; quantity: number }>;
  },
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/surplus/customer-invoice`, { method: "POST", body: input });
}

export type RouteStockMovementKind =
  | "LOADED" | "DELIVERED" | "CREDITED" | "RETURNED" | "DAMAGED" | "REP_BILLED" | "CUSTOMER_BILLED" | "REINVOICED";
export type RouteStockMovement = {
  kind: RouteStockMovementKind;
  label: string;
  customerName?: string;
  salesOrderNumber?: string;
  salesRep?: string;
  documents: Array<{ type: string; id?: string; number: string }>;
  stockIn: number;
  stockOut: number;
  note?: string;
  amount?: number;
  recordedBy?: string;
  recordedAt?: string;
};
export type RouteStockProduct = {
  productId: string;
  sku?: string;
  name: string;
  unit?: string;
  stockIn: number;
  stockOut: number;
  balance: number;
  accounted: number;
  hasIssue: boolean;
  movements: RouteStockMovement[];
};
export type RouteStockLoad = {
  id: string;
  number: string;
  date?: string;
  truck: string;
  routeName: string;
  stage: string;
  salesReps: string[];
  ready: boolean;
  waitingOrders: number;
  closed: boolean;
  products: RouteStockProduct[];
  totals: { stockIn: number; stockOut: number; balance: number; accounted: number; repBilled: number; customerBilled: number };
};
export type RouteStockReport = {
  loads: RouteStockLoad[];
  truncated: boolean;
  facets: { routes: string[]; salesReps: string[]; products: Array<{ productId: string; sku?: string; name: string; hasIssue: boolean }> };
};
export type RouteStockReportQuery = {
  from?: string;
  to?: string;
  route?: string;
  salesRep?: string;
  noteId?: string;
  product?: string;
  issuesOnly?: boolean;
};

/** Stock in and out of each truck, product by product: loads, deliveries, credits and what was accounted for. */
export async function fetchRouteStockReport(query: RouteStockReportQuery): Promise<RouteStockReport> {
  requireLiveApi(LOADS);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "" || value === false) continue;
    params.set(key, value === true ? "1" : String(value));
  }
  return apiRequest(`/api/joy-dispatch/route-stock-report?${params.toString()}`);
}

/** Move pick-list shortfalls from DISPATCH into the route store and post the transfer now. */
export async function transferJoyLoadStock(id: string): Promise<{
  transfer: { id: string; number?: string; status?: string };
  note: JoyLoadNote;
}> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/transfer`, { method: "POST", body: {} });
}

export async function createJoyRouteDocuments(
  id: string,
  opts: { deliveryNotes: boolean; salesOrderId?: string; salesOrderIds?: string[]; date?: string }
): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/documents`, {
    method: "POST",
    body: {
      deliveryNotes: opts.deliveryNotes,
      ...(opts.salesOrderId ? { salesOrderId: opts.salesOrderId } : {}),
      ...(opts.salesOrderIds?.length ? { salesOrderIds: opts.salesOrderIds } : {}),
      ...(opts.date ? { date: opts.date } : {}),
    },
  });
}

/** Sign and post every open invoice on this pick list in one request. */
export async function signPostJoyLoadInvoices(
  id: string,
  opts?: { date?: string; salesOrderIds?: string[] },
): Promise<{
  note: JoyLoadNote;
  posted: number;
  skipped: number;
  failed: Array<{ invoiceId: string; invoiceNumber?: string; salesOrderId?: string; error: string }>;
}> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/sign-post`, {
    method: "POST",
    body: {
      ...(opts?.date ? { date: opts.date } : {}),
      ...(opts?.salesOrderIds?.length ? { salesOrderIds: opts.salesOrderIds } : {}),
    },
  });
}

export async function cancelJoyLoadNote(id: string): Promise<JoyLoadNote> {
  requireLiveApi(LOADS);
  return apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/cancel`, { method: "POST", body: {} });
}


/** Opens the browser print dialog for the loader note (no file download). */
export function printJoyLoadNotePdf(
  note: { id: string; number: string },
  onError: (message: string) => void,
  beforeFetch?: () => Promise<void>,
) {
  requireLiveApi(LOADS);
  return printPdfFromApi(`/api/joy-dispatch/load-notes/${encodeURIComponent(note.id)}/pdf`, {
    title: note.number,
    onError: (message) => onError(message || "Could not print the pick list."),
    beforeFetch,
  });
}

export type JoyPrintableInvoice = { invoiceId: string; invoiceNumber?: string };

/** How many invoice PDFs to build at once: fast, without hammering the API. */
const INVOICE_PDF_CONCURRENCY = 4;

async function fetchInvoicePdfWithRetry(invoiceId: string): Promise<Blob | null> {
  const path = `/api/documents/invoice/${encodeURIComponent(invoiceId)}/pdf`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const blob = await fetchApiBinary(path);
      if (blob && blob.size > 0) return blob;
    } catch {
      // network blip: retry once below
    }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

/**
 * Download every invoice PDF for a load, in list order, a few at a time.
 * Throws naming the invoices that still failed after one retry, so nothing is
 * silently missing from the printed bundle.
 */
export async function fetchJoyLoadInvoicePdfs(
  invoices: JoyPrintableInvoice[],
  onProgress?: (done: number, total: number) => void,
): Promise<Blob[]> {
  requireLiveApi(LOADS);
  const unique = new Map<string, JoyPrintableInvoice>();
  for (const row of invoices) {
    const id = row.invoiceId?.trim();
    if (id && !unique.has(id)) unique.set(id, { ...row, invoiceId: id });
  }
  const list = [...unique.values()];
  if (!list.length) throw new Error("No posted or signed invoices to print on this pick list.");

  const blobs: Array<Blob | null> = new Array(list.length).fill(null);
  let next = 0;
  let done = 0;
  onProgress?.(0, list.length);
  const worker = async () => {
    while (next < list.length) {
      const index = next++;
      blobs[index] = await fetchInvoicePdfWithRetry(list[index].invoiceId);
      done += 1;
      onProgress?.(done, list.length);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(INVOICE_PDF_CONCURRENCY, list.length) }, worker),
  );

  const failed = list.filter((_, i) => !blobs[i]).map((row) => row.invoiceNumber || row.invoiceId);
  if (failed.length) {
    const shown = failed.slice(0, 5).join(", ");
    const more = failed.length > 5 ? ` and ${failed.length - 5} more` : "";
    throw new Error(`Could not load ${shown}${more} for printing. Nothing was printed; try again.`);
  }
  return blobs as Blob[];
}

/** Merge already-downloaded invoice PDFs (each repeated `copies` times) and open one print dialog. */
export async function printJoyLoadInvoiceBlobs(
  note: { number: string },
  blobs: Blob[],
  copies: number,
  onError: (message: string) => void,
): Promise<boolean> {
  const merged = await mergePdfBlobs(blobs, copies);
  return printPdfBlob(merged, {
    title: `${note.number} · ${blobs.length} invoice${blobs.length === 1 ? "" : "s"}`,
    onError,
  });
}

export async function fetchJoyMovementSummary(warehouseId: string, from: string, to: string) {
  requireLiveApi("Warehouse movement summary");
  const params = new URLSearchParams({ warehouseId, from, to });
  return apiRequest<JoyMovementSummary>(`/api/joy-dispatch/movement-summary?${params.toString()}`);
}

export async function reviewJoyMovementSummary(input: {
  warehouseId: string;
  from: string;
  to: string;
  reason?: string;
}) {
  requireLiveApi("Warehouse movement summary");
  return apiRequest("/api/joy-dispatch/movement-summary/review", { method: "POST", body: input });
}

/** Whether a route order can still change on its delivery note, pick list and draft invoice. */
export type JoyRouteOrderEditState = {
  onRoute: boolean;
  editable?: boolean;
  reason?: string;
  pickListNumber?: string;
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  /** A delivery-note-first order (Naivas) not yet delivered: an edit must say goods received note or correction. */
  awaitingDelivery?: boolean;
};

/** A goods received note file kept on the delivery note (first invoice) or on a second invoice. */
export type JoyGoodsReceivedNote = {
  id: string;
  salesOrderId: string;
  salesOrderNumber?: string;
  customerName?: string;
  docType: "delivery-note" | "invoice";
  docId: string;
  docNumber?: string;
  purpose: "FIRST" | "SECOND";
  reference?: string;
  fileName: string;
  contentType?: string;
  sizeBytes?: number;
  uploadedByName?: string;
  uploadedAt: string;
};

/** Upload the customer's goods received note. With invoiceId it goes with that second invoice. */
export async function uploadJoyGoodsReceivedNote(
  noteId: string,
  input: { salesOrderId: string; invoiceId?: string; reference?: string; file: File },
): Promise<void> {
  requireLiveApi(LOADS);
  const content = await fileToBase64(input.file);
  await apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(noteId)}/goods-received-notes`, {
    method: "POST",
    body: {
      salesOrderId: input.salesOrderId,
      ...(input.invoiceId ? { invoiceId: input.invoiceId } : {}),
      ...(input.reference?.trim() ? { reference: input.reference.trim() } : {}),
      fileName: input.file.name,
      contentType: input.file.type || "application/octet-stream",
      content,
    },
  });
}

/** Whether a route delivery note is for a customer who takes it first (Naivas), and whether it went out. */
export type JoyDeliveryNoteDeliveryState =
  | { onRoute: false }
  | {
      onRoute: true;
      noteId: string;
      pickListNumber: string;
      salesOrderId: string;
      deliveryNoteFirst: boolean;
      deliveryNoteNumber?: string;
      deliveredAt?: string;
      deliveredByName?: string;
      /** Create issued the stock: only then can the goods received note be recorded. */
      stockIssued?: boolean;
      invoiceNumber?: string;
      /** The invoice is signed or posted: a difference from the goods received note is a credit note now. */
      invoiceLocked?: boolean;
      goodsReceivedNotes?: JoyGoodsReceivedNote[];
      /** Transfer stock was posted for the load: with its stock issued, the delivery note went with the goods. */
      stockTransferred?: boolean;
      /** Marked delivered and then edited (its goods received note): it can go back to the delivery note as delivered. */
      changedSinceDelivered?: boolean;
    };

export async function fetchJoyDeliveryNoteDelivery(deliveryNoteId: string): Promise<JoyDeliveryNoteDeliveryState> {
  requireLiveApi("Route orders");
  return apiRequest<JoyDeliveryNoteDeliveryState>(`/api/joy-dispatch/delivery-notes/${encodeURIComponent(deliveryNoteId)}/delivery`);
}

/** The delivery note went out as it is now. Changes after this (from the goods received note) count as extra on the truck. */
export async function markJoyDeliveryNoteDelivered(deliveryNoteId: string): Promise<JoyDeliveryNoteDeliveryState> {
  requireLiveApi("Route orders");
  return apiRequest<JoyDeliveryNoteDeliveryState>(`/api/joy-dispatch/delivery-notes/${encodeURIComponent(deliveryNoteId)}/delivered`, { method: "POST", body: {} });
}

/** Mark delivered from the pick list, for one order or every delivery-note-first order on it. */
export async function markJoyLoadOrderDelivered(id: string, salesOrderId?: string): Promise<void> {
  requireLiveApi(LOADS);
  await apiRequest(`/api/joy-dispatch/load-notes/${encodeURIComponent(id)}/delivered`, {
    method: "POST",
    body: salesOrderId ? { salesOrderId } : {},
  });
}

export async function fetchJoyRouteOrderEditState(salesOrderId: string): Promise<JoyRouteOrderEditState> {
  requireLiveApi("Route orders");
  return apiRequest<JoyRouteOrderEditState>(`/api/joy-dispatch/sales-orders/${encodeURIComponent(salesOrderId)}/route-edit`);
}

/** The pick list a credit note's stock goes back to, when its invoice was made on a route load. */
export type JoyRouteCreditTarget = {
  loadNoteId: string;
  number: string;
  truck?: string;
  routeWarehouseId: string;
  routeWarehouseName: string;
  closed: boolean;
};

export async function fetchJoyRouteCreditTarget(creditNoteId: string): Promise<JoyRouteCreditTarget | null> {
  requireLiveApi("Route credit notes");
  const payload = await apiRequest<{ target: JoyRouteCreditTarget | null }>(`/api/joy-dispatch/credit-notes/${encodeURIComponent(creditNoteId)}/route`);
  return payload.target ?? null;
}
