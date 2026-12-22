import { describe, expect, it } from "vitest";
import { lpoPickerQueries, rankForLpoLine } from "./lpo-line-picker";

describe("lpoPickerQueries", () => {
  it("spells out PWD. and drops the SPICE prefix", () => {
    const q = lpoPickerQueries("SPICE TOP FOOD TEA MASALA PWD. JAR", "50G");
    expect(q[0]).toBe("SPICE TOP FOOD TEA MASALA PWD. JAR 50G");
    expect(q).toContain("TOP FOOD TEA MASALA POWDER JAR 50G");
    expect(q).toContain("TOP FOOD TEA MASALA JAR 50G");
    expect(q).not.toContain("POWDER JAR 50G");
  });

  it("stops before only size and container are left", () => {
    const q = lpoPickerQueries("SPICE TURMERIC POUCH", "100G");
    expect(q).toContain("SPICE TURMERIC POUCH 100G");
    expect(q).not.toContain("TURMERIC POUCH 100G");
  });
});

describe("rankForLpoLine", () => {
  it("puts the 100G jar first for a 100G jar line", () => {
    const products = [
      { name: "T/F TURMERIC POWDER (INDIA) 100GM (POUCH)", size: "100g" },
      { name: "T/F TURMERIC POWDER 50GM (JAR)", size: "50g" },
      { name: "T/F TURMERIC POWDER 100GM (JAR)", size: "100g" },
    ];
    const ranked = rankForLpoLine(products, { productName: "SPICE TOP FOOD TURMERIC POWDER JAR", packSize: "100G" });
    expect(ranked.map((p) => p.name)).toEqual([
      "T/F TURMERIC POWDER 100GM (JAR)",
      "T/F TURMERIC POWDER (INDIA) 100GM (POUCH)",
      "T/F TURMERIC POWDER 50GM (JAR)",
    ]);
  });
});
