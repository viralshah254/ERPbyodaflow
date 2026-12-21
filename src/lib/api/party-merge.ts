import { apiRequest, requireLiveApi } from "@/lib/api/client";

/** Records that point at a customer, by kind (documents, payments, partySites…). */
export type PartyReferenceCounts = Record<string, number>;

export type PartyMergePreview = {
  from: { id: string; name: string; code: string | null; counts: PartyReferenceCounts };
  into: { id: string; name: string; code: string | null; counts: PartyReferenceCounts; removed: boolean };
};

/** A merge runs on the server in the background; follow it with fetchPartyMergeApi. */
export type PartyMergeStatus = {
  mergeId: string;
  status: "RUNNING" | "DONE" | "FAILED";
  fromPartyId: string;
  intoPartyId: string;
  fromName: string;
  intoName: string;
  moved: PartyReferenceCounts;
  total: number;
  sfaStillHasBoth: boolean;
  step: string | null;
  stepIndex: number | null;
  stepCount: number | null;
  error: string | null;
};

export async function fetchPartyMergePreviewApi(fromPartyId: string, intoPartyId: string): Promise<PartyMergePreview> {
  requireLiveApi("merge customers");
  return apiRequest<PartyMergePreview>(`/api/parties/${encodeURIComponent(fromPartyId)}/merge-preview`, {
    params: new URLSearchParams({ intoPartyId }),
  });
}

/** Starts the merge and answers at once. */
export async function mergePartyApi(fromPartyId: string, intoPartyId: string): Promise<PartyMergeStatus> {
  requireLiveApi("merge customers");
  return apiRequest<PartyMergeStatus>(`/api/parties/${encodeURIComponent(fromPartyId)}/merge`, {
    method: "POST",
    body: { intoPartyId },
  });
}

export async function fetchPartyMergeApi(mergeId: string): Promise<PartyMergeStatus> {
  requireLiveApi("merge customers");
  return apiRequest<PartyMergeStatus>(`/api/party-merges/${encodeURIComponent(mergeId)}`);
}

/** Plain words for the record kinds the server counts. Unknown kinds fall back to "other records". */
const SFA_LINK: [string, string] = ["SFA link", "SFA links"];
const LABELS: Record<string, [string, string]> = {
  documents: ["order, invoice or credit note", "orders, invoices and credit notes"],
  payments: ["payment", "payments"],
  postingLines: ["ledger line", "ledger lines"],
  subledgerOpenItems: ["open balance item", "open balance items"],
  partySites: ["branch", "branches"],
  partyContacts: ["contact", "contacts"],
  partyAddresses: ["address", "addresses"],
  childParties: ["branch customer", "branch customers"],
  deliveryNoteRevisions: ["delivery note version", "delivery note versions"],
  pickPacks: ["pick list", "pick lists"],
  sfaLinks: SFA_LINK,
  sfaEntityLinks: SFA_LINK,
  sfaCustomerApprovals: ["SFA approval", "SFA approvals"],
  sfaQueuedOrders: ["queued SFA order", "queued SFA orders"],
  vatWithholdingCertificates: ["VAT withholding certificate", "VAT withholding certificates"],
  priceLists: ["price list", "price lists"],
  payerAliases: ["bank payer name", "bank payer names"],
  customerReturns: ["customer return", "customer returns"],
};

export function describePartyReferenceCounts(counts: PartyReferenceCounts): string[] {
  // Same label from two kinds (both SFA link stores) is one line; order follows the server.
  const totals = new Map<[string, string] | null, number>();
  for (const [key, n] of Object.entries(counts)) {
    const label = LABELS[key] ?? null;
    totals.set(label, (totals.get(label) ?? 0) + n);
  }
  const lines: string[] = [];
  for (const [label, n] of totals) {
    if (!label) continue;
    lines.push(`${n.toLocaleString()} ${n === 1 ? label[0] : label[1]}`);
  }
  const other = totals.get(null) ?? 0;
  if (other > 0) lines.push(`${other.toLocaleString()} other ${other === 1 ? "record" : "records"}`);
  return lines;
}
