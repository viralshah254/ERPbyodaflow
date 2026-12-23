import { describe, expect, it } from "vitest";
import {
  filterConflictingProductMappings,
  isSameLinkedSfaProduct,
  isSameOdaflowPackSize,
  isSfaProductId,
} from "./odaflow-mapping-utils";

describe("odaflow pack size matching", () => {
  it("does not warn when the same size is written differently", () => {
    const groups = [
      ["60G", "60 GM", "60GM", "60gms"],
      ["100GM", "100G", "100 GM"],
      ["50GM", "50 G"],
      ["200 GM", "200G"],
      ["1KG", "1 kg"],
      ["50ML", "50 ML"],
    ];
    for (const group of groups) {
      const conflicts = filterConflictingProductMappings(
        "incoming-line",
        group[0],
        undefined,
        group.slice(1).map((size, index) => ({
          externalId: `saved-${index}`,
          odaflowPackSize: size,
        }))
      );
      expect(conflicts, group.join(" / ")).toHaveLength(0);
      expect(isSameOdaflowPackSize(group[0], group[1])).toBe(true);
    }
  });

  it("accepts the same product when the barcode already matches", () => {
    const linked = {
      externalId: "other-sfa-id",
      odaflowName: "Family Cake",
      odaflowBarcode: "6164000380474",
      odaflowPackSize: "400G",
    };
    expect(
      isSameLinkedSfaProduct({
        currentExternalId: "this-order-line",
        currentName: "family cake",
        currentBarcode: "6164 000380474",
        currentPackSize: "400 GM",
        mapping: linked,
      })
    ).toBe(true);
    expect(
      filterConflictingProductMappings("this-order-line", "400 GM", undefined, [linked], {
        name: "family cake",
        barcode: "6164000380474",
      })
    ).toEqual([]);
  });

  it("still warns when the weights are actually different", () => {
    const conflicts = filterConflictingProductMappings("incoming-line", "60G", undefined, [
      { externalId: "saved-120", odaflowPackSize: "120GM" },
    ]);
    expect(conflicts).toHaveLength(1);
  });

  it("does not warn when a Modern Trade line is the same sachet already linked", () => {
    const conflicts = filterConflictingProductMappings(
      "incoming-line",
      "10GM(SACHET)",
      "modern_trade",
      [
        {
          externalId: "697213d94201ed09ac409209",
          odaflowPackSize: "10GM",
          sfaProductKind: "modern_trade",
        },
      ]
    );
    expect(conflicts).toHaveLength(0);
  });
});

describe("email LPO lines (supermarket item codes)", () => {
  it("treats a supermarket item number in the size column as no size", () => {
    const conflicts = filterConflictingProductMappings(
      "69784fc413ff4124752b5eb3",
      "672905",
      "modern_trade",
      [{ externalId: "69784fc413ff4124752b5e01", odaflowPackSize: "400g", sfaProductKind: "general_trade" }]
    );
    expect(conflicts).toEqual([]);
  });

  it("only real SFA ids are SFA products", () => {
    expect(isSfaProductId("69784fc413ff4124752b5eb3")).toBe(true);
    expect(isSfaProductId("unmatched-line:7")).toBe(false);
    expect(isSfaProductId("672905")).toBe(false);
  });
});

describe("packing words are not sizes", () => {
  it("does not warn when the General Trade link says BALE and its name says the same 200GM", () => {
    const conflicts = filterConflictingProductMappings(
      "697213dc4201ed09ac4095d3",
      "200G",
      "modern_trade",
      [
        {
          externalId: "69784fc413ff4124752b5ed3",
          odaflowName: "T/F SOYA GINGER DRINK 200GM (JAR)",
          odaflowPackSize: "BALE",
          odaflowBarcode: "6161105849803",
          sfaProductKind: "general_trade",
        },
        {
          externalId: "697213dc4201ed09ac4095d0",
          odaflowName: "TOP FOOD SOYA GINGER DRINK",
          odaflowPackSize: "200G",
          sfaProductKind: "modern_trade",
        },
      ],
      { name: "SOYA POWDER DRINK TOP FOOD GINGER", barcode: "6161105849797" }
    );
    expect(conflicts).toHaveLength(0);
  });

  it("still warns when the name shows a different size behind BALE", () => {
    const conflicts = filterConflictingProductMappings("incoming", "200G", undefined, [
      { externalId: "saved", odaflowName: "T/F SOYA GINGER DRINK 450GM (JAR)", odaflowPackSize: "BALE" },
    ]);
    expect(conflicts).toHaveLength(1);
  });

  it("does not warn when neither side states a size", () => {
    expect(isSameOdaflowPackSize("BALE", "CARTON")).toBe(true);
  });
});
