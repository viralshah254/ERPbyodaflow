export type SequenceRow = {
  id: string;
  documentType: string;
  /** Set when the counter belongs to one branch; empty means it applies to all branches. */
  branchId?: string;
  prefix: string;
  nextNumber: number;
  suffix: string;
  padding: number;
};
