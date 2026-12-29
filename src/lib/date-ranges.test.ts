import { describe, expect, it } from "vitest";
import { monthRange, quickRange, quickRanges } from "./date-ranges";

describe("quick date ranges", () => {
  it("gives this month, last month and 90 days", () => {
    expect(quickRanges(new Date("2026-12-29T09:00:00Z")).map(({ label, from, to }) => [label, from, to])).toEqual([
      ["This month", "2026-12-01", "2026-12-29"],
      ["Last month", "2026-11-01", "2026-11-30"],
      ["90 days", "2026-10-01", "2026-12-29"],
    ]);
  });
  it("crosses the year in January", () => {
    expect(quickRange("last-month", new Date("2027-01-05T09:00:00Z"))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("uses the Nairobi day, not the UTC day", () => {
    expect(quickRange("this-month", new Date("2026-12-31T21:30:00Z"))).toEqual({ from: "2027-01-01", to: "2027-01-01" });
  });
  it("knows leap years", () => {
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});
