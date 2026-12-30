import { apiRequest } from "@/lib/api/client";

export type PaymentSide = "AR" | "AP";
export type PaymentMethod = "BANK_TRANSFER" | "CHEQUE" | "CASH" | "MPESA";

/** Everything keyed on one receipt or payment. */
export type PaymentDetail = {
  id: string;
  number: string;
  date: string;
  status: string;
  partyId?: string;
  partyName?: string;
  payeeName?: string;
  counterAccountName?: string;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  bankAccountId?: string;
  bankAccountName?: string;
  chequeNumber?: string;
  chequeDate?: string;
  mpesaTransactionNo?: string;
  reference?: string;
  memo?: string;
  releasedBy?: string;
  openAmount?: number;
  allocations?: Array<{ documentType?: string; documentId: string; documentNumber?: string; amount: number }>;
  updatedAt: string;
  fromTally: boolean;
  editable: boolean;
  /** Why the date, amount, account and bank cannot change. Absent when they can. */
  lockedReason?: string;
};

export type PaymentEditInput = { updatedAt: string } & Partial<
  Pick<PaymentDetail, "date" | "amount" | "partyId" | "bankAccountId" | "paymentMethod" | "chequeNumber" | "chequeDate" | "mpesaTransactionNo" | "reference" | "memo" | "releasedBy">
>;

const path = (side: PaymentSide, id: string) => `/api/${side.toLowerCase()}/payments/${encodeURIComponent(id)}`;

export function fetchPaymentDetailApi(side: PaymentSide, id: string): Promise<PaymentDetail> {
  return apiRequest<PaymentDetail>(path(side, id));
}

export function savePaymentDetailApi(side: PaymentSide, id: string, edit: PaymentEditInput): Promise<PaymentDetail> {
  return apiRequest<PaymentDetail>(path(side, id), { method: "PATCH", body: edit });
}
