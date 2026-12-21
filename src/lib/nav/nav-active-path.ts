export type NavPathNode = {
  href?: string;
  children?: NavPathNode[];
};

export function navHrefMatchesPath(href: string | undefined, pathname: string | null | undefined): boolean {
  if (!href || !pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Current page among siblings. A longer sibling href wins, so a shared parent path
 *  like `/documents/hub` does not stay active on `/documents/hub/rules`.
 *  A list href still matches its detail route when no sibling owns that path.
 */
export function navHrefIsCurrent(
  href: string | undefined,
  pathname: string | null | undefined,
  siblingHrefs?: readonly string[],
): boolean {
  if (!href || !navHrefMatchesPath(href, pathname)) return false;
  if (!siblingHrefs?.length) return true;
  return !siblingHrefs.some(
    (other) => other.length > href.length && navHrefMatchesPath(other, pathname),
  );
}

export function navTreeContainsPath(nodes: NavPathNode[] | undefined, pathname: string | null | undefined): boolean {
  if (!nodes?.length || !pathname) return false;
  for (const node of nodes) {
    if (navHrefMatchesPath(node.href, pathname)) return true;
    if (navTreeContainsPath(node.children, pathname)) return true;
  }
  return false;
}

type ActiveNavNode = NavPathNode & { id: string; children?: ActiveNavNode[] };

export type ActiveNav = {
  /** The one link drawn as the current page, or null when no link owns this path. */
  activeId: string | null;
  /** Parents of that link, so they open and carry the "you are inside" mark. */
  ancestorIds: ReadonlySet<string>;
  /** Section holding that link. */
  sectionId: string | null;
};

const LAST_CLICKED_KEY = "erp_sidebar_last_nav";

/** Remember which copy of a link the user clicked, when the same page sits in two places. */
export function rememberClickedNavId(id: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(LAST_CLICKED_KEY, id);
  } catch {
    /* ignore */
  }
}

export function readClickedNavId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionStorage.getItem(LAST_CLICKED_KEY);
  } catch {
    return null;
  }
}

/**
 * Picks exactly one current link for the whole sidebar. The longest matching href wins, so
 * `/ap/bills/123` belongs to "AP Bills" and not to a shorter `/ap` link in another section.
 * The same page can appear twice (Supplier Invoices under Purchasing and AP Bills under Finance,
 * or a pinned copy): the copy the user clicked wins, otherwise the first one in sidebar order.
 */
export function resolveActiveNav(
  sections: ReadonlyArray<{ id: string; items: ActiveNavNode[] }>,
  pathname: string | null | undefined,
  preferredId?: string | null,
  /** Section ids that only hold copies (Pinned); used only when the user clicked that copy. */
  copySectionIds: ReadonlySet<string> = new Set(),
): ActiveNav {
  type Hit = { id: string; len: number; ancestors: string[]; sectionId: string };
  const hits: Hit[] = [];
  const walk = (nodes: ActiveNavNode[] | undefined, ancestors: string[], sectionId: string) => {
    for (const node of nodes ?? []) {
      if (navHrefMatchesPath(node.href, pathname)) {
        hits.push({ id: node.id, len: node.href!.length, ancestors, sectionId });
      }
      walk(node.children, [...ancestors, node.id], sectionId);
    }
  };
  for (const section of sections) walk(section.items, [], section.id);

  const none: ActiveNav = { activeId: null, ancestorIds: new Set(), sectionId: null };
  if (!hits.length) return none;
  const best = Math.max(...hits.map((h) => h.len));
  const top = hits.filter((h) => h.len === best);
  const pick =
    top.find((h) => h.id === preferredId) ??
    top.find((h) => !copySectionIds.has(h.sectionId)) ??
    top[0];
  return { activeId: pick.id, ancestorIds: new Set(pick.ancestors), sectionId: pick.sectionId };
}
