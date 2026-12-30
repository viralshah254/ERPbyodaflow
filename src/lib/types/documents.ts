import type { DocTypeKey } from "@/config/documents/types";
import type { KraSigningRecord } from "@/lib/kra/kra-signing";

import type { JoyRouteSnapshot } from "@/lib/api/joy-route-orders";

export type DocListRow = {
  id: string;
  number: string;
  date: string;
  createdAt?: string;
  party?: string;
  partyId?: string;
  total?: number;
  currency?: string;
  /** Invoices and bills: amount still owed (0 when settled). */
  balance?: number;
  dueDate?: string;
  overdue?: boolean;
  exchangeRate?: number;
  /** @deprecated Use individual landed-cost bills instead of rolled-up additional costs. */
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
  poRef?: string;
  warehouse?: string;
  reference?: string;
  /** Credit notes: a returned note (RT) raised for a customer complaint. */
  complaintCredit?: boolean;
  returnReason?: string;
  returnReasonLabel?: string;
  customerReturnNumber?: string;
  /** KRA Control Unit number, or the eTIMS receipt number when that is what KRA returned. */
  cuInvoiceNumber?: string;
  supplierInvoiceNumber?: string;
  supplierCuInvoiceNumber?: string;
  pendingApprovalReason?: string;
  fiscalState?: string;
  fiscalAttemptId?: string;
  kraSigning?: KraSigningRecord | null;
  /** Invoice / credit note list: route sales rep. */
  salesRepName?: string;
  salesRepId?: string;
  routeName?: string;
  routeId?: string;
  /** Customer branch / delivery label (same as sales orders). */
  shipTo?: string;
  /** Source store the invoice/credit was picked from (route orgs). */
  sourceWarehouse?: string;
  sourceWarehouseId?: string;
};

export type DocumentAttachmentRecord = {
  id: string;
  name: string;
  size?: string;
  /** External file, such as the original SFA order PDF. Opens directly instead of the ERP download. */
  href?: string;
};

export type DocumentCommentRecord = {
  id: string;
  author: string;
  at: string;
  body: string;
};

export type DocumentTimelineEntry = {
  id: string;
  action: string;
  by: string;
  at: string;
  /** Who submitted the document for approval (when provided by API). */
  requesterBy?: string;
};

/** Who performed the action reflected in the current status (from API). */
export type DocumentStatusActor = {
  role:
    | "drafted"
    | "submitted"
    | "approved"
    | "posted"
    | "cancelled"
    | "reversed"
    | "updated";
  name: string;
};

export type PodConfirmationLineRecord = {
  lineId: string;
  qtyShipped: number;
  qtyReceived: number;
  varianceReason?: string;
  receivedWeightKg?: number;
  varianceEvidenceAttachmentIds?: string[];
};

export type FranchiseeExtraReceiptLineRecord = {
  lineId: string;
  productId?: string;
  description?: string;
  qtyReceived?: number;
  receivedWeightKg: number;
  note: string;
};

export type FranchiseeWeightSplitLineRecord = {
  productId?: string;
  variantId?: string;
  description: string;
  weightKg: number;
  note?: string;
};

export type FranchiseeWeightSplitReportRecord = {
  referenceTotalWeightKg: number;
  lines: FranchiseeWeightSplitLineRecord[];
  splitNote?: string;
};

export type PodEvidenceVerificationRecord = {
  status: "pending" | "passed" | "failed" | "skipped";
  reason?: string;
  checkedAt?: string;
  method?: "human" | "ai" | "none";
};

export type PodConfirmationRecord = {
  confirmedAt: string;
  confirmedByUserId?: string;
  receiverName?: string;
  /** Optional contact captured at delivery (e.g. mobile POD). */
  receiverPhone?: string;
  /** Attachment on the delivery note (signature image). */
  receiverSignatureAttachmentId?: string;
  /** Delivery driver at drop-off (mobile POD). */
  dispatcherName?: string;
  dispatcherSignatureAttachmentId?: string;
  note?: string;
  lines: PodConfirmationLineRecord[];
  extraReceiptLines?: FranchiseeExtraReceiptLineRecord[];
  franchiseeWeightSplit?: FranchiseeWeightSplitReportRecord;
  /** mobile | signed_copy (desk scan) | desk */
  source?: "mobile" | "signed_copy" | "desk";
  /** Scanned / photographed customer-signed DN uploaded from ERP. */
  signedCopyAttachmentId?: string;
  /** Human today; AI verification stub for future invoice gate. */
  evidenceVerification?: PodEvidenceVerificationRecord;
};

/** Driver pickup at collection / processing (before IN_TRANSIT). */
export type DispatchPickupLineRecord = {
  lineId: string;
  loadedWeightKg: number;
  varianceReason?: string;
};

export type DispatchPickupRecord = {
  dispatchedAt: string;
  dispatchedByUserId?: string;
  dispatcherName: string;
  signatureAttachmentId: string;
  lines: DispatchPickupLineRecord[];
};

export type DeliveryCheckInRecord = {
  checkedInAt: string;
  checkedInByUserId?: string;
  latitude: number;
  longitude: number;
  distanceM: number;
  withinGeofence: boolean;
  geofenceRadiusM: number;
};

export type WarehouseDropLineRecord = {
  lineId: string;
  droppedWeightKg: number;
  varianceReason?: string;
};

export type WarehouseDropRecord = {
  droppedAt: string;
  droppedByUserId?: string;
  dispatcherName: string;
  signatureAttachmentId: string;
  warehouseId: string;
  note?: string;
  lines: WarehouseDropLineRecord[];
  draftGrnId?: string;
  receivedAt?: string;
  receivedByUserId?: string;
};

export type DocumentDetailRecord = {
  accountingDate?: string; costPostingDate?: string;
  adjustmentEffect?: "SUPPLIER_RETURN" | "PRICE_DECREASE" | "PRICE_INCREASE" | "PHYSICAL_RETURN";
  /** Return reason code for a physical customer credit (damages, not ordered, …). */
  returnReason?: string;
  /** Credit note raised from the Credit notes screen for a customer complaint: reason is expiry, mould or damages. */
  complaintCredit?: boolean;
  /** Returned notes: the customer's own return number. */
  customerReturnNumber?: string;
  stockAccountingVersion?: number;
  companyAverageCosting?: boolean;
  /** Credit notes: goods may be returned although no stock cost is kept (org flag uncostedReturns). */
  goodsReturnsAllowed?: boolean;
  id: string;
  type: DocTypeKey;
  number: string;
  date: string;
  /** Present when the API could resolve a user for the current status. */
  statusActor?: DocumentStatusActor | null;
  /** Resolved creator display name (when distinct from status actor). */
  createdByName?: string;
  partyId?: string;
  party?: string;
  branchId?: string;
  warehouseId?: string;
  /** Customer price tag used for FMCG sales pricing (resolved from doc, chain, or party default). */
  priceListId?: string;
  priceListName?: string;
  /** Tax tag applied to the document lines. */
  taxConfigId?: string;
  /** Unit prices already include VAT. */
  linesAreTaxInclusive?: boolean;
  total?: number;
  currency: string;
  exchangeRate?: number;
  status: string;
  availableActions?: Array<"submit" | "approve" | "post" | "cancel" | "reverse">;
  availableConversionTargets?: DocTypeKey[];
  /** Delivery note or sales order made final by its signed or posted invoice: no edits, only a credit note. */
  invoiceEditLock?: { invoiceId: string; invoiceNumber: string; signed: boolean };
  outputTemplateId?: string;
  /** FMCG: pack UOM lines missing pieces-per-pack — convert to DN blocked. */
  packagingBlockingConversion?: boolean;
  packagingMissingLines?: Array<{
    productId: string;
    unit: string;
    description?: string;
    productName?: string;
    productSku?: string;
  }>;
  subtotal?: number;
  /** Document-level discount amount when offered. */
  discount?: number;
  tax?: number;
  lines: Array<{
    id?: string;
    description: string;
    qty?: number;
    unit?: string;
    /** How this quantity is packed, e.g. "1 CTN * 12 PCS". */
    packing?: string;
    unitPrice?: number;
    /** Line discount percent when offered. */
    discount?: number;
    amount?: number;
    tax?: number;
    productId?: string;
    productName?: string;
    productSku?: string;
    productSize?: string;
    productBarcode?: string;
    /** FMCG: this line's pack UOM has no pieces count on the product. */
    packagingMissing?: boolean;
    accountId?: string;
    accountName?: string;
    accountCode?: string;
    sourceDocumentId?: string;
    sourceDocumentType?: DocTypeKey;
    sourceLineId?: string;
    sourceQuantity?: number;
    creditCapacity?: { credited: number; reserved: number; available: number };
    orderedQuantity?: number;
    shippedQuantity?: number;
    backorderQuantity?: number;
    fulfilmentStatus?: "SHIPPED" | "NOT_PACKED" | "PARTIALLY_PACKED";
    fulfilmentReasonCode?: string;
    fulfilmentReason?: string;
    convertedQuantity?: number;
    remainingQuantity?: number;
    taxCodeId?: string;
    /** Resolved line tax or product default when line has no explicit code. */
    effectiveTaxCodeId?: string;
    taxCodeCode?: string;
    taxCodeName?: string;
    taxRate?: number;
    /** Line gross weight shipped (delivery-note POD baseline). */
    weightKg?: number;
    receivedWeightKg?: number;
    orderedWeightKg?: number;
    receiptVarianceKg?: number;
    paidWeightKg?: number;
    paidVarianceKg?: number;
    varianceReasonCode?: string;
    varianceReason?: string;
    odaflowProductId?: string;
    odaflowPackSize?: string;
    odaflowBarcode?: string;
  }>;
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
    typeKey: DocTypeKey;
    number: string;
    status: string;
    date: string;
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
  attachments: DocumentAttachmentRecord[];
  comments: DocumentCommentRecord[];
  approvalHistory: DocumentTimelineEntry[];
  auditHistory: DocumentTimelineEntry[];
  emailedAt?: string;
  emailedTo?: string;
  notes?: string;
  supplierInvoiceNumber?: string;
  supplierCuInvoiceNumber?: string;
  dueDate?: string;
  paymentStatus?: "UNPAID" | "PARTIALLY_PAID" | "PAID";
  paidAmount?: number;
  openAmount?: number;
  isOverdue?: boolean;
  documentChain?: DocumentChainNode[];
  /** Proof of delivery (delivery-note only). */
  podConfirmation?: PodConfirmationRecord;
  /** Driver pickup / collection weights (delivery-note only). */
  dispatchPickup?: DispatchPickupRecord;
  deliveryCheckIn?: DeliveryCheckInRecord;
  warehouseDrop?: WarehouseDropRecord;
  /** Admin can amend in-transit dispatch when allowed (delivery-note only). */
  dispatchAmendEligibility?: { allowed: boolean; reason?: string };
  /** KRA / Incotex signing (invoice, credit note, debit note). */
  fiscalState?: string;
  fiscalAttemptId?: string;
  kraSigning?: KraSigningRecord | null;
  /** Credit/debit note: original invoice CU number typed from the Sage copy (signing reference). */
  kraRelatedCuInvoiceNumber?: string;
  /** FMCG sales document flow: separate status tracks and the next warehouse action. */
  salesFlow?: {
    mode: "classic" | "pick_pack_first" | "route_dispatch" | "joy_dispatch";
    steps: string[];
    actions: string[];
    pickPack?: { id: string; number: string; status: string } | null;
    invoice?: { id: string; number: string; status: string } | null;
    deliveryNote?: { id: string; number: string; status: string } | null;
    tracks: {
      orderStatus: string;
      invoiceStatus: string;
      kraStatus: string;
      dispatchStatus: string;
      deliveryStatus: string;
      podStatus: string;
    };
    kraLabel: string;
    kraError?: string;
    podSource?: string | null;
    podConfirmedAt?: string | null;
    receiverName?: string | null;
  } | null;
  /** Odaflow SFA source metadata (sales orders synced from Odaflow). */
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
  /** Customer name as captured on the SFA order (may differ from mapped ERP party). */
  odaflowCustomerName?: string;
  /** Customer's own purchase order number. Optional on a Joy invoice. */
  customerLpoNumber?: string;
  /** SFA branch deliver-to. The invoice customer is the supermarket party. */
  deliveryAddress?: string;
  shipToSiteId?: string;
  /** Route sales order: store the goods are picked from. Blank means the dispatch store. */
  sourceWarehouseId?: string;
  joyRoute?: JoyRouteSnapshot;
  createdAt?: string;
};

export type DocumentChainNode = {
  id: string;
  number: string;
  typeKey: string;
  status: string;
  total?: number;
  date?: string;
  children: DocumentChainNode[];
};
