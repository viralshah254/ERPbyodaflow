import { describe, expect, it } from "vitest";
import { compareJoySku, crateSplit, parseCrateDraft, sortByJoySku } from "./joy-crates";

describe("Joy crate sizes", () => {
  it("sorts item codes as numbers and leaves a blank code last", () => {
    const rows = sortByJoySku([
      { sku: "62", name: "Orange" },
      { sku: "", name: "Loose" },
      { sku: "2", name: "Queen" },
      { sku: "13", name: "Heart" },
      { sku: "31", name: "Coconut" },
    ]);
    expect(rows.map((row) => row.sku)).toEqual(["2", "13", "31", "62", ""]);
    expect(compareJoySku("2", "10")).toBeLessThan(0);
  });

  it("splits pieces into full crates and loose pieces", () => {
    expect(crateSplit(354, 28)).toEqual({ crates: 12, loose: 18 });
    expect(crateSplit(3050, 50)).toEqual({ crates: 61, loose: 0 });
    expect(crateSplit(30, 25)).toEqual({ crates: 1, loose: 5 });
    expect(crateSplit(40, null)).toBeNull();
  });

  it("accepts a whole crate size, and an empty box as skip", () => {
    expect(parseCrateDraft("")).toEqual({ ok: true, piecesPerCrate: null });
    expect(parseCrateDraft("520")).toEqual({ ok: true, piecesPerCrate: 520 });
    expect(parseCrateDraft("1").ok).toBe(false);
    expect(parseCrateDraft("2.5").ok).toBe(false);
  });
});
