import { describe, expect, it } from "vitest";
import { baseStockLabel, packStockLabel, packUomsOnPage } from "./stock-units";

describe("stock units", () => {
  const units = [{ uom: "CTN", unitsPer: 12 }];
  it("shows the base unit with the quantity", () => {
    expect(baseStockLabel(58, "pcs")).toBe("58 PCS");
    expect(baseStockLabel(-1.5, "KG")).toBe("-1.5 KG");
    expect(baseStockLabel(undefined, "PCS")).toBe("—");
  });
  it("splits stock into whole packs and loose pieces", () => {
    expect(packStockLabel(58, "PCS", units, "CTN")).toBe("4 CTN 10 PCS");
    expect(packStockLabel(48, "PCS", units, "CTN")).toBe("4 CTN");
    expect(packStockLabel(6, "PCS", units, "CTN")).toBe("0 CTN 6 PCS");
    expect(packStockLabel(-6, "PCS", units, "CTN")).toBe("-0.5 CTN");
    expect(packStockLabel(58, "PCS", units, "BALE")).toBe("—");
  });
  it("lists the pack units on the page, most common first", () => {
    expect(packUomsOnPage([{ stockUnits: units }, { stockUnits: [{ uom: "BALE", unitsPer: 24 }, ...units] }, {}])).toEqual(["CTN", "BALE"]);
  });
});
