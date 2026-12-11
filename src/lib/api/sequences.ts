import { apiRequest, requireLiveApi } from "@/lib/api/client";
import type { SequenceRow } from "@/lib/types/sequences";

type BackendSequence = {
  id: string;
  documentType: string;
  branchId?: string;
  prefix?: string;
  nextNumber?: number;
  suffix?: string;
  padding?: number;
};

export const DOC_TYPE_LABELS: Array<{ key: string; label: string }> = [
  { key: "quote", label: "Quote" },
  { key: "sales-order", label: "Sales Order" },
  { key: "delivery-note", label: "Delivery Note" },
  { key: "invoice", label: "Invoice" },
  { key: "credit-note", label: "Credit Note" },
  { key: "debit-note", label: "Debit Note" },
  { key: "purchase-request", label: "Purchase Request" },
  { key: "purchase-order", label: "Purchase Order" },
  { key: "grn", label: "Goods Receipt" },
  { key: "bill", label: "Bill" },
  { key: "purchase-credit-note", label: "Supplier Return / Credit Note" },
  { key: "purchase-debit-note", label: "Supplier Debit Note" },
  { key: "journal", label: "Journal Entry" },
];

function toLabel(documentType: string): string {
  return DOC_TYPE_LABELS.find((entry) => entry.key === documentType)?.label ?? documentType;
}

function toKey(documentType: string): string {
  return DOC_TYPE_LABELS.find((entry) => entry.label === documentType)?.key ?? documentType;
}

function mapSequence(row: BackendSequence): SequenceRow {
  return {
    id: row.id,
    documentType: toLabel(row.documentType),
    ...(row.branchId ? { branchId: row.branchId } : {}),
    prefix: row.prefix ?? "",
    nextNumber: row.nextNumber ?? 1,
    suffix: row.suffix ?? "",
    padding: row.padding ?? 4,
  };
}

export async function fetchSequencesApi(): Promise<SequenceRow[]> {
  requireLiveApi("Numbering sequences");
  const payload = await apiRequest<{ items: BackendSequence[] }>("/api/sequences");
  return (payload.items ?? []).map(mapSequence);
}

export async function saveSequenceApi(body: Omit<SequenceRow, "id">): Promise<void> {
  requireLiveApi("Save numbering sequence");
  await apiRequest("/api/sequences", {
    method: "POST",
    body: {
      documentType: toKey(body.documentType),
      ...(body.branchId ? { branchId: body.branchId } : {}),
      prefix: body.prefix,
      nextNumber: body.nextNumber,
      suffix: body.suffix,
      padding: body.padding,
    },
  });
}
