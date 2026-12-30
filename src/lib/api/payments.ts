import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { apiRequest, downloadFile, requireLiveApi } from "@/lib/api/client";
import { sortPartyLookupOptions, toPartyLookupOption, type PartyLookupOption } from "@/lib/api/parties";
import { orderReceiptCustomers } from "@/lib/ar/receipt-customers";
import { formatMoney } from "@/lib/money";
import type { APBillRow, APPaymentRow } from "@/lib/types/ap";
import type { ArOpenItem, OpenInvoiceRow, PaymentRow, SettlementPreview } from "@/lib/types/ar";

export type OpenBillRow = {
  id: string;
  number: string;
  date: string;
  dueDate?: string;
  partyId?: string;
  supplierName?: string;
  total: number;
  allocated: number;
  outstanding: number;
  status: string;
  currency?: string;
  exchangeRate?: number;
  landedAllocated?: number;
  landedBreakdown?: Array<{ label: string; amount: number }>;
  economicTotal?: number;
  grnId?: string;
  grnNumber?: string;
  poRef?: string;
};

type BackendPayment = {
  currency?: string;
  id: string;
  number: string;
  date: string;
  createdAt?: string;
  partyId: string;
  partyName?: string;
  amount: number;
  status: string;
  paymentMethod?: "BANK_TRANSFER" | "CHEQUE" | "CASH" | "MPESA";
  mpesaTransactionNo?: string;
  reference?: string;
  chequeNumber?: string;
  chequeDate?: string;
  payeeName?: string;
  counterAccountId?: string;
  counterAccountName?: string;
  releasedBy?: string;
  releasedOn?: string;
  bankAccountId?: string;
  bankAccountName?: string;
  openAmount?: number;
  appliedAmount?: number;
  allocations?: Array<{
    documentType: string;
    documentId: string;
    documentNumber?: string;
    amount: number;
  }>;
};

type BackendOpenInvoice = {
  id: string;
  number: string;
  date: string;
  customerId?: string;
  customerName?: string;
  total: number;
  allocated: number;
  outstanding: number;
  dueDate?: string;
  status: string;
  currency?: string;
  exchangeRate?: number;
};

type BackendOpenBill = {
  id: string;
  number: string;
  date: string;
  dueDate?: string;
  partyId?: string;
  supplierName?: string;
  total: number;
  allocated: number;
  outstanding: number;
  status: string;
  currency?: string;
  exchangeRate?: number;
  landedAllocated?: number;
  landedBreakdown?: Array<{ label: string; amount: number }>;
  economicTotal?: number;
  grnId?: string;
  grnNumber?: string;
  poRef?: string;
};

type BackendApBill = {
  id: string;
  number: string;
  date: string;
  dueDate?: string;
  partyId?: string;
  supplierName?: string;
  total: number;
  currency?: string;
  exchangeRate?: number;
  status: string;
  allocated?: number;
  outstanding?: number;
  poRef?: string;
  supplierInvoiceNumber?: string;
  supplierCuInvoiceNumber?: string;
  grnNumber?: string;
  isLandedCostBill?: boolean;
  costType?: string;
  costReference?: string;
  sourceGrnId?: string;
  sourceGrnNumber?: string;
  allocationId?: string;
  costAttachments?: Array<{ id: string; fileName: string; contentType?: string }>;
  economicTotal?: number;
  landedAllocated?: number;
  landedBreakdown?: Array<{ label: string; amount: number }>;
};

type BackendPartyOption = {
  id: string;
  partyId?: string;
  name: string;
  code?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  customerType?: import("@/lib/types/masters").CustomerType;
  supplierType?: import("@/lib/types/masters").SupplierType;
  status?: string;
  creditLimit?: number;
  creditLimitAmount?: number;
  outstandingBalance?: number;
  nextDueDate?: string | null;
  currency?: string;
};

export type ArCustomerSummary = {
  id: string;
  partyId: string;
  name: string;
  customerType?: import("@/lib/types/masters").CustomerType;
  email?: string;
  phone?: string;
  code?: string;
  taxId?: string;
  sageDcLink?: number;
  arApGroup?: import("@/lib/types/masters").ArApGroup;
  onHold?: boolean;
  notes?: string;
  creditLimit?: number;
  creditLimitAmount?: number;
  creditControlMode?: "AMOUNT" | "DAYS" | "HYBRID";
  customerCategoryId?: string;
  maxOutstandingInvoiceAgeDays?: number;
  perInvoiceDaysToPayCap?: number;
  creditWarningThresholdPct?: number;
  paymentTermsId?: string;
  status?: string;
  outstandingBalance?: number;
  openInvoiceCount?: number;
};

export type ApSupplierSummary = {
  id: string;
  partyId: string;
  name: string;
  supplierType?: import("@/lib/types/masters").SupplierType;
  coolcatchSupplierKind?: import("@/lib/types/masters").CoolcatchSupplierKind;
  contactPersonFirstName?: string;
  contactPersonLastName?: string;
  email?: string;
  phone?: string;
  code?: string;
  taxId?: string;
  onHold?: boolean;
  notes?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
  pinCertificateUrl?: string;
  companyRegistrationUrl?: string;
  paymentTermsId?: string;
  paymentTermsName?: string;
  status?: string;
  currency?: string;
  defaultCurrency?: string;
  supplierBankName?: string;
  supplierBankAccountName?: string;
  supplierBankAccountNumber?: string;
  supplierBankBranchName?: string;
};

export type FetchApSuppliersPageOpts = {
  limit?: number;
  cursor?: string;
  search?: string;
  status?: "ACTIVE" | "INACTIVE" | "all";
};

export type FetchApSuppliersPageResult = {
  items: ApSupplierSummary[];
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
};

function apSuppliersQueryParams(filters?: FetchApSuppliersPageOpts): URLSearchParams {
  const params = new URLSearchParams();
  const lim = filters?.limit != null ? Math.min(Math.max(filters.limit, 1), 100) : 25;
  params.set("limit", String(lim));
  if (filters?.cursor != null && filters.cursor !== "") {
    params.set("cursor", filters.cursor);
  }
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.status && filters.status !== "all") {
    params.set("status", filters.status);
  }
  return params;
}

export async function fetchApSuppliersPageApi(
  filters?: FetchApSuppliersPageOpts,
): Promise<FetchApSuppliersPageResult> {
  requireLiveApi("AP suppliers");
  const lim = filters?.limit != null ? Math.min(Math.max(filters.limit, 1), 100) : 25;
  const params = apSuppliersQueryParams(filters);
  const data = await apiRequest<{
    items: ApSupplierSummary[];
    limit?: number;
    offset?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  }>("/api/ap/suppliers", { params });
  const limit = typeof data.limit === "number" ? data.limit : lim;
  const parsedOffset =
    typeof data.offset === "number"
      ? data.offset
      : filters?.cursor != null && filters.cursor !== ""
        ? Number(filters.cursor) || 0
        : 0;
  const items = data.items ?? [];
  const hasMore =
    typeof data.hasMore === "boolean"
      ? data.hasMore
      : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (
    data.nextCursor !== undefined &&
    data.nextCursor !== null &&
    String(data.nextCursor) !== ""
  ) {
    nextCursor = String(data.nextCursor);
  } else if (hasMore) {
    nextCursor = String(parsedOffset + items.length);
  } else {
    nextCursor = null;
  }
  return { items, limit, offset: parsedOffset, hasMore, nextCursor };
}

function mapArPaymentRow(item: BackendPayment): PaymentRow {
  return {
    currency: item.currency,
    id: item.id,
    number: item.number,
    date: typeof item.date === "string" ? item.date.slice(0, 10) : item.date,
    createdAt: item.createdAt ? String(item.createdAt) : undefined,
    customerId: item.partyId,
    customerName: item.partyName ?? item.partyId,
    amount: item.amount,
    status: item.status,
    paymentMethod: item.paymentMethod,
    mpesaTransactionNo: item.mpesaTransactionNo,
    reference: item.reference,
    chequeNumber: item.chequeNumber,
    chequeDate: item.chequeDate ? String(item.chequeDate).slice(0, 10) : undefined,
    bankAccountId: item.bankAccountId,
    bankAccountName: item.bankAccountName,
    openAmount: item.openAmount,
    appliedAmount: item.appliedAmount,
    allocations: (item.allocations ?? []).map((allocation) => ({
      documentType: allocation.documentType,
      documentId: allocation.documentId,
      documentNumber: allocation.documentNumber,
      amount: allocation.amount,
    })),
  };
}

export type FetchArPaymentsPageOpts = {
  limit?: number;
  cursor?: string;
  search?: string;
  partyId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type FetchArPaymentsPageResult = {
  items: PaymentRow[];
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
};

export async function fetchArPaymentsPageApi(
  filters?: FetchArPaymentsPageOpts
): Promise<FetchArPaymentsPageResult> {
  requireLiveApi("AR payments");
  const lim = filters?.limit != null ? Math.min(Math.max(filters.limit, 1), 100) : 10;
  const params = new URLSearchParams();
  params.set("limit", String(lim));
  if (filters?.cursor != null && filters.cursor !== "") {
    params.set("cursor", filters.cursor);
  }
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.partyId?.trim()) params.set("partyId", filters.partyId.trim());
  if (filters?.dateFrom?.trim()) params.set("dateFrom", filters.dateFrom.trim());
  if (filters?.dateTo?.trim()) params.set("dateTo", filters.dateTo.trim());
  const data = await apiRequest<{
    items: BackendPayment[];
    limit?: number;
    offset?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  }>("/api/ar/payments", { params });
  const limit = typeof data.limit === "number" ? data.limit : lim;
  const parsedOffset =
    typeof data.offset === "number"
      ? data.offset
      : filters?.cursor != null && filters.cursor !== ""
        ? Number(filters.cursor) || 0
        : 0;
  const items = (data.items ?? []).map(mapArPaymentRow);
  const hasMore =
    typeof data.hasMore === "boolean" ? data.hasMore : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (data.nextCursor !== undefined && data.nextCursor !== null && String(data.nextCursor) !== "") {
    nextCursor = String(data.nextCursor);
  } else if (hasMore) {
    nextCursor = String(parsedOffset + items.length);
  } else {
    nextCursor = null;
  }
  return { items, limit, offset: parsedOffset, hasMore, nextCursor };
}

export type PaymentCounts = { total: number; countsByMethod: Record<string, number> };

/** How many customer receipts there are, in all and by method, without loading them. */
export async function fetchArPaymentCountsApi(): Promise<PaymentCounts> {
  requireLiveApi("AR payments");
  const payload = await apiRequest<Partial<PaymentCounts>>("/api/ar/payments", { params: new URLSearchParams({ countsOnly: "1" }) });
  return { total: payload.total ?? 0, countsByMethod: payload.countsByMethod ?? {} };
}

/** How many supplier payments there are, in all and by method, without loading them. */
export async function fetchApPaymentCountsApi(): Promise<PaymentCounts> {
  requireLiveApi("AP payments");
  const payload = await apiRequest<Partial<PaymentCounts>>("/api/ap/payments", { params: new URLSearchParams({ countsOnly: "1" }) });
  return { total: payload.total ?? 0, countsByMethod: payload.countsByMethod ?? {} };
}

/** The newest receipts (500, or 2,000 for one customer); page with fetchArPaymentsPageApi for more. */
export async function fetchArPaymentsApi(partyId?: string): Promise<PaymentRow[]> {
  requireLiveApi("AR payments");
  const params = new URLSearchParams();
  if (partyId?.trim()) params.set("partyId", partyId.trim());
  const payload = await apiRequest<{ items: BackendPayment[] }>("/api/ar/payments", { params });
  return payload.items
    .filter((item) => !partyId?.trim() || item.partyId === partyId.trim())
    .map(mapArPaymentRow);
}

export async function fetchArCustomersApi(search?: string): Promise<Array<{ id: string; name: string }>> {
  requireLiveApi("AR customers");
  const params = new URLSearchParams();
  if (search?.trim()) params.set("search", search.trim());
  const payload = await apiRequest<{ items: BackendPartyOption[] }>("/api/ar/customers", { params });
  return payload.items.map((item) => ({ id: item.id ?? item.partyId ?? "", name: item.name }));
}

/** Receive payment: unpaid customers first, soonest due day, then the larger balance. */
const RECEIPT_CUSTOMER_LIMIT = 50;

export async function searchReceiptCustomerOptionsApi(search?: string): Promise<PartyLookupOption[]> {
  requireLiveApi("AR customer lookup");
  const params = new URLSearchParams();
  const trimmed = search?.trim() ?? "";
  if (trimmed) params.set("search", trimmed);
  else params.set("owing", "1");
  params.set("limit", String(RECEIPT_CUSTOMER_LIMIT));
  const payload = await apiRequest<{ items: BackendPartyOption[] }>("/api/ar/customers", { params });
  const rows = payload.items.map((item) => {
    const balance = item.outstandingBalance ?? 0;
    return {
      ...toPartyLookupOption({
        ...item,
        creditLimitAmount: item.creditLimitAmount,
        creditLimit: item.creditLimit,
        outstandingBalance: balance,
      }),
      outstandingBalance: balance,
      nextDueDate: item.nextDueDate ?? null,
      aside: balance > 0.009 ? formatMoney(balance, item.currency || "KES") : undefined,
    };
  });
  return orderReceiptCustomers(rows, search ?? "");
}

const AR_CUSTOMER_PAGE_SIZE = 50;

/**
 * Customer picker. Dropdowns pass `page` and get 50 at a time, more as the list is scrolled; a full list
 * with balances took seconds for an organisation with thousands of customers. Without `page`: every match.
 */
export function searchArCustomerOptionsApi(search?: string): Promise<PartyLookupOption[]>;
export function searchArCustomerOptionsApi(
  search: string | undefined,
  page: { cursor: string | null } | undefined
): Promise<PartyLookupOption[] | { options: PartyLookupOption[]; nextCursor: string | null }>;
export async function searchArCustomerOptionsApi(
  search?: string,
  page?: { cursor: string | null }
): Promise<PartyLookupOption[] | { options: PartyLookupOption[]; nextCursor: string | null }> {
  requireLiveApi("AR customer lookup");
  const params = new URLSearchParams();
  if (search?.trim()) params.set("search", search.trim());
  const offset = Number(page?.cursor ?? 0) || 0;
  if (page) {
    params.set("limit", String(AR_CUSTOMER_PAGE_SIZE));
    if (offset) params.set("offset", String(offset));
  }
  const payload = await apiRequest<{ items: BackendPartyOption[] }>("/api/ar/customers", { params });
  const options = sortPartyLookupOptions(
    payload.items.map((item) =>
      toPartyLookupOption({
        ...item,
        creditLimitAmount: item.creditLimitAmount,
        creditLimit: item.creditLimit,
        outstandingBalance: item.outstandingBalance,
      })
    ),
    search ?? ""
  );
  if (!page) return options;
  return { options, nextCursor: payload.items.length === AR_CUSTOMER_PAGE_SIZE ? String(offset + AR_CUSTOMER_PAGE_SIZE) : null };
}

export async function fetchArCustomerSummariesApi(
  search?: string,
  paymentClass?: "CASH" | "CREDIT"
): Promise<ArCustomerSummary[]> {
  requireLiveApi("AR customer summaries");
  const params = new URLSearchParams();
  if (search?.trim()) params.set("search", search.trim());
  if (paymentClass) params.set("paymentClass", paymentClass);
  const payload = await apiRequest<{ items: ArCustomerSummary[] }>("/api/ar/customers", { params });
  return payload.items ?? [];
}

function mapOpenInvoice(item: BackendOpenInvoice): OpenInvoiceRow {
  return {
    id: item.id,
    number: item.number,
    date: item.date,
    customerId: item.customerId ?? "",
    customerName: item.customerName ?? item.customerId ?? "",
    total: item.total,
    allocated: item.allocated,
    outstanding: item.outstanding,
    dueDate: item.dueDate ?? item.date,
    status: item.status,
    currency: item.currency,
    exchangeRate: item.exchangeRate,
  };
}

export async function fetchArOpenPageApi(customerId?: string, page?: { offset?: number; limit?: number }): Promise<{
  items: OpenInvoiceRow[];
  outstandingTotal: number;
  openCount: number;
  hasMore: boolean;
  outstandingByCurrency?: Array<{ currency: string; total: number; count: number }>;
}> {
  requireLiveApi("Open invoices");
  const params = new URLSearchParams();
  if (customerId) params.set("partyId", customerId);
  if (page?.offset != null) params.set("offset", String(page.offset));
  if (page?.limit != null) params.set("limit", String(page.limit));
  const payload = await apiRequest<{
    items: BackendOpenInvoice[];
    outstandingTotal?: number;
    openCount?: number;
    hasMore?: boolean;
    outstandingByCurrency?: Array<{ currency: string; total: number; count: number }>;
  }>("/api/ar/open-invoices", { params });
  const items = (payload.items ?? []).map(mapOpenInvoice);
  return {
    items,
    hasMore: payload.hasMore ?? false,
    outstandingByCurrency: payload.outstandingByCurrency,
    outstandingTotal: payload.outstandingTotal ?? items.reduce((sum, item) => sum + item.outstanding, 0),
    openCount: payload.openCount ?? items.length,
  };
}

export async function fetchOpenInvoicesApi(customerId?: string): Promise<OpenInvoiceRow[]> {
  const page = await fetchArOpenPageApi(customerId);
  return page.items;
}

function mapArOpenItem(item: BackendOpenInvoice & { sourceType?: "invoice" | "credit-note" }, sourceType: "invoice" | "credit-note"): ArOpenItem {
  return {
    id: item.id,
    number: item.number,
    date: typeof item.date === "string" ? item.date.slice(0, 10) : String(item.date ?? ""),
    dueDate: item.dueDate ? String(item.dueDate).slice(0, 10) : undefined,
    customerId: item.customerId ?? "",
    customerName: item.customerName ?? item.customerId ?? "",
    total: item.total,
    allocated: item.allocated,
    outstanding: item.outstanding,
    status: item.status,
    currency: item.currency,
    sourceType,
  };
}

export async function fetchArOpenItemsApi(customerId: string): Promise<{ invoices: ArOpenItem[]; creditNotes: ArOpenItem[] }> {
  requireLiveApi("AR open items");
  const params = new URLSearchParams();
  params.set("partyId", customerId);
  const payload = await apiRequest<{
    invoices: Array<BackendOpenInvoice & { sourceType?: "invoice" | "credit-note" }>;
    creditNotes: Array<BackendOpenInvoice & { sourceType?: "invoice" | "credit-note" }>;
  }>("/api/ar/open-items", { params });
  return {
    invoices: (payload.invoices ?? []).map((item) => mapArOpenItem(item, "invoice")),
    creditNotes: (payload.creditNotes ?? []).map((item) => mapArOpenItem(item, "credit-note")),
  };
}

export async function previewArSettlementApi(body: {
  partyId: string;
  amount: number;
  reference?: string;
  references?: string[];
}): Promise<SettlementPreview> {
  requireLiveApi("AR settlement preview");
  return apiRequest<SettlementPreview>("/api/ar/settlement-preview", {
    method: "POST",
    body,
  });
}

export async function createArPaymentApi(body: {
  clientRequestId?: string;
  customerId: string;
  amount: number;
  date?: string;
  bankAccountId?: string;
  /** Receipt batch keyed on the grid; the batch allocation board loads lines by it. */
  batchNumber?: string;
  paymentMethod?: "BANK_TRANSFER" | "CHEQUE" | "CASH" | "MPESA";
  /** deposit = bank in (default); payment = bank out to cancel a mistaken deposit. */
  entrySide?: "deposit" | "payment";
  mpesaTransactionNo?: string;
  reference?: string;
  memo?: string;
  chequeNumber?: string;
  chequeDate?: string;
  allocations?: { documentId: string; amount: number }[];
  creditNoteApplications?: { creditNoteId: string; invoiceId: string; amount: number }[];
}): Promise<{ id: string; number: string }> {
  requireLiveApi("AR payment creation");
  return apiRequest<{ id: string; number: string }>("/api/ar/payments", {
    method: "POST",
    body: {
      clientRequestId: body.clientRequestId,
      partyId: body.customerId,
      amount: body.amount,
      date: body.date ?? todayNairobiYmd(),
      bankAccountId: body.bankAccountId,
      batchNumber: body.batchNumber?.trim() || undefined,
      paymentMethod: body.paymentMethod,
      entrySide: body.entrySide ?? "deposit",
      mpesaTransactionNo: body.mpesaTransactionNo,
      reference: body.reference,
      memo: body.memo,
      chequeNumber: body.chequeNumber,
      chequeDate: body.chequeDate,
      allocations: body.allocations,
      creditNoteApplications: body.creditNoteApplications,
    },
  });
}

/** One line's outcome from a batch post: the payment it made, or why it was not posted. */
export type PaymentBatchResult = { ok: true; id: string; number: string } | { ok: false; error: string };

/** Lines sent per request: small enough to finish well inside the proxy timeout. */
export const PAYMENT_BATCH_CHUNK = 25;

function paymentLineBody(body: Parameters<typeof createArPaymentApi>[0] & { payeeName?: string }, entrySide: "deposit" | "payment") {
  return {
    clientRequestId: body.clientRequestId,
    partyId: body.customerId,
    payeeName: body.payeeName,
    amount: body.amount,
    date: body.date ?? todayNairobiYmd(),
    bankAccountId: body.bankAccountId,
    batchNumber: body.batchNumber?.trim() || undefined,
    paymentMethod: body.paymentMethod,
    entrySide: body.entrySide ?? entrySide,
    mpesaTransactionNo: body.mpesaTransactionNo,
    reference: body.reference,
    memo: body.memo,
    chequeNumber: body.chequeNumber,
    chequeDate: body.chequeDate,
    allocations: body.allocations,
    creditNoteApplications: body.creditNoteApplications,
  };
}

/**
 * Posts many receipts (AR) or payouts (AP) in one request. The server posts them one after another,
 * each in its own transaction; results come back in the same order as the lines.
 */
export async function postPaymentBatchApi(
  payout: boolean,
  lines: Array<Parameters<typeof createArPaymentApi>[0] & { payeeName?: string }>,
): Promise<PaymentBatchResult[]> {
  requireLiveApi(payout ? "AP batch payment" : "AR payment creation");
  const response = await apiRequest<{ results: PaymentBatchResult[] }>(payout ? "/api/ap/payments/batch" : "/api/ar/payments/batch", {
    method: "POST",
    body: { lines: lines.map((line) => paymentLineBody(line, payout ? "payment" : "deposit")) },
  });
  if (!Array.isArray(response.results) || response.results.length !== lines.length) {
    throw new Error("The server did not confirm every line. Post again to retry; lines already posted are not posted twice.");
  }
  return response.results;
}

export async function allocateArPaymentApi(paymentId: string, allocations: { documentId: string; amount: number }[]): Promise<void> {
  requireLiveApi("AR allocation");
  await apiRequest(`/api/ar/payments/${encodeURIComponent(paymentId)}/allocate`, {
    method: "POST",
    body: { allocations },
  });
}

export function downloadArReceiptPdfApi(
  paymentId: string,
  fileName: string,
  onNotAvailable: (message: string) => void,
): Promise<boolean> {
  requireLiveApi("Payment receipt");
  return downloadFile(`/api/ar/payments/${encodeURIComponent(paymentId)}/pdf`, fileName, onNotAvailable);
}

/** Server CSV for AR receipts: org header, DD/MM/YYYY dates. Empty dates → current Nairobi month. */
export function exportArPaymentsCsvApi(
  fileName: string,
  onNotAvailable: (message: string) => void,
  filters?: { search?: string; partyId?: string; dateFrom?: string; dateTo?: string },
): Promise<boolean> {
  requireLiveApi("AR payments export");
  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.partyId?.trim()) params.set("partyId", filters.partyId.trim());
  if (filters?.dateFrom?.trim()) params.set("dateFrom", filters.dateFrom.trim());
  if (filters?.dateTo?.trim()) params.set("dateTo", filters.dateTo.trim());
  const qs = params.toString();
  return downloadFile(`/api/ar/payments/export${qs ? `?${qs}` : ""}`, fileName, onNotAvailable);
}

/** Receipt for a payment we made (general or supplier). Same Top Food look for every organisation. */
export function downloadApPaymentReceiptPdfApi(
  paymentId: string,
  fileName: string,
  onNotAvailable: (message: string) => void,
): Promise<boolean> {
  requireLiveApi("Payment receipt");
  return downloadFile(`/api/ap/payments/${encodeURIComponent(paymentId)}/pdf`, fileName, onNotAvailable);
}

export async function submitArPaymentApi(paymentId: string): Promise<{ id: string; status: string }> {
  requireLiveApi("AR payment submit");
  return apiRequest<{ id: string; status: string }>(`/api/ar/payments/${encodeURIComponent(paymentId)}/submit`, {
    method: "POST",
  });
}

function mapApPaymentRow(item: BackendPayment): APPaymentRow {
  return {
    id: item.id,
    number: item.number,
    date: typeof item.date === "string" ? item.date.slice(0, 10) : item.date,
    party: item.payeeName || item.partyName || item.partyId,
    partyId: item.partyId,
    payeeName: item.payeeName,
    chequeNumber: item.chequeNumber,
    chequeDate: item.chequeDate ? String(item.chequeDate).slice(0, 10) : undefined,
    counterAccountName: item.counterAccountName,
    releasedBy: item.releasedBy,
    releasedOn: item.releasedOn ? String(item.releasedOn).slice(0, 10) : undefined,
    amount: item.amount,
    currency: item.currency,
    status: item.status,
    paymentMethod: item.paymentMethod,
    mpesaTransactionNo: item.mpesaTransactionNo,
    openAmount: item.openAmount,
    appliedAmount: item.appliedAmount,
    allocations: item.allocations?.map((allocation) => ({
      documentType: allocation.documentType,
      documentId: allocation.documentId,
      documentNumber: allocation.documentNumber,
      amount: allocation.amount,
    })),
  };
}

export type FetchApPaymentsPageOpts = {
  limit?: number;
  cursor?: string;
  search?: string;
  partyId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type FetchApPaymentsPageResult = {
  items: APPaymentRow[];
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
};

export async function fetchApPaymentsPageApi(
  filters?: FetchApPaymentsPageOpts
): Promise<FetchApPaymentsPageResult> {
  requireLiveApi("AP payments");
  const lim = filters?.limit != null ? Math.min(Math.max(filters.limit, 1), 100) : 25;
  const params = new URLSearchParams();
  params.set("limit", String(lim));
  if (filters?.cursor != null && filters.cursor !== "") {
    params.set("cursor", filters.cursor);
  }
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.partyId?.trim()) params.set("partyId", filters.partyId.trim());
  if (filters?.dateFrom?.trim()) params.set("dateFrom", filters.dateFrom.trim());
  if (filters?.dateTo?.trim()) params.set("dateTo", filters.dateTo.trim());
  const data = await apiRequest<{
    items: BackendPayment[];
    limit?: number;
    offset?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  }>("/api/ap/payments", { params });
  const limit = typeof data.limit === "number" ? data.limit : lim;
  const parsedOffset =
    typeof data.offset === "number"
      ? data.offset
      : filters?.cursor != null && filters.cursor !== ""
        ? Number(filters.cursor) || 0
        : 0;
  const items = (data.items ?? []).map(mapApPaymentRow);
  const hasMore =
    typeof data.hasMore === "boolean" ? data.hasMore : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (data.nextCursor !== undefined && data.nextCursor !== null && String(data.nextCursor) !== "") {
    nextCursor = String(data.nextCursor);
  } else if (hasMore) {
    nextCursor = String(parsedOffset + items.length);
  } else {
    nextCursor = null;
  }
  return { items, limit, offset: parsedOffset, hasMore, nextCursor };
}

/** The newest supplier payments (500, or 2,000 for one supplier); page with fetchApPaymentsPageApi for more. */
export async function fetchApPaymentsApi(partyId?: string): Promise<APPaymentRow[]> {
  requireLiveApi("AP payments");
  const params = new URLSearchParams();
  if (partyId?.trim()) params.set("partyId", partyId.trim());
  const payload = await apiRequest<{ items: BackendPayment[] }>("/api/ap/payments", { params });
  return payload.items
    .filter((item) => !partyId?.trim() || item.partyId === partyId.trim())
    .map(mapApPaymentRow);
}

export type FetchApBillsPageOpts = {
  limit?: number;
  cursor?: string;
  search?: string;
  status?: string;
  partyId?: string;
  /** Bill date range, whole days (YYYY-MM-DD). */
  dateFrom?: string;
  dateTo?: string;
};

export type FetchApBillsPageResult = {
  items: APBillRow[];
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
};

function mapApBillItem(item: BackendApBill): APBillRow {
  return {
    id: item.id,
    number: item.number,
    date: item.date?.slice(0, 10) ?? "",
    party: item.supplierName ?? item.partyId ?? "",
    total: item.total ?? 0,
    currency: item.currency,
    exchangeRate: item.exchangeRate,
    status: item.status ?? "DRAFT",
    dueDate: item.dueDate?.slice(0, 10),
    allocated: item.allocated,
    outstanding: item.outstanding,
    poRef: item.poRef,
    supplierInvoiceNumber: item.supplierInvoiceNumber,
    supplierCuInvoiceNumber: item.supplierCuInvoiceNumber,
    grnNumber: item.grnNumber,
    isLandedCostBill: item.isLandedCostBill,
    costType: item.costType,
    costReference: item.costReference,
    sourceGrnId: item.sourceGrnId,
    sourceGrnNumber: item.sourceGrnNumber,
    allocationId: item.allocationId,
    costAttachments: item.costAttachments,
    economicTotal: item.economicTotal ?? item.total ?? 0,
  };
}

export async function fetchApBillsPageApi(
  filters?: FetchApBillsPageOpts,
): Promise<FetchApBillsPageResult> {
  requireLiveApi("AP bills");
  const lim = filters?.limit != null ? Math.min(Math.max(filters.limit, 1), 100) : 25;
  const params = new URLSearchParams();
  params.set("limit", String(lim));
  if (filters?.cursor != null && filters.cursor !== "") {
    params.set("cursor", filters.cursor);
  }
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.status?.trim()) params.set("status", filters.status.trim());
  if (filters?.partyId?.trim()) params.set("partyId", filters.partyId.trim());
  if (filters?.dateFrom?.trim()) params.set("dateFrom", filters.dateFrom.trim());
  if (filters?.dateTo?.trim()) params.set("dateTo", filters.dateTo.trim());
  const data = await apiRequest<{
    items: BackendApBill[];
    limit?: number;
    offset?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  }>("/api/ap/bills", { params });
  const limit = typeof data.limit === "number" ? data.limit : lim;
  const parsedOffset =
    typeof data.offset === "number"
      ? data.offset
      : filters?.cursor != null && filters.cursor !== ""
        ? Number(filters.cursor) || 0
        : 0;
  const items = (data.items ?? []).map(mapApBillItem);
  const hasMore =
    typeof data.hasMore === "boolean"
      ? data.hasMore
      : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (
    data.nextCursor !== undefined &&
    data.nextCursor !== null &&
    String(data.nextCursor) !== ""
  ) {
    nextCursor = String(data.nextCursor);
  } else if (hasMore) {
    nextCursor = String(parsedOffset + items.length);
  } else {
    nextCursor = null;
  }
  return { items, limit, offset: parsedOffset, hasMore, nextCursor };
}

export async function fetchApBillsApi(search?: string): Promise<APBillRow[]> {
  requireLiveApi("AP bills");
  const all: APBillRow[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const result = await fetchApBillsPageApi({ search, limit: 100, cursor });
    all.push(...result.items);
    if (!result.hasMore || !result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return all;
}

export async function fetchApSuppliersApi(search?: string): Promise<Array<{ id: string; name: string }>> {
  requireLiveApi("AP suppliers");
  const params = apSuppliersQueryParams({ search, limit: 100, status: "all" });
  const payload = await apiRequest<{ items: BackendPartyOption[] }>("/api/ap/suppliers", { params });
  return payload.items.map((item) => ({ id: item.id ?? item.partyId ?? "", name: item.name }));
}

export async function searchApSupplierOptionsApi(search?: string): Promise<PartyLookupOption[]> {
  requireLiveApi("AP supplier lookup");
  const params = apSuppliersQueryParams({ search, limit: 100, status: "all" });
  const payload = await apiRequest<{ items: BackendPartyOption[] }>("/api/ap/suppliers", { params });
  return sortPartyLookupOptions(payload.items.map((item) => toPartyLookupOption(item)), search ?? "");
}

export async function fetchApSupplierSummariesApi(search?: string): Promise<ApSupplierSummary[]> {
  requireLiveApi("AP supplier summaries");
  const all: ApSupplierSummary[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const result = await fetchApSuppliersPageApi({
      search,
      limit: 100,
      cursor,
      status: "all",
    });
    all.push(...result.items);
    if (!result.hasMore || !result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return all;
}

export async function fetchApOpenPageApi(supplierId?: string, page?: { offset?: number; limit?: number }): Promise<{
  items: OpenBillRow[];
  outstandingTotal: number;
  openCount: number;
  hasMore: boolean;
  outstandingByCurrency?: Array<{ currency: string; total: number; count: number }>;
}> {
  requireLiveApi("Open bills");
  const params = new URLSearchParams();
  if (supplierId) params.set("partyId", supplierId);
  if (page?.offset != null) params.set("offset", String(page.offset));
  if (page?.limit != null) params.set("limit", String(page.limit));
  const payload = await apiRequest<{
    items: BackendOpenBill[];
    outstandingTotal?: number;
    openCount?: number;
    hasMore?: boolean;
    outstandingByCurrency?: Array<{ currency: string; total: number; count: number }>;
  }>("/api/ap/open-bills", { params });
  const items = (payload.items ?? []).map(mapOpenBill);
  return {
    items,
    hasMore: payload.hasMore ?? false,
    outstandingByCurrency: payload.outstandingByCurrency,
    outstandingTotal: payload.outstandingTotal ?? items.reduce((sum, item) => sum + item.outstanding, 0),
    openCount: payload.openCount ?? items.length,
  };
}

function mapOpenBill(item: BackendOpenBill): OpenBillRow {
  return {
    id: item.id,
    number: item.number,
    date: item.date,
    dueDate: item.dueDate,
    partyId: item.partyId,
    supplierName: item.supplierName,
    total: item.total,
    allocated: item.allocated,
    outstanding: item.outstanding,
    status: item.status,
    currency: item.currency,
    exchangeRate: item.exchangeRate,
    landedAllocated: item.landedAllocated ?? 0,
    landedBreakdown: item.landedBreakdown ?? [],
    economicTotal: item.economicTotal ?? item.total,
    grnId: item.grnId,
    grnNumber: item.grnNumber,
    poRef: item.poRef,
  };
}

export async function fetchOpenBillsApi(supplierId?: string): Promise<OpenBillRow[]> {
  const page = await fetchApOpenPageApi(supplierId);
  return page.items;
}

type ApOpenItem = {
  id: string;
  number: string;
  outstanding: number;
  date?: string;
  dueDate?: string;
  total?: number;
  allocated?: number;
  currency?: string;
};

export async function fetchApOpenItemsApi(partyId: string): Promise<{
  bills: ApOpenItem[];
  creditNotes: ApOpenItem[];
}> {
  requireLiveApi("AP open items");
  const payload = await apiRequest<{
    bills: ApOpenItem[];
    creditNotes: ApOpenItem[];
  }>("/api/ap/open-items", { params: { partyId } });
  return { bills: payload.bills ?? [], creditNotes: payload.creditNotes ?? [] };
}

export async function previewApSettlementApi(body: {
  partyId: string;
  amount: number;
  reference?: string;
  references?: string[];
}): Promise<import("@/lib/types/ar").SettlementPreview> {
  requireLiveApi("AP settlement preview");
  return apiRequest("/api/ap/settlement-preview", { method: "POST", body });
}

export async function createApChequeApi(body: {
  clientRequestId?: string;
  payeeName: string;
  partyId?: string;
  amount: number;
  date: string;
  bankAccountId: string;
  chequeNumber: string;
  chequeDate: string;
  releasedBy?: string;
  releasedOn?: string;
  counterAccountId?: string;
  allocations?: { documentId: string; amount: number }[];
  creditNoteApplications?: { creditNoteId: string; invoiceId: string; amount: number }[];
  cancelled?: boolean;
}): Promise<{ id: string; number: string }> {
  requireLiveApi("AP cheque");
  return apiRequest("/api/ap/payments", {
    method: "POST",
    body: {
      ...body,
      paymentMethod: "CHEQUE",
    },
  });
}

export async function createApPaymentApi(body: {
  supplierId: string;
  amount: number;
  date?: string;
  bankAccountId?: string;
  paymentMethod?: "BANK_TRANSFER" | "CHEQUE" | "CASH" | "MPESA";
  mpesaTransactionNo?: string;
}): Promise<{ id: string; number: string }> {
  requireLiveApi("AP payment creation");
  return apiRequest<{ id: string; number: string }>("/api/ap/payments", {
    method: "POST",
    body: {
      partyId: body.supplierId,
      amount: body.amount,
      date: body.date ?? todayNairobiYmd(),
      bankAccountId: body.bankAccountId,
      paymentMethod: body.paymentMethod,
      mpesaTransactionNo: body.mpesaTransactionNo,
    },
  });
}

export async function allocateApPaymentApi(paymentId: string, allocations: { documentId: string; amount: number }[]): Promise<void> {
  requireLiveApi("AP allocation");
  await apiRequest(`/api/ap/payments/${encodeURIComponent(paymentId)}/allocate`, {
    method: "POST",
    body: { allocations },
  });
}

/** Use the receipt grid for supplier bills, preserving the same editable allocations. */
export async function fetchApReceiptItemsApi(partyId: string): Promise<Awaited<ReturnType<typeof fetchArOpenItemsApi>>> {
  const items = await fetchApOpenItemsApi(partyId);
  const day = (value?: string) => (value ? String(value).slice(0, 10) : undefined);
  const map = (row: ApOpenItem, sourceType: "invoice" | "credit-note") => ({
    id: row.id,
    number: row.number,
    outstanding: row.outstanding,
    date: day(row.date) ?? "",
    dueDate: day(row.dueDate),
    currency: row.currency,
    customerId: partyId,
    customerName: "",
    total: row.total ?? row.outstanding,
    allocated: row.allocated ?? 0,
    status: "OPEN",
    sourceType,
  });
  return { invoices: items.bills.map(row => map(row, "invoice")), creditNotes: items.creditNotes.map(row => map(row, "credit-note")) };
}

/** One posted line of a receipt (AR) or payout (AP) batch, with what is still unallocated. */
export type BatchPaymentLine = {
  id: string;
  number: string;
  type: string;
  date: string;
  partyId: string;
  partyName: string;
  amount: number;
  openAmount: number;
  currency?: string;
  paymentMethod?: string;
  chequeNumber?: string;
  reference?: string;
  mpesaTransactionNo?: string;
  allocations: Array<{ documentId: string; documentNumber?: string; amount: number }>;
};

/** Every line posted under one batch number (AR receipts or AP payouts), oldest first. */
export async function fetchBatchPaymentsApi(side: "AR" | "AP", batchNumber: string): Promise<BatchPaymentLine[]> {
  requireLiveApi("Batch payments");
  const lines: BatchPaymentLine[] = [];
  const pageSize = 100;
  for (let offset = 0; offset < 2000; offset += pageSize) {
    const payload = await apiRequest<{ items: Array<BackendPayment & { type?: string }> }>(
      side === "AR" ? "/api/ar/payments" : "/api/ap/payments",
      { params: { batchNumber, limit: String(pageSize), offset: String(offset) } }
    );
    const items = payload.items ?? [];
    for (const item of items) {
      lines.push({
        id: item.id,
        number: item.number,
        type: item.type ?? (side === "AR" ? "AR_RECEIPT" : "AP_PAYMENT"),
        date: typeof item.date === "string" ? item.date.slice(0, 10) : String(item.date ?? ""),
        partyId: item.partyId,
        partyName: item.partyName || item.payeeName || item.partyId,
        amount: item.amount,
        openAmount: item.openAmount ?? item.amount,
        currency: item.currency,
        paymentMethod: item.paymentMethod,
        chequeNumber: item.chequeNumber,
        reference: item.reference,
        mpesaTransactionNo: item.mpesaTransactionNo,
        allocations: (item.allocations ?? []).map((allocation) => ({
          documentId: allocation.documentId,
          documentNumber: allocation.documentNumber,
          amount: allocation.amount,
        })),
      });
    }
    if (items.length < pageSize) break;
  }
  return lines.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
}

export type GeneralPaymentMethod = "BANK_TRANSFER" | "CHEQUE" | "CASH" | "MPESA";

export type GeneralPaymentRow = {
  id: string;
  number: string;
  date: string;
  payeeName: string;
  memo: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod?: GeneralPaymentMethod;
  reference?: string;
  chequeNumber?: string;
  mpesaTransactionNo?: string;
  bankAccountId?: string;
  bankAccountName?: string;
  ledgerAccountId?: string;
  ledgerAccountCode?: string;
  ledgerAccountName?: string;
  releasedBy?: string;
  /** Delivery route the money was spent on, when one was chosen. */
  routeWarehouseId?: string;
  routeName?: string;
};

/** Payments that are not for supplier bills: contractors, services, fuel, petty bills, taxes. */
export async function fetchGeneralPaymentsApi(params?: {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}): Promise<GeneralPaymentRow[]> {
  requireLiveApi("General payments");
  const query = new URLSearchParams();
  if (params?.search?.trim()) query.set("search", params.search.trim());
  if (params?.dateFrom) query.set("dateFrom", params.dateFrom);
  if (params?.dateTo) query.set("dateTo", params.dateTo);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  const qs = query.toString();
  const payload = await apiRequest<{ items: GeneralPaymentRow[] }>(`/api/ap/general-payments${qs ? `?${qs}` : ""}`);
  return payload.items ?? [];
}

export async function createGeneralPaymentApi(body: {
  clientRequestId: string;
  date: string;
  payeeName: string;
  amount: number;
  bankAccountId: string;
  ledgerAccountId: string;
  paymentMethod: GeneralPaymentMethod;
  memo?: string;
  reference?: string;
  chequeNumber?: string;
  chequeDate?: string;
  mpesaTransactionNo?: string;
  routeWarehouseId?: string;
}): Promise<{ id: string; number: string }> {
  requireLiveApi("General payment");
  return apiRequest("/api/ap/general-payments", { method: "POST", body });
}

/** The account each expense description was posted to before in this organisation's books. Blank when unknown. */
export async function suggestExpenseAccountsApi(descriptions: string[]): Promise<Array<{ description: string; ledgerAccountId: string }>> {
  requireLiveApi("Account suggestions");
  const payload = await apiRequest<{ items: Array<{ description: string; ledgerAccountId: string }> }>("/api/ap/general-payments/account-suggestions", {
    method: "POST",
    body: { descriptions },
  });
  return payload.items ?? [];
}

/** One row of a party's ledger on the allocation board (Sage-style Allocations screen). */
export type AllocationLedgerItem = {
  id: string;
  sourceType: string;
  sourceId: string;
  code: string;
  balanceType: "DEBIT" | "CREDIT";
  date: string;
  dueDate?: string;
  reference: string;
  reference2: string;
  description: string;
  originalAmount: number;
  openAmount: number;
  status: "OPEN" | "PARTIALLY_APPLIED" | "CLOSED" | "REVERSED";
  sage: boolean;
  batchNumber?: string;
  allocatable: boolean;
};

/** A saved allocation: part of a receipt/credit (payer) applied to an invoice/bill (document). */
export type AllocationLedgerLink = {
  id: string;
  payerItemId: string;
  documentItemId: string;
  amount: number;
  date: string;
  sourceType: string;
  reversible: boolean;
};

export type AllocationLedger = {
  side: "AR" | "AP";
  party: { id: string; name: string; code?: string };
  items: AllocationLedgerItem[];
  links: AllocationLedgerLink[];
  truncated: boolean;
};

/** A party's whole ledger, open and settled, with the allocations that link its items. */
export async function fetchAllocationLedgerApi(side: "AR" | "AP", partyId: string): Promise<AllocationLedger> {
  requireLiveApi("Allocation ledger");
  return apiRequest<AllocationLedger>(side === "AR" ? "/api/ar/allocation-ledger" : "/api/ap/allocation-ledger", {
    params: { partyId },
  });
}

/** Save the board in one transaction: undo `unallocate` first, then make `allocate`. */
export async function commitAllocationsApi(
  side: "AR" | "AP",
  body: {
    partyId: string;
    unallocate: string[];
    allocate: Array<{ payerItemId: string; documentItemId: string; amount: number }>;
  }
): Promise<{ unallocated: number; allocated: number }> {
  requireLiveApi("Save allocations");
  return apiRequest(side === "AR" ? "/api/ar/allocations" : "/api/ap/allocations", { method: "POST", body });
}
