import { describe, expect, it } from "vitest";
import { COMMAND_ACTION_ITEMS, COMMAND_NAV_FALLBACK_ITEMS } from "@/config/command-palette";
import { paymentRecordingCommands, scoreNavItem } from "@/lib/nav/command-palette-nav";

const uomCatalog = COMMAND_NAV_FALLBACK_ITEMS.find((item) => item.href === "/settings/uom");

describe("UOM catalog command search", () => {
  it("opens the catalog for uom, unit of measure, and packaging", () => {
    expect(uomCatalog).toBeDefined();
    for (const query of ["uom", "unit of measure", "units of measure", "packaging"]) {
      const tokens = query.split(/\s+/).filter(Boolean);
      expect(scoreNavItem(uomCatalog!, tokens)).toBeGreaterThan(0);
    }
  });
});

describe("site network command search", () => {
  const siteNetwork = COMMAND_NAV_FALLBACK_ITEMS.find((item) => item.href === "/settings/site-network");

  it("opens site network settings for the names people use", () => {
    expect(siteNetwork).toBeDefined();
    for (const query of ["site network", "ip", "whitelist", "allowlist", "wifi", "onsite", "location"]) {
      const tokens = query.split(/\s+/).filter(Boolean);
      expect(scoreNavItem(siteNetwork!, tokens)).toBeGreaterThan(0);
    }
  });
});

describe("lock screen command search", () => {
  const lockScreen = COMMAND_ACTION_ITEMS.find((item) => item.action === "lock-screen");
  const changePassword = COMMAND_NAV_FALLBACK_ITEMS.find((item) => item.href === "/change-password");

  it("matches lock, password, and lock screen", () => {
    expect(lockScreen).toBeDefined();
    for (const query of ["lock", "password", "lock screen", "lock password"]) {
      const tokens = query.split(/\s+/).filter(Boolean);
      expect(scoreNavItem(lockScreen!, tokens)).toBeGreaterThan(0);
    }
  });

  it("also finds the sign-in password page", () => {
    expect(changePassword).toBeDefined();
    expect(scoreNavItem(changePassword!, ["password"])).toBeGreaterThan(0);
    expect(scoreNavItem(changePassword!, ["lock"])).toBeLessThan(0);
  });
});

describe("payment recording command search", () => {
  it("lists the customer receipt first, then the supplier payment, then general payments", () => {
    for (const query of ["record", "record payment", "receive payment", "record payment receipt", "payments"]) {
      const commands = paymentRecordingCommands(query);
      expect(commands.map((item) => item.label)).toEqual([
        "Record payment from customer",
        "Record payment to supplier",
        "Record general payment",
      ]);
    }
    for (const query of ["petty cash", "expense", "record expense", "general payments", "petty"]) {
      expect(paymentRecordingCommands(query).map((item) => item.href)).toEqual(["/ap/general-payments/new"]);
    }
    expect(paymentRecordingCommands("general ledger")).toEqual([]);
    expect(paymentRecordingCommands("payment matching")).toEqual([]);
    expect(paymentRecordingCommands("payment runs")).toEqual([]);
  });
});

describe("pages named with & in command search", () => {
  it("finds Pick & Pack for 'pick and pack' and treats it as a best match", async () => {
    const { isStrongTitleMatch } = await import("@/lib/nav/command-palette-nav");
    const pickPack = { label: "Pick & Pack", keywords: [] };
    expect(scoreNavItem(pickPack, ["pick", "and", "pack"])).toBeGreaterThan(0);
    expect(scoreNavItem(pickPack, ["pick", "&", "pack"])).toBeGreaterThan(0);
    expect(isStrongTitleMatch("Pick & Pack", "pick and pack")).toBe(true);
    expect(isStrongTitleMatch("Pick & Pack", "pick pack")).toBe(true);
    expect(isStrongTitleMatch("T/F PICKLED ONIONS 500GM", "pick and pack")).toBe(false);
    expect(scoreNavItem(pickPack, ["and"])).toBeLessThan(0);
  });
});

describe("every page is found by its own name, typed the ways people type it", () => {
  it("each sidebar, settings and fallback page scores and ranks as a best match", async () => {
    const { NAV_SECTIONS_CONFIG } = await import("@/config/navigation");
    const { SETTINGS_HUB_GROUPS, settingsHubCommandItems } = await import("@/lib/settings/settings-hub-links");
    const { isStrongTitleMatch } = await import("@/lib/nav/command-palette-nav");
    type Node = { label: string; children?: Node[] };
    const walk = (items: Node[]): string[] => items.flatMap((i) => [i.label, ...walk(i.children ?? [])]);
    const labels = [
      ...NAV_SECTIONS_CONFIG.flatMap((s) => walk(s.items as Node[])),
      ...COMMAND_NAV_FALLBACK_ITEMS.map((i) => i.label),
      ...settingsHubCommandItems(SETTINGS_HUB_GROUPS).map((i) => i.label),
    ].filter((label) => /[a-z0-9]/i.test(label));

    const variants = (label: string) => [
      label,
      label.toLowerCase(),
      label.replace(/\s*&\s*/g, " and "),
      label.replace(/\band\b/gi, "&"),
      label.replace(/[^a-z0-9& ]+/gi, " "),
      label.replace(/[^a-z0-9 ]+/gi, " ").replace(/\b(and|the|of|for|to|in|a|an)\b/gi, " "),
      label.split(/\s+/).slice(0, 2).join(" "),
    ];
    const misses: string[] = [];
    for (const label of labels) {
      for (const query of variants(label)) {
        const tokens = query.split(/\s+/).filter(Boolean);
        if (!tokens.length || !/[a-z0-9]/i.test(query)) continue;
        if (scoreNavItem({ label }, tokens) <= 0 || !isStrongTitleMatch(label, query)) {
          misses.push(`${label} ← "${query}"`);
        }
      }
    }
    expect(misses).toEqual([]);
  });
});

describe("automatic email search", () => {
  it("puts statement and invoice email setup first for the words people type", async () => {
    const { AUTOMATIC_EMAIL_COMMANDS } = await import("@/config/command-palette");
    const { isStrongPageMatch } = await import("@/lib/nav/command-palette-nav");
    const best = (query: string) =>
      AUTOMATIC_EMAIL_COMMANDS
        .filter((item) => scoreNavItem(item, query.split(" ")) > 0 && isStrongPageMatch(item, query))
        .map((item) => item.href.split("tab=")[1]);
    for (const query of ["email", "emails", "email setup", "set up email", "email configuration", "automatic emails", "send emails to customers"]) {
      expect(best(query), query).toEqual(["statements", "invoices", "credit-notes"]);
    }
    for (const query of ["statement email", "send statements", "schedule statements", "customer statement"]) {
      expect(best(query), query).toEqual(["statements"]);
    }
    for (const query of ["invoice email", "send invoice", "sending invoices", "signed invoices", "email signed invoice"]) {
      expect(best(query), query).toEqual(["invoices"]);
    }
    for (const query of ["credit note emails", "send credit notes", "monthly credit notes"]) {
      expect(best(query), query).toEqual(["credit-notes"]);
    }
    for (const query of ["settings", "customers", "send", "create invoice", "create credit note"]) expect(best(query), query).toEqual([]);
  });

  it("finds Company email for mailbox and email setup", async () => {
    const { SETTINGS_HUB_GROUPS, settingsHubCommandItems } = await import("@/lib/settings/settings-hub-links");
    const item = settingsHubCommandItems(SETTINGS_HUB_GROUPS).find((i) => i.href === "/settings/company-email")!;
    for (const query of ["mailbox", "email setup", "email configuration", "connect gmail"]) {
      expect(scoreNavItem(item, query.split(" ")), query).toBeGreaterThan(0);
    }
  });
});
