import type { ResolvedNavItem, ResolvedNavSection } from "./index";

export type SidebarLayout = {
  sectionOrder?: string[];
  /**
   * When loading: array = explicit sections above “More”; `undefined`/`null`/`missing` = use built‑in tiers.
   * When PATCHing: array saves placement; `null` clears persisted override so built‑in tiers apply; omit keeps prior value on merge.
   */
  mainSectionKeys?: string[] | null;
  topLevelItemOrder?: Partial<Record<string, string[]>>;
  hiddenItemKeys?: string[];
  /** Links the user keeps in a "Pinned" block at the top of the sidebar, in this order. */
  pinnedItemKeys?: string[];
  /** Personal only: sections the user closed. */
  collapsedSectionKeys?: string[];
  /** Personal only: link groups the user opened. */
  openGroupKeys?: string[];
};

/** Key of the synthetic section that holds the user's pinned links. */
export const PINNED_SECTION_KEY = "pinned";
/** Prefix on the ids of pinned copies, so a link can be pinned and still sit in its own section. */
export const PINNED_ID_PREFIX = "pin:";

/**
 * Layers organisation default → role → user into one layout. Each field comes from the most
 * specific layer that sets it, so a user who only reorders sections still gets later org hides.
 */
export function mergeSidebarLayouts(
  ...layers: Array<SidebarLayout | null | undefined>
): SidebarLayout | null {
  let out: SidebarLayout | null = null;
  for (const layer of layers) {
    if (!layer) continue;
    out = { ...(out ?? {}) };
    if (layer.sectionOrder !== undefined) out.sectionOrder = layer.sectionOrder;
    if (layer.mainSectionKeys !== undefined) out.mainSectionKeys = layer.mainSectionKeys;
    if (layer.hiddenItemKeys !== undefined) out.hiddenItemKeys = layer.hiddenItemKeys;
    if (layer.pinnedItemKeys !== undefined) out.pinnedItemKeys = layer.pinnedItemKeys;
    if (layer.collapsedSectionKeys !== undefined) out.collapsedSectionKeys = layer.collapsedSectionKeys;
    if (layer.openGroupKeys !== undefined) out.openGroupKeys = layer.openGroupKeys;
    if (layer.topLevelItemOrder !== undefined) {
      out.topLevelItemOrder = { ...(out.topLevelItemOrder ?? {}), ...layer.topLevelItemOrder };
    }
  }
  return out;
}

function findNavItem(items: ResolvedNavItem[], key: string): ResolvedNavItem | undefined {
  for (const item of items) {
    if (item.key === key) return item;
    const hit = item.children ? findNavItem(item.children, key) : undefined;
    if (hit) return hit;
  }
  return undefined;
}

function prefixIds(item: ResolvedNavItem): ResolvedNavItem {
  return {
    ...item,
    id: `${PINNED_ID_PREFIX}${item.id}`,
    navGroupLabel: undefined,
    children: item.children?.map(prefixIds),
  };
}

/**
 * The "Pinned" section: copies of the pinned links, found anywhere in the permission-gated nav
 * (a pin the user may no longer open simply drops out). Null when nothing is pinned.
 */
export function buildPinnedSection(
  gated: ResolvedNavSection[],
  pinnedKeys: readonly string[] | undefined
): ResolvedNavSection | null {
  if (!pinnedKeys?.length) return null;
  const items: ResolvedNavItem[] = [];
  for (const key of pinnedKeys) {
    for (const sec of gated) {
      const hit = findNavItem(sec.items, key);
      if (hit) {
        items.push(prefixIds(hit));
        break;
      }
    }
  }
  if (!items.length) return null;
  return { id: PINNED_SECTION_KEY, key: PINNED_SECTION_KEY, label: "Pinned", tier: "primary", items };
}

export type SidebarLayoutPins = {
  dashboardEnabled: boolean;
  manufacturingEnabled: boolean;
};

function filterHiddenItems(items: ResolvedNavItem[], hidden: Set<string>): ResolvedNavItem[] {
  const out: ResolvedNavItem[] = [];
  for (const item of items) {
    if (hidden.has(item.key)) continue;
    const children = item.children ? filterHiddenItems(item.children, hidden) : undefined;
    if (item.children?.length && (!children || children.length === 0) && !item.href) continue;
    out.push({ ...item, children: children?.length ? children : undefined });
  }
  return out;
}

function reorderSections(sections: ResolvedNavSection[], order: string[] | undefined): ResolvedNavSection[] {
  if (!order?.length) return sections;
  const byKey = new Map(sections.map((s) => [s.key, s]));
  const seen = new Set<string>();
  const result: ResolvedNavSection[] = [];
  for (const k of order) {
    const s = byKey.get(k);
    if (s && !seen.has(k)) {
      result.push(s);
      seen.add(k);
    }
  }
  for (const s of sections) {
    if (!seen.has(s.key)) result.push(s);
  }
  return result;
}

function reorderTopLevelItems(items: ResolvedNavItem[], order: string[] | undefined): ResolvedNavItem[] {
  if (!order?.length) return items;
  const byKey = new Map(items.map((i) => [i.key, i]));
  const seen = new Set<string>();
  const result: ResolvedNavItem[] = [];
  for (const k of order) {
    const i = byKey.get(k);
    if (i && !seen.has(k)) {
      result.push(i);
      seen.add(k);
    }
  }
  for (const i of items) {
    if (!seen.has(i.key)) result.push(i);
  }
  return result;
}

/** Keep Core first and Processing immediately after Core when manufacturing is enabled (matches buildVisibleNav invariants). */
function enforceSectionPins(sections: ResolvedNavSection[], pins: SidebarLayoutPins): ResolvedNavSection[] {
  const byKey = new Map(sections.map((s) => [s.key, s]));
  let ordered = sections.map((s) => s.key);

  if (pins.dashboardEnabled && byKey.has("core")) {
    ordered = ordered.filter((k) => k !== "core");
    ordered.unshift("core");
  }

  if (pins.manufacturingEnabled && byKey.has("processing")) {
    ordered = ordered.filter((k) => k !== "processing");
    const coreIdx = ordered.indexOf("core");
    if (coreIdx >= 0) ordered.splice(coreIdx + 1, 0, "processing");
    else ordered.unshift("processing");
  }

  return ordered.map((k) => byKey.get(k)).filter((s): s is ResolvedNavSection => s !== undefined);
}

function layoutHasCustomization(layout: SidebarLayout): boolean {
  if (layout.hiddenItemKeys?.length) return true;
  if (layout.sectionOrder?.length) return true;
  if (layout.mainSectionKeys != null) return true;
  const t = layout.topLevelItemOrder;
  if (t && Object.keys(t).length > 0) return true;
  return false;
}

/**
 * Split ordered sections between the main rail and “More”, using persisted prefs when configured.
 * Legacy when `layout.mainSectionKeys` is omitted: tier === "primary" above divider. Empty array puts all sections under “More”.
 */
export function splitSectionsMainAndMore(
  ordered: ResolvedNavSection[],
  layout: SidebarLayout | null | undefined
): { main: ResolvedNavSection[]; more: ResolvedNavSection[] } {
  const raw = layout?.mainSectionKeys;
  if (raw == null) {
    return {
      main: ordered.filter((s) => s.tier === "primary"),
      more: ordered.filter((s) => s.tier !== "primary"),
    };
  }

  const pinned = raw;
  if (!pinned.length) {
    return { main: [], more: [...ordered] };
  }

  const byKey = new Map(ordered.map((s) => [s.key, s]));
  const mainSet = new Set(pinned);
  const main: ResolvedNavSection[] = [];
  for (const k of pinned) {
    const s = byKey.get(k);
    if (s) main.push(s);
  }
  const more = ordered.filter((s) => !mainSet.has(s.key));
  return { main, more };
}

/**
 * Applies org preference sidebar layout after permission/module gating.
 * Unknown keys in saved layout are ignored (clamped to current `sections`).
 */
export function applySidebarLayout(
  sections: ResolvedNavSection[],
  layout: SidebarLayout | null | undefined,
  pins: SidebarLayoutPins
): ResolvedNavSection[] {
  let result = sections;
  if (layout && layoutHasCustomization(layout)) {
    const hidden = new Set(layout.hiddenItemKeys ?? []);
    result = result
      .map((sec) => ({
        ...sec,
        items: filterHiddenItems(sec.items, hidden),
      }))
      .filter((sec) => sec.items.length > 0);

    result = reorderSections(result, layout.sectionOrder);
    result = result.map((sec) => ({
      ...sec,
      items: reorderTopLevelItems(sec.items, layout.topLevelItemOrder?.[sec.key]),
    }));
  }

  return enforceSectionPins(result, pins).map((sec) => {
    if (sec.key === "finance") {
      return { ...sec, items: pinItemsTogether(sec.items, FINANCE_PAYMENT_KEYS, "ap-bills") };
    }
    if (sec.key !== "sales") return sec;
    return {
      ...sec,
      items: pinItemAfter(sec.items, "sales-customer-approvals", "sales-customers"),
    };
  });
}

/** Money-moving screens that read as one group: receipts in, supplier payments out, general payments out. */
const FINANCE_PAYMENT_KEYS = ["ar-payments", "ar-withholding", "ap-payments", "ap-general-payments"];

/**
 * Keeps `keys` next to each other in that order, even when a saved layout predates one of them
 * (saved orders push unknown items to the end). They go after `afterKey`, or where the first of them was.
 */
function pinItemsTogether(items: ResolvedNavItem[], keys: string[], afterKey: string): ResolvedNavItem[] {
  const group = keys.map((key) => items.find((entry) => entry.key === key)).filter((entry): entry is ResolvedNavItem => Boolean(entry));
  if (group.length < 2) return items;
  const firstAt = items.findIndex((entry) => keys.includes(entry.key));
  const rest = items.filter((entry) => !keys.includes(entry.key));
  const afterIndex = rest.findIndex((entry) => entry.key === afterKey);
  const insertAt = afterIndex >= 0 ? afterIndex + 1 : Math.min(firstAt, rest.length);
  rest.splice(insertAt, 0, ...group);
  return rest;
}

function pinItemAfter(items: ResolvedNavItem[], itemKey: string, afterKey: string): ResolvedNavItem[] {
  const item = items.find((entry) => entry.key === itemKey);
  if (!item) return items;
  const rest = items.filter((entry) => entry.key !== itemKey);
  const afterIndex = rest.findIndex((entry) => entry.key === afterKey);
  if (afterIndex < 0) return items;
  rest.splice(afterIndex + 1, 0, item);
  return rest;
}
