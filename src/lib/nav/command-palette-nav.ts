/**
 * Derives command-palette nav items from the live resolved sidebar sections.
 * This keeps the ⌘K palette in sync with permissions, modules, and feature flags.
 */
import type { ResolvedNavSection, ResolvedNavItem } from "@/config/navigation";
import type { CommandItemNav } from "@/config/command-palette";
import { isRecordListHref } from "@/lib/nav/record-destination";

/**
 * Extra keyword synonyms for routes that have terse sidebar labels.
 * Only add hints that can't be inferred from the label or section name.
 */
const KEYWORD_HINTS: Record<string, string[]> = {
  "/control-tower": ["ai", "intelligence", "layers", "planning"],
  "/dashboard": ["home", "overview", "kpi"],
  "/docs": ["documents", "center", "browse"],
  "/approvals/inbox": ["pending", "review", "queue"],
  "/approvals/requests": ["submitted", "my approvals"],
  "/inventory/products": ["sku", "catalogue", "catalog", "items"],
  "/docs/sales-order": ["so", "sales order"],
  "/sales/sfa-sales-rep-tills": ["till", "mpesa", "sales rep", "sfa"],
  "/docs/purchase-order": ["po", "purchase order"],
  "/docs/invoice": ["inv", "billing", "ar"],
  "/ap/bills": ["supplier invoice", "ap"],
  "/docs/delivery-note": ["dn", "dispatch", "shipment"],
  "/inventory/receipts": ["grn", "goods receipt", "inbound"],
  "/finance": ["accounting", "gl"],
  "/finance/journals": ["je", "journal entry", "gl"],
  "/treasury/overview": ["cash", "bank", "payments"],
  "/treasury/payment-runs": ["pay run", "ap"],
  "/treasury/collections": ["ar", "receipts"],
  "/ar/receipts": ["cheque", "check", "cashbook", "collection", "deposit", "payment"],
  "/ar/automatic-emails": ["email", "schedule", "statement", "send invoices", "credit notes", "mail", "automatic"],
  "/ar/withholding": ["kra", "withholding", "wht", "vat", "itax", "certificate", "2%"],
  "/ap/general-payments": ["petty cash", "expense", "expenses", "service", "contractor", "fuel", "repairs", "voucher", "money out"],
  "/finance/bank-recon": ["reconcile", "statement"],
  "/finance/fiscal-recovery": ["kra", "incotex", "etims", "uncertain", "signing", "cu", "receipt"],
  "/assets/overview": ["depreciation", "disposals", "register"],
  "/payroll/overview": ["employees", "pay runs", "payslips"],
  "/distribution/trips": ["trip", "logistics", "outbound"],
  "/distribution/logistics/fleet": ["vehicle", "truck", "fleet", "leased"],
  "/manufacturing/boms": ["bill of material", "formula", "recipe"],
  "/manufacturing/mrp": ["mrp", "planning", "requirements"],
  "/settings/users-roles": ["rbac", "permissions", "access"],
  "/settings/billing": ["subscription", "seats", "franchise billing"],
  "/analytics": ["studio", "intelligence", "metrics", "explore"],
  "/reports": ["reporting", "p&l", "balance sheet"],
  "/settings": ["configuration", "preferences", "org"],
  "/settings/uom": ["uom", "unit of measure", "units of measure", "packaging", "packs", "units"],
};

/** Recursively flatten a ResolvedNavItem tree, emitting one entry per node with an href. */
function flattenItem(
  item: ResolvedNavItem,
  sectionLabel: string,
  parentLabel?: string
): CommandItemNav[] {
  const out: CommandItemNav[] = [];

  if (item.href) {
    const breadcrumb = parentLabel ? `${parentLabel} › ${item.label}` : item.label;
    const sectionTokens = sectionLabel.toLowerCase().split(/\W+/).filter(Boolean);
    const pathTokens = item.href.replace(/^\//, "").split("/").filter((s) => s !== "docs");
    const extra = KEYWORD_HINTS[item.href] ?? [];

    out.push({
      id: `nav-sidebar-${item.key}`,
      group: "nav",
      href: item.href,
      label: item.label,
      icon: item.icon ?? "Circle",
      keywords: [
        ...(item.label !== sectionLabel ? [sectionLabel.toLowerCase()] : []),
        ...sectionTokens,
        ...pathTokens,
        ...(parentLabel ? [parentLabel.toLowerCase()] : []),
        ...extra,
      ],
      // Store breadcrumb as subtitle for display in the palette
      _breadcrumb: breadcrumb !== item.label ? `${sectionLabel} › ${parentLabel ? parentLabel + " › " : ""}${item.label}` : sectionLabel,
    } as CommandItemNav & { _breadcrumb?: string });
  }

  if (item.children?.length) {
    for (const child of item.children) {
      out.push(...flattenItem(child, sectionLabel, item.label));
    }
  }

  return out;
}

/**
 * Flatten resolved sidebar sections into CommandItemNav[].
 * Deduplicates by href; first occurrence (earliest section) wins.
 */
export function flattenNavSectionsToCommandItems(
  sections: ResolvedNavSection[],
  fallbackItems: CommandItemNav[] = []
): (CommandItemNav & { _breadcrumb?: string; _section?: string })[] {
  const seen = new Set<string>();
  const out: (CommandItemNav & { _breadcrumb?: string; _section?: string })[] = [];

  for (const section of sections) {
    for (const item of section.items) {
      const items = flattenItem(item, section.label);
      for (const nav of items) {
        const key = nav.href.toLowerCase().replace(/\/$/, "");
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ ...nav, _section: section.label });
        }
      }
    }
  }

  // Merge extras that aren't already covered by the live sidebar
  for (const fb of fallbackItems) {
    const key = fb.href.toLowerCase().replace(/\/$/, "");
    if (!seen.has(key)) {
      seen.add(key);
      out.push(fb);
    }
  }

  return out;
}

// ─── Recent-routes helpers ───────────────────────────────────────────────────

const RECENTS_KEY = "oda_cmd_recents_v1";
const RECENTS_MAX = 10;

export type RecentRoute = {
  href: string;
  label: string;
  icon?: string;
  visitedAt: number;
  entityType?: string;
  recordId?: string;
};

export function getRecentRoutes(): RecentRoute[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed: RecentRoute[] = JSON.parse(raw);
    return parsed.slice(0, RECENTS_MAX);
  } catch {
    return [];
  }
}

export function recordRecentRoute(route: Omit<RecentRoute, "visitedAt">): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getRecentRoutes().filter((r) => {
      if (r.href === route.href) return false;
      if (route.recordId && r.recordId === route.recordId && r.entityType === route.entityType) return false;
      // An older click stored the product or customer name against the parent list.
      if (route.label && r.label === route.label && isRecordListHref(r.href) && !isRecordListHref(route.href)) {
        return false;
      }
      return true;
    });
    const next: RecentRoute[] = [{ ...route, visitedAt: Date.now() }, ...existing].slice(0, RECENTS_MAX);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // localStorage might be unavailable in private mode
  }
}

const PAYMENT_QUERY_WORDS = new Set([
  "record",
  "receive",
  "payment",
  "payments",
  "receipt",
  "receipts",
  "customer",
  "buyer",
  "supplier",
  "paid",
  "from",
  "to",
]);

/** Customer receipt first, then a payment out to a supplier, then petty cash and other expenses. */
export const PAYMENT_RECORD_COMMANDS: (CommandItemNav & { _breadcrumb?: string; _section?: string })[] = [
  {
    id: "record-customer-payment",
    group: "nav",
    href: "/ar/payments/receive",
    label: "Record payment from customer",
    icon: "ArrowDownCircle",
    keywords: ["receive payment", "payment receipt", "payments", "paid", "buyer"],
    _breadcrumb: "Customer has paid",
    _section: "Record a payment",
  },
  {
    id: "record-supplier-payment",
    group: "nav",
    href: "/ap/payments/pay",
    label: "Record payment to supplier",
    icon: "ArrowUpCircle",
    keywords: ["pay supplier", "payments", "receipt"],
    _breadcrumb: "Pay a supplier",
    _section: "Record a payment",
  },
  {
    id: "record-general-payment",
    group: "nav",
    href: "/ap/general-payments/new",
    label: "Record general payment",
    icon: "Wallet",
    keywords: ["petty cash", "expense", "service", "payments"],
    _breadcrumb: "Petty cash, services and other expenses",
    _section: "Record a payment",
  },
];

/** Words that mean money out that is not for a supplier bill. */
const GENERAL_PAYMENT_WORDS = new Set(["general", "petty", "expense", "expenses"]);

/** True for record, record/receive payment, payment receipt, and payments. Not payment matching or payment runs. */
export function paymentRecordingCommands(query: string): typeof PAYMENT_RECORD_COMMANDS {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.some((token) => GENERAL_PAYMENT_WORDS.has(token))) {
    const known = tokens.every((token) => GENERAL_PAYMENT_WORDS.has(token) || PAYMENT_QUERY_WORDS.has(token) || token === "cash" || token === "pay");
    return known ? PAYMENT_RECORD_COMMANDS.filter((item) => item.id === "record-general-payment") : [];
  }
  if (!tokens.length || !tokens.every((token) => PAYMENT_QUERY_WORDS.has(token))) return [];
  const aboutPayment = tokens.some((token) =>
    token === "record" ||
    token === "payment" ||
    token === "payments" ||
    token === "receipt" ||
    token === "receipts" ||
    token === "receive"
  );
  return aboutPayment ? PAYMENT_RECORD_COMMANDS : [];
}

/** Lowercase, "&" read as "and", punctuation as spaces: "Pick & Pack" → "pick and pack". */
export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Small words people type between the real ones ("pick and pack"); never required to match. */
const FILLER_TOKENS = new Set(["and", "the", "of", "for", "a", "an", "to", "in"]);

function searchTokens(tokens: string[]): string[] {
  return tokens.flatMap((token) => normalizeSearchText(token).split(" ")).filter(Boolean);
}

/** Score a nav item for relevance against query tokens (higher = better match). */
export function scoreNavItem(item: { label: string; keywords?: string[]; aliases?: string[] }, tokens: string[]): number {
  const label = normalizeSearchText(item.label);
  const keywords = normalizeSearchText([...(item.keywords ?? []), ...(item.aliases ?? [])].join(" "));
  const words = searchTokens(tokens);
  if (!words.length) return -1;

  let score = 0;
  let matched = 0;
  for (const token of words) {
    if (FILLER_TOKENS.has(token)) continue;
    if (label.startsWith(token)) score += 4;
    else if (label.includes(token)) score += 3;
    else if (keywords.includes(token)) score += 1;
    else return -1; // token must appear somewhere
    matched += 1;
  }
  return matched > 0 ? score : -1;
}

/**
 * The query names this page or record outright: same words, or the start of its name,
 * or every real word of the query is in its name. "pick and pack" → Pick & Pack.
 */
export function isStrongTitleMatch(title: string, query: string): boolean {
  const label = normalizeSearchText(title);
  const q = normalizeSearchText(query);
  if (!label || !q) return false;
  if (label === q || label.startsWith(`${q} `) || label.startsWith(q)) return true;
  const labelWords = label.split(" ");
  const words = q.split(" ").filter((word) => !FILLER_TOKENS.has(word));
  return words.length > 0 && words.every((word) => labelWords.some((lw) => lw.startsWith(word)));
}

/** A page the query names, by its title or by two or more of its other words ("send invoices"). */
export function isStrongPageMatch(item: { label: string; aliases?: string[] }, query: string): boolean {
  if (isStrongTitleMatch(item.label, query)) return true;
  if (!item.aliases?.length) return false;
  const words = normalizeSearchText(query).split(" ").filter((word) => word && !FILLER_TOKENS.has(word));
  return words.length > 1 && isStrongTitleMatch(`${item.label} ${item.aliases.join(" ")}`, query);
}
