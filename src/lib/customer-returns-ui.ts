import type { CustomerReturnStatus } from "@/lib/api/customer-returns";

export const RETURN_STATUS_VARIANT: Record<CustomerReturnStatus, "default" | "success" | "warning" | "danger" | "info"> = {
  AWAITING_GOODS: "warning",
  VERIFIED: "info",
  CREDIT_PENDING_APPROVAL: "warning",
  CREDIT_APPROVED: "info",
  CREDIT_REJECTED: "danger",
  CREDITED: "success",
  NOTHING_RECEIVED: "default",
  CANCELLED: "default",
};

export function kes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `KES ${n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
