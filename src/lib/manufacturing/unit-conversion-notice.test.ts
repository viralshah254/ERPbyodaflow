import { describe, expect, it } from "vitest";
import { unitConversionNotice } from "./unit-conversion-notice";

describe("unitConversionNotice", () => {
  it("opens the product units for an invalid conversion", () => {
    const notice = unitConversionNotice({
      message: "Invalid unit conversions for JOY SWEETHEART (150 GMS).",
      body: {
        error: "Invalid unit conversions for JOY SWEETHEART (150 GMS).",
        code: "UNIT_CONVERSION",
        details: {
          productId: "sku-joy",
          productName: "JOY SWEETHEART (150 GMS)",
          fromUom: "GMS",
          toUom: "EA",
          kind: "invalid",
          reason: 'Cannot resolve "GMS" to Base EA (missing link or circular chain)',
          href: "/master/products/sku-joy?tab=packaging",
        },
      },
    });
    expect(notice).toEqual({
      message: "Invalid unit conversions for JOY SWEETHEART (150 GMS).",
      description: 'Cannot resolve "GMS" to Base EA (missing link or circular chain). Open the product\'s units and correct the conversions so each one resolves to the stock unit (EA). Then try again.',
      href: "/master/products/sku-joy?tab=packaging",
    });
  });

  it("explains a missing conversion the same way", () => {
    const notice = unitConversionNotice({
      message: "Configure KG to EA conversion for Cake before planning production.",
      body: {
        code: "UNIT_CONVERSION",
        details: { productId: "cake", fromUom: "KG", toUom: "EA", kind: "missing", href: "/master/products/cake?tab=packaging" },
      },
    });
    expect(notice?.description).toBe("This product is stocked in EA, and a recipe uses KG. On the product's units, add how many EA make one KG, then try again.");
    expect(notice?.href).toBe("/master/products/cake?tab=packaging");
  });

  it("leaves other errors alone", () => {
    expect(unitConversionNotice(new Error("Failed to load MRP plan."))).toBeNull();
  });
});
