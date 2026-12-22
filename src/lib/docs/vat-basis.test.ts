import { describe, expect, it } from "vitest";
import { documentVatBasis, vatBasisLabel } from "./vat-basis";

describe("documentVatBasis", () => {
  it("follows the stored flag", () => {
    expect(documentVatBasis("sales-order", { linesAreTaxInclusive: true })).toBe("inclusive");
    expect(documentVatBasis("invoice", { linesAreTaxInclusive: false, subtotal: 100, tax: 16, total: 100 })).toBe("exclusive");
  });
  it("reads older documents from their totals", () => {
    expect(documentVatBasis("invoice", { subtotal: 116, tax: 16, total: 116 })).toBe("inclusive");
    expect(documentVatBasis("invoice", { subtotal: 100, tax: 16, total: 116 })).toBe("exclusive");
  });
  it("says nothing for documents without prices", () => {
    expect(documentVatBasis("journal", {})).toBeNull();
    expect(vatBasisLabel("exclusive")).toBe("Prices exclusive of VAT");
  });
});
