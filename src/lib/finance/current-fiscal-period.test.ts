import { describe, expect, it } from "vitest";
import type { FinancePeriod } from "@/lib/api/finance";
import { currentFiscalPeriodId, defaultStatementPeriodId, fiscalPeriodHasEnded, openPeriodsOldestFirst } from "./current-fiscal-period";

const periods = [
  { id: "p12", fiscalYear: "2026", periodNumber: 12, startDate: "2026-12-01", endDate: "2026-12-31", status: "OPEN" },
  { id: "p11", fiscalYear: "2026", periodNumber: 11, startDate: "2026-11-01T00:00:00.000Z", endDate: "2026-11-30T00:00:00.000Z", status: "CLOSED" },
] satisfies FinancePeriod[];

describe("currentFiscalPeriodId", () => {
  it("uses the period covering today even when a future open period is first", () => {
    expect(currentFiscalPeriodId(periods, new Date("2026-11-16T10:00:00Z"))).toBe("p11");
  });

  it("includes the last day and advances at Nairobi midnight", () => {
    expect(currentFiscalPeriodId(periods, new Date("2026-11-30T20:59:59Z"))).toBe("p11");
    expect(currentFiscalPeriodId(periods, new Date("2026-11-30T21:00:00Z"))).toBe("p12");
  });

  it("uses all periods when no configured period contains today", () => {
    expect(currentFiscalPeriodId(periods, new Date("2026-10-31T10:00:00Z"))).toBe("");
  });
});

const nairobi = (year: string, periodNumber: number, start: string, end: string, status: "OPEN" | "CLOSED" = "OPEN") => ({
  id: `${year}-${periodNumber}`, fiscalYear: year, periodNumber, startDate: start, endDate: end, status,
}) satisfies FinancePeriod;
// Newest first, as the API returns them, with boundaries at Nairobi midnight.
const wholeDay = [
  nairobi("2027", 12, "2027-11-30T21:00:00.000Z", "2027-12-31T20:59:59.999Z"),
  nairobi("2027", 1, "2026-12-31T21:00:00.000Z", "2027-01-31T20:59:59.999Z"),
  nairobi("2026", 12, "2026-11-30T21:00:00.000Z", "2026-12-31T20:59:59.999Z"),
  nairobi("2026", 11, "2026-10-31T21:00:00.000Z", "2026-11-30T20:59:59.999Z", "CLOSED"),
];

describe("periods with Nairobi day boundaries", () => {
  it("stays on the month through its last day", () => {
    expect(currentFiscalPeriodId(wholeDay, new Date("2026-12-31T09:00:00Z"))).toBe("2026-12");
    expect(currentFiscalPeriodId(wholeDay, new Date("2026-12-31T21:00:00Z"))).toBe("2027-1");
  });

  it("opens statements on today's period, not the furthest open one", () => {
    expect(defaultStatementPeriodId(wholeDay, new Date("2026-12-29T09:00:00Z"))).toBe("2026-12");
  });

  it("opens statements on the latest started period when none covers today", () => {
    expect(defaultStatementPeriodId(wholeDay, new Date("2027-06-10T09:00:00Z"))).toBe("2027-1");
    expect(defaultStatementPeriodId(wholeDay, new Date("2026-01-10T09:00:00Z"))).toBe("2026-11");
    expect(defaultStatementPeriodId([], new Date("2026-01-10T09:00:00Z"))).toBe("");
  });

  it("lists open periods oldest first and knows when one has ended", () => {
    expect(openPeriodsOldestFirst(wholeDay).map((p) => p.id)).toEqual(["2026-12", "2027-1", "2027-12"]);
    expect(fiscalPeriodHasEnded(wholeDay[2]!, new Date("2026-12-31T20:00:00Z"))).toBe(false);
    expect(fiscalPeriodHasEnded(wholeDay[2]!, new Date("2026-12-31T21:00:00Z"))).toBe(true);
  });
});
