/**
 * External transporters: what each one is owed per delivery note, matched to their bills.
 */
import { apiRequest, requireLiveApi } from "@/lib/api/client";

export type TransporterChargeStatus = "OPEN" | "MATCHED" | "VOID";

export type TransporterBillRef = {
  id: string;
  number: string;
  date?: string;
  reference?: string;
  supplierInvoiceNumber?: string;
  notes?: string;
  status: string;
  /** Before VAT. */
  net: number;
  total: number;
  currency: string;
};

export type TransporterBillRow = TransporterBillRef & { matchedAmount: number; matchedCount: number };

export type TransporterChargeRow = {
  id: string;
  transporterPartyId: string;
  transporterName: string;
  deliveryNoteId?: string;
  deliveryNoteNumber?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerName?: string;
  tripId?: string;
  waybill?: string;
  amount: number;
  currency: string;
  dispatchedAt: string;
  status: TransporterChargeStatus;
  billId?: string;
  billNumber?: string;
  matchedAt?: string;
  notes?: string;
  suggestedBill?: TransporterBillRef & { matchedOn: "waybill" | "invoice" };
};

export type TransporterChargeSummary = {
  openCount: number;
  openAmount: number;
  openWithoutCost: number;
  matchedCount: number;
  matchedAmount: number;
};

export type TransporterChargePage = {
  items: TransporterChargeRow[];
  summary: TransporterChargeSummary;
  limit: number;
  offset: number;
  hasMore: boolean;
  totalCount: number;
  pageSizeOptions: number[];
};

export async function fetchTransporterCharges(filters: {
  transporterPartyId?: string;
  status: TransporterChargeStatus | "ALL";
  search?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}): Promise<TransporterChargePage> {
  requireLiveApi("Transporter charges");
  const params: Record<string, string> = {
    status: filters.status,
    limit: String(filters.limit),
    offset: String(filters.offset),
  };
  if (filters.transporterPartyId) params.transporterPartyId = filters.transporterPartyId;
  if (filters.search?.trim()) params.search = filters.search.trim();
  if (filters.from) params.from = filters.from;
  if (filters.to) params.to = filters.to;
  return apiRequest<TransporterChargePage>("/api/logistics/transporter-charges", { params });
}

export async function updateTransporterCharge(
  id: string,
  patch: { waybill?: string; amount?: number; notes?: string; void?: boolean; reopen?: boolean }
): Promise<TransporterChargeRow> {
  return apiRequest<TransporterChargeRow>(`/api/logistics/transporter-charges/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
  });
}

export async function fetchTransporterBills(transporterPartyId: string, search?: string): Promise<TransporterBillRow[]> {
  requireLiveApi("Transporter bills");
  const params: Record<string, string> = { transporterPartyId, limit: "40" };
  if (search?.trim()) params.search = search.trim();
  const res = await apiRequest<{ items: TransporterBillRow[] }>("/api/logistics/transporter-bills", { params });
  return res?.items ?? [];
}

export async function matchTransporterCharges(
  billId: string,
  chargeIds: string[]
): Promise<{ matched: number; bill: TransporterBillRef; matchedAmount: number }> {
  return apiRequest("/api/logistics/transporter-charges/match", { method: "POST", body: { billId, chargeIds } });
}

export async function unmatchTransporterCharges(chargeIds: string[]): Promise<{ unmatched: number }> {
  return apiRequest("/api/logistics/transporter-charges/unmatch", { method: "POST", body: { chargeIds } });
}
