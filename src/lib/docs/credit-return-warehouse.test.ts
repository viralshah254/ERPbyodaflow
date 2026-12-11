import { expect, it } from "vitest";
import { suggestedReturnWarehouseId } from "./credit-return-warehouse";

const stores = [
  { id: "main", purpose: "STORAGE", stockDisposition: "USABLE" },
  { id: "qc", purpose: "QUARANTINE", stockDisposition: "QUARANTINE" },
  { id: "dmg", purpose: "STORAGE", stockDisposition: "DAMAGED" },
];

it("suggests the damaged store for damages", () => {
  expect(suggestedReturnWarehouseId(
    { code: "DAMAGED", label: "Damages", damaged: true, action: "NEVER_RESELL", active: true },
    stores
  )).toBe("dmg");
});

it("suggests a sellable store for not ordered and overstocked", () => {
  expect(suggestedReturnWarehouseId(
    { code: "NOT_ORDERED", label: "Not ordered", action: "BACK_ON_SALE", active: true },
    stores
  )).toBe("main");
  expect(suggestedReturnWarehouseId(
    { code: "OVERSTOCKED", label: "Overstocked", action: "BACK_ON_SALE", active: true },
    stores
  )).toBe("main");
});

it("suggests quarantine for inspect-first reasons", () => {
  expect(suggestedReturnWarehouseId(
    { code: "QUALITY", label: "Quality complaint", action: "INSPECT_FIRST", active: true },
    stores
  )).toBe("qc");
});
