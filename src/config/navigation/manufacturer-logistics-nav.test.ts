import { describe, expect, it } from "vitest";
import type { ModuleKey } from "@/config/industryTemplates/types";
import { buildVisibleNav } from "./index";

const enabledModules: ModuleKey[] = ["dashboard", "masters", "inventory", "sales", "distribution"];

function hrefs(templateId: string, orgType: "MANUFACTURER" | "DISTRIBUTOR" = "MANUFACTURER"): string[] {
  return buildVisibleNav({
    orgType,
    enabledModules,
    featureFlags: { logisticsTrips: true, deliveries: true },
    defaultNav: [],
    terminology: {},
    user: null,
    permissions: ["*"],
    templateId,
  })
    .flatMap((s) => s.items.flatMap((i) => [i.href, ...(i.children?.map((c) => c.href) ?? [])]))
    .filter((h): h is string => Boolean(h));
}

describe("dispatch / logistics for FMCG manufacturers", () => {
  it("shows trips, fleet, routes and customer returns to an FMCG manufacturer", () => {
    const nav = hrefs("fmcg-manufacturer");
    for (const href of ["/distribution/trips", "/distribution/logistics/fleet", "/distribution/routes", "/distribution/deliveries", "/warehouse/customer-returns"]) {
      expect(nav).toContain(href);
    }
  });
  it("keeps logistics hidden for other manufacturers such as the bakery", () => {
    expect(hrefs("fmcg-bakery")).not.toContain("/distribution/trips");
  });
  it("still shows logistics to distributors", () => {
    expect(hrefs("fmcg-distributor", "DISTRIBUTOR")).toContain("/distribution/trips");
  });
});
