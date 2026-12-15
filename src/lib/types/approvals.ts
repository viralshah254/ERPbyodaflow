export type ApprovalItem = {
  id: string;
  documentType: string;
  documentId: string;
  documentNumber: string;
  amount: number;
  currency: string;
  baseEquivalent?: number;
  requester: string;
  requesterId?: string;
  requestedAt: string;
  comment?: string;
  creditBreachReason?: string;
  status: "pending" | "approved" | "rejected";
  isMine?: boolean;
  /** Distinct approvals the rule needs (1 unless a multi-level rule applies). */
  requiredApprovals?: number;
  /** Approvals already given on a multi-level request. */
  approvalsGiven?: number;
  /** False when a rule limits approvers by role, or you gave an earlier approval. */
  canDecide?: boolean;
};
