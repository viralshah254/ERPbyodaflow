import { apiRequest, uploadFormData } from "./client";

export type VatWithholdingAgent = {
  id: string;
  name: string;
  code?: string;
  taxId?: string;
  status?: string;
  vatWithholding?: {
    agent?: boolean;
    source?: "KRA_CERTIFICATE" | "MANUAL";
    matchMethod?: "PIN" | "LEGAL_NAME";
    withholderName?: string;
    pin?: string;
  };
};

export type VatWithholdingCertificate = {
  _id: string;
  certificateNo: string;
  withholderPin: string;
  withholderName: string;
  invoiceNo: string;
  certificateDate: string;
  amount: number;
  matchStatus: string;
  partyId?: string;
  documentId?: string;
  note?: string;
};

export type VatWithholdingReport = {
  rule: {
    enabled: boolean;
    rate: number;
    basis: "TAXABLE_VALUE" | "VAT_AMOUNT";
    effectiveFrom: string;
    toleranceKes: number;
  };
  agents: VatWithholdingAgent[];
  certificates: VatWithholdingCertificate[];
  counts: { agents: number; certificates: number; notFound: number; matched: number };
};

export type VatWithholdingImportResult = {
  parsedRows: number;
  declaredRecordCount: number | null;
  declaredTotalAmount: number | null;
  parsedAmount: number;
  rowShortfall: number | null;
  appointed: Array<{ partyId: string; partyName: string; pin: string; method: string; withholderName: string }>;
  notAppointed: Array<{ pin: string; withholderName: string; reason: string; detail: string }>;
  certificates: VatWithholdingCertificate[];
};

export function fetchVatWithholdingApi(): Promise<VatWithholdingReport> {
  return apiRequest<VatWithholdingReport>("/api/tax/vat-withholding");
}

export function importVatWithholdingApi(file: File): Promise<VatWithholdingImportResult> {
  const body = new FormData();
  body.append("file", file);
  return uploadFormData<VatWithholdingImportResult>("/api/tax/vat-withholding/import", body);
}

/** One KRA certificate as read from the sheet. */
export type WithholdingRow = {
  certificateNo: string;
  withholderPin: string;
  withholderName: string;
  invoiceNo: string;
  /** YYYY-MM-DD */
  certificateDate: string;
  amount: number;
};
export type WithholdingInvoice = { id: string; number: string; date: string; total: number; open: number; expected: number };
export type WithholdingMatch = {
  certificateNo: string;
  partyId?: string;
  invoice?: WithholdingInvoice;
  /** CU_ORDER: the amount fits and the invoice is where its KRA CU number says it should be. */
  matchedBy?: "NUMBER" | "CU_ORDER" | "AMOUNT";
  /** The invoice belongs to a customer with a similar name but another KRA PIN. */
  otherPin?: boolean;
  posted: boolean;
};
export type WithholdingMatchResult = {
  matches: WithholdingMatch[];
  samePin: Record<string, string[]>;
  customers: Array<{ id: string; name: string; code?: string }>;
  earlierCredits: Array<{ month: string; customers: number; amount: number }>;
  postingDate: string;
  /** How CU numbers line up with invoice numbers on this sheet. Sent back when a few lines are looked up again. */
  cuAnchors?: unknown[];
};
export type WithholdingCredit = {
  id: string;
  number: string;
  date: string;
  postedAt: string;
  customerId: string;
  customerName: string;
  customerCode?: string;
  certificates: number;
  amount: number;
  onAccount: number;
  status: "POSTED" | "REVERSED";
  fileName?: string;
};

/** Finds the customer and invoice for each certificate. Saves nothing. */
export function matchWithholdingApi(rows: Array<WithholdingRow & { partyId?: string }>, takenInvoiceIds: string[] = [], cuAnchors: unknown[] = []): Promise<WithholdingMatchResult> {
  return apiRequest<WithholdingMatchResult>("/api/tax/vat-withholding/match", { method: "POST", body: { rows, takenInvoiceIds, cuAnchors } });
}

export async function fetchWithholdingAccountApi(): Promise<{ id?: string; code: string; name: string }> {
  return (await apiRequest<{ account: { id?: string; code: string; name: string } }>("/api/tax/vat-withholding/account")).account;
}

export function postWithholdingApi(body: {
  partyId: string;
  postingDate: string;
  accountId?: string;
  fileName?: string;
  rows: Array<WithholdingRow & { documentId?: string }>;
}): Promise<{ posted: number; amount: number; applied: number; skipped: string[] }> {
  return apiRequest("/api/tax/vat-withholding/credits", { method: "POST", body });
}

export function fetchWithholdingCreditsApi(params: { limit: number; offset: number; search?: string }): Promise<{ items: WithholdingCredit[]; hasMore: boolean }> {
  const query = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
  if (params.search) query.set("search", params.search);
  return apiRequest("/api/tax/vat-withholding/credits", { params: query });
}

export function reverseWithholdingApi(id: string): Promise<{ ok: true }> {
  return apiRequest(`/api/tax/vat-withholding/credits/${encodeURIComponent(id)}/reverse`, { method: "POST", body: {} });
}

/** Open invoices of one customer, for choosing the one a certificate belongs to. */
export async function searchWithholdingInvoicesApi(partyId: string, search: string): Promise<WithholdingInvoice[]> {
  const params = new URLSearchParams({ partyId, limit: "50", offset: "0" });
  if (search.trim()) params.set("search", search.trim());
  const payload = await apiRequest<{ items: Array<{ id: string; number?: string; date?: string; total: number; outstanding: number }> }>("/api/ar/open-invoices", { params });
  return (payload.items ?? []).map((item) => ({ id: item.id, number: item.number ?? "—", date: String(item.date ?? "").slice(0, 10), total: item.total, open: item.outstanding, expected: 0 }));
}
