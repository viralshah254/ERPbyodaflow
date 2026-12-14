import type { ReturnReason } from "@/lib/api/returns-policy";

type WarehouseHint = {
  id: string;
  purpose?: string;
  stockDisposition?: string;
};

/** Our own billing mistake: the goods go back to the store the invoice issued from (the route). */
export const SAME_STORE_RETURN_REASONS = new Set(["INVOICING_ERROR"]);

/** Suggest a destination store from the return reason; the user can change it. */
export function suggestedReturnWarehouseId(reason: ReturnReason, warehouses: WarehouseHint[], invoiceWarehouseId?: string): string {
  if (SAME_STORE_RETURN_REASONS.has(reason.code) && invoiceWarehouseId && warehouses.some((row) => row.id === invoiceWarehouseId)) {
    return invoiceWarehouseId;
  }
  const disposition = (row: WarehouseHint) => (row.stockDisposition ?? "").toUpperCase();
  const purpose = (row: WarehouseHint) => (row.purpose ?? "").toUpperCase();

  if (reason.damaged || reason.action === "NEVER_RESELL") {
    return warehouses.find((row) => disposition(row) === "DAMAGED")?.id
      ?? warehouses.find((row) => purpose(row) === "QUARANTINE" || disposition(row) === "QUARANTINE")?.id
      ?? "";
  }
  if (reason.action === "INSPECT_FIRST" || reason.action === "REWORK") {
    return warehouses.find((row) => purpose(row) === "QUARANTINE" || disposition(row) === "QUARANTINE")?.id ?? "";
  }
  return warehouses.find((row) =>
    (purpose(row) === "STORAGE" || purpose(row) === "DISPATCH" || purpose(row) === "RECEIVING") &&
    (!disposition(row) || disposition(row) === "USABLE")
  )?.id ?? warehouses[0]?.id ?? "";
}
