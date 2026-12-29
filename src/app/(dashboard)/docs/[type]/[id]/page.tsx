"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useAccountingOnly } from "@/lib/api/invoice-posting";
import * as React from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { creditQuantityPreview } from "@/lib/docs/credit-quantity-preview";
import { DocumentPageShell } from "@/components/docs/DocumentPageShell";
import { DocumentHubUploadButton } from "@/components/documents/DocumentHubUploadButton";
import { linkHubDocument } from "@/lib/api/document-hub";
import { DocumentFulfilmentLinesTable } from "@/components/docs/DocumentFulfilmentLinesTable";
import { LinePackingCell } from "@/components/docs/LinePackingCell";
import { PurchaseOrderEmailPanel } from "@/components/purchasing/PurchaseOrderEmailPanel";
import { CreditNoteEditor } from "@/components/docs/CreditNoteEditor";
import { DocumentTabs } from "@/components/docs/DocumentTabs";
import { DocumentRightPanel } from "@/components/docs/DocumentRightPanel";
import { DocumentTimeline } from "@/components/docs/DocumentTimeline";
import { DocumentAttachments } from "@/components/docs/DocumentAttachments";
import { DocumentPriceTagControl } from "@/components/docs/DocumentPriceTagControl";
import { DocumentAdjustmentEffect } from "@/components/docs/DocumentAdjustmentEffect";
import { DocumentComments } from "@/components/docs/DocumentComments";
import { DocumentTaxesPanel } from "@/components/docs/DocumentTaxesPanel";
import { DocumentTabLoading } from "@/components/docs/DocumentTabLoading";
import { PodSignaturePad } from "@/components/docs/PodSignaturePad";
import { SfaDeliveryAddress } from "@/components/location/SfaDeliveryAddress";
import { DeliveryEvidencePanel } from "@/components/docs/DeliveryEvidencePanel";
import { PrintPreviewDrawer } from "@/components/docs/PrintPreviewDrawer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmailRecipientsInput, hasInvalidEmail } from "@/components/docs/EmailRecipientsInput";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { getDocTypeConfig } from "@/config/documents";
import type { DocTypeKey } from "@/config/documents/types";
import { formatMoney, kesEquivalent } from "@/lib/money";
import { DualCurrencyAmount } from "@/components/ui/dual-currency-amount";
import { documentExportFileName } from "@/lib/documents/export-filename";
import { t } from "@/lib/terminology";
import { useOrgContextStore, useTerminology } from "@/stores/orgContextStore";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { chartAccountPostingNotice, postingAccountsHref } from "@/lib/inventory/posting-account-notice";
import { canonicalIndustryTemplateId, FMCG_BAKERY_TEMPLATE_ID, FMCG_SELLING_TEMPLATE_IDS, isBakeryTemplate, requiresStampedDeliveryNote } from "@/config/industry";
import { customerDeliveryAddressText } from "@/lib/docs/customer-delivery-address";
import {
  invoicePaymentAlreadyRecorded,
  invoicePaymentChoiceLabel,
  invoicePaymentChoices,
  customerInvoicePaymentMethod,
  invoicePaymentMethodToApply,
  parseInvoicePaymentMethod,
  type InvoicePaymentMethod,
} from "@/lib/docs/invoice-payment-method";
import { DeliveryNoteEditHistory } from "@/components/docs/DeliveryNoteEditHistory";
import { InvoiceCorrectionsPanel } from "@/components/docs/InvoiceCorrectionsPanel";
import { CustomerLpoField } from "@/components/docs/CustomerLpoField";
import { InvoiceNumberField } from "@/components/docs/InvoiceNumberField";
import {
  addDocumentCommentApi,
  amendDeliveryNoteDispatchApi,
  confirmDeliveryPodApi,
  confirmDeliveryPodFromSignedCopyApi,
  convertDocumentApi,
  documentActionApi,
  downloadDocumentPdfApi,
  downloadDocumentExcelApi,
  downloadDocumentAttachmentApi,
  fetchDocumentDetailApi,
  fetchFiscalPostingPreflightApi,
  type FiscalPostingPreflight,
  patchDocumentApi,
  requestDocumentApprovalApi,
  sendDocumentEmailApi,
  fetchDocumentBillingRecipientsApi,
  type DocumentEmailDraft,
  settleInvoiceApi,
  uploadDocumentAttachmentApi,
} from "@/lib/api/documents";
import {
  fetchSalesDocumentFlowApi,
  generateInvoiceAndDeliveryNoteApi,
  startPickPackFromSalesOrderApi,
} from "@/lib/api/sales-document-flow";
import { fetchLandedCostAllocation, type ExistingLandedCostAllocation } from "@/lib/api/landed-cost";
import { CostImpactPanel } from "@/components/operational/CostImpactPanel";
import { fetchWarehouseOptions } from "@/lib/api/lookups";
import { fetchApBillsPageApi, searchApSupplierOptionsApi, searchArCustomerOptionsApi } from "@/lib/api/payments";
import { fetchPartyByIdApi, formatPartyDisplayName, updatePartyApi, type PartyLookupOption } from "@/lib/api/parties";
import { createPaymentTermApi, fetchPaymentTermsApi, type PaymentTermRow } from "@/lib/api/payment-terms";
import { CustomerLink } from "@/components/customers/CustomerLink";
import type { DocumentDetailRecord } from "@/lib/types/documents";
import {
  DocumentDetailHeader,
  DocumentDetailHeaderSkeleton,
} from "@/components/docs/document-detail-header";
import { DocumentChainTimeline } from "@/components/docs/document-chain-timeline";
import { DocumentLineProductDescription } from "@/components/docs/DocumentLineProductDescription";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import { DeliveryNoteWarehousePanel } from "@/components/docs/DeliveryNoteWarehousePanel";
import { deliveryLinePrimaryLabel, deliveryLineSku } from "@/lib/documents/format-delivery-line";
import { numericItemCodeSort } from "@/lib/products/item-code";
import { fetchPickPackTasks, fetchPutawayTasks } from "@/lib/api/warehouse-execution";
import { WarehouseProductPicker } from "@/components/warehouse/warehouse-product-picker";
import { toast } from "sonner";
import { InvoiceCuNumberField } from "@/components/docs/InvoiceCuNumberField";
import { SageCuNumberCard } from "@/components/kra/SageCuNumberCard";
import * as Icons from "lucide-react";
import { downloadProgressLabel } from "@/lib/api/client";
import SignatureCanvas from "react-signature-canvas";
import { useDockedDocumentSummary } from "@/components/layout/document-panel";
import { useUIStore } from "@/stores/ui-store";
import { useCanWriteDocType, useCanWriteFinance } from "@/lib/rbac/use-write-guard";
import { can, Permissions } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";
import { resolveDocumentCreatedByName } from "@/lib/documents/resolve-created-by-name";
import { KraSigningPanel } from "@/components/kra/KraSigningPanel";
import { PurchaseSupplierRefsCard } from "@/components/docs/PurchaseSupplierRefsCard";
import { listedCuNumber } from "@/lib/kra/kra-signing";
import { isIncotexSignableDocType } from "@/lib/kra/kra-signing";
import { OdaflowSourceCard } from "@/components/integrations/OdaflowSourceCard";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { OdaflowApprovalConfirmDialog } from "@/components/integrations/OdaflowApprovalConfirmDialog";
import { isOdaflowSalesOrder, odaflowSourceFromDetail } from "@/lib/odaflow/sales-order-source";
import { formatDocumentCreatedLabel, todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { ODAFLOW_SALES_REP_ROLE, odaflowBuyerTypeLabel } from "@/lib/odaflow/channel-labels";
import { useOperatingProfile } from "@/lib/fmcg/operating-profile";
import { isRouteDispatchMode } from "@/lib/api/sales-document-flow";
import { fetchJoyLoadNoteForDeliveryNote, fetchJoyLoadNoteForOrder, fetchJoyRouteOrderEditState, markJoyDeliveryNoteDelivered, type JoyDeliveryNoteDeliveryState, type JoyRouteOrderEditState } from "@/lib/api/joy-dispatch";
import { setJoyOrderSalesRep, type JoyOrderAssignment } from "@/lib/api/joy-route-orders";
import { JoyOrderRouteField, JoyOrderShipToField } from "@/components/docs/JoyOrderAssignmentFields";
import { EditableSalesRep } from "@/components/sales/SfaSalesRepPicker";
import { DeliveryNoteDeliveryBanner } from "@/components/docs/DeliveryNoteDeliveryBanner";
import { RouteDeliveryKindDialog } from "@/components/docs/RouteDeliveryKindDialog";
import { documentVatBasis, vatBasisLabel } from "@/lib/docs/vat-basis";
import {
  FmcgPackagingConversionBlocker,
  packagingMissingLineLabel,
  productPackagingHref,
} from "@/components/docs/FmcgPackagingConversionBlocker";
import {
  FiscalPostingPreflightBanner,
  FiscalPostingPreflightDialog,
  preflightFromPostingError,
} from "@/components/docs/FiscalPostingPreflightDialog";

const POD_QTY_TOLERANCE = 0.02;
const POD_WEIGHT_TOLERANCE_KG = 0.05;

/**
 * Line-level mobile POD (qty variance / live signature pad) stays mobile-first.
 * FMCG desk ERP can upload a signed DN copy (see signedPodSheetOpen). Seafood stays mobile-only.
 */
const DELIVERY_NOTE_POD_WEB_ENABLED = false;

/** Pick-pack tasks past these states mean warehouse issue already happened — do not link again from the DN. */
const PICK_PACK_ACTIONABLE_STATUSES = new Set(["PENDING", "PICKED", "PACKED"]);

/** Match backend invoice posting readiness for linked delivery notes. */
function deliveryNoteSatisfiedForInvoicePost(status: string | undefined): boolean {
  const st = String(status ?? "").trim().toUpperCase();
  return ["DELIVERED", "CONVERTED", "POSTED"].includes(st);
}

function computePodLineEvidenceNeeded(row: {
  qtyShipped: number;
  weightKg?: number;
  qtyReceived: string;
  receivedWeightKg: string;
}): boolean {
  const qtyReceivedNum = Number(row.qtyReceived);
  if (!Number.isFinite(qtyReceivedNum)) return false;
  const qtyVariance = Math.abs(qtyReceivedNum - row.qtyShipped) > POD_QTY_TOLERANCE;
  const shippedW = row.weightKg;
  let weightVariance = false;
  const recvWs = row.receivedWeightKg.trim();
  if (typeof shippedW === "number" && shippedW > 0 && recvWs !== "") {
    const rw = Number(recvWs.replace(",", "."));
    if (Number.isFinite(rw)) weightVariance = Math.abs(rw - shippedW) > POD_WEIGHT_TOLERANCE_KG;
  }
  return qtyVariance || weightVariance;
}

function humanizeDocTypeKey(key: string) {
  return key.replace(/-/g, " ");
}

type LinkedDocSummary = NonNullable<DocumentDetailRecord["relatedDocuments"]>[number];

const DN_NEEDS_FULFILMENT_STATUSES = new Set(["DRAFT", "APPROVED"]);

function pickActiveLinkedDeliveryNote(
  relatedDocuments?: DocumentDetailRecord["relatedDocuments"]
): LinkedDocSummary | null {
  if (!relatedDocuments?.length) return null;
  const dns = relatedDocuments.filter(
    (d) =>
      String(d.typeKey ?? "").trim().toLowerCase() === "delivery-note" &&
      String(d.status ?? "").trim().toUpperCase() !== "CANCELLED"
  );
  if (!dns.length) return null;
  const priority = new Map([
    ["DRAFT", 0],
    ["APPROVED", 1],
    ["IN_TRANSIT", 2],
    ["DELIVERED", 3],
    ["POSTED", 4],
    ["CONVERTED", 5],
  ]);
  return [...dns].sort((a, b) => {
    const pa = priority.get(String(a.status ?? "").trim().toUpperCase()) ?? 99;
    const pb = priority.get(String(b.status ?? "").trim().toUpperCase()) ?? 99;
    if (pa !== pb) return pa - pb;
    return String(b.date ?? "").localeCompare(String(a.date ?? ""));
  })[0];
}

function salesOrderCanCreateDeliveryNote(
  document: DocumentDetailRecord | null,
  linkedDeliveryNote: LinkedDocSummary | null
): boolean {
  if (!document?.lines?.length) return !linkedDeliveryNote;
  const hasExplicitRemaining = document.lines.some((line) => typeof line.remainingQuantity === "number");
  if (hasExplicitRemaining) {
    return document.lines.some((line) => (line.remainingQuantity ?? 0) > 0.01);
  }
  if (linkedDeliveryNote) return false;
  return document.lines.some((line) => {
    const qty = line.qty ?? 0;
    const converted = line.convertedQuantity ?? 0;
    return qty - converted > 0.01;
  });
}

function salesOrderRemainingLineSummaries(document: DocumentDetailRecord | null): string[] {
  if (!document?.lines?.length) return [];
  return document.lines
    .map((line) => {
      const remaining =
        typeof line.remainingQuantity === "number"
          ? line.remainingQuantity
          : (line.qty ?? 0) - (line.convertedQuantity ?? 0);
      if (remaining <= 0.01) return null;
      const label = line.productName ?? line.description ?? "Line item";
      const unit = line.unit?.trim();
      return unit ? `${label} (${remaining.toLocaleString()} ${unit})` : `${label} (${remaining.toLocaleString()})`;
    })
    .filter((row): row is string => !!row);
}

function salesOrderFulfilmentInProgress(linkedDeliveryNote: LinkedDocSummary | null): boolean {
  if (!linkedDeliveryNote) return false;
  return DN_NEEDS_FULFILMENT_STATUSES.has(String(linkedDeliveryNote.status ?? "").trim().toUpperCase());
}

const OPEN_FISCAL_STATES = ["PREPARED", "DISPATCHING", "UNCERTAIN", "SIGNED"];

function fiscalRecoveryHref(documentId: string) {
  return `/finance/fiscal-recovery?documentId=${encodeURIComponent(documentId)}`;
}

function openFiscalAttempt(document: { fiscalState?: string; status?: string; kraSigning?: { status?: string } | null } | null | undefined) {
  if (!document || document.status === "POSTED" || document.status === "CANCELLED") return false;
  if (document.kraSigning?.status === "signed") return false;
  return OPEN_FISCAL_STATES.includes(document.fiscalState ?? "");
}

function fiscalRecoveryToast(message: string): { title: string; description: string } | null {
  if (/already has a fiscal attempt/i.test(message)) {
    return {
      title: "This document was not sent to KRA again",
      description: "A previous signing attempt is still open. Open fiscal recovery and confirm what KRA received before you try again.",
    };
  }
  if (/unresolved signing attempt/i.test(message)) {
    return {
      title: "KRA is still finishing another document",
      description: "Open fiscal recovery and resolve that attempt before sending this one.",
    };
  }
  return null;
}

function toastDocumentActionError(error: unknown, documentId?: string): "own" | "other" | false {
  const body = (error as { body?: { code?: string; grns?: Array<{ id: string; number: string }> } }).body;
  const grn = body?.code === "LINKED_GRN_NOT_POSTED" ? body.grns?.[0] : undefined;
  if (grn?.id) {
    toast.error(error instanceof Error ? error.message : "Bill cannot be posted", {
      action: {
        label: `Go to ${grn.number}`,
        onClick: () => {
          window.location.href = `/inventory/receipts/${grn.id}`;
        },
      },
      duration: 12000,
    });
    return false;
  }
  const message = error instanceof Error ? error.message : "Request failed";
  const posting = chartAccountPostingNotice(error);
  if (posting) {
    const returnTo = typeof window !== "undefined" ? window.location.pathname : undefined;
    toast.error("This was not posted", {
      description: posting.message,
      action: {
        label: "Open posting accounts",
        onClick: () => {
          window.location.href = postingAccountsHref(returnTo);
        },
      },
      duration: 20000,
    });
    return false;
  }
  const fiscal = fiscalRecoveryToast(message);
  if (fiscal) {
    const otherDocument = /unresolved signing attempt/i.test(message);
    const href = !otherDocument && documentId ? fiscalRecoveryHref(documentId) : "/finance/fiscal-recovery";
    toast.error(fiscal.title, {
      description: fiscal.description,
      action: {
        label: "Open fiscal recovery",
        onClick: () => {
          window.location.href = href;
        },
      },
      duration: 20000,
    });
    return otherDocument ? "other" : "own";
  }
  toast.error(message);
  return false;
}

function isCreditNoteDoc(type: string | null | undefined): boolean {
  return type === "credit-note" || type === "purchase-credit-note";
}

function roundCreditQty(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Quantity on this document that is not already on another credit note. */
function openCreditQty(line: { qty?: number; convertedQuantity?: number; creditCapacity?: { available: number } }): number {
  return line.creditCapacity?.available ?? Math.max(0, roundCreditQty((line.qty ?? 0) - (line.convertedQuantity ?? 0)));
}

function CreditLineCapacity({ capacity, unit }: {
  capacity?: { credited: number; reserved: number; available: number };
  unit?: string;
}) {
  if (!capacity) return <p className="text-xs text-muted-foreground">Credit availability unavailable</p>;
  const quantity = (value: number) => `${value.toLocaleString()}${unit ? ` ${unit}` : ""}`;
  return (
    <dl className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
      <div><dt className="inline text-muted-foreground">Already credited </dt><dd className="inline">{quantity(capacity.credited)}</dd></div>
      {capacity.reserved > 0 && <div><dt className="inline text-muted-foreground">On other credits </dt><dd className="inline">{quantity(capacity.reserved)}</dd></div>}
      <div><dt className="inline text-muted-foreground">Available to credit </dt><dd className="inline font-semibold">{quantity(capacity.available)}</dd></div>
    </dl>
  );
}

export default function DocViewPage() {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const fiscalReturnTo = pathname;
  const type = params.type as string;
  const id = params.id as string;
  const terminology = useTerminology();
  const templateId = useOrgContextStore((s) => s.templateId);
  const industryCategory = useOrgContextStore((s) => s.industryCategory);
  const fmcgOrg =
    industryCategory === "FMCG" || (industryCategory !== "SEAFOOD" && isFmcgOrg(templateId));
  /** Qty before UOM and a unit price on every document's lines (feature flag docLinesQtyFirst). */
  const qtyFirst = useOrgContextStore((s) => s.featureFlags.docLinesQtyFirst === true);
  const fmcgSellingOrg = (FMCG_SELLING_TEMPLATE_IDS as readonly string[]).includes(
    canonicalIndustryTemplateId(templateId),
  );
  const fmcgSellingDelivery =
    fmcgSellingOrg && (type === "sales-order" || type === "invoice" || type === "credit-note");
  const stampRequired = requiresStampedDeliveryNote(templateId);
  const config = getDocTypeConfig(type);
  const label = config ? t(config.termKey, terminology) : type;
  const canWrite = useCanWriteDocType(type);
  const canWriteFinance = useCanWriteFinance();
  const authUser = useAuthStore((s) => s.user);
  const org = useAuthStore((s) => s.org);
  const operatingProfile = useOperatingProfile(org?.orgId);
  const routeDispatch = operatingProfile.routeDispatch;
  const [salesFlowFallback, setSalesFlowFallback] = React.useState<
    NonNullable<DocumentDetailRecord["salesFlow"]> | null
  >(null);
  const [amendOpen, setAmendOpen] = React.useState(false);
  const [amendReason, setAmendReason] = React.useState("");
  const [amendLineRows, setAmendLineRows] = React.useState<
    Array<{
      lineId: string;
      productId: string;
      description: string;
      productSku?: string;
      unit?: string;
      quantity: string;
    }>
  >([]);
  const [amendLoading, setAmendLoading] = React.useState(false);
  const amendSheetContentRef = React.useRef<HTMLDivElement | null>(null);
  const [amendSelectPortalHost, setAmendSelectPortalHost] = React.useState<HTMLElement | null>(null);
  const setAmendSheetHostRef = React.useCallback((node: HTMLDivElement | null) => {
    amendSheetContentRef.current = node;
    setAmendSelectPortalHost(node);
  }, []);
  const summaryDocked = useDockedDocumentSummary();
  const rightPanelOpen = useUIStore((s) => s.rightPanelOpen) && summaryDocked;
  const [printOpen, setPrintOpen] = React.useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = React.useState(false);
  const [emailTo, setEmailTo] = React.useState("");
  const [emailSending, setEmailSending] = React.useState(false);
  const [emailDefaultsLoading, setEmailDefaultsLoading] = React.useState(false);
  const [emailDefaultsError, setEmailDefaultsError] = React.useState(false);
  const billingEmailType = type === "invoice" || type === "credit-note" || type === "debit-note" ? type : undefined;
  /** Templates, several To and CC addresses, editable text (feature flag emailTemplates). */
  const emailTemplatesOn = useOrgContextStore((s) => s.featureFlags.emailTemplates === true);
  const [emailCc, setEmailCc] = React.useState("");
  const [emailDrafts, setEmailDrafts] = React.useState<DocumentEmailDraft[]>([]);
  const [emailTemplateId, setEmailTemplateId] = React.useState("");
  const [emailSubject, setEmailSubject] = React.useState("");
  const [emailMessage, setEmailMessage] = React.useState("");
  const emailLookupType = billingEmailType ?? (emailTemplatesOn && type === "delivery-note" ? "delivery-note" : undefined);
  React.useEffect(() => {
    if (!emailDialogOpen || !emailLookupType) return;
    let current = true;
    setEmailDefaultsLoading(true);
    setEmailDefaultsError(false);
    setEmailCc("");
    setEmailDrafts([]);
    void fetchDocumentBillingRecipientsApi(emailLookupType, id)
      .then(({ recipients, templates }) => {
        if (!current) return;
        setEmailTo(recipients.join(", "));
        const drafts = templates ?? [];
        setEmailDrafts(drafts);
        const first = drafts.find((d) => d.isDefault) ?? drafts[0];
        setEmailTemplateId(first?.id ?? "");
        setEmailSubject(first?.subject ?? "");
        setEmailMessage(first?.message ?? "");
      })
      .catch(() => { if (current) setEmailDefaultsError(true); })
      .finally(() => { if (current) setEmailDefaultsLoading(false); });
    return () => { current = false; };
  }, [emailLookupType, emailDialogOpen, id]);
  const [settleOpen, setSettleOpen] = React.useState(false);
  const [settleStep, setSettleStep] = React.useState<"payment" | "terms">("payment");
  const [settleDocumentDate, setSettleDocumentDate] = React.useState("");
  const [settleMethod, setSettleMethod] = React.useState<InvoicePaymentMethod>("CASH");
  const customerPaymentMethodRef = React.useRef<InvoicePaymentMethod | null>(null);
  const customerPaymentKnownRef = React.useRef(false);
  const [settleReference, setSettleReference] = React.useState("");
  const [paymentTerms, setPaymentTerms] = React.useState<PaymentTermRow[]>([]);
  const [partyNeedsTerms, setPartyNeedsTerms] = React.useState(false);
  const [settleTermsId, setSettleTermsId] = React.useState("");
  const [settleNetDays, setSettleNetDays] = React.useState("30");
  const [settleSaving, setSettleSaving] = React.useState(false);
  const [pdfDownloading, setPdfDownloading] = React.useState(false);
  const [applyDialogOpen, setApplyDialogOpen] = React.useState(false);
  const [openInvoices, setOpenInvoices] = React.useState<Array<{ id: string; number: string; openAmount: number; currency: string }>>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = React.useState("");
  const [applyAmount, setApplyAmount] = React.useState("");
  const [applyLoading, setApplyLoading] = React.useState(false);
  const [actionLoading, setActionLoading] = React.useState(false);
  const [reverseReceiptOpen, setReverseReceiptOpen] = React.useState(false);
  const [fiscalPostingPreflight, setFiscalPostingPreflight] = React.useState<FiscalPostingPreflight | null>(null);
  const [fiscalRecoveryPrompt, setFiscalRecoveryPrompt] = React.useState<"own" | "other" | false>(false);
  const [fiscalPostingPreflightOpen, setFiscalPostingPreflightOpen] = React.useState(false);
  const [fiscalPostingPreflightChecking, setFiscalPostingPreflightChecking] = React.useState(false);
  const [startPickPackLoading, setStartPickPackLoading] = React.useState(false);
  const [odaflowApprovalOpen, setOdaflowApprovalOpen] = React.useState(false);
  const [odaflowApprovalAction, setOdaflowApprovalAction] = React.useState<"request" | "approve" | "submit" | null>(null);
  const [routeWarehouseChoice, setRouteWarehouseChoice] = React.useState("");
  const [routeWarehouseOptions, setRouteWarehouseOptions] = React.useState<Array<{ id: string; label: string }>>([]);
  const [routeWarehousesLoading, setRouteWarehousesLoading] = React.useState(false);
  /** True only for the very first fetch when document is still null — drives skeleton vs empty-state decisions. */
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [documentLoadError, setDocumentLoadError] = React.useState<string | null>(null);
  const documentRequestRef = React.useRef(0);
  /** True when re-fetching after an action; existing document stays visible. */
  const [refreshing, setRefreshing] = React.useState(false);
  /** Secondary payload (attachments / comments / audit) still loading after core detail. */
  const [extrasLoading, setExtrasLoading] = React.useState(true);
  const loading = initialLoading;
  const [document, setDocument] = React.useState<Awaited<ReturnType<typeof fetchDocumentDetailApi>>>(null);
  const [billBalance, setBillBalance] = React.useState<{ id: string; outstanding: number } | null>(null);
  const billNumber = document?.number;
  const billId = document?.id;
  const billPartyId = document?.partyId;
  const showBillBalance = type === "bill" && document?.status === "POSTED" && can(authUser, "finance.ap.read");
  React.useEffect(() => {
    setBillBalance(null);
    if (!showBillBalance || !billId || !billNumber) return;
    let active = true;
    void fetchApBillsPageApi({ search: billNumber, partyId: billPartyId })
      .then(({ items }) => {
        const bill = items.find((item) => item.id === billId);
        if (active && bill?.outstanding != null) {
          setBillBalance({ id: billId, outstanding: bill.outstanding });
        }
      })
      .catch(() => {
        // Users without AP access can still read the bill details.
      });
    return () => { active = false; };
  }, [billId, billNumber, billPartyId, showBillBalance]);

  React.useEffect(() => {
    customerPaymentKnownRef.current = false;
    customerPaymentMethodRef.current = null;
    if (type !== "invoice" || !document?.partyId) {
      setPartyNeedsTerms(false);
      customerPaymentKnownRef.current = true;
      return;
    }
    let cancelled = false;
    void Promise.all([fetchPartyByIdApi(document.partyId), fetchPaymentTermsApi()])
      .then(([party, terms]) => {
        if (cancelled) return;
        const saved = customerInvoicePaymentMethod(party);
        customerPaymentMethodRef.current = saved;
        customerPaymentKnownRef.current = true;
        setPaymentTerms(terms.filter((term) => term.isActive !== false));
        setPartyNeedsTerms(!party?.paymentTermsId);
        if (party?.paymentTermsId) setSettleTermsId(party.paymentTermsId);
      })
      .catch(() => {
        if (cancelled) return;
        customerPaymentKnownRef.current = true;
        setPartyNeedsTerms(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type, document?.partyId]);
  const [notesDraft, setNotesDraft] = React.useState("");
  const [notesSaving, setNotesSaving] = React.useState(false);
  const [deliveryDraft, setDeliveryDraft] = React.useState("");
  const [deliverySaving, setDeliverySaving] = React.useState(false);
  const [customerAddress, setCustomerAddress] = React.useState<{ partyId: string; text: string } | null>(null);
  const customerAddressSync = React.useRef(new Set<string>());
  const deliveryDraftRef = React.useRef("");
  deliveryDraftRef.current = deliveryDraft;
  const addressDetailsRef = React.useRef<HTMLDetailsElement>(null);
  const [landedAllocation, setLandedAllocation] = React.useState<ExistingLandedCostAllocation | null>(null);
  const [convertOpen, setConvertOpen] = React.useState(false);
  const [convertType, setConvertType] = React.useState<DocTypeKey | null>(null);
  const [convertCreditQtys, setConvertCreditQtys] = React.useState<Record<string, string>>({});
  const [creditQtyDraft, setCreditQtyDraft] = React.useState<Record<string, string>>({});
  const [creditQtySaving, setCreditQtySaving] = React.useState(false);
  const [creditEffectOverride, setCreditEffectOverride] = React.useState<DocumentDetailRecord["adjustmentEffect"]>();
  const [creditWarehouseOverride, setCreditWarehouseOverride] = React.useState<string>();
  const [creditReasonOverride, setCreditReasonOverride] = React.useState<string>();
  const [convertPartyId, setConvertPartyId] = React.useState("");
  const [convertWarehouseId, setConvertWarehouseId] = React.useState("");
  const [convertSupplierInvoiceNo, setConvertSupplierInvoiceNo] = React.useState("");
  const [outputTemplateId, setOutputTemplateId] = React.useState("");
  const [selectedConvertPartyOption, setSelectedConvertPartyOption] = React.useState<PartyLookupOption | null>(null);
  const [warehouseOptions, setWarehouseOptions] = React.useState<Array<{ id: string; label: string }>>([]);
  const [warehouseTaskLink, setWarehouseTaskLink] = React.useState<{ label: string; href: string } | null>(null);
  const [deliveryNoteWarehouseLabel, setDeliveryNoteWarehouseLabel] = React.useState<string | null>(null);
  const [podSheetOpen, setPodSheetOpen] = React.useState(false);
  const [signedPodSheetOpen, setSignedPodSheetOpen] = React.useState(false);
  const [signedPodFile, setSignedPodFile] = React.useState<File | null>(null);
  const [signedPodReceiverName, setSignedPodReceiverName] = React.useState("");
  const [signedPodNote, setSignedPodNote] = React.useState("");
  const [signedPodReceivedDate, setSignedPodReceivedDate] = React.useState("");
  const [signedPodReceiptStatus, setSignedPodReceiptStatus] = React.useState<
    "FULL" | "PARTIAL" | "DISCREPANCY" | "REJECTED"
  >("FULL");
  const [signedPodSaving, setSignedPodSaving] = React.useState(false);
  const [podReceiverName, setPodReceiverName] = React.useState("");
  const [podReceiverPhone, setPodReceiverPhone] = React.useState("");
  const [podNote, setPodNote] = React.useState("");
  const [podLineRows, setPodLineRows] = React.useState<
    Array<{
      lineId: string;
      description: string;
      /** Muted SKU line under primary title (when API provides SKU). */
      displaySku?: string;
      qtyShipped: number;
      weightKg?: number;
      qtyReceived: string;
      receivedWeightKg: string;
      varianceReason: string;
      varianceEvidenceAttachmentIds: string[];
    }>
  >([]);
  const [podSaving, setPodSaving] = React.useState(false);
  const [podEvidenceUploadBusy, setPodEvidenceUploadBusy] = React.useState(false);
  const podSigRef = React.useRef<SignatureCanvas>(null);
  /** Portals AsyncSearchableSelect panel inside the sheet so Radix does not treat option clicks as “outside”. */
  const convertSheetContentRef = React.useRef<HTMLDivElement | null>(null);
  /** Drop-down teardown can synthesize pointer-outside dismiss on the Sheet in the same frame; briefly ignore closes. */
  const convertSheetDismissShieldUntilRef = React.useRef(0);
  const [convertSelectPortalHost, setConvertSelectPortalHost] = React.useState<HTMLElement | null>(null);
  const setConvertSheetHostRef = React.useCallback((node: HTMLDivElement | null) => {
    convertSheetContentRef.current = node;
    setConvertSelectPortalHost(node);
  }, []);
  const convertTargets = React.useMemo(() => {
    const raw = document?.availableConversionTargets ?? [];
    return [...new Set(raw)];
  }, [document?.availableConversionTargets]);

  const linkedDeliveryNote = React.useMemo(
    () => (type === "sales-order" ? pickActiveLinkedDeliveryNote(document?.relatedDocuments) : null),
    [type, document?.relatedDocuments]
  );

  const fulfilmentInProgress = React.useMemo(
    () => type === "sales-order" && salesOrderFulfilmentInProgress(linkedDeliveryNote),
    [type, linkedDeliveryNote]
  );

  const remainingLineSummaries = React.useMemo(
    () => (type === "sales-order" ? salesOrderRemainingLineSummaries(document) : []),
    [type, document]
  );

  const packagingMissingLines = React.useMemo(() => {
    if (type !== "sales-order" || !document) return [];
    if (document.packagingMissingLines?.length) return document.packagingMissingLines;
    return (
      document.lines
        ?.filter((line) => line.packagingMissing && line.productId)
        .map((line) => ({
          productId: line.productId!,
          unit: String(line.unit ?? "pack").trim().toUpperCase(),
          description: line.productName
            ? line.productSku
              ? `${line.productSku} — ${line.productName}`
              : line.productName
            : line.description,
          productName: line.productName,
          productSku: line.productSku,
        })) ?? []
    );
  }, [type, document]);

  const packagingBlocksConversion = packagingMissingLines.length > 0;

  const canCreateDeliveryNote = React.useMemo(
    () =>
      type !== "sales-order" ||
      (!packagingBlocksConversion &&
        salesOrderCanCreateDeliveryNote(document, linkedDeliveryNote)),
    [type, document, linkedDeliveryNote, packagingBlocksConversion]
  );

  const [joyLoadNote, setJoyLoadNote] = React.useState<{ id: string; number: string; status: string } | null>(null);
  const routeOrderNotLoaded = type === "sales-order" && isRouteDispatchMode(document?.salesFlow?.mode) && !joyLoadNote;
  const effectiveConvertTargets = React.useMemo(() => {
    let targets = type === "purchase-request" ? [] : convertTargets;
    if (type === "sales-order") {
      if (fulfilmentInProgress || !canCreateDeliveryNote) {
        targets = targets.filter((t) => t !== "delivery-note");
      }
      // A route order is loaded first: its delivery note and invoice come from the pick list.
      if (routeOrderNotLoaded) targets = targets.filter((t) => t !== "delivery-note" && t !== "invoice");
    }
    return targets;
  }, [type, fulfilmentInProgress, canCreateDeliveryNote, convertTargets, routeOrderNotLoaded]);

  const canAmendDispatch = React.useMemo(
    () =>
      type === "delivery-note" &&
      !!document?.dispatchAmendEligibility?.allowed &&
      (can(authUser, Permissions.SALES_DELIVERIES_AMEND) ||
        can(authUser, Permissions.SALES_WRITE) ||
        can(authUser, Permissions.ADMIN_SETTINGS)),
    [type, document?.dispatchAmendEligibility?.allowed, authUser]
  );

  const canRecordSignedPod = React.useMemo(() => {
    if (!fmcgOrg || !stampRequired) return false;
    if (type !== "delivery-note" || !document) return false;
    if (document.podConfirmation?.confirmedAt) return false;
    const st = String(document.status ?? "").toUpperCase();
    const routeStamp = isRouteDispatchMode(document.salesFlow?.mode);
    const stampable = routeStamp
      ? ["DRAFT", "APPROVED", "IN_TRANSIT", "DELIVERED", "POSTED"]
      : ["IN_TRANSIT", "DELIVERED", "POSTED"];
    if (!stampable.includes(st)) return false;
    return (
      can(authUser, Permissions.SALES_DELIVERIES_POD) ||
      can(authUser, Permissions.SALES_WRITE)
    );
  }, [fmcgOrg, stampRequired, type, document, authUser]);

  React.useEffect(() => {
    if (!amendOpen || !document?.lines?.length) return;
    setAmendReason("");
    setAmendLineRows(
      document.lines.map((line) => ({
        lineId: line.id ?? "",
        productId: line.productId ?? "",
        description: line.productName ?? line.description ?? "Line item",
        productSku: line.productSku,
        unit: line.unit,
        quantity: String(line.qty ?? 0),
      }))
    );
  }, [amendOpen, document?.id, document?.lines]);

  React.useEffect(() => {
    if (!podSheetOpen || !document?.lines?.length) return;
    setPodReceiverName("");
    setPodReceiverPhone("");
    setPodNote("");
    setPodLineRows(
      document.lines.map((l) => ({
        lineId: l.id ?? "",
        description: deliveryLinePrimaryLabel({
          productName: l.productName,
          productSku: l.productSku,
          description: l.description,
        }),
        ...(() => {
          const sku = deliveryLineSku({
            productName: l.productName,
            productSku: l.productSku,
            description: l.description,
          });
          return sku ? { displaySku: sku } : {};
        })(),
        qtyShipped: l.qty ?? 0,
        ...(typeof l.weightKg === "number" && l.weightKg > 0 ? { weightKg: l.weightKg } : {}),
        qtyReceived: String(l.qty ?? 0),
        receivedWeightKg: "",
        varianceReason: "",
        varianceEvidenceAttachmentIds: [],
      }))
    );
    const raf = requestAnimationFrame(() => podSigRef.current?.clear());
    return () => cancelAnimationFrame(raf);
  }, [podSheetOpen, document?.id, document?.lines]);
  const [resolvedPartyName, setResolvedPartyName] = React.useState<string | null>(null);
  const purchaseTaxDoc = ["bill", "purchase-credit-note", "purchase-debit-note"].includes(type);
  const salesTaxDoc = ["invoice", "credit-note", "debit-note"].includes(type);
  const isPurchaseDoc = [
    "purchase-request",
    "purchase-order",
    "grn",
    "bill",
    "purchase-credit-note",
    "purchase-debit-note",
  ].includes(type);
  const isGrnDoc = type === "grn";
  const isFulfilmentDoc = type === "sales-order" || type === "delivery-note";
  const dispatchedDnStatuses = ["IN_TRANSIT", "DELIVERED", "POSTED", "CONVERTED"];
  const showFulfilmentTable = React.useMemo(() => {
    if (!isFulfilmentDoc || !document) return false;
    const lines = document.lines ?? [];
    const st = String(document.status ?? "").toUpperCase();
    const sourceSt = String(document.sourceDocument?.status ?? "").toUpperCase();

    const lineHasGap = (l: (typeof lines)[number]) => {
      const ordered = l.orderedQuantity ?? l.sourceQuantity;
      const shipped = l.shippedQuantity ?? l.qty ?? 0;
      return (
        l.fulfilmentStatus === "NOT_PACKED" ||
        l.fulfilmentStatus === "PARTIALLY_PACKED" ||
        (ordered != null && ordered > shipped + 0.01) ||
        (l.backorderQuantity ?? 0) > 0.01
      );
    };

    if (type === "delivery-note") {
      if (st === "DRAFT") return false;
      if (dispatchedDnStatuses.includes(st)) return true;
      return lines.some(lineHasGap) || sourceSt === "PARTIALLY_FULFILLED";
    }

    return (
      st === "PARTIALLY_FULFILLED" ||
      sourceSt === "PARTIALLY_FULFILLED" ||
      lines.some(lineHasGap)
    );
  }, [document, isFulfilmentDoc, type]);
  const counterpartyLabel = isPurchaseDoc ? "Supplier" : "Customer / Supplier";
  const displayPartyName = resolvedPartyName ?? document?.party ?? "—";

  const pdfExportFileName = React.useMemo(
    () =>
      documentExportFileName({
        type,
        number: document?.number,
        partyName: displayPartyName !== "—" ? displayPartyName : document?.party,
        ext: "pdf",
      }),
    [type, document?.number, displayPartyName, document?.party]
  );

  const handleDownloadPdf = React.useCallback(async () => {
    if (pdfDownloading) return;
    const toastId = toast.loading("Preparing PDF…");
    setPdfDownloading(true);
    try {
      const ok = await downloadDocumentPdfApi(
        type as DocTypeKey,
        id,
        pdfExportFileName,
        (msg) => toast.error(msg || "Export not available.", { id: toastId }),
        (update) => toast.loading(downloadProgressLabel(update), { id: toastId })
      );
      if (ok) toast.success("PDF downloaded.", { id: toastId });
    } finally {
      setPdfDownloading(false);
    }
  }, [pdfDownloading, type, id, pdfExportFileName]);

  React.useEffect(() => {
    setResolvedPartyName(null);
    if (!document?.partyId) return;
    const p = (document.party ?? "").trim();
    const uuidLike =
      !p ||
      p === document.partyId ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p);
    if (!uuidLike) return;
    let cancelled = false;
    void fetchPartyByIdApi(document.partyId)
      .then((row) => {
        if (!cancelled && row?.name?.trim()) {
          setResolvedPartyName(formatPartyDisplayName(row) || row.name.trim());
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [document?.partyId, document?.party]);
  const availableActions = document?.availableActions ?? [];
  const canRequestApproval = availableActions.includes("submit");
  const canApprove = availableActions.includes("approve");
  const fiscalUnresolved = ["PREPARED", "DISPATCHING", "UNCERTAIN"].includes(document?.fiscalState ?? "");
  const canPost = availableActions.includes("post") && !fiscalUnresolved;
  const accountingOnly = useAccountingOnly();
  const signAndPost = isIncotexSignableDocType(type) && !accountingOnly;
  const fiscallySigned = ["invoice", "credit-note", "debit-note"].includes(type) && document?.kraSigning?.status === "signed";
  /** A route order whose delivery note exists stays editable until its invoice is signed. */
  const [routeOrderEdit, setRouteOrderEdit] = React.useState<JoyRouteOrderEditState | null>(null);
  const salesOrderStatus = type === "sales-order" ? document?.status : undefined;
  React.useEffect(() => {
    if (!salesOrderStatus || !["FULFILLED", "PARTIALLY_FULFILLED", "APPROVED"].includes(salesOrderStatus)) {
      setRouteOrderEdit(null);
      return;
    }
    let cancelled = false;
    fetchJoyRouteOrderEditState(id)
      .then((state) => { if (!cancelled) setRouteOrderEdit(state); })
      .catch(() => { if (!cancelled) setRouteOrderEdit(null); });
    return () => { cancelled = true; };
  }, [id, salesOrderStatus, document?.total]);
  const canCancel = availableActions.includes("cancel") && !fiscallySigned && !fiscalUnresolved;
  const canReverse = availableActions.includes("reverse");
  const [cancelRouteNoteOpen, setCancelRouteNoteOpen] = React.useState(false);
  const cancelThisDocument = async () => {
    setActionLoading(true);
    try {
      await documentActionApi(type as DocTypeKey, id, "cancel");
      await refreshDocument(true);
      toast.success("Document cancelled.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionLoading(false);
    }
  };
  const reverseThisDocument = async () => {
    setActionLoading(true);
    try {
      await documentActionApi(type as DocTypeKey, id, "reverse");
      await refreshDocument(true);
      toast.success("Reversal created.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionLoading(false);
    }
  };
  const odaflowSalesOrder = type === "sales-order" && isOdaflowSalesOrder(document);
  const needsRouteWarehouse =
    odaflowSalesOrder &&
    routeDispatch &&
    !document?.warehouseId?.trim();
  const odaflowSource = odaflowSourceFromDetail(document);

  function openOdaflowApproval(action: "request" | "approve" | "submit") {
    setOdaflowApprovalAction(action);
    setOdaflowApprovalOpen(true);
  }

  async function runOdaflowApprovalConfirm() {
    if (!odaflowApprovalAction) return;
    setActionLoading(true);
    try {
      if (needsRouteWarehouse) {
        const warehouseId = routeWarehouseChoice.trim();
        if (!warehouseId) {
          throw new Error("Select the route warehouse. That store is the route this order is going to.");
        }
        await patchDocumentApi(type as DocTypeKey, id, { warehouseId });
      }
      if (odaflowApprovalAction === "request" || odaflowApprovalAction === "submit") {
        const result = await requestDocumentApprovalApi(type as DocTypeKey, id);
        await refreshDocument(true);
        toast.success(
          result.autoApproved
            ? "Approved."
            : odaflowApprovalAction === "submit"
              ? "Submitted for approval."
              : "Approval requested."
        );
      } else {
        await documentActionApi(type as DocTypeKey, id, "approve");
        await refreshDocument(true);
        toast.success(type === "bill" ? "Bill approved." : "Document approved.");
      }
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setActionLoading(false);
      setOdaflowApprovalAction(null);
    }
  }
  const printDoc = React.useMemo(
    () => ({
      type,
      id,
      number: document?.number,
      title: `${label} ${document?.number ?? id}`,
      date: document?.date,
      dueDate: document?.dueDate,
      party: displayPartyName,
      reference: document?.sourceDocument?.number,
      total: document?.total ?? 0,
      subtotal: document?.subtotal ?? document?.total ?? 0,
      tax: document?.tax,
      discount: document?.discount,
      currency: document?.currency ?? "KES",
      notes: document?.notes,
      orgName: org?.name,
      orgTaxId: org?.taxId,
      lines: document?.lines?.map((line) => ({
        description: line.description || line.productName || String(line.productId ?? ""),
        qty: line.qty,
        uom: line.unit,
        unitPrice: line.unitPrice,
        discount: line.discount,
        amount: line.amount,
        tax: line.tax,
      })),
    }),
    [type, id, label, document, displayPartyName, org?.name, org?.taxId]
  );

  const refreshDocument = React.useCallback(
    async (isBackground = false, fullPayload = true) => {
      const request = ++documentRequestRef.current;
      setDocumentLoadError(null);
      if (isBackground) {
        setRefreshing(true);
      } else {
        setInitialLoading(true);
        setExtrasLoading(true);
        // Clear previous SO/DN so switching documents never flashes stale totals/tabs.
        setDocument(null);
      }
      try {
        const detail = await fetchDocumentDetailApi(type as DocTypeKey, id, {
          include: fullPayload ? ["all"] : ["core"],
        });
        if (request !== documentRequestRef.current) return;
        setDocument(detail);
        if (!detail) setDocumentLoadError("This document could not be found in the current company.");
      } catch (e) {
        if (request !== documentRequestRef.current) return;
        setDocumentLoadError((e as Error).message || "Could not load this document.");
        toast.error((e as Error).message);
      } finally {
        if (request === documentRequestRef.current) {
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [type, id]
  );

  const runPost = React.useCallback(async (postingDate?: string) => {
    const date = postingDate?.trim().slice(0, 10);
    const result = await documentActionApi(
      type as DocTypeKey,
      id,
      "post",
      undefined,
      date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : undefined,
    );
    setDocument((prev) => prev ? {
      ...prev,
      status: "POSTED",
      ...(date ? { date } : {}),
      availableActions: [],
      availableConversionTargets: [],
    } : prev);
    toast.success(result.kraNotice || (signAndPost ? "Signed and posted." : "Document posted."));
    void refreshDocument(true);
  }, [id, refreshDocument, signAndPost, type]);

  const loadFiscalPostingPreflight = React.useCallback(async () => {
    if (!signAndPost || !canPost) return null;
    const result = await fetchFiscalPostingPreflightApi(type as DocTypeKey, id);
    setFiscalPostingPreflight(result);
    return result;
  }, [canPost, id, signAndPost, type]);

  React.useEffect(() => {
    if (!signAndPost || !canPost || !document?.id) {
      setFiscalPostingPreflight(null);
      return;
    }
    let cancelled = false;
    void fetchFiscalPostingPreflightApi(type as DocTypeKey, id)
      .then((result) => {
        if (!cancelled) setFiscalPostingPreflight(result);
      })
      .catch(() => {
        if (!cancelled) setFiscalPostingPreflight(null);
      });
    return () => {
      cancelled = true;
    };
  }, [canPost, document?.id, document?.tax, document?.lines, id, signAndPost, type]);

  const reportActionError = React.useCallback((error: unknown) => {
    const prompt = toastDocumentActionError(error, id);
    if (prompt) setFiscalRecoveryPrompt(prompt);
  }, [id]);

  const ensureFiscalPostingReady = React.useCallback(async () => {
    if (!signAndPost) return true;
    try {
      const check = (await loadFiscalPostingPreflight()) ?? fiscalPostingPreflight;
      if (check?.applies && !check.ready) {
        setFiscalPostingPreflightOpen(true);
        return false;
      }
      return true;
    } catch {
      return true;
    }
  }, [fiscalPostingPreflight, loadFiscalPostingPreflight, signAndPost]);

  const requestPost = React.useCallback(async () => {
    const bakeryPayments = isBakeryTemplate(templateId);
    const paymentRecorded = invoicePaymentAlreadyRecorded(bakeryPayments, document?.retailPaymentMethod);
    let needsTerms = partyNeedsTerms;
    if (type === "invoice" && document && !paymentRecorded && !customerPaymentKnownRef.current && document.partyId) {
      try {
        const party = await fetchPartyByIdApi(document.partyId);
        const saved = customerInvoicePaymentMethod(party);
        customerPaymentMethodRef.current = saved;
        customerPaymentKnownRef.current = true;
        needsTerms = !party?.paymentTermsId;
        setPartyNeedsTerms(needsTerms);
        if (party?.paymentTermsId) setSettleTermsId(party.paymentTermsId);
      } catch {
        customerPaymentKnownRef.current = true;
      }
    }
    const postingDate =
      document?.date?.trim().slice(0, 10) && /^\d{4}-\d{2}-\d{2}$/.test(document.date.trim().slice(0, 10))
        ? document.date.trim().slice(0, 10)
        : todayNairobiYmd();
    if (type === "invoice" && document && !paymentRecorded) {
      const method = invoicePaymentMethodToApply(bakeryPayments, customerPaymentMethodRef.current);
      if (!method) {
        setSettleMethod(invoicePaymentChoices(bakeryPayments)[0] ?? "CASH");
        setSettleDocumentDate(postingDate);
        setSettleStep("payment");
        setSettleOpen(true);
        return;
      }
      setActionLoading(true);
      try {
        await settleInvoiceApi(id, { method });
        customerPaymentMethodRef.current = method;
        setDocument((prev) => prev ? { ...prev, retailPaymentMethod: method, orderChannel: "MANUAL" } : prev);
        if (needsTerms) {
          setSettleDocumentDate(postingDate);
          setSettleStep("terms");
          setSettleOpen(true);
          return;
        }
        if (!(await ensureFiscalPostingReady())) return;
        await runPost(postingDate);
      } catch (error) {
        const blocked = preflightFromPostingError(error instanceof Error ? error.message : "");
        if (blocked) {
          setFiscalPostingPreflight(blocked);
          setFiscalPostingPreflightOpen(true);
        } else {
          reportActionError(error);
        }
      } finally {
        setActionLoading(false);
      }
      return;
    }
    if (needsTerms && type === "invoice") {
      setSettleDocumentDate(postingDate);
      setSettleStep("terms");
      setSettleOpen(true);
      return;
    }
    if (!(await ensureFiscalPostingReady())) return;
    setActionLoading(true);
    try {
      await runPost(postingDate);
    } catch (error) {
      const blocked = preflightFromPostingError(error instanceof Error ? error.message : "");
      if (blocked) {
        setFiscalPostingPreflight(blocked);
        setFiscalPostingPreflightOpen(true);
      } else {
        reportActionError(error);
      }
    } finally {
      setActionLoading(false);
    }
  }, [
    document,
    ensureFiscalPostingReady,
    id,
    partyNeedsTerms,
    reportActionError,
    runPost,
    templateId,
    type,
  ]);

  const retryPostAfterFiscalSetup = React.useCallback(async () => {
    setFiscalPostingPreflightChecking(true);
    try {
      const check = await loadFiscalPostingPreflight();
      if (check?.applies && !check.ready) {
        setFiscalPostingPreflight(check);
        setFiscalPostingPreflightOpen(true);
        return;
      }
      setFiscalPostingPreflightOpen(false);
      setActionLoading(true);
      try {
        const postingDate =
          document?.date?.trim().slice(0, 10) && /^\d{4}-\d{2}-\d{2}$/.test(document.date.trim().slice(0, 10))
            ? document.date.trim().slice(0, 10)
            : todayNairobiYmd();
        await runPost(postingDate);
      } catch (error) {
        const blocked = preflightFromPostingError(error instanceof Error ? error.message : "");
        if (blocked) {
          setFiscalPostingPreflight(blocked);
          setFiscalPostingPreflightOpen(true);
        } else {
          reportActionError(error);
        }
      } finally {
        setActionLoading(false);
      }
    } finally {
      setFiscalPostingPreflightChecking(false);
    }
  }, [document?.date, loadFiscalPostingPreflight, reportActionError, runPost]);

  /** Load attachments, comments, and audit after core document renders. */
  React.useEffect(() => {
    if (initialLoading || !document?.id) return;
    let cancelled = false;
    setExtrasLoading(true);
    void fetchDocumentDetailApi(type as DocTypeKey, id, {
      include: ["attachments", "comments", "audit"],
    })
      .then((extra) => {
        if (cancelled || !extra) return;
        setDocument((prev) => {
          if (cancelled || !extra) return prev ?? null;
          if (!prev) return extra;
          const merged = {
            ...prev,
            attachments: extra.attachments ?? prev.attachments,
            comments: extra.comments ?? prev.comments,
            auditHistory: extra.auditHistory ?? prev.auditHistory,
            approvalHistory: extra.approvalHistory ?? prev.approvalHistory,
          };
          return {
            ...merged,
            createdByName: resolveDocumentCreatedByName(merged) ?? merged.createdByName,
          };
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setExtrasLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type, id, document?.id, initialLoading]);

  React.useEffect(() => {
    // Core first (header/lines), then extras load with tab-level spinners.
    void refreshDocument(false, false);
  }, [refreshDocument]);

  React.useEffect(() => {
    if (!fmcgOrg || type !== "sales-order") {
      setSalesFlowFallback(null);
      return;
    }
    if (document?.salesFlow) {
      setSalesFlowFallback(null);
      return;
    }
    const status = String(document?.status ?? "").toUpperCase();
    if (!["APPROVED", "PARTIALLY_FULFILLED"].includes(status)) {
      setSalesFlowFallback(null);
      return;
    }
    let cancelled = false;
    fetchSalesDocumentFlowApi()
      .then((settings) => {
        if (cancelled || settings.mode !== "pick_pack_first") {
          if (!cancelled) setSalesFlowFallback(null);
          return;
        }
        setSalesFlowFallback({
          mode: "pick_pack_first",
          steps: [
            "Sales order",
            "Pick & pack",
            "Invoice + delivery note",
            "Dispatch",
            "Proof of delivery",
          ],
          actions: ["start-pick-pack"],
          pickPack: null,
          invoice: null,
          deliveryNote: null,
          tracks: {
            orderStatus: "APPROVED",
            invoiceStatus: "NOT_CREATED",
            kraStatus: "NOT_SUBMITTED",
            dispatchStatus: "PENDING",
            deliveryStatus: "NOT_DISPATCHED",
            podStatus: "NOT_RECEIVED",
          },
          kraLabel: "KRA: Not submitted",
          podSource: null,
          podConfirmedAt: null,
          receiverName: null,
        });
      })
      .catch(() => {
        if (!cancelled) setSalesFlowFallback(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fmcgOrg, type, document?.id, document?.status, document?.salesFlow]);

  const savedCreditQtyKey = (document?.lines ?? []).map((line) => `${line.id}:${line.qty}`).join("|");
  React.useEffect(() => { setCreditQtyDraft({}); }, [id, savedCreditQtyKey]);
  React.useEffect(() => {
    setCreditEffectOverride(undefined);
    setCreditWarehouseOverride(undefined);
    setCreditReasonOverride(undefined);
  }, [id, document?.adjustmentEffect, document?.warehouseId, document?.returnReason]);

  const draftCredit = isCreditNoteDoc(type) && document?.status === "DRAFT";
  const creditLinesByCode = React.useMemo(
    () =>
      [...(document?.lines ?? [])].sort(
        (a, b) =>
          numericItemCodeSort({ sku: a.productSku }) - numericItemCodeSort({ sku: b.productSku }) ||
          deliveryLinePrimaryLabel(a).localeCompare(deliveryLinePrimaryLabel(b)),
      ),
    [document?.lines],
  );
  const creditEditable = draftCredit && canWrite && !fiscallySigned && !fiscalUnresolved;
  const creditEffect = creditEffectOverride ?? document?.adjustmentEffect ?? "";
  const creditWarehouse = creditWarehouseOverride ?? document?.warehouseId ?? "";
  const creditReason = creditReasonOverride ?? document?.returnReason ?? "";
  const creditEffectDirty = draftCredit && (
    creditEffect !== (document?.adjustmentEffect ?? "") ||
    creditReason !== (document?.returnReason ?? "") ||
    ((creditEffect === "SUPPLIER_RETURN" || creditEffect === "PHYSICAL_RETURN") && creditWarehouse !== (document?.warehouseId ?? ""))
  );

  React.useEffect(() => {
    if (!initialLoading && document) setNotesDraft(document.notes ?? "");
  }, [initialLoading, document?.id, document?.notes]);

  React.useEffect(() => {
    if (!initialLoading && document) setDeliveryDraft(document.deliveryAddress ?? "");
  }, [initialLoading, document?.id, document?.deliveryAddress]);

  React.useEffect(() => {
    if (!fmcgSellingDelivery || !document?.partyId) {
      setCustomerAddress(null);
      return;
    }
    const partyId = document.partyId;
    let active = true;
    setCustomerAddress((current) => (current?.partyId === partyId ? current : null));
    void fetchPartyByIdApi(partyId)
      .then((party) => {
        if (!active) return;
        setCustomerAddress({ partyId, text: customerDeliveryAddressText(party?.address) });
      })
      .catch(() => {
        if (!active) return;
        setCustomerAddress(null);
      });
    return () => {
      active = false;
    };
  }, [fmcgSellingDelivery, document?.partyId, document?.id]);

  React.useEffect(() => {
    if (!fmcgSellingDelivery || document?.status !== "DRAFT" || !document.partyId || !document.id) return;
    if (!customerAddress || customerAddress.partyId !== document.partyId) return;
    const fromCustomer = customerAddress.text.trim();
    if (!fromCustomer || document.deliveryAddress?.trim()) return;
    if (customerAddressSync.current.has(document.id)) return;
    const typed = deliveryDraftRef.current.trim();
    const saved = (document.deliveryAddress ?? "").trim();
    if (typed && typed !== saved) return;
    customerAddressSync.current.add(document.id);
    setDeliveryDraft(fromCustomer);
    const docId = document.id;
    const docType = type as DocTypeKey;
    void patchDocumentApi(docType, docId, { deliveryAddress: fromCustomer })
      .then(() => {
        if (docId === id) return refreshDocument(true);
      })
      .catch(() => {
        customerAddressSync.current.delete(docId);
      });
  }, [
    fmcgSellingDelivery,
    document?.status,
    document?.partyId,
    document?.id,
    document?.deliveryAddress,
    customerAddress,
    type,
    id,
    refreshDocument,
  ]);

  const customerNeedsAddress = Boolean(
    fmcgSellingDelivery &&
      document?.status === "DRAFT" &&
      document.partyId &&
      customerAddress?.partyId === document.partyId &&
      customerAddress.text === "",
  );

  React.useEffect(() => {
    const fillingFromCustomer = Boolean(
      fmcgSellingDelivery &&
        document?.status === "DRAFT" &&
        customerAddress?.text &&
        customerAddress.partyId === document?.partyId &&
        !document?.deliveryAddress?.trim(),
    );
    if ((!customerNeedsAddress && !fillingFromCustomer) || !addressDetailsRef.current) return;
    addressDetailsRef.current.open = true;
  }, [customerNeedsAddress, customerAddress, document?.deliveryAddress, document?.partyId, document?.status, document?.id, fmcgSellingDelivery]);

  const creditQtyDirty = React.useMemo(() => {
    if (!isCreditNoteDoc(type) || document?.status !== "DRAFT") return false;
    return (document.lines ?? []).some((line) => {
      if (!line.id) return false;
      const raw = creditQtyDraft[line.id];
      if (raw == null) return false;
      if (raw.trim() === "") return true;
      return Math.abs(Number(raw) - (line.qty ?? 0)) > 0.001;
    });
  }, [creditQtyDraft, document, type]);

  const creditPreview = React.useMemo(() => creditQuantityPreview(document?.lines ?? [], creditQtyDraft), [document?.lines, creditQtyDraft]);

  const saveCreditQuantities = React.useCallback(async () => {
    if (!document || !creditEditable) return;
    // The reason is not checked here: a route-invoice credit asks only for the store and the server
    // derives the reason. CreditNoteEditor blocks the button when a non-route credit lacks one.
    if (document.stockAccountingVersion === 1 && (
      !creditEffect ||
      ((creditEffect === "SUPPLIER_RETURN" || creditEffect === "PHYSICAL_RETURN") && !creditWarehouse)
    )) {
      toast.error(!creditEffect ? "Choose a stock effect to save." : "Choose a warehouse to save.");
      return;
    }
    if (creditPreview.error) { toast.error(creditPreview.error); return; }
    setCreditQtySaving(true);
    try {
      const lines = (document.lines ?? []).flatMap((line) => {
        if (!line.id) return [];
        const raw = creditQtyDraft[line.id] ?? String(line.qty ?? 0);
        const qty = roundCreditQty(Number(raw));
        if (!Number.isFinite(qty) || !(qty > 0)) return [];
        const cap = line.creditCapacity?.available ?? (line.sourceQuantity != null && line.sourceQuantity > 0 ? line.sourceQuantity : undefined);
        if (cap != null && qty > cap + 0.001) {
          throw new Error(`${line.description} can be credited up to ${cap}.`);
        }
        const preview = creditQuantityPreview([line], { [line.id]: String(qty) });
        return [
          {
            lineId: line.id,
            productId: line.productId,
            description: line.description,
            quantity: qty,
            amount: preview.total,
            tax: preview.tax,
            unit: line.unit,
            unitPrice: line.unitPrice,
            ...(line.discount != null ? { discount: line.discount } : {}),
            ...(line.taxCodeId ? { taxCodeId: line.taxCodeId } : {}),
            ...(line.sourceLineId ? { sourceLineId: line.sourceLineId } : {}),
          },
        ];
      });
      if (!lines.length) {
        toast.error("Enter a quantity on at least one line. Zero leaves that line off the credit note.");
        return;
      }
      await patchDocumentApi(type as DocTypeKey, id, {
        ...(creditQtyDirty ? { lines, total: creditPreview.total } : {}),
        ...(creditQtyDirty && typeof document.linesAreTaxInclusive === "boolean" ? { linesAreTaxInclusive: document.linesAreTaxInclusive } : {}),
        ...(creditEffectDirty && creditEffect ? { adjustmentEffect: creditEffect } : {}),
        ...(creditEffectDirty && creditEffect === "PHYSICAL_RETURN" ? { returnReason: creditReason } : {}),
        ...(creditEffectDirty && creditEffect === "PRICE_DECREASE" ? { returnReason: "" } : {}),
        ...(creditEffectDirty && (creditEffect === "SUPPLIER_RETURN" || creditEffect === "PHYSICAL_RETURN") ? { warehouseId: creditWarehouse } : {}),
      });
      toast.success("Credit draft saved.");
      await refreshDocument(true);
    } catch (e) {
      reportActionError(e);
    } finally {
      setCreditQtySaving(false);
    }
  }, [creditQtyDraft, creditPreview, creditEditable, creditEffect, creditEffectDirty, creditQtyDirty, creditReason, creditWarehouse, document, id, refreshDocument, reportActionError, type]);

  const creditDraftNeedsSave = draftCredit && (
    creditQtyDirty || creditEffectDirty || creditQtySaving ||
    (document.stockAccountingVersion === 1 && !document.adjustmentEffect)
  );

  // For bills: fetch the GRN's landed cost allocation so we can show the breakdown card
  React.useEffect(() => {
    if (type !== "bill") return;
    const grnId =
      document?.sourceDocument?.typeKey === "grn" ? document.sourceDocument.id : undefined;
    if (!grnId) { setLandedAllocation(null); return; }
    fetchLandedCostAllocation(grnId).then(setLandedAllocation).catch(() => {});
  }, [type, document?.sourceDocument?.id, document?.sourceDocument?.typeKey]);

  React.useEffect(() => {
    if (!convertOpen || !convertType) return;
    let active = true;
    const loadOptions = async () => {
      const needsWarehouse = ["delivery-note", "grn"].includes(convertType);
      const warehouseResults = await (needsWarehouse ? fetchWarehouseOptions() : Promise.resolve([]));
      if (!active) return;
      setWarehouseOptions(warehouseResults);
    };
    void loadOptions().catch((error) => toast.error((error as Error).message));
    return () => {
      active = false;
    };
  }, [convertOpen, convertType]);

  React.useEffect(() => {
    if (!document) {
      setWarehouseTaskLink(null);
      return;
    }
    let active = true;
    const loadWarehouseTask = async () => {
      try {
        if (type === "delivery-note") {
          const items = await fetchPickPackTasks({ sourceDocumentId: id });
          if (!active) return;
          const actionable = items.find((t) =>
            PICK_PACK_ACTIONABLE_STATUSES.has(String(t.status ?? "").trim().toUpperCase())
          );
          setWarehouseTaskLink(
            actionable
              ? { label: `Open pick-pack ${actionable.number}`, href: `/warehouse/pick-pack/${actionable.id}` }
              : null
          );
          return;
        }
        if (type === "grn") {
          const items = await fetchPutawayTasks({ sourceDocumentId: id });
          if (!active) return;
          setWarehouseTaskLink(items[0] ? { label: `Open putaway ${items[0].grnNumber}`, href: `/warehouse/putaway/${items[0].id}` } : null);
          return;
        }
        if (type === "sales-order") {
          const flowPack = document.salesFlow?.pickPack;
          if (document.salesFlow?.mode === "pick_pack_first" && flowPack?.id) {
            const packStatus = String(flowPack.status ?? "").trim().toUpperCase();
            if (!["COMPLETED", "CANCELLED", "DISPATCHED"].includes(packStatus)) {
              setWarehouseTaskLink({
                label: `Open pick-pack ${flowPack.number}`,
                href: `/warehouse/pick-pack/${flowPack.id}`,
              });
              return;
            }
          }
          const dn = pickActiveLinkedDeliveryNote(document.relatedDocuments);
          if (!dn?.id) {
            setWarehouseTaskLink(null);
            return;
          }
          const dnStatus = String(dn.status ?? "").trim().toUpperCase();
          if (!DN_NEEDS_FULFILMENT_STATUSES.has(dnStatus)) {
            setWarehouseTaskLink(null);
            return;
          }
          const items = await fetchPickPackTasks({ sourceDocumentId: dn.id });
          if (!active) return;
          const actionable = items.find((t) =>
            PICK_PACK_ACTIONABLE_STATUSES.has(String(t.status ?? "").trim().toUpperCase())
          );
          setWarehouseTaskLink(
            actionable
              ? { label: "Go to pick and pack", href: `/warehouse/pick-pack/${actionable.id}` }
              : null
          );
          return;
        }
        setWarehouseTaskLink(null);
      } catch {
        if (active) setWarehouseTaskLink(null);
      }
    };
    void loadWarehouseTask();
    return () => {
      active = false;
    };
  }, [document, id, type]);

  React.useEffect(() => {
    const showStoredWarehouse =
      Boolean(document?.warehouseId?.trim()) &&
      (type === "delivery-note" || type === "grn" ||
        (type === "sales-order" && routeDispatch));
    if (!showStoredWarehouse) {
      setDeliveryNoteWarehouseLabel(null);
      return;
    }
    let cancelled = false;
    fetchWarehouseOptions()
      .then((opts) => {
        if (cancelled) return;
        const m = opts.find((o) => o.id === document?.warehouseId);
        setDeliveryNoteWarehouseLabel(m?.label ?? document?.warehouseId ?? null);
      })
      .catch(() => {
        if (!cancelled) setDeliveryNoteWarehouseLabel(document?.warehouseId ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [type, document?.warehouseId, routeDispatch]);

  React.useEffect(() => {
    if (!odaflowApprovalOpen || !needsRouteWarehouse) return;
    let cancelled = false;
    setRouteWarehouseChoice("");
    setRouteWarehousesLoading(true);
    void fetchWarehouseOptions()
      .then((options) => {
        if (cancelled) return;
        setRouteWarehouseOptions(options.filter((option) => !/dispatch/i.test(option.label)));
      })
      .catch(() => {
        if (!cancelled) toast.error("Route warehouses could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setRouteWarehousesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [odaflowApprovalOpen, needsRouteWarehouse]);

  /** Naivas-type delivery note: its route state, from the box at the top. Edit asks what the change is first. */
  const [deliveryState, setDeliveryState] = React.useState<JoyDeliveryNoteDeliveryState | null>(null);
  const [editAskOpen, setEditAskOpen] = React.useState(false);
  const editAsks = Boolean(
    type === "delivery-note" && deliveryState?.onRoute && deliveryState.deliveryNoteFirst && deliveryState.stockIssued &&
      !deliveryState.deliveredAt && !deliveryState.invoiceLocked && !deliveryState.stockTransferred
  );
  const openEdit = () => {
    if (editAsks) setEditAskOpen(true);
    else router.push(`/docs/${type}/${id}/edit`);
  };
  const yardDeliveryId =
    type === "delivery-note" &&
    document?.id &&
    !["CANCELLED", "IN_TRANSIT", "DELIVERED", "POSTED", "CONVERTED"].includes(String(document.status ?? "").toUpperCase())
      ? document.id
      : type === "invoice"
        ? (document?.linkedDeliveries ?? []).find((row) => {
            const st = String(row.status ?? "").toUpperCase();
            return !["CANCELLED", "IN_TRANSIT", "DELIVERED", "POSTED", "CONVERTED"].includes(st);
          })?.id
        : undefined;
  React.useEffect(() => {
    const status = String(document?.status ?? "").toUpperCase();
    const salesOrderId =
      type === "sales-order" && routeDispatch && document?.id && ["APPROVED", "PARTIALLY_FULFILLED"].includes(status)
        ? document.id
        : undefined;
    if (!routeDispatch || (!yardDeliveryId && !salesOrderId)) {
      setJoyLoadNote(null);
      return;
    }
    let cancelled = false;
    const request = yardDeliveryId
      ? fetchJoyLoadNoteForDeliveryNote(yardDeliveryId).then(async (payload) => {
          if (payload.note) return payload;
          const sourceId = document?.sourceDocument?.typeKey === "sales-order" ? document.sourceDocument.id : "";
          return sourceId ? fetchJoyLoadNoteForOrder(sourceId) : payload;
        })
      : fetchJoyLoadNoteForOrder(salesOrderId!);
    request
      .then((payload) => {
        if (!cancelled) setJoyLoadNote(payload.note);
      })
      .catch(() => {
        if (!cancelled) setJoyLoadNote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [type, document?.id, document?.status, document?.sourceDocument?.id, document?.sourceDocument?.typeKey, yardDeliveryId, routeDispatch]);

  const isUuidLike = (s: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

  const openConvertSheet = React.useCallback(
    async (targetType: DocTypeKey) => {
      // PO → GRN: use the dedicated new-GRN wizard (lines, qty, UOM, tax). It already prefills from ?poId=.
      // A sidebar cannot replace that flow without cramming the whole Lines step into a drawer.
      if (type === "purchase-order" && targetType === "grn") {
        router.push(`/docs/grn/new?poId=${encodeURIComponent(id)}`);
        return;
      }
      setConvertType(targetType);
      setConvertSupplierInvoiceNo("");

      const seedPartyFromCurrentDocument = () => {
        setConvertPartyId(document?.partyId ?? "");
        const resolvedLabel =
          displayPartyName !== "—" && !isUuidLike(displayPartyName) ? displayPartyName : null;
        setSelectedConvertPartyOption(
          document?.partyId && resolvedLabel
            ? { id: document.partyId, label: resolvedLabel }
            : null
        );
      };

      if (
        type === "grn" &&
        targetType === "bill" &&
        document?.sourceDocument?.typeKey === "purchase-order"
      ) {
        try {
          const po = await fetchDocumentDetailApi("purchase-order", document.sourceDocument.id);
          if (po?.partyId) {
            setConvertPartyId(po.partyId);
            const raw = (po.party ?? "").trim();
            let label = raw && !isUuidLike(raw) ? raw : null;
            if (!label) {
              const row = await fetchPartyByIdApi(po.partyId).catch(() => null);
              if (row?.name?.trim()) label = formatPartyDisplayName(row) || row.name.trim();
            }
            setSelectedConvertPartyOption(label ? { id: po.partyId, label } : null);
          } else {
            seedPartyFromCurrentDocument();
          }
        } catch {
          seedPartyFromCurrentDocument();
        }
      } else {
        seedPartyFromCurrentDocument();
      }

      // Sales order → delivery note: prefill the order's route warehouse.
      setConvertWarehouseId(document?.warehouseId ?? "");
      setOutputTemplateId(document?.outputTemplateId ?? "");
      if (targetType === "delivery-note" && packagingBlocksConversion) {
        toast.error("Set product packaging before creating a delivery note.", {
          description:
            "Open each product's Packs tab and define pieces per carton/bale. The submitted sales order does not need editing.",
          duration: 12000,
        });
        return;
      }
      if (targetType === "credit-note" || targetType === "purchase-credit-note") {
        const next: Record<string, string> = {};
        for (const line of document?.lines ?? []) {
          if (!line.id) continue;
          next[line.id] = String(openCreditQty(line));
        }
        setConvertCreditQtys(next);
      } else {
        setConvertCreditQtys({});
      }
      convertSheetDismissShieldUntilRef.current = Date.now() + 600;
      setConvertOpen(true);
    },
    [document, displayPartyName, type, id, router, packagingBlocksConversion]
  );

  /** Deferred past dropdown teardown + next frame so Sheet / quick modal does not get stray outside-dismiss. */
  const scheduleConvert = React.useCallback((targetType: DocTypeKey) => {
    window.setTimeout(() => openConvertSheet(targetType), 0);
  }, [openConvertSheet]);

  const handleConvertOpenChange = React.useCallback((open: boolean) => {
    if (!open && Date.now() < convertSheetDismissShieldUntilRef.current) return;
    setConvertOpen(open);
  }, []);

  const handleStartPickPack = React.useCallback(async () => {
    setStartPickPackLoading(true);
    try {
      const result = await startPickPackFromSalesOrderApi(id);
      toast.success(`Pick & pack ${result.number} is ready.`);
      router.push(`/warehouse/pick-pack/${result.pickPackId}`);
      // Keep the spinner until this page unmounts after navigation.
    } catch (e) {
      toast.error((e as Error).message);
      setStartPickPackLoading(false);
    }
  }, [id, router]);

  const handleGenerateInvoiceAndDeliveryNote = React.useCallback(async () => {
    setActionLoading(true);
    try {
      const result = await generateInvoiceAndDeliveryNoteApi(id);
      if (result.kraStatus === "FAILED") {
        toast.error(result.kraLabel, { description: result.kraError || "KRA signing failed. This is not a signed tax invoice." });
      } else if (result.kraStatus === "SIGNED") {
        toast.success(`${result.kraLabel}. Invoice ${result.invoiceNumber ?? ""} and ${result.deliveryNoteNumber} are ready.`);
      } else {
        toast.success(`Invoice ${result.invoiceNumber ?? ""} and ${result.deliveryNoteNumber} created. ${result.kraLabel}.`);
      }
      await refreshDocument(true);
    } catch (e) {
      const err = e as Error & { code?: string };
      const canOverride =
        can(authUser, Permissions.SALES_APPROVE) || can(authUser, Permissions.ADMIN_SETTINGS);
      if (err.message.includes("authorized user") && canOverride) {
        const reason = window.prompt("Reason for invoicing above the packed quantity");
        if (reason?.trim()) {
          try {
            const result = await generateInvoiceAndDeliveryNoteApi(id, {
              overridePackedQuantity: true,
              overrideReason: reason.trim(),
            });
            toast.success(`Override recorded. ${result.deliveryNoteNumber} created.`);
            await refreshDocument(true);
          } catch (overrideErr) {
            toast.error((overrideErr as Error).message);
          }
        }
      } else {
        toast.error(err.message);
      }
    } finally {
      setActionLoading(false);
    }
  }, [id, refreshDocument, authUser]);

  const documentWithSalesFlow = React.useMemo(() => {
    if (!document) return document;
    if (document.salesFlow || !salesFlowFallback) return document;
    return { ...document, salesFlow: salesFlowFallback };
  }, [document, salesFlowFallback]);

  const rightSlot = (
    <DynamicNextStepsPanel
      type={type}
      accountingOnly={accountingOnly}
      document={documentWithSalesFlow}
      convertTargets={effectiveConvertTargets}
      linkedDeliveryNote={linkedDeliveryNote}
      joyLoadNote={joyLoadNote}
      canCreateDeliveryNote={canCreateDeliveryNote}
      packagingMissingLines={packagingMissingLines}
      packagingBlocksConversion={packagingBlocksConversion}
      fulfilmentInProgress={fulfilmentInProgress}
      remainingLineSummaries={remainingLineSummaries}
      warehouseTaskLink={warehouseTaskLink}
      actionLoading={actionLoading || startPickPackLoading}
      startPickPackLoading={startPickPackLoading}
      fmcgOrg={fmcgOrg}
      stampRequired={stampRequired}
      canRecordSignedPod={canRecordSignedPod}
      onPrintDn={() => setPrintOpen(true)}
      onUploadSignedDn={() => {
        setSignedPodFile(null);
        setSignedPodReceiverName("");
        setSignedPodNote("");
        setSignedPodSheetOpen(true);
      }}
      onAction={async (action) => {
        if (action === "submit" && odaflowSalesOrder) {
          openOdaflowApproval("submit");
          return;
        }
        if (action === "post") {
          await requestPost();
          return;
        }
        setActionLoading(true);
        try {
          await documentActionApi(type as DocTypeKey, id, action as "approve" | "post" | "cancel");
          await refreshDocument(true);
          toast.success(`Document ${action}d.`);
        } catch (e) { reportActionError(e); }
        finally { setActionLoading(false); }
      }}
      onConvert={openConvertSheet}
      onSendEmail={() => { setEmailTo(""); setEmailDialogOpen(true); }}
      onStartPickPack={() => void handleStartPickPack()}
      onGenerateInvoiceAndDeliveryNote={() => void handleGenerateInvoiceAndDeliveryNote()}
    />
  );

  const selectedConvertParty = React.useMemo(() => {
    if (!convertPartyId || document?.partyId !== convertPartyId) {
      return selectedConvertPartyOption;
    }
    const raw = displayPartyName !== "—" ? displayPartyName : document?.party;
    const label = raw && !isUuidLike(raw) ? raw : null;
    if (!label) return selectedConvertPartyOption;
    return {
      id: convertPartyId,
      label,
    };
  }, [convertPartyId, document?.party, document?.partyId, selectedConvertPartyOption, displayPartyName]);

  const displayTitle = document?.number ? `${document.number}` : `${label} ${id}`;
  const breadcrumbLabel = document?.number ?? id;
  const createdByDisplayName = React.useMemo(
    () => resolveDocumentCreatedByName(document) ?? null,
    [document]
  );

  const handleAppendPodEvidence = React.useCallback(
    async (lineIdx: number, fileList: FileList | null) => {
      if (!fileList?.length) return;
      setPodEvidenceUploadBusy(true);
      try {
        const files = Array.from(fileList);
        for (const file of files) {
          const { id: vid } = await uploadDocumentAttachmentApi("delivery-note", id, file);
          setPodLineRows((prev) =>
            prev.map((r, i) =>
              i === lineIdx ? { ...r, varianceEvidenceAttachmentIds: [...r.varianceEvidenceAttachmentIds, vid] } : r
            )
          );
        }
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setPodEvidenceUploadBusy(false);
      }
    },
    [id]
  );

  React.useEffect(() => {
    if (type !== "grn" || !id) return;
    router.replace(`/inventory/receipts/${encodeURIComponent(id)}`);
  }, [id, router, type]);

  if (type === "grn") {
    return <p className="p-6 text-sm text-muted-foreground">Opening receipt…</p>;
  }

  if (!document) {
    return <DocumentPageShell title={label} breadcrumbs={[{ label: "Documents", href: "/docs" }, { label, href: `/docs/${type}` }]}>
      {loading ? <p role="status">Loading document…</p> : <div role="alert" className="space-y-3">
        <p>{documentLoadError || "Document unavailable."}</p>
        <Button onClick={() => void refreshDocument(false, false)}>Retry</Button>
        <Button variant="outline" asChild><Link href={`/docs/${type}`}>Back to list</Link></Button>
      </div>}
    </DocumentPageShell>;
  }

  const joyOrderCards =
    type === "sales-order" &&
    (isBakeryTemplate(templateId) || operatingProfile.routeCollectionsEnabled);
  const joyAssignmentStatus = String(document.status ?? "").toUpperCase();
  const canEditJoyShip =
    joyOrderCards && canWrite && !["CANCELLED", "FULFILLED"].includes(joyAssignmentStatus);
  const canEditJoyRoute =
    canEditJoyShip &&
    ["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(joyAssignmentStatus) &&
    !joyLoadNote;
  const joyRouteLockedNote = joyLoadNote
    ? `On loading note ${joyLoadNote.number}.`
    : joyAssignmentStatus === "PARTIALLY_FULFILLED"
      ? "Already being fulfilled."
      : undefined;
  const showDocumentEdit = canWrite && !fiscallySigned && !fiscalUnresolved && !document.invoiceEditLock && (
    document.status === "DRAFT" ||
    (type === "sales-order" && ["PENDING_APPROVAL", "APPROVED"].includes(document.status)) ||
    (type === "sales-order" && routeOrderEdit?.editable === true)
  );
  const applyJoyAssignment = (patch: JoyOrderAssignment) => {
    setDocument((prev) => prev ? {
      ...prev,
      warehouseId: patch.warehouseId || prev.warehouseId,
      sourceWarehouseId: patch.sourceWarehouseId || undefined,
      shipToSiteId: patch.shipToSiteId || undefined,
      deliveryAddress: patch.deliveryAddress ?? "",
      joyRoute: patch.joyRoute ?? prev.joyRoute,
    } : prev);
    if (patch.joyRoute?.routeName) setDeliveryNoteWarehouseLabel(patch.joyRoute.routeName);
  };

  const compactInvoice = type === "invoice";
  const isAdjustment = ["credit-note", "debit-note", "purchase-credit-note", "purchase-debit-note"].includes(type);
  const compactSalesDocument = compactInvoice || isFulfilmentDoc || type === "quote";
  const vatBasis = document ? documentVatBasis(type, document) : null;
  const compactDocument = compactSalesDocument || isPurchaseDoc || isAdjustment;
  /** Draft invoices can take a typed number (e.g. continuing a Sage or manual-book series). */
  const editableInvoiceNumber = type === "invoice" && document?.status === "DRAFT" && canWrite;
  const showReceiptVariance = isGrnDoc && (
    document.sourceDocument?.typeKey === "purchase-order" ||
    document.lines.some((line) =>
      line.orderedWeightKg != null || line.orderedQuantity != null ||
      line.sourceQuantity != null || line.receiptVarianceKg != null
    )
  );
  const lineLayout = `${showReceiptVariance ? "document-lines-receipt" : isPurchaseDoc ? "document-lines-purchase" : ""}${qtyFirst ? " document-lines-qty-first" : ""}`;
  const hideSalesUom =
    canonicalIndustryTemplateId(templateId) === FMCG_BAKERY_TEMPLATE_ID &&
    (type === "invoice" || type === "delivery-note");
  const bakeryPrint =
    (type === "invoice" || type === "delivery-note") &&
    canonicalIndustryTemplateId(templateId) === FMCG_BAKERY_TEMPLATE_ID;
  const bakeryCustomerLpo =
    canonicalIndustryTemplateId(templateId) === FMCG_BAKERY_TEMPLATE_ID &&
    (type === "sales-order" || type === "invoice" || type === "delivery-note");
  const bakeryInvoice = bakeryPrint && type === "invoice";
  const canApplyPriceTagInDetails = type === "quote" || type === "sales-order" || type === "credit-note";
  const documentPriceTag = (
    <DocumentPriceTagControl
      docType={type as DocTypeKey}
      docId={id}
      partyId={document.partyId}
      priceListId={document.priceListId}
      priceListName={document.priceListName}
      status={document.status}
      lines={document.lines}
      linesAreTaxInclusive={document.linesAreTaxInclusive}
      onApplied={() => refreshDocument(true)}
    />
  );
  const documentContext = (
    <>
        <Card className="border-0 shadow-none bg-transparent p-0">
          <CardContent className="p-0 space-y-4">
            {loading ? null : (
              <>
                {type === "delivery-note" && document?.status === "DRAFT" ? (
                  <div className="mt-4 rounded-lg border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-50">
                    <p className="font-medium flex items-start gap-2 leading-snug">
                      <Icons.Info className="h-4 w-4 shrink-0 mt-0.5" />
                      {!stampRequired
                        ? "Use Edit to update draft lines. Each saved edit keeps its reason in the edit history."
                        : isRouteDispatchMode(document.salesFlow?.mode)
                          ? "Upload the stamped delivery note here to confirm delivery. The invoice can be posted after this stamp."
                          : "Use Edit to update draft lines. After dispatch, invoice from the quantities confirmed in proof of delivery."}
                    </p>
                  </div>
                ) : null}
                {type === "delivery-note" && document?.status === "DRAFT" && document?.id && !document.invoiceEditLock ? (
                  <DeliveryNoteWarehousePanel
                    documentId={document.id}
                    branchId={document.branchId}
                    warehouseId={document.warehouseId}
                    canEdit={canWrite}
                    onUpdated={() => refreshDocument(true)}
                  />
                ) : null}
                {type === "delivery-note" &&
                document &&
                document.status !== "DRAFT" &&
                !document.podConfirmation?.confirmedAt &&
                ["IN_TRANSIT", "DELIVERED", "POSTED"].includes(String(document.status).toUpperCase()) ? (
                  <div className="mt-4 rounded-lg border border-blue-300/70 bg-blue-50 px-4 py-3 text-sm text-blue-950 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-50">
                    <p className="font-medium flex items-start gap-2 leading-snug">
                      <Icons.Truck className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        {fmcgOrg ? (
                          !stampRequired ? (
                            <>
                              Shipped quantities are frozen from warehouse issue. Print the delivery note for the drop-off. You can create and post the invoice without a stamped copy.
                            </>
                          ) : isRouteDispatchMode(document.salesFlow?.mode) ? (
                            <>
                              Shipped quantities are frozen from warehouse issue. Print the delivery note for the drop-off. The invoice is on standby and can be created whenever you are ready.
                            </>
                          ) : (
                          <>
                            Shipped quantities are frozen from warehouse issue. Print or download this delivery note (stamp / signature boxes included), get the customer copy signed, then{" "}
                            <strong>Upload signed DN</strong> here — or record POD from the mobile dispatch app. Invoice from this DN only after POD.
                          </>
                          )
                        ) : (
                          <>
                            Shipped quantities are frozen from warehouse issue. POD (received quantities / signatures) is captured in the Odaflow mobile app; invoices follow POD once recorded.
                          </>
                        )}
                        {canAmendDispatch ? (
                          <span className="block mt-1 font-normal">
                            Administrators can use <strong>Amend dispatch</strong> above to correct a dispatch mistake before POD (updates stock, pick & pack, and any draft invoice).
                          </span>
                        ) : document.dispatchAmendEligibility?.reason ? (
                          <span className="block mt-1 font-normal text-blue-900/80 dark:text-blue-100/80">
                            {document.dispatchAmendEligibility.reason}
                          </span>
                        ) : null}
                      </span>
                    </p>
                  </div>
                ) : null}
                {type === "delivery-note" &&
                  document &&
                  (document.dispatchPickup ||
                    document.deliveryCheckIn ||
                    document.warehouseDrop ||
                    document.podConfirmation?.confirmedAt) && (
                    <DeliveryEvidencePanel
                      documentId={id}
                      documentNumber={document.number}
                      lines={document.lines}
                      dispatchPickup={document.dispatchPickup}
                      deliveryCheckIn={document.deliveryCheckIn}
                      warehouseDrop={document.warehouseDrop}
                      podConfirmation={document.podConfirmation}
                      onDownloadSignedCopy={(attachmentId, fileBase) =>
                        downloadDocumentAttachmentApi(
                          "delivery-note",
                          id,
                          attachmentId,
                          fileBase,
                          (msg) => toast.info(msg || "Download not available.")
                        )
                      }
                    />
                  )}
                {((type === "sales-order" && !joyOrderCards) || type === "delivery-note" || type === "invoice" || (type === "credit-note" && fmcgSellingOrg)) && document ? (
                  <div className="mt-4 pt-4 border-t space-y-2">
                    <Label htmlFor="document-delivery-address">{type === "invoice" || type === "delivery-note" ? "Ship to" : "Delivery address"}</Label>
                    <p className="text-xs text-muted-foreground">
                      {document.odaflowChannel === "modern_trade"
                        ? "Branch the goods go to. The customer on this order is who the invoice goes to, unless the LPO was for head office."
                        : document.odaflowChannel
                          ? "Customer location for this delivery."
                          : "Where these goods are delivered."}
                    </p>
                    {fmcgSellingDelivery && customerAddress?.text && (deliveryDraft.trim() || document.deliveryAddress?.trim()) === customerAddress.text ? (
                      <p className="text-xs text-muted-foreground">Filled from the customer address.</p>
                    ) : null}
                    {customerNeedsAddress ? (
                      <div role="alert" className="max-w-3xl rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-50">
                        <p className="font-medium flex items-start gap-2 leading-snug">
                          <Icons.AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
                          <span>
                            {deliveryDraft.trim()
                              ? "Save this address on the customer. The next sales order, invoice, and credit note fill it in, so nobody has to type it again."
                              : "This customer has no address. Add where these goods are delivered, then save it on the customer. Later sales orders, invoices, and credit notes fill it in."}
                          </span>
                        </p>
                      </div>
                    ) : null}
                    <SfaDeliveryAddress
                      address={document.deliveryAddress}
                      isSfaOrder={document.externalSource === "odaflow" || Boolean(document.odaflowChannel)}
                      editable={document.status === "DRAFT"}
                    >
                      {document.status === "DRAFT" ? (
                        <>
                          <Textarea
                            id="document-delivery-address"
                            value={deliveryDraft}
                            onChange={(e) => setDeliveryDraft(e.target.value)}
                            placeholder="Branch, shop, or customer location"
                            rows={2}
                            className="resize-y min-h-[60px] max-w-3xl"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={
                              deliverySaving ||
                              !deliveryDraft.trim() ||
                              (deliveryDraft === (document.deliveryAddress ?? "") && !customerNeedsAddress)
                            }
                            onClick={async () => {
                              const savedText = deliveryDraft.trim();
                              const storedOnCustomer = customerNeedsAddress;
                              setDeliverySaving(true);
                              try {
                                await patchDocumentApi(type as DocTypeKey, id, {
                                  deliveryAddress: savedText,
                                });
                                if (storedOnCustomer && document.partyId) {
                                  setCustomerAddress({ partyId: document.partyId, text: savedText });
                                }
                                await refreshDocument(true);
                                toast.success(
                                  storedOnCustomer
                                    ? "Address saved on the customer and on this document."
                                    : "Delivery address saved.",
                                );
                              } catch (e) {
                                toast.error((e as Error).message);
                              } finally {
                                setDeliverySaving(false);
                              }
                            }}
                          >
                            {deliverySaving ? "Saving…" : customerNeedsAddress ? "Save on customer" : "Save address"}
                          </Button>
                        </>
                      ) : (
                        <p className="text-sm font-medium max-w-3xl">{document.deliveryAddress?.trim() || "—"}</p>
                      )}
                    </SfaDeliveryAddress>
                  </div>
                ) : null}
                {/* Invoice payment status bar */}
                {purchaseTaxDoc && document?.id ? (
                  <PurchaseSupplierRefsCard
                    documentId={document.id}
                    type={type as DocTypeKey}
                    documentStatus={document.status}
                    supplierInvoiceNumber={document.supplierInvoiceNumber}
                    supplierCuInvoiceNumber={document.supplierCuInvoiceNumber}
                    canWrite={canWrite}
                    onSaved={() => refreshDocument(true)}
                  />
                ) : null}
                {document?.status === "DRAFT" && (
                  <div className="mt-4 pt-4 border-t space-y-2">
                    <Label htmlFor="document-notes">Notes</Label>
                    <Textarea
                      id="document-notes"
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Notes for this document (internal / print as configured)…"
                      rows={3}
                      className="resize-y min-h-[72px] max-w-3xl"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={
                        notesSaving || notesDraft === (document.notes ?? "")
                      }
                      onClick={async () => {
                        if (!document) return;
                        setNotesSaving(true);
                        try {
                          await patchDocumentApi(type as DocTypeKey, id, {
                            notes: notesDraft.trim() || undefined,
                          });
                          await refreshDocument(true);
                          toast.success("Notes saved.");
                        } catch (e) {
                          toast.error((e as Error).message);
                        } finally {
                          setNotesSaving(false);
                        }
                      }}
                    >
                      {notesSaving ? "Saving…" : "Save notes"}
                    </Button>
                  </div>
                )}
                {type === "invoice" && document?.paymentStatus && (
                  <div className="mt-4 pt-3 border-t">
                    <div className="flex items-center justify-between mb-1 text-sm">
                      <span className="text-muted-foreground">Payment status</span>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          document.paymentStatus === "PAID"
                            ? "bg-emerald-100 text-emerald-700"
                            : document.paymentStatus === "PARTIALLY_PAID"
                              ? "bg-amber-100 text-amber-700"
                              : document.isOverdue
                                ? "bg-red-100 text-red-700"
                                : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {document.isOverdue && document.paymentStatus !== "PAID"
                          ? "OVERDUE"
                          : document.paymentStatus?.replace("_", " ")}
                      </span>
                    </div>
                    {document.paymentStatus !== "PAID" && document.total != null && (
                      <>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${document.isOverdue ? "bg-red-500" : "bg-emerald-500"}`}
                            style={{
                              width: `${Math.min(
                                100,
                                document.total > 0
                                  ? Math.round(((document.paidAmount ?? 0) / document.total) * 100)
                                  : 0
                              )}%`,
                            }}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          {formatMoney(
                            kesEquivalent(document.paidAmount ?? 0, document.currency ?? "KES", document.exchangeRate) ?? (document.paidAmount ?? 0),
                            "KES"
                          )}{" "}
                          paid of{" "}
                          {formatMoney(
                            kesEquivalent(document.total, document.currency ?? "KES", document.exchangeRate) ?? document.total,
                            "KES"
                          )}
                          {document.dueDate && (
                            <span className="ml-2">· Due {new Date(document.dueDate).toLocaleDateString()}</span>
                          )}
                        </p>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
        {!loading && document ? (
          <DocumentChainTimeline
            sourceDocument={document.sourceDocument}
            documentChain={document.documentChain ?? []}
            currentDoc={{
              id,
              typeKey: type,
              number: document.number ?? id,
              status: document.status ?? "DRAFT",
              total: document.total,
            }}
            currency={document.currency ?? "KES"}
            exchangeRate={document.exchangeRate}
          />
        ) : null}
        {signAndPost && canPost && fiscalPostingPreflight && !loading && document ? (
          <FiscalPostingPreflightBanner
            preflight={fiscalPostingPreflight}
            returnTo={fiscalReturnTo}
            onOpenDetails={() => setFiscalPostingPreflightOpen(true)}
          />
        ) : null}
        {fmcgOrg && isIncotexSignableDocType(type) && !loading && document ? (
          <KraSigningPanel
            typeKey={type}
            documentId={id}
            documentStatus={document.status}
            kraSigning={document.kraSigning}
            fiscalState={document.fiscalState}
            canRetry={!accountingOnly && (canWrite || canWriteFinance)}
            onUpdated={(kraSigning) =>
              setDocument((prev) => (prev ? { ...prev, kraSigning } : prev))
            }
          />
        ) : null}
    </>
  );

  return (
    <>
    {refreshing && (
      <div className="fixed top-0 left-0 right-0 z-50 h-[2px] overflow-hidden">
        <div className="h-full w-full animate-pulse bg-primary/70" style={{ animation: "indeterminate 1.4s linear infinite" }} />
        <style>{`@keyframes indeterminate { 0%{transform:translateX(-100%)} 100%{transform:translateX(100%)} }`}</style>
      </div>
    )}
    <DocumentPageShell
      title={displayTitle}
      breadcrumbs={[
        { label: "Documents", href: "/docs" },
        { label, href: `/docs/${type}` },
        { label: breadcrumbLabel },
      ]}
      status={document.status}
      statusActor={document?.statusActor ?? null}
      createdByName={createdByDisplayName}
      rightSlot={draftCredit ? undefined : rightSlot}
      compact={compactDocument}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <DocumentHubUploadButton
            label="Scan document"
            sourceTransaction={{ docType: type, docId: id }}
            onUploaded={async (result) => {
              const items = result.uploads.flatMap((upload) => upload.items);
              await Promise.all(items.map((item) => linkHubDocument(item._id, type, id)));
              toast.success(items.length === 1 ? "Scan attached to this document." : "Scans attached to this document.");
            }}
          />
          {showDocumentEdit && (
            <Button
              size="sm"
              variant="outline"
              onClick={openEdit}
            >
              <Icons.Pencil className="mr-2 h-4 w-4" />
              Edit
            </Button>
          )}
          {editAsks && deliveryState?.onRoute ? (
            <RouteDeliveryKindDialog
              open={editAskOpen}
              deliveryNoteNumber={deliveryState.deliveryNoteNumber ?? document?.number ?? "this delivery note"}
              onCancel={() => setEditAskOpen(false)}
              onChoose={async (kind) => {
                setEditAskOpen(false);
                if (kind === "CORRECTION") {
                  router.push(`/docs/${type}/${id}/edit?change=normal`);
                  return;
                }
                try {
                  await markJoyDeliveryNoteDelivered(id);
                  toast.success("Marked delivered. Now enter the goods received note quantities.");
                  router.push(`/docs/${type}/${id}/edit`);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not mark it delivered");
                }
              }}
            />
          ) : null}
          {type === "sales-order" && packagingBlocksConversion
            ? packagingMissingLines.map((missing) => (
                <Button key={`${missing.productId}-${missing.unit}`} size="sm" variant="default" asChild>
                  <Link href={productPackagingHref(missing.productId)}>
                    <Icons.Package className="mr-2 h-4 w-4" />
                    Set {missing.unit} packaging
                  </Link>
                </Button>
              ))
            : null}
          {type === "delivery-note" &&
            warehouseTaskLink &&
            !rightPanelOpen &&
            document?.status === "DRAFT" && (
              <Button size="sm" variant="default" asChild>
                <Link href={warehouseTaskLink.href}>
                  <Icons.Warehouse className="mr-2 h-4 w-4" />
                  {warehouseTaskLink.label}
                </Link>
              </Button>
            )}
          {canAmendDispatch && (
            <Button size="sm" variant="outline" onClick={() => setAmendOpen(true)}>
              <Icons.ShieldAlert className="mr-2 h-4 w-4" />
              Amend dispatch
            </Button>
          )}
          {type === "sales-order" &&
            fulfilmentInProgress &&
            warehouseTaskLink &&
            !rightPanelOpen && (
              <Button size="sm" variant="default" asChild>
                <Link href={warehouseTaskLink.href}>
                  <Icons.Warehouse className="mr-2 h-4 w-4" />
                  Go to pick and pack
                </Link>
              </Button>
            )}
          {type === "sales-order" &&
            fulfilmentInProgress &&
            !warehouseTaskLink &&
            linkedDeliveryNote && (
              <Button size="sm" variant="default" asChild>
                <Link href={`/docs/delivery-note/${linkedDeliveryNote.id}`}>
                  <Icons.Truck className="mr-2 h-4 w-4" />
                  View {linkedDeliveryNote.number}
                </Link>
              </Button>
            )}
          {routeOrderNotLoaded && ["APPROVED", "PARTIALLY_FULFILLED"].includes(document?.status ?? "") ? (
            <Button size="sm" asChild>
              <Link href={`/warehouse/route-pick-lists?warehouse=${encodeURIComponent(document?.warehouseId ?? "")}`}>
                <Icons.Truck className="mr-2 h-4 w-4" />
                Load this route
              </Link>
            </Button>
          ) : null}
          {canWrite && effectiveConvertTargets.length === 1 ? (
            <Button
              size="sm"
              disabled={actionLoading}
              onClick={() => openConvertSheet(effectiveConvertTargets[0])}
            >
              <Icons.GitBranchPlus className="mr-2 h-4 w-4" />
              Convert to {humanizeDocTypeKey(effectiveConvertTargets[0])}
            </Button>
          ) : canWrite && effectiveConvertTargets.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={actionLoading}>
                  <Icons.GitBranchPlus className="mr-2 h-4 w-4" />
                  Convert…
                  <Icons.ChevronDown className="ml-1 h-3.5 w-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {effectiveConvertTargets.map((targetType) => (
                  <DropdownMenuItem key={targetType} onSelect={() => scheduleConvert(targetType)}>
                    Convert to {humanizeDocTypeKey(targetType)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {canWrite && canRequestApproval && (
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading || creditDraftNeedsSave}
              onClick={() => {
                if (odaflowSalesOrder) {
                  openOdaflowApproval("request");
                  return;
                }
                void (async () => {
                  setActionLoading(true);
                  try {
                    const result = await requestDocumentApprovalApi(type as DocTypeKey, id);
                    await refreshDocument(true);
                    toast.success(result.autoApproved ? "Approved." : "Approval requested.");
                  } catch (e) {
                    toast.error((e as Error).message);
                  } finally {
                    setActionLoading(false);
                  }
                })();
              }}
            >
              <Icons.CheckCircle2 className="mr-2 h-4 w-4" />
              Request approval
            </Button>
          )}
          {document?.status === "POSTED" && (
            <Button variant="outline" size="sm" disabled className="opacity-70 cursor-default">
              <Icons.CheckCircle2 className="mr-2 h-4 w-4 text-green-500" />
              Posted
            </Button>
          )}
          {canWrite && (canApprove || canPost || openFiscalAttempt(document)) && (
            <>
              {openFiscalAttempt(document) ? (
                <Button size="sm" asChild>
                  <Link href={fiscalRecoveryHref(id)}>Open fiscal recovery</Link>
                </Button>
              ) : null}
              {canApprove && (
              <Button
                variant="outline"
                size="sm"
                disabled={actionLoading || creditDraftNeedsSave}
                onClick={() => {
                  if (odaflowSalesOrder) {
                    openOdaflowApproval("approve");
                    return;
                  }
                  void (async () => {
                    setActionLoading(true);
                    try {
                      await documentActionApi(type as DocTypeKey, id, "approve");
                      await refreshDocument(true);
                      toast.success(type === "bill" ? "Bill approved." : "Document approved.");
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setActionLoading(false);
                    }
                  })();
                }}
              >
                <Icons.Check className="mr-2 h-4 w-4" />
                {type === "bill" ? "Approve bill" : "Approve"}
              </Button>
              )}
              {canPost && !openFiscalAttempt(document) && (
              <Button
                size="sm"
                disabled={actionLoading || (creditDraftNeedsSave && !fiscallySigned) || (stampRequired && type === "invoice" && (document.linkedDeliveries ?? []).some((row) => !deliveryNoteSatisfiedForInvoicePost(row.status)))}
                title={stampRequired && type === "invoice" && (document.linkedDeliveries ?? []).some((row) => !deliveryNoteSatisfiedForInvoicePost(row.status)) ? "Upload the stamped delivery note before posting." : undefined}
                onClick={() => void requestPost()}
              >
                {actionLoading ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Icons.Send className="mr-2 h-4 w-4" />}
                {fiscallySigned ? "Recover posting" : signAndPost ? "Sign and post" : accountingOnly && isIncotexSignableDocType(type) ? "Post invoice" : "Post"}
              </Button>
              )}
            </>
          )}
          {canWrite && canCancel && (
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading}
              onClick={() => (type === "delivery-note" && joyLoadNote ? setCancelRouteNoteOpen(true) : void cancelThisDocument())}
            >
              <Icons.XCircle className="mr-2 h-4 w-4" />
              Cancel
            </Button>
          )}
          {canWrite && canReverse && (
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading}
              onClick={() => (type === "grn" ? setReverseReceiptOpen(true) : void reverseThisDocument())}
            >
              <Icons.RotateCcw className="mr-2 h-4 w-4" />
              Reverse
            </Button>
          )}
          {type === "credit-note" && document?.status === "POSTED" && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                if (!document?.partyId) { toast.error("No party on this credit note."); return; }
                setApplyLoading(true);
                try {
                  const resp = await fetch(`/api/ar/open-invoices?partyId=${document.partyId}`);
                  if (resp.ok) {
                    const data = await resp.json() as { items?: Array<{ id: string; number: string; outstanding: number; currency: string }> };
                    setOpenInvoices((data.items ?? []).map((item) => ({ id: item.id, number: item.number, openAmount: item.outstanding, currency: item.currency ?? document.currency ?? "KES" })));
                  }
                } catch { /* ignore */ } finally {
                  setApplyLoading(false);
                }
                setSelectedInvoiceId("");
                setApplyAmount(String(document.total ?? ""));
                setApplyDialogOpen(true);
              }}
            >
              <Icons.Link className="mr-2 h-4 w-4" />
              Apply to invoice
            </Button>
          )}
          {type === "delivery-note" || type === "invoice" || type === "credit-note" || type === "debit-note" ? (
            <>
              <Button variant="outline" size="sm" className="hidden 2xl:inline-flex" onClick={() => setPrintOpen(true)}>
                <Icons.Printer className="mr-2 h-4 w-4" />
                {type === "delivery-note"
                  ? "Print DN"
                  : type === "invoice"
                    ? "Print invoice"
                    : "Print"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="hidden 2xl:inline-flex"
                disabled={pdfDownloading}
                onClick={() => void handleDownloadPdf()}
              >
                {pdfDownloading ? (
                  <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Icons.FileDown className="mr-2 h-4 w-4" />
                )}
                {pdfDownloading ? "Downloading…" : "Download PDF"}
              </Button>
            </>
          ) : null}
          {type === "delivery-note" ? (
            <>
              {canRecordSignedPod ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setSignedPodFile(null);
                    setSignedPodReceiverName("");
                    setSignedPodNote("");
                    setSignedPodSheetOpen(true);
                  }}
                >
                  <Icons.Upload className="mr-2 h-4 w-4" />
                  Upload signed DN
                </Button>
              ) : null}
            </>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Icons.MoreHorizontal className="mr-2 h-4 w-4" />
                More
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                disabled={pdfDownloading}
                onClick={() => void handleDownloadPdf()}
              >
                {pdfDownloading ? (
                  <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Icons.FileDown className="mr-2 h-4 w-4" />
                )}
                {pdfDownloading ? "Downloading…" : "Export PDF"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  downloadDocumentExcelApi(
                    type as DocTypeKey,
                    id,
                    documentExportFileName({
                      type,
                      number: document?.number,
                      partyName: displayPartyName !== "—" ? displayPartyName : document?.party,
                      ext: "xlsx",
                    }),
                    (msg) => toast.info(msg || "Export not available.")
                  )
                }
              >
                <Icons.Sheet className="mr-2 h-4 w-4" />
                Export Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPrintOpen(true)}>
                <Icons.Printer className="mr-2 h-4 w-4" />
                Print
              </DropdownMenuItem>
              {canWrite && billingEmailType && (
                <DropdownMenuItem
                  onClick={() => {
                    setEmailTo("");
                    setEmailDialogOpen(true);
                  }}
                >
                  <Icons.Mail className="mr-2 h-4 w-4" />
                  Send to customer
                  {document?.emailedAt && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      (sent {new Date(document.emailedAt).toLocaleDateString()})
                    </span>
                  )}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link href={`/docs/${type}`}>
                  <Icons.ArrowLeft className="mr-2 h-4 w-4" />
                  Back to list
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      }
    >
      <div className={compactDocument ? "space-y-2.5" : "space-y-3"}>
        {!draftCredit && (loading ? (
          <DocumentDetailHeaderSkeleton
            columns={type === "sales-order" || type === "delivery-note" ? 5 : 4}
          />
        ) : (
          <DocumentDetailHeader
            compact={compactDocument}
            fields={[
              ...(editableInvoiceNumber
                ? [{
                    label: "Invoice no.",
                    value: (
                      <InvoiceNumberField
                        value={document.number ?? ""}
                        onSave={async (next) => {
                          await patchDocumentApi("invoice", id, { number: next });
                          await refreshDocument(true);
                          toast.success(`Invoice number changed to ${next}.`);
                        }}
                      />
                    ),
                  }]
                : []),
              ...(salesTaxDoc && (!compactDocument || listedCuNumber(document.kraSigning))
                ? [
                    {
                      label: "KRA CU number",
                      value: listedCuNumber(document?.kraSigning) || "—",
                      mono: true,
                    },
                  ]
                : []),
              ...(document?.accountingDate ? [{ label: "Accounting date", value: document.accountingDate.slice(0,10) }, { label: "Original invoice date", value: document.date?.slice(0,10) ?? "—" }, ...(document.costPostingDate ? [{ label: "Cost allocation date", value: document.costPostingDate.slice(0,10) }] : [])] : []),
              ...((purchaseTaxDoc || isGrnDoc)
                ? [
                    {
                      label: "Supplier invoice no.",
                      value: document?.supplierInvoiceNumber || "—",
                      mono: true,
                    },
                    {
                      label: "Supplier CU number",
                      value: document?.supplierCuInvoiceNumber || "—",
                      mono: true,
                    },
                  ]
                : []),
              ...(type === "invoice" || type === "delivery-note" || type === "credit-note"
                ? [
                    {
                      label:
                        type === "delivery-note"
                          ? "Delivery date"
                          : type === "credit-note"
                            ? "Credit date"
                            : "Invoice date",
                      value:
                        document?.status === "DRAFT" && canWrite ? (
                          <Input
                            type="date"
                            aria-label={
                              type === "delivery-note"
                                ? "Delivery date"
                                : type === "credit-note"
                                  ? "Credit date"
                                  : "Invoice date"
                            }
                            className="h-8 w-[10.5rem]"
                            value={document.date?.slice(0, 10) || todayNairobiYmd()}
                            onChange={(e) => {
                              const next = e.target.value;
                              if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
                              setDocument((prev) => (prev ? { ...prev, date: next } : prev));
                              void patchDocumentApi(type as DocTypeKey, id, { date: next }).catch((error) => {
                                toast.error(error instanceof Error ? error.message : "Could not save the date.");
                                void refreshDocument(true);
                              });
                            }}
                          />
                        ) : document?.date ? (
                          new Date(document.date as string).toLocaleDateString(undefined, {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })
                        ) : (
                          "—"
                        ),
                    },
                    ...(document?.createdAt
                      ? [
                          {
                            label: "Created",
                            value: formatDocumentCreatedLabel(document.createdAt, document.date),
                          },
                        ]
                      : []),
                  ]
                : [
                    {
                      label: document?.createdAt ? "Created" : "Date",
                      value: document?.createdAt
                        ? formatDocumentCreatedLabel(document.createdAt, document.date)
                        : document?.date
                          ? new Date(document.date as string).toLocaleDateString(undefined, {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            })
                          : "—",
                    },
                  ]),
              {
                label: odaflowSalesOrder ? "Customer" : counterpartyLabel,
                value:
                  displayPartyName !== "—" || odaflowSalesOrder ? (
                    <div className="space-y-1.5">
                      {!isPurchaseDoc && document?.partyId ? (
                        <CustomerLink
                          id={document.partyId}
                          name={displayPartyName !== "—" ? displayPartyName : undefined}
                        />
                      ) : (
                        <span>{displayPartyName !== "—" ? displayPartyName : "—"}</span>
                      )}
                      {odaflowSalesOrder ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="secondary"
                            className="text-[10px] font-semibold uppercase tracking-wide"
                          >
                            {odaflowBuyerTypeLabel(document?.odaflowChannel)}
                          </Badge>
                          {document?.odaflowCustomerName &&
                          document.odaflowCustomerName !== displayPartyName ? (
                            <span className="text-xs font-normal text-muted-foreground">
                              SFA: {document.odaflowCustomerName}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    "Internal document"
                  ),
              },
              ...(bakeryPrint || bakeryCustomerLpo
                ? [
                    ...(bakeryInvoice && document.linkedDeliveries?.length
                      ? [{
                          label: "Delivery no.",
                          value: document.linkedDeliveries.map((row) => row.number).filter(Boolean).join(", ") || "—",
                          mono: true,
                        }]
                      : []),
                    ...(type === "delivery-note" &&
                    (document.relatedDocuments ?? []).some((row) => row.typeKey === "invoice" && row.status !== "CANCELLED")
                      ? [{
                          label: "Invoice no.",
                          value: (document.relatedDocuments ?? [])
                            .filter((row) => row.typeKey === "invoice" && row.status !== "CANCELLED")
                            .map((row) => row.number)
                            .filter(Boolean)
                            .join(", "),
                          mono: true,
                        }]
                      : []),
                    ...(bakeryCustomerLpo
                      ? [
                          {
                            label: "Customer L.P.O.",
                            value: (
                              <CustomerLpoField
                                value={document.customerLpoNumber ?? ""}
                                editable={
                                  canWrite &&
                                  (type === "sales-order"
                                    ? ["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(
                                        String(document.status ?? "").toUpperCase()
                                      )
                                    : document.status === "DRAFT")
                                }
                                onSave={async (next) => {
                                  await patchDocumentApi(type as DocTypeKey, id, { customerLpoNumber: next });
                                  await refreshDocument(true);
                                  toast.success(next ? "Customer L.P.O. saved." : "Customer L.P.O. cleared.");
                                }}
                              />
                            ),
                          },
                        ]
                      : []),
                  ]
                : []),
              ...(odaflowSalesOrder && document?.odaflowSalesRepName
                ? [
                    {
                      label: "Placed by",
                      value: (
                        <div className="space-y-1">
                          <span>{document.odaflowSalesRepName}</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="text-[10px] font-normal">
                              {ODAFLOW_SALES_REP_ROLE}
                            </Badge>
                            {document.odaflowSalesRepPhone ? (
                              <span className="text-xs font-normal text-muted-foreground">
                                {document.odaflowSalesRepPhone}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ),
                    },
                  ]
                : []),
              ...(document.complaintCredit ? [{ label: "Return number", value: document.customerReturnNumber?.trim() || "—" }] : []),
              ...(isAdjustment ? [{ label: "Stock effect", value: <DocumentAdjustmentEffect document={document} canEdit={canWrite && !fiscallySigned && !fiscalUnresolved} onSaved={() => refreshDocument(true)} /> }] : []),
              ...((isAdjustment || isPurchaseDoc) && document.sourceDocument ? [{
                label: isAdjustment ? "Original document" : "Source document",
                value: type === "credit-note" && document.sourceDocument.typeKey === "invoice"
                  ? <InvoiceCuNumberField invoice={document.sourceDocument} canEdit={canWrite && !fiscallySigned} onSaved={() => refreshDocument(true)} />
                  : <Link className="text-primary underline-offset-2 hover:underline" href={`/docs/${document.sourceDocument.typeKey}/${document.sourceDocument.id}`}>{document.sourceDocument.number}</Link>,
              }] : []),
              ...(type === "bill" && document.dueDate ? [{
                label: "Due date",
                value: document.dueDate.slice(0, 10),
              }] : []),
              ...(type === "bill" && billBalance?.id === document.id ? [{
                label: "Balance due",
                value: formatMoney(billBalance.outstanding, document.currency),
              }] : []),
              ...((isAdjustment || type === "bill") && document.tax != null ? [{
                label: "VAT",
                value: formatMoney(document.tax, document.currency),
              }] : []),
              ...((compactSalesDocument || (type === "credit-note" && document.priceListName)) ? [{
                label: "Price list",
                value: <span className="whitespace-normal [overflow-wrap:anywhere]">{document.priceListName?.trim() || (document.priceListId ? "Name unavailable" : "No price list recorded")}</span>,
              }] : []),
              ...(compactInvoice && document.paymentStatus ? [{
                label: "Payment status",
                value: document.isOverdue && document.paymentStatus !== "PAID" ? "Overdue" : document.paymentStatus.replaceAll("_", " "),
              }] : []),
              {
                label: "Total",
                value: (
                  <div className="space-y-1">
                    <DualCurrencyAmount
                      amount={document?.total ?? 0}
                      currency={document?.currency ?? "KES"}
                      exchangeRate={document?.exchangeRate}
                      size="md"
                      showAlternateCurrency={type !== "delivery-note"}
                    />
                    {vatBasis ? (
                      <Badge variant="outline" className="text-[10px] font-normal" data-testid="doc-vat-basis">
                        {vatBasisLabel(vatBasis)}
                      </Badge>
                    ) : null}
                  </div>
                ),
              },
              ...(type === "delivery-note" || isGrnDoc
                ? [
                    {
                      label: isGrnDoc ? "Receiving warehouse" : "Warehouse",
                      value:
                        deliveryNoteWarehouseLabel ??
                        (document?.warehouseId
                          ? document.warehouseId
                          : document?.status === "DRAFT"
                            ? "Not selected"
                            : "—"),
                    },
                  ]
                : []),
              ...(joyOrderCards ? [
                {
                  label: "Route warehouse",
                  value: (
                    <JoyOrderRouteField
                      documentId={id}
                      routeId={document.joyRoute?.routeWarehouseId || document.warehouseId}
                      routeName={document.joyRoute?.routeName || deliveryNoteWarehouseLabel}
                      canEdit={canEditJoyRoute}
                      lockedNote={joyRouteLockedNote}
                      onSaved={applyJoyAssignment}
                    />
                  ),
                },
              ] : []),
              ...(document.joyRoute || (isBakeryTemplate(templateId) && ["sales-order", "invoice", "credit-note"].includes(type)) ? [
                ...(document.joyRoute?.routeName ? [
                  ...(!joyOrderCards ? [{ label: "Delivery route", value: document.joyRoute.routeName }] : []),
                  { label: "Delivery date", value: document.joyRoute.deliveryDate || "—" },
                ] : []),
                {
                  label: "Sales rep",
                  tone: type === "sales-order" && !document.joyRoute?.salesRep?.trim() ? "warning" as const : undefined,
                  value: (
                    <EditableSalesRep
                      id="document-sales-rep"
                      emphasizeEmpty={type === "sales-order" && !document.joyRoute?.salesRep?.trim()}
                      value={document.joyRoute?.salesRepId && document.joyRoute.salesRep
                        ? { id: document.joyRoute.salesRepId, name: document.joyRoute.salesRep, phone: document.joyRoute.salesRepPhone }
                        : null}
                      canEdit={["sales-order", "invoice", "credit-note"].includes(type) && canWrite && document.status !== "CANCELLED"}
                      onSave={async (rep) => {
                        const docType = type === "invoice" || type === "credit-note" ? type : "sales-order";
                        const { joyRoute } = await setJoyOrderSalesRep(document.id, rep?.id ?? "", docType);
                        setDocument((prev) => (prev ? { ...prev, joyRoute } : prev));
                        toast.success(rep
                          ? `Sales rep set to ${rep.name}${joyRoute.tillNumber ? `. Till ${joyRoute.tillNumber}.` : "."}`
                          : "Sales rep removed.");
                      }}
                    />
                  ),
                },
                { label: "M-Pesa till", value: document.joyRoute?.tillNumber || "—" },
              ] : []),
              ...(joyOrderCards ? [
                {
                  label: "Ship to",
                  span: 2,
                  value: (
                    <JoyOrderShipToField
                      documentId={id}
                      partyId={document.partyId}
                      shipToSiteId={document.shipToSiteId}
                      deliveryAddress={document.deliveryAddress}
                      canEdit={canEditJoyShip}
                      onSaved={applyJoyAssignment}
                    />
                  ),
                },
              ] : []),
              ...(type === "sales-order" && routeDispatch && !document.joyRoute && !joyOrderCards
                ? [
                    {
                      label: "Route warehouse",
                      value: document?.warehouseId?.trim()
                        ? (deliveryNoteWarehouseLabel ?? document.warehouseId)
                        : "Not selected",
                    },
                  ]
                : []),
            ]}
          />
        ))}
        {(openFiscalAttempt(document) || fiscalRecoveryPrompt || document?.fiscalState === "QUEUED") ? (
          <div role="status" className="mt-4 rounded-lg border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-50">
            {document?.fiscalState === "QUEUED" || (fiscalRecoveryPrompt === "other" && !openFiscalAttempt(document)) ? (
              <>
                <p className="font-medium leading-snug">This invoice is waiting in the queue</p>
                <p className="mt-1 leading-relaxed">
                  It was not sent. Fiscal recovery lists it in yellow until the invoice ahead of it is finished. When that invoice is done, use Sign and post.
                </p>
                <Button size="sm" className="mt-3" asChild>
                  <Link href="/finance/fiscal-recovery">Open fiscal recovery</Link>
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium leading-snug">This document was not sent to KRA again</p>
                <p className="mt-1 leading-relaxed">
                  A previous signing attempt is still open. Check what KRA received before you use Sign and post again.
                </p>
                <Button size="sm" className="mt-3" asChild>
                  <Link href={fiscalRecoveryHref(id)}>Open fiscal recovery</Link>
                </Button>
              </>
            )}
          </div>
        ) : null}
        {odaflowSource ? (
          <OdaflowSourceCard info={odaflowSource} showPdfPreview={false} pdfInAttachments strip />
        ) : null}
        {document?.invoiceEditLock ? (
          <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm">
            <p className="font-medium">
              Final: invoice{" "}
              <Link className="text-primary hover:underline" href={`/docs/invoice/${document.invoiceEditLock.invoiceId}`}>
                {document.invoiceEditLock.invoiceNumber}
              </Link>{" "}
              is already {document.invoiceEditLock.signed ? "signed" : "posted"}.
            </p>
            <p className="mt-1 text-muted-foreground">
              This {type === "sales-order" ? "sales order" : "delivery note"} can no longer be edited. To correct it, make a credit
              note on {document.invoiceEditLock.invoiceNumber}.
            </p>
          </div>
        ) : null}
        {type === "delivery-note" && document?.id && isRouteDispatchMode(document.salesFlow?.mode) ? (
          // Naivas-type customers: record the goods received note here, before editing to its quantities.
          // Kept at the top, not in the collapsed details, so it is seen before Edit.
          <DeliveryNoteDeliveryBanner
            deliveryNoteId={document.id}
            onState={setDeliveryState}
            onDocumentChanged={() => void refreshDocument(true)}
          />
        ) : null}
        {type === "sales-order" && packagingBlocksConversion ? (
          <FmcgPackagingConversionBlocker
            missingLines={packagingMissingLines}
            className="mt-4"
          />
        ) : null}
        {(type === "invoice" || type === "credit-note" || type === "debit-note") &&
        !loading &&
        document?.externalSource === "sage-evolution" &&
        String(document.status ?? "").toUpperCase() === "POSTED" ? (
          <SageCuNumberCard
            typeKey={type}
            documentId={id}
            documentNumber={document.number}
            kraSigning={document.kraSigning}
            relatedCuInvoiceNumber={document.kraRelatedCuInvoiceNumber}
            canEdit={canWrite && !accountingOnly}
            canSign={canWriteFinance && !accountingOnly}
            onSaved={() => refreshDocument(true)}
          />
        ) : null}
        {!compactDocument && documentContext}
        {type === "purchase-request" && (
          <Button asChild size="sm">
            <Link href={`/purchasing/requests/${id}/review`}>Review requested items</Link>
          </Button>
        )}
        {type === "purchase-order" && (
          <a href="#supplier-email" className="inline-flex text-sm font-medium text-primary underline-offset-2 hover:underline">
            Review supplier email
          </a>
        )}
        {draftCredit && (
          <CreditNoteEditor
            document={document}
            partyName={displayPartyName}
            quantities={creditQtyDraft}
            onQuantity={(lineId, value) => setCreditQtyDraft((prev) => ({ ...prev, [lineId]: value }))}
            effect={creditEffect}
            onEffect={setCreditEffectOverride}
            warehouse={creditWarehouse}
            onWarehouse={setCreditWarehouseOverride}
            returnReason={creditReason}
            onReturnReason={setCreditReasonOverride}
            editable={creditEditable}
            busy={creditQtySaving}
            dirty={creditQtyDirty || creditEffectDirty}
            onSave={() => void saveCreditQuantities()}
            formatAmount={(value) => formatMoney(value, document.currency)}
            fmcgOrg={fmcgOrg}
            onDate={(next) => {
              setDocument((prev) => (prev ? { ...prev, date: next } : prev));
              void patchDocumentApi(type as DocTypeKey, id, { date: next }).catch((error) => {
                toast.error(error instanceof Error ? error.message : "Could not save the date.");
                void refreshDocument(true);
              });
            }}
          />
        )}
        {stampRequired && type === "delivery-note" && document?.status === "DRAFT" && isRouteDispatchMode(document.salesFlow?.mode) && !document.podConfirmation?.confirmedAt ? (
          <div className="rounded-lg border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-50">
            <p className="font-medium leading-snug">
              Upload the stamped delivery note to confirm this delivery. The invoice stays unposted until the stamp is recorded.
            </p>
            {canRecordSignedPod ? (
              <Button size="sm" className="mt-2 h-7 text-xs" onClick={() => {
                setSignedPodFile(null);
                setSignedPodReceiverName("");
                setSignedPodNote("");
                setSignedPodSheetOpen(true);
              }}>
                Upload stamped DN
              </Button>
            ) : null}
          </div>
        ) : null}
        <DocumentTabs
          key={`${type}-${id}`}
          compact={compactDocument}
          detailsOnly={draftCredit}
          lines={draftCredit ? null :
            <Card>
              <CardContent className={compactDocument ? "p-2 sm:p-3" : "pt-4"}>
                {showDocumentEdit && type === "sales-order" ? (
                  <div className="mb-3 flex justify-end">
                    <Button size="sm" variant="outline" onClick={() => router.push(`/docs/${type}/${id}/edit?step=lines`)}>
                      <Icons.Pencil className="mr-2 h-4 w-4" />
                      Edit lines
                    </Button>
                  </div>
                ) : null}
                {initialLoading && !document ? (
                  <div className="space-y-2 py-2">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="flex gap-3 animate-pulse">
                        <div className="h-4 flex-1 rounded bg-muted" />
                        <div className="h-4 w-12 rounded bg-muted" />
                        <div className="h-4 w-16 rounded bg-muted" />
                        <div className="h-4 w-20 rounded bg-muted" />
                      </div>
                    ))}
                  </div>
                ) : (document?.lines ?? []).length === 0 ? (
                  <div className="rounded border border-dashed py-12 text-center">
                    <p className="text-muted-foreground mb-1">No line items</p>
                    {document?.status === "DRAFT" || (type === "sales-order" && ["PENDING_APPROVAL", "APPROVED"].includes(document?.status ?? "")) ? (
                      <p className="text-sm text-muted-foreground">
                        Use Edit to add or change lines.
                      </p>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        This document has no line items.
                      </p>
                    )}
                  </div>
                ) : showFulfilmentTable && isFulfilmentDoc ? (
                  <DocumentFulfilmentLinesTable
                    lines={document?.lines ?? []}
                    currency={document?.currency ?? "KES"}
                    exchangeRate={document?.exchangeRate}
                    docType={type as "sales-order" | "delivery-note"}
                    docStatus={document?.status}
                    sourceDocStatus={document?.sourceDocument?.status}
                    showAlternateCurrency={type !== "delivery-note"}
                    fmcgOrg={fmcgOrg}
                    hideUom={hideSalesUom}
                    qtyFirst={qtyFirst}
                  />
                ) : (
                  <>
                  <div className={`document-lines rounded border ${lineLayout}${hideSalesUom ? " document-lines-no-uom" : ""}`}>
                    <div className="document-line-grid document-line-head border-b px-2.5 py-2 text-xs font-medium text-muted-foreground">
                      <span>Description</span>
                      {hideSalesUom || qtyFirst ? null : <span className="text-right">UOM</span>}
                      {isGrnDoc ? (
                        <>
                          {showReceiptVariance && <span className="text-right">Ordered</span>}
                          <span className="text-right">Received</span>
                          {showReceiptVariance && <span className="text-right">Variance</span>}
                        </>
                      ) : (
                        <span className="text-right">Qty</span>
                      )}
                      {qtyFirst && !hideSalesUom ? <span className="text-right">UOM</span> : null}
                      <span className="text-right">{isGrnDoc ? "Unbilled" : isAdjustment ? "Source qty" : "Remaining"}</span>
                      {isPurchaseDoc || qtyFirst ? <span className="text-right whitespace-nowrap">Unit price</span> : null}
                      {!isPurchaseDoc && !isGrnDoc ? (
                        <span className="text-right whitespace-nowrap">Disc %</span>
                      ) : null}
                      <span>Tax</span>
                      <span className="text-right">Amount</span>
                    </div>
                    {(isCreditNoteDoc(type) ? creditLinesByCode : document?.lines ?? []).map((line) => {
                      const taxLabel =
                        line.taxCodeCode != null || line.taxRate != null
                          ? [line.taxCodeCode, line.taxRate != null ? `${line.taxRate}%` : null]
                              .filter(Boolean)
                              .join(" · ")
                          : "—";
                      const taxTitle = line.taxCodeName
                        ? `${line.taxCodeName}${line.taxCodeCode ? ` (${line.taxCodeCode})` : ""}`
                        : undefined;
                      const orderedQty =
                        (line.orderedWeightKg != null && line.orderedWeightKg > 0 ? line.orderedWeightKg : undefined) ??
                        (line.sourceQuantity != null && line.sourceQuantity > 0 ? line.sourceQuantity : undefined) ??
                        (line.orderedQuantity != null && line.orderedQuantity > 0 ? line.orderedQuantity : undefined) ??
                        (isGrnDoc ? undefined : line.qty);
                      const receivedQty = line.receivedWeightKg ?? line.qty;
                      const varianceKg =
                        line.receiptVarianceKg ??
                        (orderedQty != null && receivedQty != null ? receivedQty - orderedQty : undefined);
                      const unitPrice =
                        line.unitPrice ??
                        // Sales lines carry a discount, so amount ÷ qty is not the unit price there.
                        (!isPurchaseDoc && (line.discount ?? 0) > 0 ? undefined : receivedQty && receivedQty > 0 && line.amount != null
                          ? line.amount / receivedQty
                          : line.qty && line.qty > 0 && line.amount != null
                            ? line.amount / line.qty
                            : undefined);
                      return (
                        <div
                          key={line.id ?? line.description}
                          className="document-line-grid document-line-row border-b px-2.5 py-2 text-sm last:border-b-0"
                        >
                          <div className="min-w-0">
                            <DocumentLineProductDescription line={line} fmcgOrg={fmcgOrg} />
                            {!line.productId && line.accountId ? (
                              <p className="text-xs text-muted-foreground">
                                Expense · {[line.accountCode, line.accountName].filter(Boolean).join(" ") || "ledger account"}
                              </p>
                            ) : null}
                            {line.sourceDocumentType && line.sourceDocumentId ? (
                              <p className="text-xs text-muted-foreground">
                                From {line.sourceDocumentType.replace(/-/g, " ")}
                              </p>
                            ) : null}
                            {isGrnDoc && line.varianceReasonCode ? (
                              <p className="text-xs text-amber-600 dark:text-amber-400">
                                {line.varianceReasonCode.replace(/_/g, " ").toLowerCase()}
                              </p>
                            ) : null}
                            {line.fulfilmentReason ? (
                              <p className="text-xs text-amber-600 dark:text-amber-400">{line.fulfilmentReason}</p>
                            ) : type === "sales-order" && (line.backorderQuantity ?? 0) > 0.01 ? (
                              <p className="text-xs text-amber-600 dark:text-amber-400">
                                {(line.shippedQuantity ?? 0) <= 0
                                  ? "Not shipped — out of stock at warehouse"
                                  : `Partially shipped (${line.shippedQuantity} of ${line.orderedQuantity ?? line.qty})`}
                              </p>
                            ) : null}
                            {line.packagingMissing && line.productId ? (
                              <p className="mt-1 text-xs text-amber-800 dark:text-amber-200 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1">
                                Packing count missing for {line.unit ?? "pack"} —{" "}
                                <Link
                                  href={productPackagingHref(line.productId)}
                                  className="underline font-medium underline-offset-2"
                                >
                                  Set packaging
                                </Link>{" "}
                                on the product (Packs tab), then refresh this order.
                              </p>
                            ) : null}
                          </div>
                          {hideSalesUom || qtyFirst ? null : <LinePackingCell unit={line.unit} packing={line.packing} />}
                          {isGrnDoc ? (
                            <>
                              {showReceiptVariance && (
                                <span data-line-label="Ordered" className="text-right">{orderedQty?.toLocaleString() ?? "—"}</span>
                              )}
                              <span data-line-label="Received" className="text-right font-medium">
                                {receivedQty != null ? receivedQty.toLocaleString() : "—"}
                              </span>
                              {showReceiptVariance && <span
                                data-line-label="Variance"
                                className={`text-right ${
                                  varianceKg != null && Math.abs(varianceKg) > 0.05
                                    ? "text-amber-600 dark:text-amber-400"
                                    : ""
                                }`}
                              >
                                {varianceKg != null
                                  ? `${varianceKg > 0 ? "+" : ""}${varianceKg.toLocaleString()}`
                                  : "—"}
                              </span>}
                            </>
                          ) : (
                            <span data-line-label="Qty" className="text-right">{line.qty ?? "—"}</span>
                          )}
                          {qtyFirst && !hideSalesUom ? (
                            <LinePackingCell unit={line.unit} packing={line.packing} lineLabel="UOM" />
                          ) : null}
                          <span data-line-label={isGrnDoc ? "Unbilled" : isAdjustment ? "Source qty" : "Remaining"} className="text-right">
                            {(isAdjustment ? line.sourceQuantity : line.remainingQuantity)?.toLocaleString() ?? "—"}
                          </span>
                          {isPurchaseDoc || qtyFirst ? (
                            <span data-line-label="Unit price" className="text-right tabular-nums whitespace-nowrap">
                              {unitPrice != null ? (
                                formatMoney(unitPrice, document?.currency ?? "KES")
                              ) : (
                                "—"
                              )}
                            </span>
                          ) : null}
                          {!isPurchaseDoc && !isGrnDoc ? (
                            <span data-line-label="Discount" className="text-right tabular-nums text-muted-foreground text-xs">
                              {(line.discount ?? 0) > 0 ? `${line.discount}%` : "—"}
                            </span>
                          ) : null}
                          <span data-line-label="Tax" className="break-words text-xs text-muted-foreground" title={taxTitle}>
                            {taxLabel}
                          </span>
                          <div data-line-label="Amount" className="flex min-w-0 justify-end">
                            {line.amount != null ? (
                              <DualCurrencyAmount
                                amount={line.amount}
                                currency={document?.currency ?? "KES"}
                                exchangeRate={document?.exchangeRate}
                                align="right"
                                size="sm"
                                showAlternateCurrency={type !== "delivery-note"}
                              />
                            ) : (
                              <span>—</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  </>
                )}
              </CardContent>
            </Card>
          }
          taxes={
            initialLoading || !document ? (
              <DocumentTabLoading label="Loading taxes & charges…" rows={4} />
            ) : (
              <DocumentTaxesPanel
                key={`tax-${type}-${id}`}
                docType={type}
                docId={id}
                currency={document.currency ?? "KES"}
              />
            )
          }
          attachments={
            <DocumentAttachments
              files={[
                ...(document?.odaflowSourcePdfUrl
                  ? [
                      {
                        id: `sfa-pdf-${document.id}`,
                        name: `${document.number || "SFA order"}.pdf`,
                        size: "Original SFA order",
                        href: document.odaflowSourcePdfUrl,
                      },
                    ]
                  : []),
                ...(document?.attachments ?? []),
              ]}
              loading={extrasLoading || initialLoading}
              onUpload={async (file) => {
                await uploadDocumentAttachmentApi(type as DocTypeKey, id, file);
                await refreshDocument(true);
                toast.success(`Attachment ${file.name} uploaded.`);
              }}
              onDownload={(file) => {
                downloadDocumentAttachmentApi(type as DocTypeKey, id, file.id, file.name, (msg) =>
                  toast.info(msg || "Attachment download unavailable.")
                );
              }}
            />
          }
          comments={
            <Card>
              <CardContent className="pt-4">
                <DocumentComments
                  comments={document?.comments}
                  loading={extrasLoading || initialLoading}
                  onAddComment={async (body) => {
                    await addDocumentCommentApi(type as DocTypeKey, id, body);
                    await refreshDocument(true);
                  }}
                />
              </CardContent>
            </Card>
          }
          approval={
            <Card>
              <CardContent className="pt-4">
                {extrasLoading || initialLoading ? (
                  <DocumentTabLoading label="Loading approval history…" rows={2} />
                ) : (
                  <DocumentTimeline entries={document?.approvalHistory ?? []} />
                )}
              </CardContent>
            </Card>
          }
          audit={
            <Card>
              <CardContent className="pt-4">
                {extrasLoading || initialLoading ? (
                  <DocumentTabLoading label="Loading audit trail…" rows={2} />
                ) : (
                  <DocumentTimeline entries={document?.auditHistory ?? []} />
                )}
              </CardContent>
            </Card>
          }
        />
        {(type === "delivery-note" || type === "sales-order") && document?.id ? (
          <DeliveryNoteEditHistory
            deliveryNoteId={document.id}
            documentType={type === "sales-order" ? "sales-order" : "delivery-note"}
            currency={document.currency}
            refreshKey={[
              document.status,
              document.total,
              document.warehouseId,
              document.deliveryAddress,
              document.notes,
              ...(document.lines ?? []).map((line) => `${line.id}:${line.productId}:${line.qty}`),
            ].join("|")}
          />
        ) : null}
        {(type === "invoice" || type === "sales-order" || type === "delivery-note") && document?.id ? (
          <InvoiceCorrectionsPanel
            documentType={type}
            documentId={document.id}
            currency={document.currency}
            refreshKey={`${document.status}|${document.total}`}
          />
        ) : null}
        {type === "purchase-order" ? <PurchaseOrderEmailPanel id={id} status={document.status} onChanged={() => refreshDocument(true)} /> : null}
        {compactDocument && (
          <details ref={addressDetailsRef} className="rounded-md border bg-card px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">
              {type === "delivery-note"
                ? "Warehouse, delivery details and history"
                : draftCredit
                  ? (fmcgSellingOrg ? "Address, notes and document history" : "Notes and document history")
                  : type === "bill" && landedAllocation ? "Additional costs, references and history"
                  : isPurchaseDoc ? "References, notes and history"
                  : canApplyPriceTagInDetails ? "Pricing, address, notes and history" : "Address, notes and history"}
            </summary>
            <div className="mt-2 space-y-3">
              {canApplyPriceTagInDetails && document.status === "DRAFT" && !draftCredit && (
                <div className="max-w-sm">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Apply a price list</p>
                  {documentPriceTag}
                </div>
              )}
              {type === "bill" && landedAllocation && (() => {
                const centreLabels: Record<string, string> = {
                  currency_conversion: "FX conversion",
                  permits: "Additional costs",
                  inbound_logistics: "Inbound logistics",
                  other: "Other charges",
                };
                const centreLines = Object.entries(landedAllocation.costCentreSummary ?? {}).map(
                  ([centre, data]) => ({
                    label: centreLabels[centre] ?? centre,
                    // costCentreSummary values are in original currency; use base KES total for display
                    amount: (data as { originalAmount: number }).originalAmount ?? 0,
                  })
                );
                const billKes =
                  (document?.currency ?? "KES").toUpperCase() === "KES"
                    ? (document?.total ?? 0)
                    : document?.exchangeRate
                    ? (document.total ?? 0) * document.exchangeRate
                    : (document?.total ?? 0);
                return (
                  <CostImpactPanel
                    title="Additional costs breakdown"
                    currency="KES"
                    lines={[
                      { label: "Invoice value (KES)", amount: billKes },
                      ...centreLines,
                    ]}
                  />
                );
              })()}
              {documentContext}
            </div>
          </details>
        )}
      </div>
      <PrintPreviewDrawer
        open={printOpen}
        onOpenChange={setPrintOpen}
        doc={printDoc}
      />
      {/* modal={false} avoids focus/pointer guards that block interactions with portaled dropdown panels */}
      <Sheet open={convertOpen} onOpenChange={handleConvertOpenChange} modal={false}>
        <SheetContent
          side="right"
          className="w-full"
          onPointerDownOutside={(e) => {
            if (Date.now() < convertSheetDismissShieldUntilRef.current) {
              e.preventDefault();
              return;
            }
            const t = e.target as HTMLElement;
            if (t.closest?.("[data-async-searchable-panel]")) e.preventDefault();
          }}
          onInteractOutside={(e) => {
            if (Date.now() < convertSheetDismissShieldUntilRef.current) {
              e.preventDefault();
              return;
            }
            const t = e.target as HTMLElement;
            if (t.closest?.("[data-async-searchable-panel]")) e.preventDefault();
          }}
        >
          <div ref={setConvertSheetHostRef} className="flex min-h-0 flex-col">
          <SheetHeader>
            <SheetTitle>{isCreditNoteDoc(convertType) ? "Create credit draft" : "Convert document"}</SheetTitle>
            <SheetDescription>
              {isCreditNoteDoc(convertType)
                ? "Choose quantities to credit. Review the draft and select its stock effect before posting."
                : "Confirm downstream details before creating the next linked document."}
              {type === "grn" && convertType === "bill" && (
                <span className="mt-1 block text-xs text-amber-600 dark:text-amber-400">
                  If this GRN has not been posted yet, it will be posted automatically to update stock before the bill is created.
                </span>
              )}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div className="rounded border p-3 text-sm">
              <p className="font-medium">{document?.number ?? id}</p>
              <p className="text-muted-foreground">
                {type.replace(/-/g, " ")} to {convertType?.replace(/-/g, " ")}
              </p>
            </div>
            {isCreditNoteDoc(convertType) ? (
              <div className="space-y-2">
                <Label>Quantities to credit</Label>
                <p className="text-xs text-muted-foreground">
                  Quantities start at the available balance. Enter 0 to leave a line off.
                </p>
                <div className="max-h-64 space-y-2 overflow-y-auto rounded border p-2" data-arrow-nav="">
                  {creditLinesByCode.map((line) => {
                    const open = openCreditQty(line);
                    const lineId = line.id ?? "";
                    return (
                      <div key={lineId || line.description} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2 text-sm">
                        <div className="min-w-0">
                          <DocumentLineProductDescription line={line} fmcgOrg={fmcgOrg} />
                          <CreditLineCapacity capacity={line.creditCapacity} unit={line.unit} />
                        </div>
                        <Input
                          data-arrow-field="qty"
                          type="number"
                          min={0}
                          max={open}
                          step="any"
                          disabled={open <= 0}
                          className="h-8 text-right tabular-nums"
                          value={convertCreditQtys[lineId] ?? String(open)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const next = raw !== "" && Number(raw) > open ? String(open) : raw;
                            setConvertCreditQtys((prev) => ({ ...prev, [lineId]: next }));
                          }}
                          aria-label={`Quantity to credit for ${line.description}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {convertType && ["quote", "sales-order", "delivery-note", "invoice", "purchase-order", "bill"].includes(convertType) ? (
              <div className="space-y-2">
                <Label htmlFor="convert-party">
                  {["purchase-order", "bill"].includes(convertType) ? "Supplier" : "Customer"}
                </Label>
                <AsyncSearchableSelect
                  portalContainer={convertSelectPortalHost}
                  value={convertPartyId}
                  onValueChange={(value) => {
                    setConvertPartyId(value);
                    if (!value) setSelectedConvertPartyOption(null);
                  }}
                  onOptionSelect={(option) => setSelectedConvertPartyOption(option)}
                  loadOptions={
                    ["purchase-order", "bill"].includes(convertType)
                      ? searchApSupplierOptionsApi
                      : searchArCustomerOptionsApi
                  }
                  selectedOption={selectedConvertParty}
                  placeholder="Select counterparty"
                  searchPlaceholder="Type name, code, phone, or email"
                  emptyMessage="No counterparties found."
                  recentStorageKey={
                    ["purchase-order", "bill"].includes(convertType)
                      ? "lookup:recent-suppliers"
                      : "lookup:recent-customers"
                  }
                  allowClear
                />
              </div>
            ) : null}
            {type === "purchase-order" && convertType === "bill" ? (
              <div className="space-y-2">
                <Label htmlFor="convert-supplier-invoice">Supplier invoice no.</Label>
                <Input
                  id="convert-supplier-invoice"
                  value={convertSupplierInvoiceNo}
                  onChange={(e) => setConvertSupplierInvoiceNo(e.target.value)}
                  maxLength={200}
                  placeholder="Invoice number on their invoice"
                />
                <p className="text-xs text-muted-foreground">
                  Shows as Reference 2 on allocations and on the supplier statement. It locks once the bill is posted.
                </p>
              </div>
            ) : null}
            {convertType && ["delivery-note", "grn"].includes(convertType) ? (
              <div className="space-y-2">
                <Label htmlFor="convert-warehouse">Warehouse</Label>
                <SearchableSelect
                  value={convertWarehouseId || ""}
                  onValueChange={(value) => setConvertWarehouseId(value)}
                  options={[{ id: "", label: "Leave blank" }, ...warehouseOptions]}
                  placeholder="Select warehouse"
                  searchPlaceholder="Type to search warehouses"
                />
              </div>
            ) : null}
            {convertType === "delivery-note" && packagingBlocksConversion ? (
              <FmcgPackagingConversionBlocker missingLines={packagingMissingLines} compact />
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="convert-template">Output template</Label>
              <Input
                id="convert-template"
                value={outputTemplateId}
                onChange={(e) => setOutputTemplateId(e.target.value)}
                placeholder="Default, loading-note-v1, customer-custom-a"
              />
            </div>
          </div>
          <SheetFooter className="mt-6">
            <Button variant="outline" onClick={() => setConvertOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                actionLoading ||
                !convertType ||
                (convertType === "delivery-note" && packagingBlocksConversion) ||
                (isCreditNoteDoc(convertType) && !document.lines.some((line) =>
                  line.id && openCreditQty(line) > 0 && Number(convertCreditQtys[line.id] ?? openCreditQty(line)) > 0
                ))
              }
              onClick={async () => {
                if (!convertType) return;
                let creditLines: Array<{ sourceLineId: string; quantity: number }> | undefined;
                if (isCreditNoteDoc(convertType)) {
                  creditLines = (document?.lines ?? []).flatMap((line) => {
                    if (!line.id) return [];
                    const open = openCreditQty(line);
                    const qty = roundCreditQty(Number(convertCreditQtys[line.id] ?? open));
                    if (!Number.isFinite(qty) || qty <= 0 || open <= 0) return [];
                    return [{ sourceLineId: line.id, quantity: Math.min(qty, open) }];
                  });
                  if (!creditLines.length) {
                    toast.error("Enter a quantity on at least one line.");
                    return;
                  }
                }
                setActionLoading(true);
                try {
                  const created = await convertDocumentApi(type as DocTypeKey, id, {
                    targetType: convertType,
                    partyId: convertPartyId || undefined,
                    warehouseId: convertWarehouseId || undefined,
                    outputTemplateId: outputTemplateId || undefined,
                    ...(type === "purchase-order" && convertType === "bill" && convertSupplierInvoiceNo.trim()
                      ? { supplierInvoiceNumber: convertSupplierInvoiceNo.trim() }
                      : {}),
                    ...(creditLines ? { lines: creditLines } : {}),
                  });
                  toast.success(`Created ${created.number ?? convertType}.`);
                  if (created.pickPackSyncWarning) toast.warning(created.pickPackSyncWarning);
                  setConvertOpen(false);
                  if (created.id) {
                    router.push(`/docs/${convertType}/${created.id}`);
                    return;
                  }
                  await refreshDocument(true);
                } catch (e) {
                  const msg = e instanceof Error ? e.message : "Conversion failed";
                  if (/packing counts missing|pieces per/i.test(msg)) {
                    void refreshDocument(true);
                  }
                  reportActionError(e);
                } finally {
                  setActionLoading(false);
                }
              }}
            >
              {isCreditNoteDoc(convertType) ? "Create credit draft" : "Create linked document"}
            </Button>
          </SheetFooter>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={amendOpen} onOpenChange={setAmendOpen} modal={false}>
        <SheetContent side="right" className="w-full overflow-y-auto">
          <div ref={setAmendSheetHostRef} className="flex min-h-0 flex-col">
          <SheetHeader>
            <SheetTitle>Amend dispatch (admin)</SheetTitle>
            <SheetDescription>
              Correct shipped products and quantities after dispatch while this delivery is still in transit and before
              POD. Stock, pick & pack, draft invoices, and linked outlet GRNs are updated together.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4 flex-1 overflow-y-auto">
            <div className="space-y-2">
              <Label htmlFor="amend-reason">Reason (required)</Label>
              <Textarea
                id="amend-reason"
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="e.g. Shipped Size 4 instead of Size 3 — customer accepted substitute"
                rows={3}
              />
            </div>
            <div className="space-y-3" data-arrow-nav="">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Shipped lines (product & quantity)
              </p>
              {amendLineRows.map((row, idx) => (
                <div key={row.lineId || idx} className="rounded border p-3 space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Product</Label>
                    <WarehouseProductPicker
                      value={row.productId}
                      warehouseId={document?.warehouseId}
                      portalContainer={amendSelectPortalHost}
                      floating={false}
                      allowZeroStockProductId={row.productId}
                      selectedProduct={
                        row.productId
                          ? {
                              id: row.productId,
                              name: row.description,
                              sku: row.productSku,
                            }
                          : null
                      }
                      onValueChange={(productId) => {
                        setAmendLineRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, productId } : r))
                        );
                      }}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Quantity{row.unit ? ` (${row.unit})` : ""}</Label>
                    <Input
                      data-arrow-field="qty"
                      type="number"
                      step="0.01"
                      min={0}
                      value={row.quantity}
                      onChange={(e) => {
                        const v = e.target.value;
                        setAmendLineRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity: v } : r))
                        );
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <SheetFooter className="mt-6">
            <Button variant="outline" onClick={() => setAmendOpen(false)} disabled={amendLoading}>
              Cancel
            </Button>
            <Button
              disabled={
                amendLoading ||
                !amendReason.trim() ||
                !amendLineRows.length ||
                amendLineRows.some((row) => !row.productId.trim())
              }
              onClick={async () => {
                setAmendLoading(true);
                try {
                  await amendDeliveryNoteDispatchApi(id, {
                    reason: amendReason.trim(),
                    lines: amendLineRows.map((row) => ({
                      lineId: row.lineId,
                      productId: row.productId,
                      quantity: Number(row.quantity),
                    })),
                  });
                  toast.success("Dispatch amended. Stock and linked documents were updated.");
                  setAmendOpen(false);
                  await refreshDocument(true);
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setAmendLoading(false);
                }
              }}
            >
              Apply correction
            </Button>
          </SheetFooter>
          </div>
        </SheetContent>
      </Sheet>

      {fmcgOrg ? (
      <Sheet open={signedPodSheetOpen} onOpenChange={setSignedPodSheetOpen} modal={false}>
        <SheetContent side="right" className="w-full overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Upload signed delivery note</SheetTitle>
            <SheetDescription>
              {document?.salesFlow?.mode === "pick_pack_first"
                ? "Upload the signed delivery note the driver brought back. The original delivery note stays on file. POD source is recorded as an internal upload."
                : isRouteDispatchMode(document?.salesFlow?.mode)
                  ? "Upload the signed copy when it comes back. This records proof of delivery. The invoice can already be created from this note."
                  : "Upload the customer-signed (and stamped) delivery note scan or photo. This confirms proof of delivery as shipped quantities and unlocks Create Invoice from this DN."}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="signed-dn-file">Signed DN file</Label>
              <Input
                id="signed-dn-file"
                type="file"
                accept="image/*,application/pdf"
                disabled={signedPodSaving}
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSignedPodFile(f);
                }}
              />
              {signedPodFile ? (
                <p className="text-xs text-muted-foreground truncate">{signedPodFile.name}</p>
              ) : (
                <p className="text-xs text-muted-foreground">PDF or image of the signed / stamped copy.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="signed-dn-receiver">Receiver name (optional)</Label>
              <Input
                id="signed-dn-receiver"
                value={signedPodReceiverName}
                onChange={(e) => setSignedPodReceiverName(e.target.value)}
                placeholder="Who signed, if known"
                autoComplete="name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signed-dn-received">Received date</Label>
              <Input
                id="signed-dn-received"
                type="date"
                value={signedPodReceivedDate}
                onChange={(e) => setSignedPodReceivedDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signed-dn-status">Receipt status</Label>
              <select
                id="signed-dn-status"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                value={signedPodReceiptStatus}
                onChange={(e) =>
                  setSignedPodReceiptStatus(e.target.value as "FULL" | "PARTIAL" | "DISCREPANCY" | "REJECTED")
                }
              >
                <option value="FULL">Received in full</option>
                <option value="PARTIAL">Partially received</option>
                <option value="DISCREPANCY">Received with discrepancy</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="signed-dn-note">Comments</Label>
              <Textarea
                id="signed-dn-note"
                value={signedPodNote}
                onChange={(e) => setSignedPodNote(e.target.value)}
                placeholder="Vehicle, condition, offload details…"
                rows={2}
              />
            </div>
          </div>
          <SheetFooter className="mt-8">
            <Button variant="outline" onClick={() => setSignedPodSheetOpen(false)} disabled={signedPodSaving}>
              Cancel
            </Button>
            <Button
              disabled={signedPodSaving || !signedPodFile}
              onClick={async () => {
                if (!signedPodFile) {
                  toast.error("Choose the signed delivery note file first.");
                  return;
                }
                setSignedPodSaving(true);
                try {
                  const { id: attId } = await uploadDocumentAttachmentApi(
                    "delivery-note",
                    id,
                    signedPodFile
                  );
                  await confirmDeliveryPodFromSignedCopyApi(id, {
                    signedCopyAttachmentId: attId,
                    ...(signedPodReceiverName.trim()
                      ? { receiverName: signedPodReceiverName.trim() }
                      : {}),
                    ...(signedPodNote.trim() ? { note: signedPodNote.trim() } : {}),
                    receiptStatus: signedPodReceiptStatus,
                    ...(signedPodReceivedDate ? { receivedAt: signedPodReceivedDate } : {}),
                  });
                  toast.success("Proof of delivery uploaded. POD source: internal upload.");
                  setSignedPodSheetOpen(false);
                  setSignedPodFile(null);
                  await refreshDocument(true);
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setSignedPodSaving(false);
                }
              }}
            >
              {signedPodSaving ? (
                <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Icons.Check className="mr-2 h-4 w-4" />
              )}
              Confirm POD
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      ) : null}

      {DELIVERY_NOTE_POD_WEB_ENABLED ? (
      <Sheet open={podSheetOpen} onOpenChange={setPodSheetOpen} modal={false}>
        <SheetContent side="right" className="w-full overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Proof of delivery</SheetTitle>
            <SheetDescription>
              Record quantities and receiver acknowledgement. Ship-to-invoice quantities follow POD where present. Variance
              on quantity or weight requires a reason plus at least one photo.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pod-note">Note (optional)</Label>
              <Textarea
                id="pod-note"
                value={podNote}
                onChange={(e) => setPodNote(e.target.value)}
                placeholder="Vehicle, condition, offload details…"
                rows={2}
              />
            </div>
            <div className="space-y-3" data-arrow-nav="">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Lines (qty & optional weight)
              </p>
              {podLineRows.map((row, idx) => {
                const evidenceNeeded = computePodLineEvidenceNeeded(row);
                const showWeight = typeof row.weightKg === "number" && row.weightKg > 0;
                return (
                  <div key={row.lineId || idx} className="rounded border p-3 space-y-2">
                    <p className="text-sm font-medium leading-snug">{row.description}</p>
                    {row.displaySku ? (
                      <p className="text-xs text-muted-foreground font-mono">{row.displaySku}</p>
                    ) : null}
                    <p className="text-xs text-muted-foreground">
                      Shipped qty: {row.qtyShipped}
                      {showWeight ? ` · Shipped weight: ${row.weightKg} kg` : ""}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <Label className="text-xs">Qty received</Label>
                        <Input
                          data-arrow-field="qty"
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.qtyReceived}
                          onChange={(e) => {
                            const v = e.target.value;
                            setPodLineRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, qtyReceived: v } : r))
                            );
                          }}
                        />
                      </div>
                      {showWeight ? (
                        <div>
                          <Label className="text-xs">Weight received (kg)</Label>
                          <Input
                            data-arrow-field="weight"
                            type="number"
                            step="0.001"
                            min={0}
                            value={row.receivedWeightKg}
                            onChange={(e) => {
                              const v = e.target.value;
                              setPodLineRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, receivedWeightKg: v } : r))
                              );
                            }}
                            placeholder={`vs ${row.weightKg} kg shipped`}
                          />
                        </div>
                      ) : null}
                      {evidenceNeeded ? (
                        <div className="sm:col-span-2 space-y-2">
                          <Label className="text-xs">Variance reason (required)</Label>
                          <Input
                            value={row.varianceReason}
                            onChange={(e) => {
                              const v = e.target.value;
                              setPodLineRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, varianceReason: v } : r))
                              );
                            }}
                            placeholder="e.g. damaged cases, partial offload"
                          />
                          <div>
                            <Label className="text-xs">Variance photos (≥1)</Label>
                            <p className="text-[11px] text-muted-foreground mb-1">
                              Required when quantity or weight differs beyond tolerance from shipped.
                            </p>
                            <Input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              multiple
                              disabled={podEvidenceUploadBusy || podSaving}
                              className="text-xs"
                              onChange={(e) => {
                                void handleAppendPodEvidence(idx, e.target.files);
                                e.target.value = "";
                              }}
                            />
                            {row.varianceEvidenceAttachmentIds.length > 0 ? (
                              <ul className="mt-2 text-xs text-muted-foreground space-y-1">
                                {row.varianceEvidenceAttachmentIds.map((vid) => (
                                  <li key={vid} className="flex items-center gap-2">
                                    <Icons.Image className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate font-mono text-[11px]" title={vid}>
                                      Photo {vid.slice(0, 8)}…
                                    </span>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 px-2"
                                      onClick={() =>
                                        setPodLineRows((prev) =>
                                          prev.map((r, i) =>
                                            i === idx
                                              ? {
                                                  ...r,
                                                  varianceEvidenceAttachmentIds: r.varianceEvidenceAttachmentIds.filter(
                                                    (x) => x !== vid
                                                  ),
                                                }
                                              : r
                                          )
                                        )
                                      }
                                    >
                                      Remove
                                    </Button>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-[11px] text-amber-600 dark:text-amber-500 mt-1">
                                Add at least one photo before saving when this line shows as variance.
                              </p>
                            )}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="space-y-2">
              <Label htmlFor="pod-receiver">Receiver name (optional)</Label>
              <Input
                id="pod-receiver"
                value={podReceiverName}
                onChange={(e) => setPodReceiverName(e.target.value)}
                placeholder="Who took delivery, if known"
                autoComplete="name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pod-receiver-phone">Phone (optional)</Label>
              <Input
                id="pod-receiver-phone"
                value={podReceiverPhone}
                onChange={(e) => setPodReceiverPhone(e.target.value)}
                placeholder="Contact number"
                type="tel"
                autoComplete="tel"
              />
            </div>
            <div className="space-y-2">
              <Label>Receiver signature (optional)</Label>
              <p className="text-xs text-muted-foreground">
                Draw a signature if someone is available to sign; otherwise leave blank and save.
              </p>
              <PodSignaturePad ref={podSigRef} />
              <Button type="button" variant="outline" size="sm" onClick={() => podSigRef.current?.clear()}>
                Clear signature
              </Button>
            </div>
          </div>
          <SheetFooter className="mt-8">
            <Button variant="outline" onClick={() => setPodSheetOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={podSaving || podEvidenceUploadBusy}
              onClick={async () => {
                const sigCanvas = podSigRef.current;
                for (let i = 0; i < podLineRows.length; i++) {
                  const row = podLineRows[i];
                  const q = Number(row.qtyReceived.replace(",", "."));
                  if (!Number.isFinite(q) || q < -POD_QTY_TOLERANCE) {
                    toast.error(`Line ${i + 1}: enter a valid received quantity.`);
                    return;
                  }
                  if (q - row.qtyShipped > POD_QTY_TOLERANCE) {
                    toast.error(`Line ${i + 1}: received cannot exceed shipped.`);
                    return;
                  }
                  const needsEv = computePodLineEvidenceNeeded(row);
                  if (needsEv) {
                    if (!row.varianceReason.trim()) {
                      toast.error(
                        `Line ${i + 1}: add a variance reason when quantity or weight differs from shipped.`
                      );
                      return;
                    }
                    if (row.varianceEvidenceAttachmentIds.length < 1) {
                      toast.error(
                        `Line ${i + 1}: upload at least one variance photo before saving.`
                      );
                      return;
                    }
                  }
                }
                setPodSaving(true);
                try {
                  let receiverSignatureAttachmentId: string | undefined;
                  if (sigCanvas && !sigCanvas.isEmpty()) {
                    const blob = await new Promise<Blob>((resolve, reject) => {
                      sigCanvas.getCanvas().toBlob(
                        (b) => (b ? resolve(b) : reject(new Error("Could not capture signature."))),
                        "image/png"
                      );
                    });
                    const file = new File([blob], "receiver-signature.png", { type: "image/png" });
                    const { id: attId } = await uploadDocumentAttachmentApi(
                      "delivery-note",
                      id,
                      file
                    );
                    receiverSignatureAttachmentId = attId;
                  }
                  const nameTrim = podReceiverName.trim();
                  const phoneTrim = podReceiverPhone.trim();
                  await confirmDeliveryPodApi(id, {
                    ...(nameTrim ? { receiverName: nameTrim } : {}),
                    ...(phoneTrim ? { receiverPhone: phoneTrim } : {}),
                    ...(receiverSignatureAttachmentId
                      ? { receiverSignatureAttachmentId }
                      : {}),
                    note: podNote.trim() || undefined,
                    lines: podLineRows.map((r) => {
                      const needsEv = computePodLineEvidenceNeeded(r);
                      const recvWk = r.receivedWeightKg.trim();
                      const parsedW =
                        recvWk !== "" && Number.isFinite(Number(recvWk.replace(",", ".")))
                          ? Number(recvWk.replace(",", "."))
                          : undefined;
                      return {
                        lineId: r.lineId,
                        qtyReceived: Number(r.qtyReceived.replace(",", ".")),
                        ...(r.varianceReason.trim() ? { varianceReason: r.varianceReason.trim() } : {}),
                        ...(parsedW != null ? { receivedWeightKg: parsedW } : {}),
                        ...(needsEv && r.varianceEvidenceAttachmentIds.length
                          ? { varianceEvidenceAttachmentIds: r.varianceEvidenceAttachmentIds }
                          : {}),
                      };
                    }),
                  });
                  toast.success("Proof of delivery saved.");
                  setPodSheetOpen(false);
                  await refreshDocument(true);
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setPodSaving(false);
                }
              }}
            >
              {podSaving ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Icons.Check className="mr-2 h-4 w-4" />}
              Save POD
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      ) : null}

      {/* Apply credit note to invoice dialog */}
      {applyDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-lg shadow-xl p-6 w-full max-w-md mx-4">
            <div className="flex items-center gap-2 mb-3">
              <Icons.Link className="h-5 w-5 text-primary" />
              <h3 className="text-base font-semibold">Apply credit note to invoice</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Select an open invoice for this customer to net off against the credit note.
            </p>
            <div className="mb-4 space-y-3">
              <div>
                <Label className="text-xs mb-1 block">Invoice</Label>
                <select
                  className="w-full border rounded-md px-3 py-2 text-sm bg-background"
                  value={selectedInvoiceId}
                  onChange={(e) => {
                    setSelectedInvoiceId(e.target.value);
                    const inv = openInvoices.find((i) => i.id === e.target.value);
                    if (inv) setApplyAmount(String(Math.min(inv.openAmount, document?.total ?? 0)));
                  }}
                >
                  <option value="">Select invoice...</option>
                  {openInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.number} — {inv.currency} {inv.openAmount.toLocaleString()} outstanding
                    </option>
                  ))}
                  {openInvoices.length === 0 && <option disabled>No open invoices found</option>}
                </select>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Amount to apply</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={applyAmount}
                  onChange={(e) => setApplyAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setApplyDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={applyLoading || !selectedInvoiceId || !applyAmount}
                onClick={async () => {
                  setApplyLoading(true);
                  try {
                    const resp = await fetch("/api/ar/credit-note-applications", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ creditNoteId: id, invoiceId: selectedInvoiceId, amount: parseFloat(applyAmount) }),
                    });
                    if (!resp.ok) {
                      const err = await resp.json().catch(() => ({ error: "Failed" }));
                      throw new Error((err as { error?: string }).error || "Failed to apply");
                    }
                    toast.success("Credit note applied to invoice.");
                    setApplyDialogOpen(false);
                    await refreshDocument(true);
                  } catch (e) {
                    toast.error((e as Error).message);
                  } finally {
                    setApplyLoading(false);
                  }
                }}
              >
                {applyLoading ? "Applying..." : "Apply"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {settleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-lg shadow-xl p-6 w-full max-w-md mx-4 space-y-4">
            <h3 className="text-base font-semibold">
              {settleStep === "payment" ? "How is this invoice paid?" : "Customer payment terms"}
            </h3>
            {settleStep === "payment" ? (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="settle-invoice-date">Invoice date</Label>
                  <Input
                    id="settle-invoice-date"
                    type="date"
                    value={settleDocumentDate || todayNairobiYmd()}
                    onChange={(event) => setSettleDocumentDate(event.target.value)}
                    className="h-9"
                  />
                  <p className="text-xs text-muted-foreground">Prints on the invoice. Defaults to today.</p>
                </div>
                <div className="space-y-2">
                <Label>Payment method</Label>
                <div className="grid grid-cols-2 gap-2">
                  {invoicePaymentChoices(isBakeryTemplate(templateId)).map((method) => (
                    <Button
                      key={method}
                      type="button"
                      size="sm"
                      variant={settleMethod === method ? "default" : "outline"}
                      onClick={() => setSettleMethod(method)}
                    >
                      {invoicePaymentChoiceLabel(method, isBakeryTemplate(templateId))}
                    </Button>
                  ))}
                </div>
                {!isBakeryTemplate(templateId) && settleMethod !== "CASH" && settleMethod !== "MPESA" ? (
                  <Input
                    placeholder={settleMethod === "CHEQUE" ? "Cheque number (optional)" : "Transfer reference (optional)"}
                    value={settleReference}
                    onChange={(event) => setSettleReference(event.target.value)}
                  />
                ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Customer payment terms</Label>
                {paymentTerms.length ? (
                  <select
                    className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
                    value={settleTermsId}
                    onChange={(event) => setSettleTermsId(event.target.value)}
                  >
                    <option value="">Choose terms</option>
                    {paymentTerms.map((term) => (
                      <option key={term.id} value={term.id}>{term.name}</option>
                    ))}
                  </select>
                ) : (
                  <Input
                    type="number"
                    min={0}
                    placeholder="Net days"
                    value={settleNetDays}
                    onChange={(event) => setSettleNetDays(event.target.value)}
                  />
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSettleOpen(false)}>Cancel</Button>
              <Button
                disabled={settleSaving}
                onClick={async () => {
                  if (settleStep === "terms" && !document?.partyId) return;
                  setSettleSaving(true);
                  try {
                    if (settleStep === "payment" && !document?.retailPaymentMethod) {
                      await settleInvoiceApi(id, {
                        method: settleMethod,
                        reference: isBakeryTemplate(templateId) || settleMethod === "CASH" || settleMethod === "MPESA" ? undefined : settleReference.trim() || undefined,
                      });
                      customerPaymentMethodRef.current = settleMethod;
                      setDocument((prev) => prev ? { ...prev, retailPaymentMethod: settleMethod, orderChannel: "MANUAL" } : prev);
                      if (partyNeedsTerms) {
                        setSettleStep("terms");
                        return;
                      }
                    }
                    if (settleStep === "terms" && partyNeedsTerms && document?.partyId) {
                      let termsId = settleTermsId;
                      if (!paymentTerms.length) {
                        const days = Math.max(0, Number(settleNetDays) || 0);
                        const created = await createPaymentTermApi({
                          code: `NET${days}`,
                          name: days === 0 ? "Immediate" : `Net ${days}`,
                          method: days === 0 ? "IMMEDIATE" : "NET_DAYS",
                          days,
                        });
                        termsId = created.id;
                      }
                      if (!termsId) throw new Error("Choose payment terms");
                      await updatePartyApi(document.partyId, { paymentTermsId: termsId });
                      setPartyNeedsTerms(false);
                    }
                    setSettleOpen(false);
                    if (!(await ensureFiscalPostingReady())) return;
                    setActionLoading(true);
                    try {
                      await runPost(settleDocumentDate || todayNairobiYmd());
                    } catch (error) {
                      const blocked = preflightFromPostingError(error instanceof Error ? error.message : "");
                      if (blocked) {
                        setFiscalPostingPreflight(blocked);
                        setFiscalPostingPreflightOpen(true);
                      } else {
                        reportActionError(error);
                      }
                    } finally {
                      setActionLoading(false);
                    }
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not save");
                  } finally {
                    setSettleSaving(false);
                  }
                }}
              >
                {settleSaving ? "Saving…" : settleStep === "payment" && partyNeedsTerms ? "Continue" : signAndPost ? "Sign and post" : accountingOnly && isIncotexSignableDocType(type) ? "Post invoice" : "Post"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <Dialog.Root open={emailDialogOpen} onOpenChange={(open) => { if (!emailSending) setEmailDialogOpen(open); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border bg-background p-6 shadow-xl">
          <div className="space-y-1">
            <Dialog.Title className="text-lg font-semibold">Send {label.toLowerCase()}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">The document PDF will be attached.</Dialog.Description>
          </div>
          {document?.emailedAt && (
            <p className="break-words text-xs text-muted-foreground">
              Last sent {new Date(document.emailedAt).toLocaleString()}
              {document.emailedTo ? ` to ${document.emailedTo}` : ""}
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="document-email-to">To</Label>
            {emailTemplatesOn ? (
              <EmailRecipientsInput
                id="document-email-to"
                placeholder="Type an email and press Enter; add as many as you need"
                value={emailTo}
                disabled={emailDefaultsLoading || emailSending}
                onChange={setEmailTo}
              />
            ) : (
            <Input
              id="document-email-to"
              placeholder={billingEmailType ? "Email addresses, separated by commas" : "Leave blank to use the customer email on file"}
              value={emailTo}
              disabled={emailDefaultsLoading || emailSending}
              onChange={(event) => setEmailTo(event.target.value)}
            />
            )}
            {billingEmailType && (
              <p className="text-xs text-muted-foreground" role="status">
                {emailDefaultsLoading ? "Loading billing recipients…"
                  : emailDefaultsError ? "Billing defaults could not be loaded. Enter the recipients for this send."
                  : "Changes here apply only to this email."}
              </p>
            )}
          </div>
          {emailTemplatesOn ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="document-email-cc">CC</Label>
                <EmailRecipientsInput
                  id="document-email-cc"
                  placeholder="Optional: copy colleagues or the buyer's accounts team"
                  value={emailCc}
                  disabled={emailDefaultsLoading || emailSending}
                  onChange={setEmailCc}
                />
              </div>
              {emailDrafts.length ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="document-email-template">Template</Label>
                    <select
                      id="document-email-template"
                      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                      value={emailTemplateId}
                      disabled={emailSending}
                      onChange={(event) => {
                        const next = emailDrafts.find((d) => d.id === event.target.value);
                        setEmailTemplateId(event.target.value);
                        if (next) {
                          setEmailSubject(next.subject);
                          setEmailMessage(next.message);
                        }
                      }}
                    >
                      {emailDrafts.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}{d.isDefault ? " (default)" : ""}</option>
                      ))}
                    </select>
                    <p className="text-xs text-muted-foreground">
                      Edit templates in <Link href="/settings/email-templates" className="underline underline-offset-2">Settings → Email templates</Link>.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="document-email-subject">Subject</Label>
                    <Input id="document-email-subject" value={emailSubject} maxLength={200} disabled={emailSending} onChange={(e) => setEmailSubject(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="document-email-message">Message</Label>
                    <Textarea id="document-email-message" rows={7} value={emailMessage} maxLength={5000} disabled={emailSending} onChange={(e) => setEmailMessage(e.target.value)} />
                  </div>
                </>
              ) : null}
            </>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={emailSending} onClick={() => setEmailDialogOpen(false)}>Cancel</Button>
            <Button
              disabled={emailSending || emailDefaultsLoading || Boolean(billingEmailType && !emailTo.trim())}
              onClick={async () => {
                if (emailTemplatesOn && (hasInvalidEmail(emailTo) || hasInvalidEmail(emailCc))) {
                  toast.error("Fix the email addresses marked in red, then send.");
                  return;
                }
                setEmailSending(true);
                try {
                  const result = await sendDocumentEmailApi(billingEmailType ?? "delivery-note", id, {
                    overrideTo: emailTo.trim() || undefined,
                    ...(emailTemplatesOn
                      ? { cc: emailCc, templateId: emailTemplateId || undefined, subject: emailSubject, message: emailMessage }
                      : {}),
                  });
                  toast.success(`Sent to ${result.to}${result.cc ? `, cc ${result.cc}` : ""}`);
                  setEmailDialogOpen(false);
                  await refreshDocument(true);
                } catch (error) {
                  toast.error((error as Error).message);
                } finally {
                  setEmailSending(false);
                }
              }}
            >
              <Icons.Send className="mr-2 h-4 w-4" />
              {emailSending ? "Sending…" : "Send"}
            </Button>
          </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <FiscalPostingPreflightDialog
        open={fiscalPostingPreflightOpen}
        onOpenChange={setFiscalPostingPreflightOpen}
        preflight={fiscalPostingPreflight}
        returnTo={fiscalReturnTo}
        signAndPost={signAndPost}
        retrying={fiscalPostingPreflightChecking || actionLoading}
        onRetry={retryPostAfterFiscalSetup}
      />
      <ConfirmDialog
        open={reverseReceiptOpen}
        onOpenChange={setReverseReceiptOpen}
        title={`Reverse ${document?.number ?? "this receipt"}?`}
        description="This takes the received stock back out, reverses the accounting entry and reopens the purchase order. It cannot be undone. To correct a mistake, receive the goods again afterwards."
        confirmLabel="Reverse receipt"
        cancelLabel="Keep receipt"
        variant="destructive"
        onConfirm={() => void reverseThisDocument()}
      />
      <ConfirmDialog
        open={cancelRouteNoteOpen}
        onOpenChange={setCancelRouteNoteOpen}
        title={`Cancel ${document?.number ?? "this delivery note"}?`}
        description={`It is on pick list ${joyLoadNote?.number ?? ""}. If its stock already left, the stock goes back to the route and shows under Account for on that pick list. This cannot be undone.`}
        confirmLabel="Cancel delivery note"
        cancelLabel="Keep delivery note"
        variant="destructive"
        onConfirm={() => void cancelThisDocument()}
      />
      <OdaflowApprovalConfirmDialog
        open={odaflowApprovalOpen}
        onOpenChange={setOdaflowApprovalOpen}
        sourcePdfUrl={odaflowSource?.sourcePdfUrl}
        orderNumber={document?.number}
        confirmLabel={
          odaflowApprovalAction === "approve"
            ? "Approve"
            : odaflowApprovalAction === "submit"
              ? "Submit"
              : "Request approval"
        }
        intent={odaflowApprovalAction === "approve" ? "approve" : "submit"}
        loading={actionLoading}
        routeWarehouse={
          needsRouteWarehouse
            ? {
                options: routeWarehouseOptions,
                value: routeWarehouseChoice,
                onChange: setRouteWarehouseChoice,
                loading: routeWarehousesLoading,
              }
            : undefined
        }
        onConfirm={runOdaflowApprovalConfirm}
      />
    </DocumentPageShell>
    </>
  );
}

// ─── Dynamic Next Steps Panel ────────────────────────────────────────────────

function routeLoadHref(noteId: string): string {
  return `/warehouse/route-pick-lists/${encodeURIComponent(noteId)}`;
}

function deliveryStillAtYard(status: string | undefined): boolean {
  const st = String(status ?? "").trim().toUpperCase();
  return !["CANCELLED", "IN_TRANSIT", "DELIVERED", "POSTED", "CONVERTED"].includes(st);
}

function trackLabel(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function SalesFlowStatusStrip({
  flow,
}: {
  flow: NonNullable<import("@/lib/types/documents").DocumentDetailRecord["salesFlow"]>;
}) {
  const rows: Array<[string, string]> = [
    ["Order", trackLabel(flow.tracks.orderStatus)],
    ["Invoice", trackLabel(flow.tracks.invoiceStatus)],
    ["KRA", flow.kraLabel.replace(/^KRA:\s*/, "")],
    ["Dispatch", trackLabel(flow.tracks.dispatchStatus)],
    ["Delivery", flow.tracks.deliveryStatus === "DISPUTED" ? "Received with discrepancy" : trackLabel(flow.tracks.deliveryStatus)],
    ["POD", flow.podSource === "CUSTOMER_QR" ? "QR submitted" : flow.podSource === "INTERNAL_UPLOAD" ? "Internal upload" : trackLabel(flow.tracks.podStatus)],
  ];
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Document status</p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {flow.kraError ? <p className="text-xs text-destructive">{flow.kraError}</p> : null}
      {flow.podSource ? (
        <p className="text-xs text-muted-foreground">
          POD source: {flow.podSource === "CUSTOMER_QR" ? "Customer QR submission" : "Internal upload"}
        </p>
      ) : null}
    </div>
  );
}

function DynamicNextStepsPanel({
  accountingOnly = false,
  type,
  document,
  convertTargets,
  linkedDeliveryNote,
  joyLoadNote = null,
  canCreateDeliveryNote,
  packagingMissingLines,
  packagingBlocksConversion,
  fulfilmentInProgress,
  remainingLineSummaries,
  warehouseTaskLink,
  actionLoading,
  startPickPackLoading = false,
  fmcgOrg = false,
  stampRequired = true,
  canRecordSignedPod = false,
  onPrintDn,
  onUploadSignedDn,
  onAction,
  onConvert,
  onSendEmail,
  onStartPickPack,
  onGenerateInvoiceAndDeliveryNote,
}: {
  accountingOnly?: boolean;
  type: string;
  document: DocumentDetailRecord | null;
  convertTargets: DocTypeKey[];
  linkedDeliveryNote: LinkedDocSummary | null;
  joyLoadNote?: { id: string; number: string; status: string } | null;
  canCreateDeliveryNote: boolean;
  packagingMissingLines: Array<{
    productId: string;
    unit: string;
    description?: string;
    productName?: string;
    productSku?: string;
  }>;
  packagingBlocksConversion: boolean;
  fulfilmentInProgress: boolean;
  remainingLineSummaries: string[];
  warehouseTaskLink: { label: string; href: string } | null;
  actionLoading: boolean;
  startPickPackLoading?: boolean;
  fmcgOrg?: boolean;
  stampRequired?: boolean;
  canRecordSignedPod?: boolean;
  onPrintDn?: () => void;
  onUploadSignedDn?: () => void;
  onAction: (action: string) => Promise<void>;
  onConvert: (target: DocTypeKey) => void | Promise<void>;
  onSendEmail: () => void;
  onStartPickPack?: () => void;
  onGenerateInvoiceAndDeliveryNote?: () => void;
}) {
  const [notesPreviewOpen, setNotesPreviewOpen] = React.useState(false);

  React.useEffect(() => {
    setNotesPreviewOpen(false);
  }, [document?.id]);

  const status = document?.status ?? "";
  const paymentStatus = document?.paymentStatus;

  type GuidanceStep = { icon: React.ReactNode; text: string; action?: () => void; actionLabel?: string; href?: string; variant?: "default" | "outline" | "destructive" };
  const steps: GuidanceStep[] = [];

  if (type === "sales-order") {
    if (status === "DRAFT") {
      if (document?.lines?.some((line) => Number(line.qty) > 0)) {
        steps.push({ icon: <Icons.CheckCircle2 className="h-4 w-4" />, text: "Review this order and submit for approval", action: () => void onAction("submit"), actionLabel: "Submit", variant: "default" });
      } else {
        steps.push({ icon: <Icons.ListPlus className="h-4 w-4" />, text: "Add line items to this order before submitting" });
      }
    } else if (status === "PENDING" || status === "PENDING_APPROVAL") {
      steps.push({ icon: <Icons.Clock className="h-4 w-4 text-amber-500" />, text: "Awaiting manager approval" });
      } else if (status === "APPROVED" || status === "PARTIALLY_FULFILLED") {
      if (isRouteDispatchMode(document?.salesFlow?.mode) && joyLoadNote) {
        const documentsDone = joyLoadNote.status === "INVOICED";
        steps.push({
          icon: <Icons.Truck className="h-4 w-4 text-blue-500" />,
          text: documentsDone
            ? `On pick list ${joyLoadNote.number}. Its documents are done.`
            : joyLoadNote.status === "OPEN"
              ? `On pick list ${joyLoadNote.number}. Transfer the stock to the route store, then create this order's invoice or delivery note from the route.`
              : joyLoadNote.status === "CONFIRMED"
                ? `On pick list ${joyLoadNote.number}. Once its stock is transferred, create this order's invoice or delivery note from the route.`
                : `On pick list ${joyLoadNote.number}. Finance assigns the short across the orders.`,
          href: routeLoadHref(joyLoadNote.id),
          actionLabel: `Open ${joyLoadNote.number}`,
          variant: "default",
        });
      } else if (isRouteDispatchMode(document?.salesFlow?.mode)) {
        steps.push({
          icon: <Icons.Truck className="h-4 w-4 text-blue-500" />,
          text: "Approved. Load this route first. The delivery note is made from the pick list after its stock is transferred.",
          href: `/warehouse/route-pick-lists?warehouse=${encodeURIComponent(document?.warehouseId ?? "")}`,
          actionLabel: "Load this route",
          variant: "default",
        });
      } else if (document?.salesFlow?.mode === "pick_pack_first") {
        const pack = document.salesFlow.pickPack;
        const packStatus = String(pack?.status ?? "").toUpperCase();
        if (document.salesFlow.actions.includes("start-pick-pack")) {
          steps.push({
            icon: <Icons.Package className="h-4 w-4 text-blue-500" />,
            text: "Approved. Start pick & pack from this sales order.",
            action: onStartPickPack,
            actionLabel: "Start pick & pack",
            variant: "default",
          });
        } else if (pack && ["PENDING", "PICKED"].includes(packStatus)) {
          steps.push({
            icon: <Icons.Package className="h-4 w-4 text-blue-500" />,
            text: `${pack.number} is ${packStatus === "PICKED" ? "picked" : "waiting to be picked"}.`,
            href: `/warehouse/pick-pack/${pack.id}`,
            actionLabel: "Open pick & pack",
            variant: "default",
          });
        } else if (document.salesFlow.actions.includes("generate-invoice-and-delivery-note")) {
          steps.push({
            icon: <Icons.FileText className="h-4 w-4 text-emerald-600" />,
            text: "Packed. Generate the invoice and delivery note from the packed quantities.",
            action: onGenerateInvoiceAndDeliveryNote,
            actionLabel: "Generate invoice & delivery note",
            variant: "default",
          });
        } else if (document.salesFlow.invoice) {
          steps.push({
            icon: <Icons.FileText className="h-4 w-4" />,
            text: `${document.salesFlow.kraLabel}. Invoice ${document.salesFlow.invoice.number}.`,
            href: `/docs/invoice/${document.salesFlow.invoice.id}`,
            actionLabel: "Open invoice",
            variant: "outline",
          });
        }
      } else {
      const dn = linkedDeliveryNote;
      if (fulfilmentInProgress && dn) {
        if (warehouseTaskLink) {
          steps.push({
            icon: <Icons.Package className="h-4 w-4 text-blue-500" />,
            text: `${dn.number} is ready. Continue with pick & pack, then dispatch.`,
            href: warehouseTaskLink.href,
            actionLabel: "Go to pick and pack",
            variant: "default",
          });
        } else {
          steps.push({
            icon: <Icons.Truck className="h-4 w-4 text-blue-500" />,
            text: `${dn.number} is waiting in the warehouse. Open it to continue fulfilment.`,
            href: `/docs/delivery-note/${dn.id}`,
            actionLabel: `View ${dn.number}`,
            variant: "default",
          });
        }
      } else if (packagingBlocksConversion) {
        for (const missing of packagingMissingLines) {
          steps.push({
            icon: <Icons.AlertTriangle className="h-4 w-4 text-amber-500" />,
            text: `${packagingMissingLineLabel(missing)} — set pieces per ${missing.unit} on the ERP product (Packs tab).`,
            href: productPackagingHref(missing.productId),
            actionLabel: "Set packaging",
            variant: "default",
          });
        }
      } else if (canCreateDeliveryNote && convertTargets.includes("delivery-note")) {
        if (remainingLineSummaries.length > 0) {
          steps.push({
            icon: <Icons.List className="h-4 w-4 text-muted-foreground" />,
            text: `Still to ship: ${remainingLineSummaries.slice(0, 4).join("; ")}${
              remainingLineSummaries.length > 4 ? ` (+${remainingLineSummaries.length - 4} more)` : ""
            }.`,
          });
        }
        steps.push({
          icon: <Icons.Truck className="h-4 w-4 text-blue-500" />,
          text: remainingLineSummaries.length
            ? "Create a delivery note for the remaining quantities."
            : "Ready to fulfill — create a delivery note.",
          action: () => onConvert("delivery-note"),
          actionLabel: "Create delivery note",
          variant: "default",
        });
      } else if (dn) {
        steps.push({
          icon: <Icons.Truck className="h-4 w-4 text-blue-500" />,
          text: `${dn.number} is in progress — continue fulfilment on the delivery note.`,
          href: `/docs/delivery-note/${dn.id}`,
          actionLabel: `View ${dn.number}`,
          variant: "default",
        });
      }
      }
    }
  } else if (type === "delivery-note") {
    const st = status.toUpperCase();
    const hasPod = !!document?.podConfirmation?.confirmedAt;
    const source = document?.sourceDocument;
    const routeInvoiceStandby = isRouteDispatchMode(document?.salesFlow?.mode);
    const linkedInvoice = document?.salesFlow?.invoice;
    if (routeInvoiceStandby && convertTargets.includes("invoice") && !linkedInvoice) {
      steps.push({
        icon: <Icons.FileText className="h-4 w-4 text-emerald-600" />,
        text: "The invoice is on standby. Create it from this delivery note whenever you are ready.",
        action: () => onConvert("invoice"),
        actionLabel: "Create invoice",
        variant: "default",
      });
    }
    if (status === "DRAFT" && routeInvoiceStandby && !hasPod) {
      if (stampRequired) steps.push({
        icon: <Icons.Upload className="h-4 w-4 text-amber-600" />,
        text: "Upload the stamped delivery note to confirm delivery. The invoice can be posted after this stamp.",
        action: canRecordSignedPod ? onUploadSignedDn : undefined,
        actionLabel: canRecordSignedPod ? "Upload stamped DN" : undefined,
        variant: "default",
      });
    } else if (status === "DRAFT" && !routeInvoiceStandby) {
      if (warehouseTaskLink) {
        steps.push({
          icon: <Icons.Package className="h-4 w-4" />,
          text: "Confirm pick & pack, then dispatch.",
        });
      } else if (!document?.warehouseId?.trim()) {
        steps.push({
          icon: <Icons.Warehouse className="h-4 w-4 text-amber-500" />,
          text: "Open Warehouse, delivery details and history to select a fulfilment warehouse.",
        });
      } else {
        steps.push({
          icon: <Icons.Info className="h-4 w-4 text-amber-500" />,
          text: "No pick & pack task is linked. Check fulfilment before dispatching.",
          href: source ? `/docs/${source.typeKey}/${source.id}` : undefined,
          actionLabel: source ? `Open ${source.number}` : undefined,
        });
      }
    } else if (["IN_TRANSIT", "DELIVERED", "POSTED"].includes(st)) {
      if (!hasPod) {
        if (fmcgOrg && !stampRequired) {
          steps.push({
            icon: <Icons.Printer className="h-4 w-4 text-blue-600" />,
            text: "Print or download the delivery note for the drop-off.",
            action: onPrintDn,
            actionLabel: onPrintDn ? "Print DN" : undefined,
            variant: "outline",
          });
          if (convertTargets.includes("invoice") && !routeInvoiceStandby) {
            steps.push({
              icon: <Icons.FileText className="h-4 w-4 text-emerald-500" />,
              text: "Create the invoice from this delivery note. No stamped copy is needed.",
              action: () => onConvert("invoice"),
              actionLabel: "Create Invoice from DN",
              variant: "default",
            });
          }
        } else if (fmcgOrg) {
          steps.push({
            icon: <Icons.Printer className="h-4 w-4 text-blue-600" />,
            text: "Print or download the delivery note (includes stamp / signature boxes), get it signed at drop-off.",
            action: onPrintDn,
            actionLabel: onPrintDn ? "Print DN" : undefined,
            variant: "outline",
          });
          steps.push({
            icon: <Icons.Upload className="h-4 w-4 text-amber-600" />,
            text:
              document?.salesFlow?.mode === "pick_pack_first"
                ? "Upload the signed delivery note brought back by the driver. This records an internal proof of delivery and leaves the original delivery note unchanged."
                : routeInvoiceStandby
                  ? "Upload the signed copy when it comes back. That records proof of delivery. The invoice can already be created."
                  : "Upload the signed delivery note here to confirm POD (as shipped), or record POD from the mobile dispatch app. Invoice unlocks after POD.",
            action: canRecordSignedPod ? onUploadSignedDn : undefined,
            actionLabel: canRecordSignedPod ? "Upload signed DN" : undefined,
            variant: "default",
          });
        } else {
          steps.push({
            icon: <Icons.Smartphone className="h-4 w-4 text-amber-600" />,
            text:
              "Proof of delivery is recorded in the Odaflow mobile app (dispatch/driver or outlet). After POD, create the invoice here from acknowledged quantities.",
          });
        }
      }
      if (hasPod && convertTargets.includes("invoice") && !routeInvoiceStandby) {
        steps.push({
          icon: <Icons.FileText className="h-4 w-4 text-emerald-500" />,
          text: fmcgOrg
            ? "POD recorded — create the invoice from acknowledged (delivered) quantities. Blank Create Invoice is for pickup / ad-hoc only."
            : "Create invoice from quantities acknowledged at delivery.",
          action: () => onConvert("invoice"),
          actionLabel: fmcgOrg ? "Create Invoice from DN" : "Create Invoice",
          variant: "default",
        });
      }
    }
    // Only surface the pick-pack link when the DN still needs fulfilment (DRAFT/APPROVED).
    // Once CONVERTED, IN_TRANSIT, DELIVERED, or POSTED the pick-pack task is no longer actionable here.
    const dnNeedsFulfilment = ["DRAFT", "APPROVED"].includes(st);
    if (warehouseTaskLink && dnNeedsFulfilment) {
      steps.push({ icon: <Icons.Warehouse className="h-4 w-4" />, text: warehouseTaskLink.label, href: warehouseTaskLink.href });
    }
    if (hasPod && routeInvoiceStandby && linkedInvoice) {
      const invoicePosted = String(linkedInvoice.status ?? "").toUpperCase() === "POSTED";
      steps.unshift({
        icon: <Icons.Send className="h-4 w-4" />,
        text: invoicePosted
          ? `Invoice ${linkedInvoice.number} is posted.`
          : `Post invoice ${linkedInvoice.number}. This delivery note is stamped.`,
        href: `/docs/invoice/${linkedInvoice.id}`,
        actionLabel: `Open ${linkedInvoice.number}`,
        variant: "default",
      });
    }
    steps.push({ icon: <Icons.Mail className="h-4 w-4" />, text: "Email this delivery note", action: onSendEmail, actionLabel: "Send email", variant: "outline" });
  } else if (type === "invoice") {
    if (openFiscalAttempt(document)) {
      steps.push({
        icon: <Icons.ShieldAlert className="h-4 w-4 text-amber-600" />,
        text: "A KRA signing attempt is already open. Check what KRA received before sending this invoice again.",
        href: document?.id ? fiscalRecoveryHref(document.id) : "/finance/fiscal-recovery",
        actionLabel: "Open fiscal recovery",
        variant: "default",
      });
    } else if (status === "DRAFT") {
      const undelivered = stampRequired
        ? (document?.linkedDeliveries ?? []).filter((d) => !deliveryNoteSatisfiedForInvoicePost(d.status))
        : [];
      if (undelivered.length > 0) {
        for (const dn of undelivered) {
          const needsStamp = isRouteDispatchMode(document?.salesFlow?.mode) && deliveryStillAtYard(dn.status);
          steps.push({
            icon: <Icons.Truck className="h-4 w-4 text-amber-500" />,
            text: needsStamp
              ? `${dn.number} needs a stamped delivery note before this invoice can be posted.`
              : `${dn.number} — confirm POD / delivery completion before posting`,
            href: `/docs/delivery-note/${dn.id}`,
            actionLabel: needsStamp ? `Stamp ${dn.number}` : `Go to ${dn.number}`,
            variant: "default",
          });
        }
      } else {
        steps.push({ icon: <Icons.Send className="h-4 w-4" />, text: accountingOnly ? "Post invoice — no KRA submission" : "Sign and post to finalize", action: () => void onAction("post"), actionLabel: accountingOnly ? "Post invoice" : "Sign and post", variant: "default" });
      }
    } else if (status === "PENDING_APPROVAL") {
      steps.push({ icon: <Icons.Clock className="h-4 w-4 text-amber-500" />, text: "Awaiting credit approval — held due to credit policy breach" });
      steps.push({ icon: <Icons.CheckSquare className="h-4 w-4 text-blue-500" />, text: "Approve in Approvals Inbox", href: "/approvals/inbox", actionLabel: "Go to Inbox", variant: "default" });
    } else if (status === "APPROVED") {
      steps.push({ icon: <Icons.Send className="h-4 w-4 text-emerald-500" />, text: accountingOnly ? "Credit override approved — post invoice" : "Credit override approved — sign and post to finalize", action: () => void onAction("post"), actionLabel: accountingOnly ? "Post invoice" : "Sign and post", variant: "default" });
    } else if (status === "POSTED") {
      if (paymentStatus === "PAID") {
        steps.push({ icon: <Icons.CheckCircle2 className="h-4 w-4 text-emerald-500" />, text: "Invoice fully settled ✓" });
      } else if (paymentStatus === "PARTIALLY_PAID") {
        steps.push({ icon: <Icons.DollarSign className="h-4 w-4 text-amber-500" />, text: "Partially paid — record remaining payment", href: "/treasury/collections" });
        steps.push({ icon: <Icons.Mail className="h-4 w-4" />, text: "Send reminder to customer", action: onSendEmail, actionLabel: "Send Invoice", variant: "outline" });
      } else if (document?.isOverdue) {
        steps.push({ icon: <Icons.AlertTriangle className="h-4 w-4 text-red-500" />, text: "OVERDUE — follow up immediately", href: "/ar/aging" });
        steps.push({ icon: <Icons.Mail className="h-4 w-4" />, text: "Email invoice to customer", action: onSendEmail, actionLabel: "Send Email", variant: "default" });
      } else {
        steps.push({ icon: <Icons.DollarSign className="h-4 w-4" />, text: "Outstanding — record payment", href: "/treasury/collections" });
        steps.push({ icon: <Icons.Mail className="h-4 w-4" />, text: "Email invoice to customer", action: onSendEmail, actionLabel: "Send Email", variant: "outline" });
      }
    }
  } else if (type === "credit-note" || type === "purchase-credit-note") {
    if (status === "DRAFT") {
      steps.push({ icon: <Icons.ListPlus className="h-4 w-4" />, text: "Review credited quantities and amounts, choose the stock effect, then use the authorized posting action. A draft has no accounting or inventory effect." });
    } else if (status === "PENDING" || status === "PENDING_APPROVAL") {
      steps.push({ icon: <Icons.Clock className="h-4 w-4" />, text: "Awaiting approval before posting this credit note." });
    } else if (status === "POSTED" && type === "credit-note") {
      steps.push({ icon: <Icons.Link className="h-4 w-4" />, text: "Apply to an open invoice directly from this page" });
    }
  } else if (type === "purchase-request") {
    if (status === "DRAFT") {
      steps.push({ icon: <Icons.Send className="h-4 w-4" />, text: "Add lines and submit for approval", action: () => void onAction("submit"), actionLabel: "Submit for approval", variant: "default" });
    } else if (status === "PENDING_APPROVAL") {
      steps.push({ icon: <Icons.Inbox className="h-4 w-4" />, text: "Awaiting approval — check your inbox", href: "/approvals/inbox", actionLabel: "Go to inbox" });
    } else if (status === "APPROVED") {
      steps.push({ icon: <Icons.ShoppingCart className="h-4 w-4 text-blue-500" />, text: "Approved — order the manually reviewed remaining quantities", href: `/purchasing/requests/${document?.id}/review`, actionLabel: "Review items / create PO", variant: "default" });
    }
  } else if (type === "purchase-order") {
    steps.push({ icon: <Icons.Mail className="h-4 w-4" />, text: "Review the supplier email delivery panel below. It sends only the approved PO using your company sender." });
    if (status === "DRAFT") {
      steps.push({ icon: <Icons.Send className="h-4 w-4" />, text: "Submit this PO for approval before creating a GRN", action: () => void onAction("submit"), actionLabel: "Submit for approval", variant: "default" });
    } else if (status === "PENDING_APPROVAL") {
      steps.push({ icon: <Icons.Inbox className="h-4 w-4" />, text: "Awaiting approval — check your inbox", href: "/approvals/inbox", actionLabel: "Go to inbox" });
    } else if (status === "APPROVED") {
      // Expense-only POs touch no stock: the server offers a bill instead of a GRN.
      if (convertTargets.includes("grn")) {
        steps.push({ icon: <Icons.Package className="h-4 w-4 text-blue-500" />, text: "Receive goods — create GRN", action: () => onConvert("grn"), actionLabel: "Create GRN", variant: "default" });
      } else if (convertTargets.includes("bill")) {
        steps.push({ icon: <Icons.FileText className="h-4 w-4 text-blue-500" />, text: "Expense order — create the supplier bill", action: () => onConvert("bill"), actionLabel: "Create Bill", variant: "default" });
      }
    }
  } else if (type === "grn") {
    if (status === "POSTED" || status === "APPROVED") {
      steps.push({ icon: <Icons.FileText className="h-4 w-4" />, text: "Create supplier bill", action: () => onConvert("bill"), actionLabel: "Create Bill", variant: "default" });
    }
  } else if (type === "bill") {
    if (status === "DRAFT") {
      steps.push({
        icon: <Icons.Send className="h-4 w-4" />,
        text: "Submit this bill for finance approval before posting",
        action: () => void onAction("submit"),
        actionLabel: "Request approval",
        variant: "default",
      });
    } else if (status === "PENDING_APPROVAL") {
      steps.push({
        icon: <Icons.Clock className="h-4 w-4 text-amber-500" />,
        text: "Awaiting finance approval — a user with finance approval rights must approve this bill",
      });
      steps.push({
        icon: <Icons.Inbox className="h-4 w-4" />,
        text: "You can also approve from the approvals inbox",
        href: "/approvals/inbox",
        actionLabel: "Go to inbox",
        variant: "outline",
      });
    } else if (status === "APPROVED") {
      const srcDoc = document?.sourceDocument;
      const grnBlocked = srcDoc?.typeKey === "grn" && !["POSTED", "RECEIVED", "CONVERTED"].includes(srcDoc.status ?? "");
      if (grnBlocked) {
        steps.push({
          icon: <Icons.AlertTriangle className="h-4 w-4 text-amber-500" />,
          text: `GRN ${srcDoc!.number} must be posted before this bill can be posted`,
          href: `/inventory/receipts/${srcDoc!.id}`,
          actionLabel: `Go to ${srcDoc!.number}`,
          variant: "default",
        });
      } else {
        steps.push({
          icon: <Icons.Send className="h-4 w-4" />,
          text: "Post bill to record the liability in the GL and AP subledger",
          action: () => void onAction("post"),
          actionLabel: "Post",
          variant: "default",
        });
      }
    } else if (status === "POSTED") {
      steps.push({
        icon: <Icons.DollarSign className="h-4 w-4" />,
        text: "Outstanding — record payment to supplier",
        href: "/ap/payments",
      });
    }
  }

  // Typed blocks above cover sales-order + delivery-note; avoid repeating the same convert CTAs here.
  const skipGenericConvertAppend = type === "sales-order" || type === "delivery-note";
  if (!skipGenericConvertAppend) {
    const seenConvertTargets = new Set<string>();
    for (const target of convertTargets) {
      if (seenConvertTargets.has(target)) continue;
      seenConvertTargets.add(target);
      const label = target.replace(/-/g, " ");
      if (!steps.some((s) => s.actionLabel?.toLowerCase().includes(label))) {
        steps.push({
          icon: <Icons.GitBranchPlus className="h-4 w-4" />,
          text: `Convert to ${label}`,
          action: () => onConvert(target),
          actionLabel: `Convert to ${label}`,
          variant: "outline",
        });
      }
    }
  }

  return (
    <DocumentRightPanel>
      <div className="space-y-4">
        {document?.salesFlow ? <SalesFlowStatusStrip flow={document.salesFlow} /> : null}
        <div>
          <p className="font-medium text-sm mb-1 flex items-center gap-1">
            <Icons.Compass className="h-3.5 w-3.5" />
            What to do next
          </p>
          {steps.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {status === "CANCELLED" ? "This document has been cancelled." :
               status === "REVERSED" ? "This document has been reversed." :
               "No further actions required."}
            </p>
          ) : (
            <ul className="space-y-2">
              {steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="mt-0.5 text-muted-foreground shrink-0">{step.icon}</span>
                  <div className="flex-1">
                    <p className="text-muted-foreground">{step.text}</p>
                    {step.action && step.actionLabel && (
                      <Button
                        size="sm"
                        variant={step.variant ?? "outline"}
                        className="mt-1 h-7 text-xs"
                        disabled={actionLoading}
                        onClick={step.action}
                      >
                        {step.actionLabel === "Start pick & pack" && startPickPackLoading ? (
                          <>
                            <Icons.Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            Starting…
                          </>
                        ) : actionLoading && step.actionLabel === "Generate invoice & delivery note" ? (
                          <>
                            <Icons.Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            Generating…
                          </>
                        ) : (
                          step.actionLabel
                        )}
                      </Button>
                    )}
                    {step.href && step.actionLabel && !step.action && (
                      step.variant === "default" ? (
                        <Button
                          size="sm"
                          variant="default"
                          className="mt-1 h-7 text-xs"
                          asChild
                        >
                          <Link href={step.href}>{step.actionLabel}</Link>
                        </Button>
                      ) : step.variant === "outline" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-1 h-7 text-xs"
                          asChild
                        >
                          <Link href={step.href}>{step.actionLabel}</Link>
                        </Button>
                      ) : (
                        <Link href={step.href} className="text-primary text-xs underline-offset-4 hover:underline">
                          {step.actionLabel}
                        </Link>
                      )
                    )}
                    {step.href && !step.actionLabel && (
                      <Link href={step.href} className="text-primary text-xs underline-offset-4 hover:underline">
                        Go →
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {document?.notes ? (
          <div className="border-t border-border/60 pt-3">
            <button
              type="button"
              className="text-xs font-medium text-muted-foreground flex items-center gap-1 w-full text-left hover:text-foreground"
              onClick={() => setNotesPreviewOpen((v) => !v)}
            >
              <Icons.ChevronRight className={`h-3.5 w-3.5 shrink-0 transition-transform ${notesPreviewOpen ? "rotate-90" : ""}`} />
              Notes preview
            </button>
            {notesPreviewOpen ? (
              <p className="text-muted-foreground text-sm bg-muted/50 rounded p-2 mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap">
                {document.notes}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </DocumentRightPanel>
  );
}

