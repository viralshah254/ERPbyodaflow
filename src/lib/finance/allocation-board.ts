/**
 * The allocation board's model, kept apart from the screen so it can be tested.
 *
 * Like Sage's Allocations screen: the left pane lists the documents (invoices/bills) with the receipts
 * allocated to each as child lines; the right pane lists the receipts/credits with the documents each
 * was allocated to. Unsaved work is a list of new allocations plus a set of saved allocations to undo;
 * every outstanding figure on screen already includes it.
 */
import type { AllocationLedger, AllocationLedgerItem, AllocationLedgerLink } from "@/lib/api/payments";

export const EPSILON = 0.005;
export const round2 = (value: number) => Math.round(value * 100) / 100;

export type PendingAllocation = { key: string; payerItemId: string; documentItemId: string; amount: number };
export type BoardChanges = { allocate: PendingAllocation[]; unallocate: string[] };
export const NO_CHANGES: BoardChanges = { allocate: [], unallocate: [] };

export function hasChanges(changes: BoardChanges | undefined): boolean {
  return Boolean(changes && (changes.allocate.length || changes.unallocate.length));
}

/** On AR the documents are debits (invoices); on AP they are credits (bills). */
export function documentBalance(side: "AR" | "AP"): "DEBIT" | "CREDIT" {
  return side === "AR" ? "DEBIT" : "CREDIT";
}

/** Outstanding per item after the unsaved changes. */
export function effectiveOpen(ledger: AllocationLedger, changes: BoardChanges): Map<string, number> {
  const open = new Map(ledger.items.map((item) => [item.id, item.openAmount]));
  const undo = new Set(changes.unallocate);
  for (const link of ledger.links) {
    if (!undo.has(link.id)) continue;
    for (const id of [link.payerItemId, link.documentItemId]) {
      if (open.has(id)) open.set(id, round2(open.get(id)! + link.amount));
    }
  }
  for (const row of changes.allocate) {
    for (const id of [row.payerItemId, row.documentItemId]) {
      if (open.has(id)) open.set(id, round2(open.get(id)! - row.amount));
    }
  }
  return open;
}

/** Sage's age periods as Joy used them: 7-day steps, everything from 42 days on in the last. */
export const AGE_BUCKETS = ["Current", "7 Days", "14 Days", "21 Days", "28 Days", "35 Days", "42 Days"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

export function ageBucket(date: string, today: string): AgeBucket {
  const days = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
  if (!Number.isFinite(days) || days < 7) return "Current";
  return AGE_BUCKETS[Math.min(Math.floor(days / 7), AGE_BUCKETS.length - 1)]!;
}

export type BoardRow =
  | {
      kind: "item";
      key: string;
      item: AllocationLedgerItem;
      open: number;
      linkCount: number;
    }
  | {
      kind: "link";
      key: string;
      /** The parent row's item. */
      parentId: string;
      /** The item on the other side of the allocation. */
      other: AllocationLedgerItem | undefined;
      amount: number;
      /** Saved link id, or pending allocation key. */
      linkId: string;
      state: "saved" | "pending" | "undo";
      reversible: boolean;
      last: boolean;
    };

export type PaneFilters = {
  /** Show items with nothing outstanding (Sage's fully-allocated rows). */
  showSettled: boolean;
  /** Show the allocation lines under each item. */
  showLinks: boolean;
  /** Free text over reference, reference 2 and description. */
  search: string;
};

/**
 * Rows for one pane, oldest first like Sage. `pane` "documents" is the left pane (invoices/bills),
 * "payers" the right (receipts/credits).
 */
export function paneRows(
  ledger: AllocationLedger,
  changes: BoardChanges,
  pane: "documents" | "payers",
  filters: PaneFilters,
  open = effectiveOpen(ledger, changes)
): BoardRow[] {
  const docBalance = documentBalance(ledger.side);
  const itemById = new Map(ledger.items.map((item) => [item.id, item]));
  const undo = new Set(changes.unallocate);
  const childrenOf = new Map<string, BoardRow[]>();
  const push = (parentId: string, row: BoardRow) => {
    const list = childrenOf.get(parentId) ?? [];
    list.push(row);
    childrenOf.set(parentId, list);
  };
  const parentOf = (link: { payerItemId: string; documentItemId: string }) =>
    pane === "documents" ? link.documentItemId : link.payerItemId;
  const otherOf = (link: { payerItemId: string; documentItemId: string }) =>
    itemById.get(pane === "documents" ? link.payerItemId : link.documentItemId);

  const savedByDate = [...ledger.links].sort((a, b) => a.date.localeCompare(b.date));
  for (const link of savedByDate) {
    push(parentOf(link), {
      kind: "link",
      key: `saved:${link.id}`,
      parentId: parentOf(link),
      other: otherOf(link),
      amount: link.amount,
      linkId: link.id,
      state: undo.has(link.id) ? "undo" : "saved",
      reversible: link.reversible,
      last: false,
    });
  }
  for (const row of changes.allocate) {
    push(parentOf(row), {
      kind: "link",
      key: `pending:${row.key}`,
      parentId: parentOf(row),
      other: otherOf(row),
      amount: row.amount,
      linkId: row.key,
      state: "pending",
      reversible: true,
      last: false,
    });
  }

  const needle = filters.search.trim().toLowerCase();
  const rows: BoardRow[] = [];
  for (const item of ledger.items) {
    const isDocument = item.balanceType === docBalance;
    if (isDocument !== (pane === "documents")) continue;
    const itemOpen = open.get(item.id) ?? item.openAmount;
    const children = childrenOf.get(item.id) ?? [];
    const busy = children.some((row) => row.kind === "link" && row.state !== "saved");
    if (!filters.showSettled && itemOpen <= EPSILON && !busy) continue;
    if (needle) {
      const hay = `${item.reference} ${item.reference2} ${item.description} ${item.code}`.toLowerCase();
      const childHit = children.some(
        (row) => row.kind === "link" && row.other && `${row.other.reference} ${row.other.reference2}`.toLowerCase().includes(needle)
      );
      if (!hay.includes(needle) && !childHit) continue;
    }
    rows.push({ kind: "item", key: `item:${item.id}`, item, open: itemOpen, linkCount: children.length });
    if (filters.showLinks && children.length) {
      children.forEach((row, index) => rows.push({ ...(row as Extract<BoardRow, { kind: "link" }>), last: index === children.length - 1 }));
    }
  }
  return rows;
}

export type AgeSummaryRow = {
  bucket: AgeBucket;
  balance: number;
  debits: number;
  credits: number;
  unallocatedCredits: number;
  unallocatedDebits: number;
};

/** The bottom grid: per age period, the balance, the debits and credits, and what is still unallocated. */
export function ageSummary(ledger: AllocationLedger, open: Map<string, number>, today: string): AgeSummaryRow[] {
  const rows = new Map<AgeBucket, AgeSummaryRow>(
    AGE_BUCKETS.map((bucket) => [bucket, { bucket, balance: 0, debits: 0, credits: 0, unallocatedCredits: 0, unallocatedDebits: 0 }])
  );
  for (const item of ledger.items) {
    const row = rows.get(ageBucket(item.date, today))!;
    const itemOpen = Math.max(0, open.get(item.id) ?? item.openAmount);
    if (item.balanceType === "DEBIT") {
      row.debits += item.originalAmount;
      row.unallocatedDebits += itemOpen;
      row.balance += itemOpen;
    } else {
      row.credits += item.originalAmount;
      row.unallocatedCredits += itemOpen;
      row.balance -= itemOpen;
    }
  }
  return [...rows.values()].map((row) => ({
    bucket: row.bucket,
    balance: round2(row.balance),
    debits: round2(row.debits),
    credits: round2(row.credits),
    unallocatedCredits: round2(row.unallocatedCredits),
    unallocatedDebits: round2(row.unallocatedDebits),
  }));
}

/** How much a new allocation from `payer` to `document` can carry, after the unsaved changes. */
export function maxAllocatable(open: Map<string, number>, payerItemId: string, documentItemId: string): number {
  return round2(Math.max(0, Math.min(open.get(payerItemId) ?? 0, open.get(documentItemId) ?? 0)));
}

let pendingSeq = 0;
/** Add an allocation, merging with an unsaved one between the same two items. */
export function addAllocation(
  changes: BoardChanges,
  payerItemId: string,
  documentItemId: string,
  amount: number
): BoardChanges {
  const existing = changes.allocate.find((row) => row.payerItemId === payerItemId && row.documentItemId === documentItemId);
  if (existing) {
    return {
      ...changes,
      allocate: changes.allocate.map((row) => (row === existing ? { ...row, amount: round2(row.amount + amount) } : row)),
    };
  }
  pendingSeq += 1;
  return {
    ...changes,
    allocate: [...changes.allocate, { key: `p${Date.now().toString(36)}${pendingSeq}`, payerItemId, documentItemId, amount: round2(amount) }],
  };
}

/** Unallocate one line: a pending one is dropped, a saved one is marked to undo (or restored if already marked). */
export function toggleUnallocate(changes: BoardChanges, row: Extract<BoardRow, { kind: "link" }>): BoardChanges {
  if (row.state === "pending") return { ...changes, allocate: changes.allocate.filter((item) => item.key !== row.linkId) };
  if (!row.reversible) return changes;
  if (row.state === "undo") return { ...changes, unallocate: changes.unallocate.filter((id) => id !== row.linkId) };
  return { ...changes, unallocate: [...changes.unallocate, row.linkId] };
}

/** Unallocate every line of one item (Sage's "Unallocate Item" on a transaction). */
export function unallocateItem(ledger: AllocationLedger, changes: BoardChanges, itemId: string): BoardChanges {
  const touches = (row: { payerItemId: string; documentItemId: string }) =>
    row.payerItemId === itemId || row.documentItemId === itemId;
  const undo = new Set(changes.unallocate);
  for (const link of ledger.links) if (link.reversible && touches(link)) undo.add(link.id);
  return { allocate: changes.allocate.filter((row) => !touches(row)), unallocate: [...undo] };
}

/** Unallocate everything on the account that can be undone. */
export function unallocateAll(ledger: AllocationLedger): BoardChanges {
  return { allocate: [], unallocate: ledger.links.filter((link) => link.reversible).map((link) => link.id) };
}

export function linkedTotals(links: AllocationLedgerLink[]) {
  return { reversible: links.filter((link) => link.reversible).length, locked: links.filter((link) => !link.reversible).length };
}
