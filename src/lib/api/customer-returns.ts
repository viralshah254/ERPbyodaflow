import { apiRequest, requireLiveApi } from "./client";

export type CustomerReturnStatus =
  | "AWAITING_GOODS"
  | "VERIFIED"
  | "CREDIT_PENDING_APPROVAL"
  | "CREDIT_APPROVED"
  | "CREDIT_REJECTED"
  | "CREDITED"
  | "NOTHING_RECEIVED"
  | "CANCELLED";

export type ReturnCondition = "GOOD" | "DAMAGED" | "EXPIRED";

export const CUSTOMER_RETURN_STATUS_LABEL: Record<CustomerReturnStatus, string> = {
  AWAITING_GOODS: "Awaiting goods",
  VERIFIED: "Verified — credit draft",
  CREDIT_PENDING_APPROVAL: "Credit pending approval",
  CREDIT_APPROVED: "Credit approved — to post",
  CREDIT_REJECTED: "Credit rejected",
  CREDITED: "Credited",
  NOTHING_RECEIVED: "Nothing received",
  CANCELLED: "Cancelled in SFA",
};

export type CustomerReturnLine = {
  lineId: string;
  odaflowProductId?: string;
  productId?: string | null;
  productName?: string;
  sku?: string;
  barcode?: string;
  packSize?: string;
  claimedQty: number;
  uom?: string;
  unitPrice?: number | null;
  lineValue?: number | null;
  reason?: string;
  batchNumber?: string;
  expiryDate?: string;
  receivedQty?: number | null;
  condition?: ReturnCondition | null;
  verificationNote?: string;
  product?: { id: string; name: string; sku?: string; uom?: string } | null;
};

export type CustomerReturnRow = {
  id: string;
  source: "field" | "van_sales" | "order";
  odaflowReturnId: string;
  returnNumber?: string;
  status: CustomerReturnStatus;
  customerName?: string;
  partyId?: string | null;
  invoiceNumber?: string;
  approvedAt?: string;
  approvedBy?: { name?: string; role?: string };
  recordedBy?: { name?: string; role?: string };
  claimedValue: number;
  verifiedValue?: number;
  currency: string;
  creditNoteId?: string;
  creditNoteNumber?: string;
  lines: CustomerReturnLine[];
  createdAt: string;
};

export type CustomerReturnDetail = CustomerReturnRow & {
  reason?: string;
  notes?: string;
  photos: string[];
  invoiceId?: string | null;
  warehouseId?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  verificationNote?: string;
  cancelledReason?: string;
  sfaNotify?: { status: "SENT" | "FAILED" | "SKIPPED"; at: string; error?: string };
  party: { id: string; name: string; code?: string } | null;
  warehouse: { id: string; name: string; code?: string } | null;
  invoice: { id: string; number: string; date: string; total: number } | null;
  creditNote: { id: string; number: string; status: string; total: number } | null;
  creditNoteApprovalRequired: boolean;
  invoiceRequired: boolean;
};

export type CandidateInvoice = {
  id: string;
  number: string;
  date: string;
  total: number;
  lines: Array<{ lineId?: string; productId: string; quantity: number; unit?: string; unitPrice?: number; amount: number }>;
};

export async function fetchCustomerReturnsApi(q: { status?: string; search?: string; limit?: number; offset?: number } = {}) {
  requireLiveApi("Customer returns");
  const params = new URLSearchParams();
  if (q.status) params.set("status", q.status);
  if (q.search?.trim()) params.set("search", q.search.trim());
  params.set("limit", String(q.limit ?? 50));
  params.set("offset", String(q.offset ?? 0));
  return apiRequest<{ items: CustomerReturnRow[]; total: number; hasMore: boolean; statusCounts: Partial<Record<CustomerReturnStatus, number>> }>(
    "/api/customer-returns",
    { params },
  );
}

export async function fetchCustomerReturnApi(id: string) {
  requireLiveApi("Customer return");
  return apiRequest<CustomerReturnDetail>(`/api/customer-returns/${encodeURIComponent(id)}`);
}

export async function fetchCandidateInvoicesApi(id: string, partyId?: string) {
  const params = new URLSearchParams();
  if (partyId) params.set("partyId", partyId);
  return apiRequest<{ items: CandidateInvoice[] }>(`/api/customer-returns/${encodeURIComponent(id)}/candidate-invoices`, { params });
}

export async function verifyCustomerReturnApi(
  id: string,
  body: {
    warehouseId: string;
    partyId?: string;
    invoiceId?: string | null;
    note?: string;
    lines: Array<{ lineId: string; receivedQty: number; condition?: ReturnCondition; productId?: string; unitPrice?: number; note?: string }>;
  },
) {
  requireLiveApi("Verify customer return");
  return apiRequest<{ intake: CustomerReturnDetail; creditNote: { id: string; number: string } | null }>(
    `/api/customer-returns/${encodeURIComponent(id)}/verify`,
    { method: "POST", body },
  );
}

export async function resendCustomerReturnToSfaApi(id: string) {
  return apiRequest<{ sfaNotify: CustomerReturnDetail["sfaNotify"] | null }>(
    `/api/customer-returns/${encodeURIComponent(id)}/notify-sfa`,
    { method: "POST" },
  );
}

export async function fetchApprovalSwitchesApi() {
  return apiRequest<{ creditNoteApproval: boolean }>("/api/settings/approval-switches");
}

export async function saveApprovalSwitchesApi(body: { creditNoteApproval: boolean }) {
  return apiRequest<{ creditNoteApproval: boolean }>("/api/settings/approval-switches", { method: "PUT", body });
}
