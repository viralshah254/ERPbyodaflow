/**
 * Command palette static configuration.
 *
 * COMMAND_NAV_FALLBACK_ITEMS contains only routes NOT present in the sidebar nav
 * (e.g. deep utility pages, dev tools, quick-search shortcuts). The main nav list
 * is derived dynamically from the live sidebar via flattenNavSectionsToCommandItems()
 * so it stays in sync with permissions, feature flags, and org modules.
 */

export type CommandGroup = "nav" | "create" | "copilot" | "search" | "action";

export interface CommandItemBase {
  id: string;
  label: string;
  keywords?: string[];
  icon?: string;
}

export interface CommandItemNav extends CommandItemBase {
  group: "nav";
  href: string;
  /** Other words people use for this page. Two or more of them together make it a best match. */
  aliases?: string[];
}

export interface CommandItemCreate extends CommandItemBase {
  group: "create";
  docType:
    | "quote"
    | "sales-order"
    | "delivery-note"
    | "invoice"
    | "credit-note"
    | "debit-note"
    | "purchase-request"
    | "purchase-order"
    | "grn"
    | "bill"
    | "purchase-credit-note"
    | "purchase-debit-note"
    | "journal";
}

export interface CommandItemCopilot extends CommandItemBase {
  group: "copilot";
  copilotPrompt: string;
}

export interface CommandItemAction extends CommandItemBase {
  group: "action";
  action: "lock-screen";
}

export type CommandItem = CommandItemNav | CommandItemCreate | CommandItemCopilot | CommandItemAction;

/**
 * Extra routes that don't appear in the sidebar nav tree but should be reachable
 * from the palette (e.g. deep utility pages, QA tool, shortcut search pages).
 */
export const COMMAND_NAV_FALLBACK_ITEMS: CommandItemNav[] = [
  { id: "nav-dev", label: "Dev (QA)", group: "nav", href: "/dev", keywords: ["dev", "qa", "route", "audit", "health"], icon: "Wrench" },
  { id: "search-parties", label: "Search parties", group: "nav", href: "/master/parties", keywords: ["search", "masters", "customers", "suppliers", "parties"], icon: "Search" },
  { id: "nav-inbox", label: "Inbox (alerts & tasks)", group: "nav", href: "/inbox", keywords: ["alerts", "tasks", "notifications"], icon: "Inbox" },
  { id: "nav-work-queue", label: "Work queue", group: "nav", href: "/work/queue", keywords: ["work", "queue", "payroll", "tax", "pricing", "alerts"], icon: "ListTodo" },
  {
    id: "nav-display",
    label: "Display",
    group: "nav",
    href: "/settings/display",
    keywords: ["display", "caps", "capitals", "product names", "uppercase"],
    icon: "CaseSensitive",
  },
  {
    id: "nav-site-network",
    label: "Site network",
    group: "nav",
    href: "/settings/site-network",
    keywords: [
      "ip",
      "ip address",
      "public ip",
      "whitelist",
      "allowlist",
      "wifi",
      "onsite",
      "on-site",
      "location",
      "restrict",
      "limit",
      "internet",
      "site access",
      "permanent",
      "temporary",
    ],
    icon: "Wifi",
  },
  {
    id: "nav-uom-catalog",
    label: "UOM catalog",
    group: "nav",
    href: "/settings/uom",
    keywords: ["uom", "unit of measure", "units of measure", "packaging", "packs", "units"],
    icon: "Ruler",
  },
  {
    id: "nav-change-password",
    label: "Change password",
    group: "nav",
    href: "/change-password",
    keywords: ["password", "sign-in", "signin", "login"],
    icon: "KeyRound",
  },
];

/** Each kind of automatic email, opened on its own tab. Shown only where the Automatic emails page is. */
export const AUTOMATIC_EMAIL_COMMANDS: (CommandItemNav & { _breadcrumb: string })[] = [
  {
    id: "nav-statement-emails",
    label: "Customer statement emails (setup)",
    group: "nav",
    href: "/ar/automatic-emails?tab=statements",
    aliases: ["send sending email emailing emails mail automatic automatically schedule scheduler customers statements set up setup configure configuration settings cc subject message text"],
    icon: "CalendarClock",
    _breadcrumb: "Pick customers, schedule, CC, subject and message",
  },
  {
    id: "nav-invoice-emails",
    label: "Signed invoice emails (setup)",
    group: "nav",
    href: "/ar/automatic-emails?tab=invoices",
    aliases: ["send sending email emailing emails mail automatic automatically kra customers invoices set up setup configure configuration settings cc subject message text"],
    icon: "FileCheck2",
    _breadcrumb: "Pick customers, CC, subject and message",
  },
  {
    id: "nav-credit-note-emails",
    label: "Credit note emails (setup)",
    group: "nav",
    href: "/ar/automatic-emails?tab=credit-notes",
    aliases: ["send sending email emailing emails mail automatic automatically month monthly end schedule kra signed customers credit notes set up setup configure configuration settings cc subject message text"],
    icon: "FileMinus2",
    _breadcrumb: "Day and time, customers, CC, subject and message",
  },
];

/** Actions that open a dialog instead of a page. */
export const COMMAND_ACTION_ITEMS: CommandItemAction[] = [
  {
    id: "action-lock-screen",
    label: "Lock screen",
    group: "action",
    action: "lock-screen",
    keywords: ["lock", "password", "lock password", "idle", "inactivity", "unlock", "screen"],
    icon: "Lock",
  },
];

/** @deprecated Use COMMAND_NAV_FALLBACK_ITEMS + flattenNavSectionsToCommandItems instead. */
export const COMMAND_NAV_ITEMS: CommandItemNav[] = COMMAND_NAV_FALLBACK_ITEMS;

export const COMMAND_CREATE_ITEMS: CommandItemCreate[] = [
  { id: "create-quote", label: "Create Quote", group: "create", docType: "quote", keywords: ["quote", "docs"], icon: "FileText" },
  { id: "create-so", label: "Create Sales Order", group: "create", docType: "sales-order", keywords: ["so", "order", "docs"], icon: "ShoppingCart" },
  { id: "create-dn", label: "Create Delivery Note", group: "create", docType: "delivery-note", keywords: ["delivery", "dn", "docs"], icon: "Truck" },
  { id: "create-inv", label: "Create Invoice", group: "create", docType: "invoice", keywords: ["invoice", "docs"], icon: "Receipt" },
  { id: "create-sales-cn", label: "Create Sales Credit Note", group: "create", docType: "credit-note", keywords: ["credit note", "sales return", "docs"], icon: "RotateCcw" },
  { id: "create-sales-dn", label: "Create Sales Debit Note", group: "create", docType: "debit-note", keywords: ["debit note", "sales adjustment", "docs"], icon: "BadgePlus" },
  { id: "create-pr", label: "Create Purchase Request", group: "create", docType: "purchase-request", keywords: ["pr", "requisition", "docs"], icon: "ClipboardList" },
  { id: "create-po", label: "Create Purchase Order", group: "create", docType: "purchase-order", keywords: ["po", "order", "docs"], icon: "FileText" },
  { id: "create-grn", label: "Create Goods Receipt", group: "create", docType: "grn", keywords: ["grn", "receipt", "docs"], icon: "PackageCheck" },
  { id: "create-bill", label: "Create Bill", group: "create", docType: "bill", keywords: ["bill", "supplier invoice", "docs"], icon: "Receipt" },
  { id: "create-purchase-cn", label: "Create Purchase Credit Note", group: "create", docType: "purchase-credit-note", keywords: ["purchase credit note", "supplier adjustment", "docs"], icon: "RotateCcw" },
  { id: "create-purchase-dn", label: "Create Purchase Debit Note", group: "create", docType: "purchase-debit-note", keywords: ["purchase debit note", "purchase return", "docs"], icon: "BadgePlus" },
  { id: "create-je", label: "Create Journal Entry", group: "create", docType: "journal", keywords: ["journal", "je", "docs"], icon: "FileEdit" },
];

export const COMMAND_COPILOT_ITEMS: CommandItemCopilot[] = [
  { id: "copilot-ask", label: "Ask Copilot about this page", group: "copilot", copilotPrompt: "Explain this page and suggest next steps.", keywords: ["ai", "help"], icon: "Sparkles" },
  { id: "copilot-open", label: "Open Copilot", group: "copilot", copilotPrompt: "", keywords: ["ai", "chat"], icon: "MessageSquare" },
  { id: "copilot-vat-wht", label: "Explain VAT vs WHT in Kenya", group: "copilot", copilotPrompt: "Explain VAT vs WHT in Kenya. When to apply each.", keywords: ["vat", "wht", "kenya", "tax"], icon: "Receipt" },
  { id: "copilot-vat-higher", label: "Why is VAT higher this month?", group: "copilot", copilotPrompt: "Why is VAT higher this month? Summarize output vs input.", keywords: ["vat", "summary", "tax"], icon: "TrendingUp" },
];

export function getCreateDocHref(docType: string): string {
  return `/docs/${docType}/new`;
}
