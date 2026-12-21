import { describe, expect, it } from "vitest";
import { pickLastPurchasePrice, type LastPurchasePrice } from "@/lib/api/documents";
import { documentLinesOperational, documentLinesOperationalErrorMessage } from "./document-lines-operational";
import type { DocumentLine } from "./DocumentLineEditor";

const row = (over: Partial<LastPurchasePrice>): LastPurchasePrice => ({
  key: "flour",
  unit: "BAG",
  priceExclusive: 80.5,
  priceInclusive: 93.38,
  sameSupplier: true,
  documentType: "bill",
  date: "2026-12-01T00:00:00.000Z",
  ...over,
});

describe("last purchase cost", () => {
  it("prefers the same supplier, then the matching unit, in the document's tax mode", () => {
    const rows = [row({ sameSupplier: false, priceExclusive: 90, date: "2026-12-10T00:00:00.000Z" }), row({})];
    expect(pickLastPurchasePrice(rows, "BAG", false)?.price).toBe(80.5);
    expect(pickLastPurchasePrice(rows, "BAG", true)?.price).toBe(93.38);
  });

  it("converts through base units when the unit differs", () => {
    const rows = [row({ unit: "BAG", baseFactor: 50, priceExclusive: 5000 })];
    expect(pickLastPurchasePrice(rows, "KG", false, 1)?.price).toBe(100);
    expect(pickLastPurchasePrice(rows, "KG", false)).toBeNull();
  });

  it("falls back to another supplier when this one never sold it", () => {
    expect(pickLastPurchasePrice([row({ sameSupplier: false, priceExclusive: 90 })], "BAG", false)?.price).toBe(90);
  });
});

describe("expense (GL) lines", () => {
  const gl = (over: Partial<DocumentLine>): DocumentLine => ({
    id: "g1", isGl: true, accountId: "acct-1", productId: "", sku: "", name: "Repairs KDM 271L", uom: "",
    qty: 1, baseQty: 1, price: 12000, priceReason: "Manual", amount: 12000, ...over,
  });

  it("needs a ledger account instead of a product", () => {
    expect(documentLinesOperational([gl({})])).toBe(true);
    expect(documentLinesOperational([gl({ accountId: "" })])).toBe(false);
    expect(documentLinesOperationalErrorMessage([gl({ accountId: "" })], "submit")).toMatch(/needs a ledger account/);
    expect(documentLinesOperationalErrorMessage([gl({ price: 0 })], "submit")).toMatch(/no unit price/);
  });

  it("allows a 0 price on purchase order expense lines only", () => {
    const opts = { allowZeroPriceExpenseLines: true };
    expect(documentLinesOperational([gl({ price: 0, amount: 0 })], opts)).toBe(true);
    expect(documentLinesOperational([gl({ price: -1 })], opts)).toBe(false);
    expect(documentLinesOperational([gl({ price: 0, amount: 0 })])).toBe(false);
    const product: DocumentLine = { ...gl({ price: 0 }), isGl: false, productId: "p1" };
    expect(documentLinesOperational([product], opts)).toBe(false);
  });
});
