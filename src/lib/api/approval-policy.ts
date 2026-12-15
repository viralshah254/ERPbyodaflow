import { apiRequest, requireLiveApi } from "@/lib/api/client";

export type ApprovalPolicyRule = {
  id: string;
  documentType: string;
  minAmount?: number;
  branchId?: string;
  makerCheckerRequired?: boolean;
  designatedApproverId?: string;
  /** Only users holding one of these roles may approve or reject. Empty = any approver. */
  approverRoleIds?: string[];
  /** Distinct approvals needed (1–3). */
  requiredApprovals?: number;
  label?: string;
  isActive?: boolean;
};

export const APPROVAL_DOCUMENT_TYPES: Array<{ value: string; label: string }> = [
  { value: "credit-note", label: "Credit note (customer)" },
  { value: "invoice", label: "Sales invoice" },
  { value: "sales-order", label: "Sales order" },
  { value: "quote", label: "Quote" },
  { value: "debit-note", label: "Debit note (customer)" },
  { value: "purchase-request", label: "Purchase requisition" },
  { value: "purchase-order", label: "Purchase order" },
  { value: "bill", label: "Supplier bill" },
  { value: "purchase-credit-note", label: "Supplier credit note" },
  { value: "payment-run", label: "Payment run" },
];

export type ApprovalPolicyConfig = {
  version: number;
  rules: ApprovalPolicyRule[];
};

export async function fetchApprovalPolicyApi(): Promise<ApprovalPolicyConfig> {
  requireLiveApi("Approval policy");
  return apiRequest<ApprovalPolicyConfig>("/api/settings/approvals/policy");
}

export async function saveApprovalPolicyApi(
  version: number,
  rules: ApprovalPolicyRule[],
): Promise<ApprovalPolicyConfig> {
  requireLiveApi("Save approval policy");
  return apiRequest<ApprovalPolicyConfig>("/api/settings/approvals/policy", {
    method: "PUT",
    body: { version, rules },
  });
}
