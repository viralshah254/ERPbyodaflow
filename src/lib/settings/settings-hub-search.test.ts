import { describe, expect, it } from "vitest";
import { isStrongPageMatch } from "@/lib/nav/command-palette-nav";
import { SETTINGS_HUB_GROUPS, filterSettingsHubGroups, settingsHubCommandItems } from "./settings-hub-links";

const hrefs = (q: string) => filterSettingsHubGroups(SETTINGS_HUB_GROUPS, q).flatMap((g) => g.links.map((l) => l.href));

describe("settings hub search", () => {
  it("returns every group for an empty query", () => {
    expect(filterSettingsHubGroups(SETTINGS_HUB_GROUPS, "  ")).toBe(SETTINGS_HUB_GROUPS);
  });
  it("finds pages by synonym, not just label", () => {
    expect(hrefs("password")).toContain("/settings/users-roles");
    expect(hrefs("owner")).toContain("/settings/users-roles");
    expect(hrefs("approval")).toContain("/settings/approval-policy");
    expect(hrefs("carton")).toContain("/settings/uom");
  });
  it("finds the default tax tag by the words people use for it", () => {
    const item = settingsHubCommandItems(SETTINGS_HUB_GROUPS).find((i) => i.href === "/settings/sales/default-tax-tag")!;
    for (const q of ["default tax tag", "tax tag", "vat exclusive", "vat inclusive", "org default", "default vat"]) {
      expect(hrefs(q)).toContain(item.href);
      expect(isStrongPageMatch(item, q)).toBe(true);
    }
  });
  it("finds the failed LPO emails page by the words people use for it", () => {
    const item = settingsHubCommandItems(SETTINGS_HUB_GROUPS).find((i) => i.href === "/settings/integrations/failed-emails")!;
    for (const q of ["failed lpo emails", "failed emails", "failed lpo", "failed orders", "retry email", "missing lpo"]) {
      expect(hrefs(q)).toContain(item.href);
      expect(isStrongPageMatch(item, q)).toBe(true);
    }
  });
  it("is case-insensitive and requires every word", () => {
    expect(hrefs("CHART accounts")).toEqual(["/settings/financial/chart-of-accounts"]);
    expect(hrefs("zzzz-no-such-setting")).toEqual([]);
  });
  it("builds unique palette ids", () => {
    const ids = settingsHubCommandItems(SETTINGS_HUB_GROUPS).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
