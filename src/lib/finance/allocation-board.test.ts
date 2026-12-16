import { describe, expect, it } from "vitest";
import { addAllocation, ageBucket, ageSummary, effectiveOpen, NO_CHANGES, unallocateItem } from "./allocation-board";
import type { AllocationLedger } from "@/lib/api/payments";

const ledger: AllocationLedger = {
  side: "AR",
  party: { id: "p", name: "P" },
  items: [
    { id: "i1", sourceType: "invoice", sourceId: "i1", code: "INV", balanceType: "DEBIT", date: "2026-12-14", reference: "I1", reference2: "", description: "", originalAmount: 100, openAmount: 60, status: "PARTIALLY_APPLIED", sage: false, allocatable: true },
    { id: "i2", sourceType: "invoice", sourceId: "i2", code: "INV", balanceType: "DEBIT", date: "2026-10-01", reference: "I2", reference2: "", description: "", originalAmount: 50, openAmount: 50, status: "OPEN", sage: false, allocatable: true },
    { id: "r1", sourceType: "payment", sourceId: "r1", code: "CASH", balanceType: "CREDIT", date: "2026-12-15", reference: "R1", reference2: "", description: "", originalAmount: 90, openAmount: 50, status: "PARTIALLY_APPLIED", sage: false, allocatable: true },
  ],
  links: [{ id: "l1", payerItemId: "r1", documentItemId: "i1", amount: 40, date: "2026-12-15", sourceType: "payment_allocation", reversible: true }],
  truncated: false,
};

describe("allocation board model", () => {
  it("buckets ages in 7-day steps with 42+ in the last", () => {
    expect(ageBucket("2026-12-16", "2026-12-16")).toBe("Current");
    expect(ageBucket("2026-12-09", "2026-12-16")).toBe("7 Days");
    expect(ageBucket("2026-12-02", "2026-12-16")).toBe("14 Days");
    expect(ageBucket("2025-01-01", "2026-12-16")).toBe("42 Days");
  });

  it("folds unsaved allocations and unallocations into outstanding and the age grid", () => {
    let changes = unallocateItem(ledger, NO_CHANGES, "i1");
    changes = addAllocation(changes, "r1", "i2", 50);
    const open = effectiveOpen(ledger, changes);
    expect(Object.fromEntries(open)).toEqual({ i1: 100, i2: 0, r1: 40 });
    const summary = ageSummary(ledger, open, "2026-12-16");
    expect(summary.find((row) => row.bucket === "Current")).toMatchObject({ unallocatedDebits: 100, unallocatedCredits: 40, balance: 60 });
    expect(summary.find((row) => row.bucket === "42 Days")).toMatchObject({ debits: 50, unallocatedDebits: 0 });
  });
});
