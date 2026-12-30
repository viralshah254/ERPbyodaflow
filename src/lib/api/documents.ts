import type { JoyRouteOrderInput, JoyRouteSnapshot } from "./joy-route-orders";
import { docIdPathSegment } from "@/lib/documents/doc-id-path";
import type { DocTypeKey } from "@/config/documents/types";
import type {
  DocListRow,
  DocumentDetailRecord,
  DocumentStatusActor,
  DocumentTimelineEntry,
} from "@/lib/types/documents";
import { resolveDocumentCreatedByName } from "@/lib/documents/resolve-created-by-name";
import type { KraSigningRecord } from "@/lib/kra/kra-signing";
import { apiRequest, downloadFile, isApiConfigured, requireLiveApi } from "./client";
import type { DownloadProgressUpdate } from "./client";
import { printPdfFromApi } from "@/lib/print-pdf";

type BackendDocumentLine = {
  id?: string;
  description?: string;
  productId?: string;
  productName?: string;
  productSku?: string;
  productSize?: string;
  productBarcode?: string;
  odaflowPackSize?: string;
  odaflowBarcode?: string;
  packagingMissing?: boolean;
  accountId?: string;
  accountName?: string;
  accountCode?: string;
  qty?: number;
  quantity?: number;
  unit?: string;
  packing?: string;
  unitPrice?: number;
  /** Line discount percent when offered on the price tag / order. */
  discount?: number;
  tax?: number;
  amount?: number;
  sourceDocumentId?: string;
  sourceDocumentType?: DocTypeKey;
  sourceLineId?: string;
  sourceQuantity?: number;
  creditCapacity?: { credited: number; reserved: number; available: number };
  convertedQuantity?: number;
  remainingQuantity?: number;
  taxCodeId?: string;
  effectiveTaxCodeId?: string;
  taxCodeCode?: string;
  taxCodeName?: string;
  taxRate?: number;
  /** Line gross weight (kg); used as POD baseline for weight variance. */
  weightKg?: number;
  receivedWeightKg?: number;
  orderedWeightKg?: number;
  receiptVarianceKg?: number;
  orderedQuantity?: number;
};

type BackendAttachment = {
  id: string;
  name: string;
  size?: string;
};

type BackendComment = {
  id: string;
  author?: string;
  at: string;
  body: string;
};

type BackendTimelineEntry = {
  id: string;
  action: string;
  by: string;
  at: string;
  note?: string;
  requesterBy?: string;
};

type BackendPodConfirmationLine = {
  lineId: string;
  qtyShipped: number;
  qtyReceived: number;
  varianceReason?: string;
  receivedWeightKg?: number;
  varianceEvidenceAttachmentIds?: string[];
};

type BackendPodConfirmation = {
  confirmedAt: string | Date;
  confirmedByUserId?: string;
  receiverName?: string;
  receiverPhone?: string;
  receiverSignatureAttachmentId?: string;
  dispatcherName?: string;
  dispatcherSignatureAttachmentId?: string;
  note?: string;
  lines: BackendPodConfirmationLine[];
  source?: "mobile" | "signed_copy" | "desk";
  signedCopyAttachmentId?: string;
  evidenceVerification?: {
    status: "pending" | "passed" | "failed" | "skipped";
    reason?: string;
    checkedAt?: string | Date;
    method?: "human" | "ai" | "none";
  };
};

type BackendDispatchPickupLine = {
  lineId: string;
  loadedWeightKg: number;
  varianceReason?: string;
};

type BackendDispatchPickup = {
  dispatchedAt: string | Date;
  dispatchedByUserId?: string;
  dispatcherName: string;
  signatureAttachmentId: string;
  lines: BackendDispatchPickupLine[];
};

type BackendDeliveryCheckIn = {
  checkedInAt: string | Date;
  checkedInByUserId?: string;
  latitude: number;
  longitude: number;
  distanceM: number;
  withinGeofence: boolean;
  geofenceRadiusM: number;
};

type BackendWarehouseDrop = {
  droppedAt: string | Date;
  droppedByUserId?: string;
  dispatcherName: string;
  signatureAttachmentId: string;
  warehouseId: string;
  note?: string;
  lines: Array<{ lineId: string; droppedWeightKg: number; varianceReason?: string }>;
  draftGrnId?: string;
  receivedAt?: string | Date;
  receivedByUserId?: string;
};

type BackendDocumentDetail = {
  accountingDate?: string; costPostingDate?: string;
  adjustmentEffect?: DocumentDetailRecord["adjustmentEffect"];
  returnReason?: string;
  complaintCredit?: boolean;
  customerReturnNumber?: string;
  stockAccountingVersion?: number;
  companyAverageCosting?: boolean;
  goodsReturnsAllowed?: boolean;
  id: string;
  number: string;
  date: string;
  partyId?: string;
  party?: string;
  branchId?: string;
  warehouseId?: string;
  priceListId?: string;
  priceListName?: string;
  taxConfigId?: string;
  linesAreTaxInclusive?: boolean;
  total?: number;
  currency?: string;
  exchangeRate?: number;
  status: string;
  statusActor?: DocumentStatusActor | null;
  createdByName?: string;
  availableActions?: Array<"submit" | "approve" | "post" | "cancel" | "reverse">;
  availableConversionTargets?: DocTypeKey[];
  invoiceEditLock?: { invoiceId: string; invoiceNumber: string; signed: boolean };
  outputTemplateId?: string;
  packagingBlockingConversion?: boolean;
  packagingMissingLines?: Array<{
    productId: string;
    unit: string;
    description?: string;
    productName?: string;
    productSku?: string;
  }>;
  subtotal?: number;
  discount?: number;
  tax?: number;
  lines?: BackendDocumentLine[];
  sourceDocument?: {
    id: string;
    typeKey: DocTypeKey;
    number: string;
    status: string;
    date: string;
    total?: number;
    /** KRA control unit invoice number of a source invoice (null when it has none, e.g. Sage imports). */
    cuInvoiceNumber?: string | null;
  } | null;
  coveredInvoices?: Array<{
    id: string;
    typeKey?: DocTypeKey;
    number: string;
    status?: string;
    date?: string;
    total?: number;
    currency?: string;
  }>;
  linkedDeliveries?: Array<{ id: string; number: string; status: string }>;
  relatedDocuments?: Array<{
    id: string;
    typeKey: DocTypeKey;
    number: string;
    status: string;
    date: string;
    total?: number;
  }>;
  attachments?: BackendAttachment[];
  comments?: BackendComment[];
  approvalHistory?: BackendTimelineEntry[];
  auditHistory?: BackendTimelineEntry[];
  emailedAt?: string;
  emailedTo?: string;
  notes?: string;
  customerLpoNumber?: string;
  supplierInvoiceNumber?: string | null;
  supplierCuInvoiceNumber?: string | null;
  dueDate?: string;
  paymentStatus?: "UNPAID" | "PARTIALLY_PAID" | "PAID";
  paidAmount?: number;
  openAmount?: number;
  isOverdue?: boolean;
  documentChain?: ChainNode[];
  podConfirmation?: BackendPodConfirmation;
  dispatchPickup?: BackendDispatchPickup;
  deliveryCheckIn?: BackendDeliveryCheckIn;
  warehouseDrop?: BackendWarehouseDrop;
  dispatchAmendEligibility?: { allowed: boolean; reason?: string };
  fiscalState?: string;
  fiscalAttemptId?: string;
  kraSigning?: KraSigningRecord | null;
  /** Credit/debit note: original invoice CU number typed from the Sage copy (signing reference). */
  kraRelatedCuInvoiceNumber?: string;
  salesFlow?: DocumentDetailRecord["salesFlow"];
  orderChannel?: string;
  retailPaymentMethod?: "CASH" | "CHEQUE" | "MPESA" | "BANK_TRANSFER";
  retailMpesaRef?: string;
  externalSource?: string;
  externalOrderId?: string;
  odaflowChannel?: string;
  odaflowOrderTitle?: string;
  odaflowSalesRepName?: string;
  odaflowSalesRepPhone?: string;
  odaflowSourcePdfUrl?: string;
  odaflowCustomerId?: string;
  odaflowCustomerName?: string;
  deliveryAddress?: string;
  shipToSiteId?: string;
  sourceWarehouseId?: string;
  joyRoute?: JoyRouteSnapshot;
  createdAt?: string;
};

type ChainNode = {
  id: string;
  number: string;
  typeKey: string;
  status: string;
  total?: number;
  date?: string;
  children: ChainNode[];
};

type BackendDocumentListItem = {
  /** Credit notes: returned note (RT) raised for a customer complaint, its reason and the customer's return number. */
  complaintCredit?: boolean;
  returnReason?: string;
  returnReasonLabel?: string;
  customerReturnNumber?: string;
  balance?: number;
  dueDate?: string;
  overdue?: boolean;
  id: string;
  number: string;
  date: string;
  createdAt?: string;
  party?: string;
  partyId?: string;
  total?: number;
  currency?: string;
  exchangeRate?: number;
  landedAllocated?: number;
  landedBreakdown?: Array<{ label: string; amount: number }>;
  economicTotal?: number;
  isLandedCostBill?: boolean;
  costNumber?: string;
  costType?: string;
  costReference?: string;
  sourceGrnId?: string;
  sourceGrnNumber?: string;
  allocationId?: string;
  lineIndex?: number;
  costAttachments?: Array<{ id: string; fileName: string; contentType?: string }>;
  linkedBillId?: string;
  linkedBillNumber?: string;
  linkedShipmentCosts?: Array<{
    costNumber: string;
    costType: string;
    costReference?: string;
    amount: number;
    currency: string;
    billId?: string;
    billNumber?: string;
    billStatus?: string;
    allocationId: string;
    lineIndex: number;
    attachments?: Array<{ id: string; fileName: string; contentType?: string }>;
  }>;
  totalWeightKg?: number;
  status: string;
  warehouse?: string;
  warehouseId?: string;
  poRef?: string;
  reference?: string;
  supplierInvoiceNumber?: string;
  supplierCuInvoiceNumber?: string;
  cuInvoiceNumber?: string;
  pendingApprovalReason?: string;
  kraSigning?: KraSigningRecord | null;
  salesRepName?: string;
  salesRepId?: string;
  routeName?: string;
  routeId?: string;
  shipTo?: string;
  sourceWarehouse?: string;
  sourceWarehouseId?: string;
};

type BackendDocumentListResponse = {
  items: BackendDocumentListItem[];
  total?: number;
  limit?: number;
  offset?: number;
  hasMore?: boolean;
  nextCursor?: string | null;
};

export type DocumentDraftPayload = {
  /** Draft invoices only: a typed invoice number. */
  number?: string;
  adjustmentEffect?: DocumentDetailRecord["adjustmentEffect"];
  date: string;
  branchId?: string;
  partyId?: string;
  warehouseId?: string;
  /** Route sales order: store to pick from. Blank means the dispatch store. */
  sourceWarehouseId?: string;
  joyRouteOrder?: JoyRouteOrderInput;
  /** Customer price tag / price list used for sales lines. */
  priceListId?: string;
  /** Tax tag (VAT configuration) applied to the document lines. */
  taxConfigId?: string;
  /** Existing supplier bill chosen on an FMCG goods receipt. */
  linkedSupplierBillId?: string;
  poRef?: string;
  reference?: string;
  /** Customer's L.P.O. number. Blank clears it. */
  customerLpoNumber?: string;
  supplierInvoiceNumber?: string;
  supplierCuInvoiceNumber?: string;
  dueDate?: string;
  sourceDocumentId?: string;
  sourceDocumentType?: DocTypeKey;
  sourceDocumentNumber?: string;
  /** Bakery credit notes: invoices this credit covers. */
  coveredInvoiceIds?: string[];
  returnResolution?: "LINKED_SOURCE" | "AMBIGUOUS_ACCEPTED";
  returnReason?: string;
  /** Credit note from the Credit notes screen for a customer complaint (expiry, mould, damages). */
  complaintCredit?: boolean;
  /** Returned notes: the customer's own return number. Blank clears it. */
  customerReturnNumber?: string;
  lines: Array<{
    productId?: string;
    description?: string;
    quantity?: number;
    unit?: string;
    unitPrice?: number;
    pricedUnitsPer?: number;
    discount?: number;
    taxCodeId?: string;
    tax?: number;
    amount?: number;
    debit?: number;
    credit?: number;
    sourceLineId?: string;
    lineId?: string;
  }>;
  subtotal?: number;
  discount?: number;
  tax?: number;
  total: number;
  currency?: string;
  /** Deliver-to text. Modern trade: the branch. Direct: the customer location. */
  deliveryAddress?: string;
  shipToSiteId?: string | null;
  /** Document currency → base currency. From exchange rate API or user override. */
  exchangeRate?: number;
  linesAreTaxInclusive?: boolean;
  outputTemplateId?: string;
  odaflowMappingCorrections?: import("@/lib/odaflow-mapping-corrections").OdaflowMappingCorrectionsPayload;
  /** Delivery note edits: why the note changed. */
  editReason?: string;
  /** Naivas-type route order not yet delivered: the change is from the goods received note, or a correction. */
  routeDeliveryKind?: "GOODS_RECEIVED" | "CORRECTION";
};

export type PurchaseOrderLookupOption = {
  id: string;
  label: string;
  description?: string;
  status: string;
  partyId?: string;
  date?: string;
  currency?: string;
  total?: number;
};

/** Search purchase orders for pickers. Pass `status` to filter (e.g. "APPROVED" or comma-separated "APPROVED,RECEIVED"). Pass `excludeWithCashDisbursement: true` to hide POs that already have a cash disbursement. */
export async function searchPurchaseOrderLookupApi(
  query: string,
  options?: { status?: string; excludeWithCashDisbursement?: boolean }
): Promise<PurchaseOrderLookupOption[]> {
  if (!isApiConfigured()) return [];
  const params = new URLSearchParams({ limit: "20" });
  if (query.trim()) params.set("search", query.trim());
  if (options?.status) params.set("status", options.status);
  if (options?.excludeWithCashDisbursement) params.set("excludeWithCashDisbursement", "1");
  const payload = await apiRequest<{
    items: Array<{
      id: string;
      number: string;
      label: string;
      status: string;
      partyId?: string;
      date?: string;
      currency?: string;
      total?: number;
      reference?: string;
    }>;
  }>(`/api/documents/purchase-order/lookup?${params.toString()}`);
  return (payload.items ?? []).map((item) => ({
    id: item.id,
    label: item.label || item.number,
    description: [item.date ? new Date(item.date).toLocaleDateString() : null, item.currency]
      .filter(Boolean)
      .join(" · ") || undefined,
    status: item.status,
    partyId: item.partyId,
    date: item.date,
    currency: item.currency,
    total: item.total,
  }));
}

export type DocumentConvertPayload = {
  targetType: DocTypeKey;
  date?: string;
  dueDate?: string;
  branchId?: string;
  partyId?: string;
  warehouseId?: string;
  poRef?: string;
  reference?: string;
  /** Supplier bills: the number on the supplier's own invoice. */
  supplierInvoiceNumber?: string;
  currency?: string;
  outputTemplateId?: string;
  lines?: Array<{ sourceLineId?: string; quantity?: number }>;
  /** Credit note from an invoice (org flag uncostedReturns): stock effect and reason for the new draft. */
  adjustmentEffect?: "PRICE_DECREASE" | "PHYSICAL_RETURN";
  returnReason?: string;
};

export type DocumentPostingPreviewLine = {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo: string;
};

function mapTimeline(entries?: BackendTimelineEntry[]): DocumentTimelineEntry[] {
  return (entries ?? []).map((entry) => ({
    id: entry.id,
    action: entry.action,
    by: entry.by,
    at: new Date(entry.at).toLocaleString(),
    requesterBy: entry.requesterBy,
  }));
}

function mapDocumentDetail(
  type: DocTypeKey,
  payload: BackendDocumentDetail
): DocumentDetailRecord {
  const lineTotal = (payload.lines ?? []).reduce((sum, line) => sum + (line.amount ?? 0), 0);
  const resolvedTotal =
    (typeof payload.total === "number" && payload.total > 0)
      ? payload.total
      : lineTotal > 0
        ? lineTotal
        : payload.total ?? 0;
  return {
    id: payload.id,
    type,
    number: payload.number,
    accountingDate: payload.accountingDate,
    costPostingDate: payload.costPostingDate,
    date: payload.date,
    partyId: payload.partyId,
    party: payload.party,
    branchId: payload.branchId,
    warehouseId: payload.warehouseId,
    adjustmentEffect: payload.adjustmentEffect,
    ...(payload.returnReason ? { returnReason: payload.returnReason } : {}),
    ...(payload.complaintCredit ? { complaintCredit: true } : {}),
    ...(payload.customerReturnNumber ? { customerReturnNumber: payload.customerReturnNumber } : {}),
    stockAccountingVersion: payload.stockAccountingVersion,
    companyAverageCosting: payload.companyAverageCosting,
    ...(payload.goodsReturnsAllowed ? { goodsReturnsAllowed: true } : {}),
    ...(payload.priceListId ? { priceListId: payload.priceListId } : {}),
    ...(payload.priceListName ? { priceListName: payload.priceListName } : {}),
    ...(payload.taxConfigId ? { taxConfigId: payload.taxConfigId } : {}),
    ...(payload.linesAreTaxInclusive != null ? { linesAreTaxInclusive: payload.linesAreTaxInclusive } : {}),
    ...(payload.supplierInvoiceNumber ? { supplierInvoiceNumber: payload.supplierInvoiceNumber } : {}),
    total: resolvedTotal,
    currency: payload.currency ?? "KES",
    exchangeRate: payload.exchangeRate,
    status: payload.status,
    statusActor: payload.statusActor ?? null,
    createdByName: resolveDocumentCreatedByName({
      createdByName: payload.createdByName,
      auditHistory: mapTimeline(payload.auditHistory),
      approvalHistory: mapTimeline(payload.approvalHistory),
    }),
    availableActions: payload.availableActions ?? [],
    availableConversionTargets: payload.availableConversionTargets ?? [],
    ...(payload.invoiceEditLock ? { invoiceEditLock: payload.invoiceEditLock } : {}),
    packagingBlockingConversion: payload.packagingBlockingConversion,
    packagingMissingLines: payload.packagingMissingLines,
    outputTemplateId: payload.outputTemplateId,
    ...(typeof payload.subtotal === "number" ? { subtotal: payload.subtotal } : {}),
    ...(typeof payload.discount === "number" && payload.discount > 0
      ? { discount: payload.discount }
      : {}),
    ...(typeof payload.tax === "number" ? { tax: payload.tax } : {}),
    lines: (payload.lines ?? []).map((line) => ({
      id: line.id,
      description: line.description ?? "Line item",
      productId: line.productId,
      productName: line.productName,
      productSku: line.productSku,
      ...(line.productSize ? { productSize: line.productSize } : {}),
      ...(line.productBarcode ? { productBarcode: line.productBarcode } : {}),
      ...(line.odaflowPackSize ? { odaflowPackSize: line.odaflowPackSize } : {}),
      ...(line.odaflowBarcode ? { odaflowBarcode: line.odaflowBarcode } : {}),
      packagingMissing: line.packagingMissing,
      accountId: line.accountId,
      accountName: line.accountName,
      accountCode: line.accountCode,
      qty: line.qty ?? line.quantity,
      unit: line.unit,
      ...(line.packing ? { packing: line.packing } : {}),
      unitPrice: line.unitPrice,
      ...(typeof line.discount === "number" && Number.isFinite(line.discount) && line.discount >= 0
        ? { discount: line.discount }
        : {}),
      tax: line.tax,
      amount: line.amount,
      sourceDocumentId: line.sourceDocumentId,
      sourceDocumentType: line.sourceDocumentType,
      sourceLineId: line.sourceLineId,
      sourceQuantity: line.sourceQuantity,
      creditCapacity: line.creditCapacity,
      orderedQuantity: line.orderedQuantity ?? line.orderedWeightKg ?? line.sourceQuantity,
      ...(typeof line.receivedWeightKg === "number" ? { receivedWeightKg: line.receivedWeightKg } : {}),
      ...(typeof line.orderedWeightKg === "number" ? { orderedWeightKg: line.orderedWeightKg } : {}),
      ...(typeof line.receiptVarianceKg === "number" ? { receiptVarianceKg: line.receiptVarianceKg } : {}),
      convertedQuantity: line.convertedQuantity,
      remainingQuantity: line.remainingQuantity,
      taxCodeId: line.taxCodeId,
      effectiveTaxCodeId: line.effectiveTaxCodeId,
      taxCodeCode: line.taxCodeCode,
      taxCodeName: line.taxCodeName,
      taxRate: line.taxRate,
      ...(typeof line.weightKg === "number" ? { weightKg: line.weightKg } : {}),
    })),
    sourceDocument: payload.sourceDocument ?? null,
    ...(payload.coveredInvoices?.length
      ? {
          coveredInvoices: payload.coveredInvoices.map((row) => ({
            id: row.id,
            typeKey: row.typeKey ?? "invoice",
            number: row.number,
            status: row.status ?? "",
            date: typeof row.date === "string" ? row.date : "",
            total: row.total,
            currency: row.currency,
          })),
        }
      : {}),
    linkedDeliveries: payload.linkedDeliveries ?? [],
    relatedDocuments: payload.relatedDocuments ?? [],
    attachments: (payload.attachments ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      size: item.size,
    })),
    comments: (payload.comments ?? []).map((item) => ({
      id: item.id,
      author: item.author ?? "Unknown user",
      at: item.at,
      body: item.body,
    })),
    approvalHistory: mapTimeline(payload.approvalHistory),
    auditHistory: mapTimeline(payload.auditHistory),
    emailedAt: payload.emailedAt,
    emailedTo: payload.emailedTo,
    notes: payload.notes,
    ...(payload.customerLpoNumber ? { customerLpoNumber: payload.customerLpoNumber } : {}),
    supplierInvoiceNumber: payload.supplierInvoiceNumber ?? undefined,
    supplierCuInvoiceNumber: payload.supplierCuInvoiceNumber ?? undefined,
    dueDate: payload.dueDate,
    paymentStatus: payload.paymentStatus,
    paidAmount: payload.paidAmount,
    openAmount: payload.openAmount,
    isOverdue: payload.isOverdue,
    documentChain: payload.documentChain,
    podConfirmation: payload.podConfirmation
      ? {
          confirmedAt:
            typeof payload.podConfirmation.confirmedAt === "string"
              ? payload.podConfirmation.confirmedAt
              : new Date(payload.podConfirmation.confirmedAt).toISOString(),
          confirmedByUserId: payload.podConfirmation.confirmedByUserId,
          receiverName: payload.podConfirmation.receiverName,
          receiverPhone: payload.podConfirmation.receiverPhone,
          receiverSignatureAttachmentId: payload.podConfirmation.receiverSignatureAttachmentId,
          dispatcherName: payload.podConfirmation.dispatcherName,
          dispatcherSignatureAttachmentId: payload.podConfirmation.dispatcherSignatureAttachmentId,
          note: payload.podConfirmation.note,
          lines: (payload.podConfirmation.lines ?? []).map((ln) => ({
            lineId: ln.lineId,
            qtyShipped: ln.qtyShipped,
            qtyReceived: ln.qtyReceived,
            ...(ln.varianceReason ? { varianceReason: ln.varianceReason } : {}),
            ...(typeof ln.receivedWeightKg === "number" ? { receivedWeightKg: ln.receivedWeightKg } : {}),
            ...(ln.varianceEvidenceAttachmentIds?.length
              ? { varianceEvidenceAttachmentIds: ln.varianceEvidenceAttachmentIds }
              : {}),
          })),
          ...(payload.podConfirmation.source ? { source: payload.podConfirmation.source } : {}),
          ...(payload.podConfirmation.signedCopyAttachmentId
            ? { signedCopyAttachmentId: payload.podConfirmation.signedCopyAttachmentId }
            : {}),
          ...(payload.podConfirmation.evidenceVerification
            ? {
                evidenceVerification: {
                  status: payload.podConfirmation.evidenceVerification.status,
                  reason: payload.podConfirmation.evidenceVerification.reason,
                  checkedAt: payload.podConfirmation.evidenceVerification.checkedAt
                    ? typeof payload.podConfirmation.evidenceVerification.checkedAt === "string"
                      ? payload.podConfirmation.evidenceVerification.checkedAt
                      : new Date(payload.podConfirmation.evidenceVerification.checkedAt).toISOString()
                    : undefined,
                  method: payload.podConfirmation.evidenceVerification.method,
                },
              }
            : {}),
        }
      : undefined,
    dispatchPickup: payload.dispatchPickup
      ? {
          dispatchedAt:
            typeof payload.dispatchPickup.dispatchedAt === "string"
              ? payload.dispatchPickup.dispatchedAt
              : new Date(payload.dispatchPickup.dispatchedAt).toISOString(),
          dispatchedByUserId: payload.dispatchPickup.dispatchedByUserId,
          dispatcherName: payload.dispatchPickup.dispatcherName,
          signatureAttachmentId: payload.dispatchPickup.signatureAttachmentId,
          lines: (payload.dispatchPickup.lines ?? []).map((ln) => ({
            lineId: ln.lineId,
            loadedWeightKg: ln.loadedWeightKg,
            ...(ln.varianceReason ? { varianceReason: ln.varianceReason } : {}),
          })),
        }
      : undefined,
    deliveryCheckIn: payload.deliveryCheckIn
      ? {
          checkedInAt:
            typeof payload.deliveryCheckIn.checkedInAt === "string"
              ? payload.deliveryCheckIn.checkedInAt
              : new Date(payload.deliveryCheckIn.checkedInAt).toISOString(),
          checkedInByUserId: payload.deliveryCheckIn.checkedInByUserId,
          latitude: payload.deliveryCheckIn.latitude,
          longitude: payload.deliveryCheckIn.longitude,
          distanceM: payload.deliveryCheckIn.distanceM,
          withinGeofence: payload.deliveryCheckIn.withinGeofence,
          geofenceRadiusM: payload.deliveryCheckIn.geofenceRadiusM,
        }
      : undefined,
    warehouseDrop: payload.warehouseDrop
      ? {
          droppedAt:
            typeof payload.warehouseDrop.droppedAt === "string"
              ? payload.warehouseDrop.droppedAt
              : new Date(payload.warehouseDrop.droppedAt).toISOString(),
          droppedByUserId: payload.warehouseDrop.droppedByUserId,
          dispatcherName: payload.warehouseDrop.dispatcherName,
          signatureAttachmentId: payload.warehouseDrop.signatureAttachmentId,
          warehouseId: payload.warehouseDrop.warehouseId,
          note: payload.warehouseDrop.note,
          lines: payload.warehouseDrop.lines ?? [],
          draftGrnId: payload.warehouseDrop.draftGrnId,
          receivedAt: payload.warehouseDrop.receivedAt
            ? typeof payload.warehouseDrop.receivedAt === "string"
              ? payload.warehouseDrop.receivedAt
              : new Date(payload.warehouseDrop.receivedAt).toISOString()
            : undefined,
          receivedByUserId: payload.warehouseDrop.receivedByUserId,
        }
      : undefined,
    dispatchAmendEligibility: payload.dispatchAmendEligibility,
    fiscalState: payload.fiscalState,
    fiscalAttemptId: payload.fiscalAttemptId,
    kraSigning: payload.kraSigning ?? undefined,
    ...(payload.kraRelatedCuInvoiceNumber ? { kraRelatedCuInvoiceNumber: payload.kraRelatedCuInvoiceNumber } : {}),
    ...(payload.salesFlow ? { salesFlow: payload.salesFlow } : {}),
    ...(payload.orderChannel ? { orderChannel: payload.orderChannel } : {}),
    ...(payload.retailPaymentMethod ? { retailPaymentMethod: payload.retailPaymentMethod } : {}),
    ...(payload.retailMpesaRef ? { retailMpesaRef: payload.retailMpesaRef } : {}),
    ...(payload.externalSource ? { externalSource: payload.externalSource } : {}),
    ...(payload.externalOrderId ? { externalOrderId: payload.externalOrderId } : {}),
    ...(payload.odaflowChannel ? { odaflowChannel: payload.odaflowChannel } : {}),
    ...(payload.odaflowOrderTitle ? { odaflowOrderTitle: payload.odaflowOrderTitle } : {}),
    ...(payload.odaflowSalesRepName ? { odaflowSalesRepName: payload.odaflowSalesRepName } : {}),
    ...(payload.odaflowSalesRepPhone ? { odaflowSalesRepPhone: payload.odaflowSalesRepPhone } : {}),
    ...(payload.odaflowSourcePdfUrl ? { odaflowSourcePdfUrl: payload.odaflowSourcePdfUrl } : {}),
    ...(payload.odaflowCustomerId ? { odaflowCustomerId: payload.odaflowCustomerId } : {}),
    ...(payload.odaflowCustomerName ? { odaflowCustomerName: payload.odaflowCustomerName } : {}),
    ...(payload.deliveryAddress ? { deliveryAddress: payload.deliveryAddress } : {}),
    ...(payload.shipToSiteId ? { shipToSiteId: payload.shipToSiteId } : {}),
    ...(payload.sourceWarehouseId ? { sourceWarehouseId: payload.sourceWarehouseId } : {}),
    ...(payload.joyRoute ? { joyRoute: payload.joyRoute } : {}),
    ...(payload.createdAt ? { createdAt: payload.createdAt } : {}),
  };
}

function mapDocumentListItem(item: BackendDocumentListItem): DocListRow {
  return {
    id: item.id,
    number: item.number,
    date: typeof item.date === "string" ? item.date.slice(0, 10) : item.date,
    createdAt:
      typeof item.createdAt === "string"
        ? item.createdAt
        : item.createdAt != null
          ? String(item.createdAt)
          : undefined,
    party: item.party ?? item.partyId,
    partyId: item.partyId,
    total: item.total,
    currency: item.currency,
    balance: item.balance,
    dueDate: item.dueDate,
    overdue: item.overdue,
    exchangeRate: item.exchangeRate,
    landedAllocated: item.landedAllocated,
    landedBreakdown: item.landedBreakdown,
    economicTotal: item.economicTotal,
    isLandedCostBill: item.isLandedCostBill,
    costNumber: item.costNumber,
    costType: item.costType,
    costReference: item.costReference,
    sourceGrnId: item.sourceGrnId,
    sourceGrnNumber: item.sourceGrnNumber,
    allocationId: item.allocationId,
    lineIndex: item.lineIndex,
    costAttachments: item.costAttachments,
    linkedBillId: item.linkedBillId,
    linkedBillNumber: item.linkedBillNumber,
    linkedShipmentCosts: item.linkedShipmentCosts,
    totalWeightKg: item.totalWeightKg,
    status: item.status,
    warehouse: item.warehouse ?? item.warehouseId,
    poRef: item.poRef,
    reference: item.reference,
    supplierInvoiceNumber: item.supplierInvoiceNumber,
    supplierCuInvoiceNumber: item.supplierCuInvoiceNumber,
    cuInvoiceNumber: item.cuInvoiceNumber,
    pendingApprovalReason: item.pendingApprovalReason,
    kraSigning: item.kraSigning ?? undefined,
    salesRepName: item.salesRepName,
    salesRepId: item.salesRepId,
    routeName: item.routeName,
    routeId: item.routeId,
    shipTo: item.shipTo,
    sourceWarehouse: item.sourceWarehouse,
    sourceWarehouseId: item.sourceWarehouseId,
    ...(item.complaintCredit ? { complaintCredit: true } : {}),
    ...(item.returnReason ? { returnReason: item.returnReason, returnReasonLabel: item.returnReasonLabel ?? item.returnReason } : {}),
    ...(item.customerReturnNumber ? { customerReturnNumber: item.customerReturnNumber } : {}),
  };
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Could not read attachment."));
        return;
      }
      const [, base64 = ""] = result.split(",", 2);
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read attachment."));
    reader.readAsDataURL(file);
  });
}

/** Detail include groups — `core` skips attachments, comments, and audit for faster first paint. */
export type DocumentDetailInclude = "core" | "attachments" | "comments" | "audit" | "all";

export async function fetchDocumentDetailApi(
  type: DocTypeKey,
  id: string,
  opts?: { include?: DocumentDetailInclude[] }
): Promise<DocumentDetailRecord | null> {
  requireLiveApi("Document detail");
  const params = new URLSearchParams();
  if (opts?.include?.length) {
    params.set("include", opts.include.join(","));
  }
  const payload = await apiRequest<BackendDocumentDetail>(`/api/documents/${type}/${id}`, {
    params: params.toString() ? params : undefined,
  });
  return mapDocumentDetail(type, payload);
}

export type FetchDocumentListOpts = {
  /** Credit notes: returns (RT, customer complaints) or credits (CN, from an invoice). */
  creditKind?: "returns" | "credits";
  /** Credit notes: return reason code, e.g. EXPIRED, MOULD, DAMAGED. */
  returnReason?: string;
  limit?: number;
  offset?: number;
  /** Server offset alias (same as parties / products). */
  cursor?: string;
  status?: string;
  search?: string;
  branchId?: string;
  partyId?: string;
  /** Sales order, delivery, invoice, credit note: one delivery branch (party site) of the customer. */
  shipToSiteId?: string;
  warehouseId?: string;
  dateFrom?: string;
  dateTo?: string;
  /** Invoice / credit note: filter by createdAt day in Nairobi (YYYY-MM-DD). */
  createdFrom?: string;
  createdTo?: string;
  /** Invoice / credit note: delivery route warehouse id. */
  routeId?: string;
  /** Invoice / credit note: sales rep id on joyRoute. */
  salesRepId?: string;
  /** Invoice / credit note: sales rep name when no id is stored. */
  salesRep?: string;
  /** Invoices and bills: "open", "overdue" or "settled". */
  balance?: string;
  /** Limit the list to these document ids (this vehicle's invoices). */
  ids?: string[];
  /** Server list sort column (matches table header ids). */
  sortBy?: string;
  sortDir?: "asc" | "desc";
  /** Sales lists: both (server default when omitted), live ERP documents only, or imported Sage history only. */
  source?: DocumentListSource;
};

/**
 * Which documents a sales list shows. "live" hides imported Sage Evolution history. Companies that
 * came from Tally use "erp" (made since) and "tally" (imported) instead.
 */
export type DocumentListSource = "live" | "sage" | "erp" | "tally" | "all";

export type FetchDocumentListPageResult = {
  items: DocListRow[];
  /** Full match count from the server, independent of the page size. */
  total?: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
};

/** Default cap when aggregating pages for legacy callers (prevents unbounded downloads). */
export const FETCH_DOCUMENT_LIST_AGGREGATE_CAP = 2000;

export async function fetchDocumentListPageApi(
  type: DocTypeKey,
  opts?: FetchDocumentListOpts
): Promise<FetchDocumentListPageResult> {
  requireLiveApi("Document list");
  const params = new URLSearchParams();
  const lim = opts?.limit != null ? Math.min(Math.max(opts.limit, 1), 100) : 50;
  params.set("limit", String(lim));
  if (opts?.cursor != null && opts.cursor !== "") {
    params.set("cursor", opts.cursor);
  } else if (opts?.offset != null && opts.offset > 0) {
    params.set("offset", String(opts.offset));
  }
  if (opts?.status?.trim()) params.set("status", opts.status.trim());
  if (opts?.search?.trim()) params.set("search", opts.search.trim());
  if (opts?.branchId?.trim()) params.set("branchId", opts.branchId.trim());
  if (opts?.partyId?.trim()) params.set("partyId", opts.partyId.trim());
  if (opts?.shipToSiteId?.trim()) params.set("shipToSiteId", opts.shipToSiteId.trim());
  if (opts?.warehouseId?.trim()) params.set("warehouseId", opts.warehouseId.trim());
  if (opts?.dateFrom?.trim()) params.set("dateFrom", opts.dateFrom.trim());
  if (opts?.dateTo?.trim()) params.set("dateTo", opts.dateTo.trim());
  if (opts?.createdFrom?.trim()) params.set("createdFrom", opts.createdFrom.trim());
  if (opts?.createdTo?.trim()) params.set("createdTo", opts.createdTo.trim());
  if (opts?.routeId?.trim()) params.set("routeId", opts.routeId.trim());
  if (opts?.salesRepId?.trim()) params.set("salesRepId", opts.salesRepId.trim());
  if (opts?.salesRep?.trim()) params.set("salesRep", opts.salesRep.trim());
  if (opts?.ids?.length) params.set("ids", opts.ids.join(","));
  if (opts?.balance?.trim()) params.set("balance", opts.balance.trim());
  if (opts?.sortBy?.trim()) params.set("sortBy", opts.sortBy.trim());
  if (opts?.sortDir === "asc" || opts?.sortDir === "desc") params.set("sortDir", opts.sortDir);
  if (opts?.source) params.set("source", opts.source);
  if (opts?.creditKind) params.set("creditKind", opts.creditKind);
  if (opts?.returnReason?.trim()) params.set("returnReason", opts.returnReason.trim());

  const payload = await apiRequest<BackendDocumentListResponse>(`/api/documents/${encodeURIComponent(type)}`, {
    params,
  });
  const limit = typeof payload.limit === "number" ? payload.limit : lim;
  const parsedOffset =
    typeof payload.offset === "number"
      ? payload.offset
      : opts?.cursor != null && opts.cursor !== ""
        ? Number(opts.cursor) || 0
        : opts?.offset != null && opts.offset > 0
          ? opts.offset
          : 0;
  const items = (payload.items ?? []).map(mapDocumentListItem);
  const hasMore =
    typeof payload.hasMore === "boolean" ? payload.hasMore : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (payload.nextCursor !== undefined && payload.nextCursor !== null && String(payload.nextCursor) !== "") {
    nextCursor = String(payload.nextCursor);
  } else if (hasMore) {
    nextCursor = String(parsedOffset + items.length);
  } else {
    nextCursor = null;
  }
  return {
    items,
    total: typeof payload.total === "number" ? payload.total : undefined,
    limit,
    offset: parsedOffset,
    hasMore,
    nextCursor,
  };
}

export type EligibleCreditInvoice = {
  id: string;
  number: string;
  date: string;
  total: number;
  remaining: number;
  vat?: number;
  vatRemaining?: number;
  /** Ship-to branch or delivery address the invoice went to. */
  shipTo?: string;
  salesRep?: string;
  currency: string;
  status: string;
};

export async function fetchEligibleCreditInvoicesApi(opts: {
  customerId: string;
  date: string;
  search?: string;
  cursor?: string | null;
  limit?: number;
  excludeCreditNoteId?: string;
  sort?: "newest" | "oldest" | "amount_desc" | "amount_asc";
  from?: string;
  to?: string;
}): Promise<{ items: EligibleCreditInvoice[]; hasMore: boolean; nextCursor: string | null }> {
  requireLiveApi("Credit note invoices");
  const params = new URLSearchParams();
  params.set("customerId", opts.customerId);
  params.set("date", opts.date);
  params.set("limit", String(opts.limit ?? 12));
  if (opts.search?.trim()) params.set("search", opts.search.trim());
  if (opts.cursor) params.set("cursor", opts.cursor);
  if (opts.excludeCreditNoteId) params.set("excludeCreditNoteId", opts.excludeCreditNoteId);
  if (opts.sort) params.set("sort", opts.sort);
  if (opts.from) params.set("from", opts.from);
  if (opts.to) params.set("to", opts.to);
  const payload = await apiRequest<{
    items?: EligibleCreditInvoice[];
    hasMore?: boolean;
    nextCursor?: string | null;
  }>("/api/documents/credit-note/eligible-invoices", { params });
  return {
    items: payload.items ?? [],
    hasMore: Boolean(payload.hasMore),
    nextCursor: payload.nextCursor ?? null,
  };
}

export async function fetchDocumentListApi(
  type: DocTypeKey,
  opts?: Omit<FetchDocumentListOpts, "offset" | "cursor">
): Promise<DocListRow[]> {
  requireLiveApi("Document list");
  const rows: DocListRow[] = [];
  let cursor: string | undefined;
  while (rows.length < FETCH_DOCUMENT_LIST_AGGREGATE_CAP) {
    const page = await fetchDocumentListPageApi(type, { ...opts, limit: 100, cursor });
    rows.push(...page.items);
    if (!page.hasMore || !page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return rows;
}

export async function bulkDocumentActionApi(
  type: DocTypeKey,
  action: "submit" | "approve" | "post" | "cancel",
  ids: string[]
): Promise<{ results: { id: string; status?: string; error?: string }[] }> {
  if (!ids.length) return { results: [] };
  requireLiveApi("Document actions");
  return apiRequest<{ action: string; results: { id: string; status?: string; error?: string }[] }>(
    `/api/documents/${type}/bulk-action`,
    { method: "POST", body: { action, ids } }
  );
}

export type DocumentWriteResponse = {
  id: string;
  number?: string;
  status?: string;
  date?: string;
  total?: number;
  typeKey?: DocTypeKey;
  sourceDocumentId?: string;
  pickPackSyncWarning?: string;
};

export async function createDocumentApi(
  type: DocTypeKey,
  payload: DocumentDraftPayload
): Promise<DocumentWriteResponse> {
  requireLiveApi("Document creation");
  return apiRequest<DocumentWriteResponse>(`/api/documents/${type}`, {
    method: "POST",
    body: payload,
  });
}

export async function previewDocumentPostingApi(
  type: DocTypeKey,
  payload: DocumentDraftPayload
): Promise<DocumentPostingPreviewLine[]> {
  requireLiveApi("Document posting preview");
  const result = await apiRequest<{ items: DocumentPostingPreviewLine[] }>(`/api/documents/${type}/posting-preview`, {
    method: "POST",
    body: payload,
  });
  return result.items ?? [];
}

export type FiscalPostingIssue = {
  key: string;
  label: string;
  reason: "missing_mapping" | "invalid_account";
  message: string;
};

export type FiscalPostingPreflight = {
  applies: boolean;
  ready: boolean;
  issues: FiscalPostingIssue[];
  settingsPath: string;
  requiredKeys?: string[];
};

export async function fetchFiscalPostingPreflightApi(
  type: DocTypeKey,
  id: string
): Promise<FiscalPostingPreflight> {
  requireLiveApi("Fiscal posting preflight");
  return apiRequest<FiscalPostingPreflight>(`/api/documents/${type}/${id}/fiscal-posting-preflight`);
}

export async function convertDocumentApi(
  type: DocTypeKey,
  id: string,
  payload: DocumentConvertPayload
): Promise<DocumentWriteResponse> {
  requireLiveApi("Document conversion");
  return apiRequest<DocumentWriteResponse>(`/api/documents/${type}/${id}/convert`, {
    method: "POST",
    body: payload,
  });
}

export async function amendDeliveryNoteDispatchApi(
  deliveryNoteId: string,
  payload: {
    reason: string;
    lines: Array<{ lineId: string; productId?: string; quantity: number }>;
  }
): Promise<DocumentWriteResponse> {
  requireLiveApi("Amend delivery dispatch");
  return apiRequest<DocumentWriteResponse>(`/api/documents/delivery-note/${deliveryNoteId}/amend-dispatch`, {
    method: "POST",
    body: payload,
  });
}

export type DeliveryNoteRevision = {
  id: string;
  revision: number;
  kind: "ORIGINAL" | "EDIT" | "DISPATCH_AMEND";
  reason?: string;
  editedBy?: string;
  editedByName?: string;
  editedAt: string;
  statusAtEdit?: string;
  total?: number;
  lines: Array<{ lineId: string; productId?: string; name: string; quantity: number; unit?: string; amount?: number }>;
  changes: Array<{ field: string; from?: string; to?: string }>;
};

export async function fetchDeliveryNoteRevisionsApi(
  deliveryNoteId: string,
  type: "delivery-note" | "sales-order" = "delivery-note",
): Promise<DeliveryNoteRevision[]> {
  requireLiveApi(type === "sales-order" ? "Sales order history" : "Delivery note history");
  const res = await apiRequest<{ items: DeliveryNoteRevision[] }>(
    `/api/documents/${type}/${deliveryNoteId}/revisions`
  );
  return res.items ?? [];
}

/** The invoice a corrected invoice replaces, the credit notes that cancelled it, and its order. */
export type InvoiceCorrectionLink = {
  invoiceId: string;
  invoiceNumber: string;
  creditNoteIds: string[];
  creditNoteNumbers: string[];
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  salesOrderId?: string;
  salesOrderNumber?: string;
};

export type InvoiceCorrectionView = {
  invoiceId: string;
  invoiceNumber: string;
  invoiceTotal: number;
  creditedTotal: number;
  creditNotes: Array<{ id: string; number: string; total: number; returnReason?: string; adjustmentEffect?: string }>;
  corrected?: { id: string; number: string; status: string };
  canCreate: boolean;
  reason?: string;
};

/** Invoices on a sales order, delivery note or invoice, with their credit notes and corrected invoices. */
export async function fetchInvoiceCorrectionsApi(
  type: "invoice" | "sales-order" | "delivery-note",
  id: string,
): Promise<{ items: InvoiceCorrectionView[]; correctionOf?: InvoiceCorrectionLink }> {
  requireLiveApi("Corrected invoices");
  return apiRequest(`/api/documents/${type}/${id}/invoice-corrections`);
}

/** Raise a fully credited invoice again as a draft on the same delivery note, route and customer. */
export async function createCorrectedInvoiceApi(invoiceId: string): Promise<{ id: string; number: string; status: string }> {
  requireLiveApi("Corrected invoice");
  return apiRequest(`/api/documents/invoice/${invoiceId}/corrected-invoice`, { method: "POST", body: {} });
}

export async function confirmDeliveryPodApi(
  deliveryNoteId: string,
  payload: {
    receiverName?: string;
    receiverPhone?: string;
    receiverSignatureAttachmentId?: string;
    note?: string;
    lines: Array<{
      lineId: string;
      qtyReceived: number;
      varianceReason?: string;
      receivedWeightKg?: number;
      varianceEvidenceAttachmentIds?: string[];
    }>;
  }
): Promise<void> {
  requireLiveApi("Proof of delivery");
  const receiverName = payload.receiverName?.trim();
  const receiverPhone = payload.receiverPhone?.trim();
  const sigId = payload.receiverSignatureAttachmentId?.trim();
  await apiRequest(`/api/documents/delivery-note/${deliveryNoteId}/pod`, {
    method: "POST",
    body: {
      ...(receiverName ? { receiverName } : {}),
      ...(receiverPhone ? { receiverPhone } : {}),
      ...(sigId ? { receiverSignatureAttachmentId: sigId } : {}),
      ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
      lines: payload.lines,
    },
  });
}

/** Desk: confirm POD from an uploaded customer-signed / stamped delivery note scan. */
export async function confirmDeliveryPodFromSignedCopyApi(
  deliveryNoteId: string,
  payload: {
    signedCopyAttachmentId: string;
    receiverName?: string;
    note?: string;
    receiptStatus?: "FULL" | "PARTIAL" | "DISCREPANCY" | "REJECTED";
    receivedAt?: string;
  }
): Promise<void> {
  requireLiveApi("Signed delivery note POD");
  const signedCopyAttachmentId = payload.signedCopyAttachmentId.trim();
  if (!signedCopyAttachmentId) {
    throw new Error("signedCopyAttachmentId is required");
  }
  await apiRequest(`/api/documents/delivery-note/${deliveryNoteId}/pod-signed-copy`, {
    method: "POST",
    body: {
      signedCopyAttachmentId,
      ...(payload.receiverName?.trim() ? { receiverName: payload.receiverName.trim() } : {}),
      ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
      ...(payload.receiptStatus ? { receiptStatus: payload.receiptStatus } : {}),
      ...(payload.receivedAt ? { receivedAt: payload.receivedAt } : {}),
    },
  });
}

export async function requestDocumentApprovalApi(
  type: DocTypeKey,
  id: string,
  comment?: string
): Promise<{ autoApproved: boolean }> {
  requireLiveApi("Document approval request");
  const result = await apiRequest<{ autoApproved?: boolean }>(`/api/documents/${type}/${id}/request-approval`, {
    method: "POST",
    body: comment != null ? { comment } : {},
  });
  return { autoApproved: result.autoApproved === true };
}

export async function documentActionApi(
  type: DocTypeKey,
  id: string,
  action: "approve" | "post" | "cancel" | "reverse",
  comment?: string,
  opts?: { date?: string }
): Promise<{ kraNotice?: string }> {
  requireLiveApi("Document action");
  const date = opts?.date?.trim().slice(0, 10);
  return apiRequest<{ kraNotice?: string }>(`/api/documents/${type}/${id}/action`, {
    method: "POST",
    body: {
      action,
      ...(comment != null ? { comment } : {}),
      ...(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {}),
    },
  });
}

export async function downloadDocumentPdfApi(
  type: DocTypeKey,
  id: string,
  fileName: string,
  onNotAvailable: (message: string) => void,
  onProgress?: (update: DownloadProgressUpdate) => void
): Promise<boolean> {
  requireLiveApi("Document PDF export");
  return downloadFile(`/api/documents/${type}/${id}/pdf`, fileName, onNotAvailable, onProgress);
}

/** Opens the system print dialog for one document PDF (no file download). */
export function printDocumentPdfApi(
  type: DocTypeKey,
  id: string,
  title: string,
  onError: (message: string) => void,
): Promise<boolean> {
  requireLiveApi("Document PDF export");
  return printPdfFromApi(`/api/documents/${type}/${id}/pdf`, {
    title: title.trim() || type,
    onError: (message) => onError(message || "Could not print."),
  });
}

export function downloadDocumentExcelApi(
  type: DocTypeKey,
  id: string,
  fileName: string,
  onNotAvailable: (message: string) => void
): void {
  requireLiveApi("Document Excel export");
  downloadFile(`/api/documents/${type}/${id}/xlsx`, fileName, onNotAvailable);
}

export type DocumentListExportFilters = {
  creditKind?: "returns" | "credits";
  returnReason?: string;
  /** One customer branch (party site). */
  shipToSiteId?: string;
  source?: DocumentListSource;
  search?: string;
  status?: string;
  createdFrom?: string;
  createdTo?: string;
  dateFrom?: string;
  dateTo?: string;
  routeId?: string;
  warehouseId?: string;
  salesRepId?: string;
  salesRep?: string;
  orderChannels?: string;
  sfaIntake?: string;
  ids?: string[];
  partyId?: string;
  /** The list's column sort, so the file has the same row order as the table. */
  sortBy?: string;
  sortDir?: "asc" | "desc";
};

/** Backend CSV export. Pass list filters; column visibility is ignored. */
export function exportDocumentListApi(
  type: DocTypeKey,
  fileName: string,
  onNotAvailable: (message: string) => void,
  filters?: DocumentListExportFilters,
): void {
  requireLiveApi("Document list export");
  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.status?.trim()) params.set("status", filters.status.trim());
  if (filters?.createdFrom?.trim()) params.set("createdFrom", filters.createdFrom.trim());
  if (filters?.createdTo?.trim()) params.set("createdTo", filters.createdTo.trim());
  if (filters?.dateFrom?.trim()) params.set("dateFrom", filters.dateFrom.trim());
  if (filters?.dateTo?.trim()) params.set("dateTo", filters.dateTo.trim());
  if (filters?.routeId?.trim()) params.set("routeId", filters.routeId.trim());
  if (filters?.warehouseId?.trim()) params.set("warehouseId", filters.warehouseId.trim());
  if (filters?.salesRepId?.trim()) params.set("salesRepId", filters.salesRepId.trim());
  if (filters?.salesRep?.trim()) params.set("salesRep", filters.salesRep.trim());
  if (filters?.orderChannels?.trim()) params.set("orderChannels", filters.orderChannels.trim());
  if (filters?.sfaIntake?.trim()) params.set("sfaIntake", filters.sfaIntake.trim());
  if (filters?.partyId?.trim()) params.set("partyId", filters.partyId.trim());
  if (filters?.ids?.length) params.set("ids", filters.ids.join(","));
  if (filters?.source) params.set("source", filters.source);
  if (filters?.creditKind) params.set("creditKind", filters.creditKind);
  if (filters?.returnReason?.trim()) params.set("returnReason", filters.returnReason.trim());
  if (filters?.shipToSiteId?.trim()) params.set("shipToSiteId", filters.shipToSiteId.trim());
  if (filters?.sortBy?.trim()) params.set("sortBy", filters.sortBy.trim());
  if (filters?.sortDir) params.set("sortDir", filters.sortDir);
  const qs = params.toString();
  downloadFile(`/api/documents/${type}/export${qs ? `?${qs}` : ""}`, fileName, onNotAvailable);
}

/** Saves the KRA CU number of a posted invoice that has none, typed from the printed copy. */
export async function saveInvoiceCuNumberApi(invoiceId: string, cuInvoiceNumber: string): Promise<{ id: string; number: string; cuInvoiceNumber: string }> {
  const saved = await saveDocumentCuNumberApi("invoice", invoiceId, { cuInvoiceNumber });
  return { id: saved.id, number: saved.number, cuInvoiceNumber: saved.cuInvoiceNumber ?? cuInvoiceNumber };
}

/**
 * Saves the KRA CU number (and optional CU serial) of a posted document signed outside the ERP.
 * On Sage history the document then prints its CU number and KRA QR.
 */
export async function saveDocumentCuNumberApi(
  type: "invoice" | "credit-note" | "debit-note",
  id: string,
  values: { cuInvoiceNumber: string; cuSerialNumber?: string }
): Promise<{ id: string; number: string; cuInvoiceNumber?: string; kraRelatedCuInvoiceNumber?: string; kraSigning?: KraSigningRecord | null }> {
  requireLiveApi("CU number");
  return apiRequest(`/api/documents/${type}/${docIdPathSegment(id)}/cu-number`, {
    method: "PUT",
    body: { cuInvoiceNumber: values.cuInvoiceNumber, ...(values.cuSerialNumber?.trim() ? { cuSerialNumber: values.cuSerialNumber.trim() } : {}) },
  });
}

export async function patchDocumentApi(
  type: DocTypeKey,
  id: string,
  payload: Partial<DocumentDraftPayload> & { notes?: string }
): Promise<DocumentWriteResponse> {
  requireLiveApi("Document update");
  return apiRequest<DocumentWriteResponse>(`/api/documents/${type}/${id}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function addDocumentCommentApi(
  type: DocTypeKey,
  id: string,
  body: string
): Promise<void> {
  requireLiveApi("Document comments");
  await apiRequest(`/api/docs/${type}/${id}/comments`, {
    method: "POST",
    body: { text: body },
  });
}

export async function editDocumentCommentApi(
  type: DocTypeKey,
  id: string,
  commentId: string,
  text: string
): Promise<void> {
  requireLiveApi("Edit document comment");
  await apiRequest(`/api/docs/${type}/${id}/comments/${encodeURIComponent(commentId)}`, {
    method: "PATCH",
    body: { text },
  });
}

export async function deleteDocumentCommentApi(
  type: DocTypeKey,
  id: string,
  commentId: string
): Promise<void> {
  requireLiveApi("Delete document comment");
  await apiRequest(`/api/docs/${type}/${id}/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}

export async function settleInvoiceApi(
  invoiceId: string,
  input: { method: "CASH" | "CHEQUE" | "MPESA" | "BANK_TRANSFER"; reference?: string }
): Promise<{ ok: boolean; method: string }> {
  requireLiveApi("Invoice settlement");
  return apiRequest(`/api/documents/invoice/${encodeURIComponent(invoiceId)}/settlement`, {
    method: "POST",
    body: input,
  });
}

export type BillingDocumentType = "invoice" | "credit-note" | "debit-note";

/** An email template filled in for one document (orgs with the emailTemplates flag). */
export type DocumentEmailDraft = { id: string; name: string; isDefault: boolean; subject: string; message: string };

export async function fetchDocumentBillingRecipientsApi(
  type: BillingDocumentType | "delivery-note",
  id: string
): Promise<{ recipients: string[]; templates?: DocumentEmailDraft[] }> {
  requireLiveApi("Billing email recipients");
  return apiRequest(`/api/documents/${type}/${docIdPathSegment(id)}/email`);
}

export async function sendDocumentEmailApi(
  type: BillingDocumentType | "purchase-order" | "delivery-note",
  id: string,
  options?: { overrideTo?: string; cc?: string; templateId?: string; subject?: string; message?: string }
): Promise<{ sent: boolean; to: string; cc?: string }> {
  requireLiveApi("Send document email");
  const body: Record<string, string> = {};
  if (options?.overrideTo?.trim()) body.overrideTo = options.overrideTo.trim();
  if (options?.cc?.trim()) body.cc = options.cc.trim();
  if (options?.templateId) body.templateId = options.templateId;
  if (options?.subject?.trim()) body.subject = options.subject.trim();
  if (options?.message?.trim()) body.message = options.message.trim();
  return apiRequest(`/api/documents/${type}/${docIdPathSegment(id)}/email`, { method: "POST", body });
}

export type EmailTemplateRow = { id?: string; docType: string; name: string; subject: string; body: string; isDefault: boolean };
export type EmailTemplatesSettings = {
  templates: EmailTemplateRow[];
  docTypes: Array<{ key: string; label: string; standard: EmailTemplateRow }>;
  placeholders: Array<{ key: string; label: string }>;
};

export async function fetchEmailTemplatesApi(): Promise<EmailTemplatesSettings> {
  requireLiveApi("Email templates");
  return apiRequest("/api/settings/email-templates");
}

export async function saveEmailTemplatesApi(templates: EmailTemplateRow[]): Promise<{ templates: EmailTemplateRow[] }> {
  requireLiveApi("Email templates");
  return apiRequest("/api/settings/email-templates", { method: "PUT", body: { templates } });
}

export async function sendInvoiceEmailApi(
  invoiceId: string,
  options?: { overrideTo?: string }
): Promise<{ sent: boolean; to: string }> {
  requireLiveApi("Send invoice email");
  return apiRequest<{ sent: boolean; to: string }>(
    `/api/documents/invoice/${encodeURIComponent(invoiceId)}/email`,
    {
      method: "POST",
      body: options?.overrideTo?.trim() ? { overrideTo: options.overrideTo.trim() } : {},
    }
  );
}

export async function uploadDocumentAttachmentApi(
  type: DocTypeKey,
  id: string,
  file: File
): Promise<{ id: string }> {
  requireLiveApi("Document attachments");
  const content = await fileToBase64(file);
  const payload = await apiRequest<{ id: string; fileName?: string; contentType?: string }>(
    `/api/documents/${type}/${id}/attachments`,
    {
      method: "POST",
      body: {
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
        content,
      },
    }
  );
  if (!payload?.id) throw new Error("Attachment upload did not return an id.");
  return { id: payload.id };
}

export function downloadDocumentAttachmentApi(
  type: DocTypeKey,
  id: string,
  attachmentId: string,
  fileName: string,
  onNotAvailable: (message: string) => void
): void {
  requireLiveApi("Document attachment downloads");
  downloadFile(
    `/api/documents/${type}/${id}/attachments/${attachmentId}`,
    fileName,
    onNotAvailable
  );
}

/** Most recent purchase cost per item ("<productId>") or ledger account ("acct:<accountId>"). */
export type LastPurchasePrice = {
  key: string;
  unit?: string;
  baseFactor?: number;
  priceExclusive: number;
  priceInclusive: number;
  taxCodeId?: string;
  description?: string;
  sameSupplier: boolean;
  documentType: string;
  documentNumber?: string;
  date?: string;
};

export async function fetchLastPurchasePricesApi(input: {
  productIds?: string[];
  accountIds?: string[];
  supplierId?: string;
  excludeDocumentId?: string;
}): Promise<LastPurchasePrice[]> {
  if (!isApiConfigured()) return [];
  const params = new URLSearchParams();
  if (input.productIds?.length) params.set("productIds", input.productIds.join(","));
  if (input.accountIds?.length) params.set("accountIds", input.accountIds.join(","));
  if (input.supplierId) params.set("supplierId", input.supplierId);
  if (input.excludeDocumentId) params.set("excludeDocumentId", input.excludeDocumentId);
  if (!params.has("productIds") && !params.has("accountIds")) return [];
  const res = await apiRequest<{ items: LastPurchasePrice[] }>(`/api/documents/purchase-last-prices?${params.toString()}`);
  return res.items ?? [];
}

/** The ledger account a description-only purchase line goes to unless the user picks another. */
export async function fetchPurchaseDefaultExpenseAccountApi(): Promise<{ id: string; code: string; name: string } | null> {
  if (!isApiConfigured()) return null;
  const res = await apiRequest<{ account: { id: string; code: string; name: string } | null }>("/api/documents/purchase-default-expense-account");
  return res.account ?? null;
}

/**
 * Pick the remembered cost for a line: same supplier first, then latest from anyone.
 * Exact unit wins; otherwise convert through base units when both sides know their factor.
 */
export function pickLastPurchasePrice(
  rows: LastPurchasePrice[] | undefined,
  unit: string | undefined,
  inclusive: boolean,
  unitsPerBase?: number
): { price: number; row: LastPurchasePrice } | null {
  if (!rows?.length) return null;
  const ordered = [...rows].sort(
    (a, b) => Number(b.sameSupplier) - Number(a.sameSupplier) || String(b.date ?? "").localeCompare(String(a.date ?? ""))
  );
  const priceOf = (row: LastPurchasePrice) => (inclusive ? row.priceInclusive : row.priceExclusive);
  const wanted = (unit ?? "").trim().toUpperCase();
  for (const sameSupplier of [true, false]) {
    const pool = ordered.filter((row) => row.sameSupplier === sameSupplier);
    const exact = pool.find((row) => (row.unit ?? "").trim().toUpperCase() === wanted);
    if (exact && priceOf(exact) > 0) return { price: priceOf(exact), row: exact };
    if (unitsPerBase && unitsPerBase > 0) {
      const convertible = pool.find((row) => (row.baseFactor ?? 0) > 0 && priceOf(row) > 0);
      if (convertible) {
        const price = Math.round((priceOf(convertible) / convertible.baseFactor!) * unitsPerBase * 10000) / 10000;
        return { price, row: convertible };
      }
    }
  }
  // Ledger lines have no unit: take the latest at all.
  if (!wanted) {
    const any = ordered.find((row) => priceOf(row) > 0);
    if (any) return { price: priceOf(any), row: any };
  }
  return null;
}

export function lastPurchasePriceReason(row: LastPurchasePrice): string {
  const ref = row.documentNumber ? ` ${row.documentNumber}` : "";
  return row.sameSupplier ? `Last cost${ref}` : `Last cost (other supplier)${ref}`;
}
