import { describe, expect, it } from "vitest";
import { navHrefIsCurrent, navHrefMatchesPath, navTreeContainsPath, resolveActiveNav } from "./nav-active-path";

describe("navHrefMatchesPath", () => {
  it("matches exact and nested paths only", () => {
    expect(navHrefMatchesPath("/warehouse/bin-locations", "/warehouse/bin-locations")).toBe(true);
    expect(navHrefMatchesPath("/warehouse/bin-locations", "/warehouse/bin-locations/new")).toBe(true);
    expect(navHrefMatchesPath("/warehouse/overview", "/warehouse/bin-locations")).toBe(false);
  });
});

describe("navHrefIsCurrent", () => {
  const hubChildren = ["/documents/hub", "/documents/hub/groups", "/documents/hub/rules"];

  it("highlights only the open child when a sibling owns a longer path", () => {
    expect(navHrefIsCurrent("/documents/hub", "/documents/hub/rules", hubChildren)).toBe(false);
    expect(navHrefIsCurrent("/documents/hub/groups", "/documents/hub/rules", hubChildren)).toBe(false);
    expect(navHrefIsCurrent("/documents/hub/rules", "/documents/hub/rules", hubChildren)).toBe(true);
  });

  it("highlights the child that shares the parent path when that page is open", () => {
    expect(navHrefIsCurrent("/documents/hub", "/documents/hub", hubChildren)).toBe(true);
    expect(navHrefIsCurrent("/documents/hub/rules", "/documents/hub", hubChildren)).toBe(false);
  });

  it("keeps a list item current on its detail route", () => {
    expect(navHrefIsCurrent("/sales/orders", "/sales/orders/so-1", ["/sales/orders", "/sales/quotes"])).toBe(true);
  });
});

describe("navTreeContainsPath", () => {
  const warehouse = [
    { href: "/warehouse/overview" },
    { href: "/warehouse/bin-locations" },
    { href: "/warehouse/pick-pack" },
  ];

  it("finds the current page in a section", () => {
    expect(navTreeContainsPath(warehouse, "/warehouse/bin-locations")).toBe(true);
    expect(navTreeContainsPath(warehouse, "/sales/orders")).toBe(false);
  });
});


describe("resolveActiveNav", () => {
  const sections = [
    { id: "pinned", items: [{ id: "pin:ap-bills", href: "/ap/bills" }] },
    {
      id: "purchasing",
      items: [
        { id: "purchasing-supplier-invoices", href: "/ap/bills" },
        { id: "purchasing-grn", href: "/inventory/receipts" },
      ],
    },
    {
      id: "finance",
      items: [
        { id: "ap", children: [{ id: "ap-bills", href: "/ap/bills" }, { id: "ap-home", href: "/ap" }] },
      ],
    },
  ];
  const copies = new Set(["pinned"]);

  it("marks one link when the same page is in two sections", () => {
    const r = resolveActiveNav(sections, "/ap/bills/123", null, copies);
    expect(r.activeId).toBe("purchasing-supplier-invoices");
    expect(r.sectionId).toBe("purchasing");
  });

  it("prefers the copy the user clicked, with its parents", () => {
    const r = resolveActiveNav(sections, "/ap/bills", "ap-bills", copies);
    expect(r.activeId).toBe("ap-bills");
    expect([...r.ancestorIds]).toEqual(["ap"]);
    expect(r.sectionId).toBe("finance");
  });

  it("uses the pinned copy only when that one was clicked", () => {
    expect(resolveActiveNav(sections, "/ap/bills", "pin:ap-bills", copies).activeId).toBe("pin:ap-bills");
  });

  it("lets the longest href win across sections", () => {
    expect(resolveActiveNav(sections, "/ap/aging", null, copies).activeId).toBe("ap-home");
  });

  it("marks nothing on pages outside the sidebar", () => {
    expect(resolveActiveNav(sections, "/somewhere", null, copies).activeId).toBeNull();
  });
});
