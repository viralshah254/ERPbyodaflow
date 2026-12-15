import { describe, expect, it } from "vitest";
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
  it("is case-insensitive and requires every word", () => {
    expect(hrefs("CHART accounts")).toEqual(["/settings/financial/chart-of-accounts"]);
    expect(hrefs("zzzz-no-such-setting")).toEqual([]);
  });
  it("builds unique palette ids", () => {
    const ids = settingsHubCommandItems(SETTINGS_HUB_GROUPS).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
