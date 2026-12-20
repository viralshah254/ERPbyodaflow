import { describe, expect, it } from "vitest";
import { nameWithSize, packBreakdown, packDefinitions } from "./pack-breakdown";

const cayenne = [
  { uom: "OUTER", unitsPer: 6 },
  { uom: "CARTON", unitsPer: 72 },
];

describe("packBreakdown", () => {
  it("uses the biggest pack first, then the next, then pieces", () => {
    expect(packBreakdown(80, cayenne)).toBe("1 CARTON + 1 OUTER + 2 PCS");
  });
  it("reads exact pack counts and loose pieces", () => {
    expect(packBreakdown(72, cayenne)).toBe("1 CARTON");
    expect(packBreakdown(4, cayenne)).toBe("4 PCS");
  });
  it("is null without packaging", () => {
    expect(packBreakdown(12, [])).toBeNull();
  });
});

describe("packDefinitions", () => {
  it("lists packs biggest first", () => {
    expect(packDefinitions(cayenne)).toBe("1 CARTON = 72 PCS · 1 OUTER = 6 PCS");
  });
});

describe("nameWithSize", () => {
  it("adds the size after the name once", () => {
    expect(nameWithSize("TOP FOOD PILAU WHOLE POUCH", "50GM")).toBe("TOP FOOD PILAU WHOLE POUCH 50GM");
    expect(nameWithSize("CANDY KENYA MILK YOGHURT 100GM", "100GM")).toBe("CANDY KENYA MILK YOGHURT 100GM");
    expect(nameWithSize("TOP FOOD SOYA DRINK JAR", undefined)).toBe("TOP FOOD SOYA DRINK JAR");
  });
});
