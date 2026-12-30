export type SettingsHubLink = {
  href: string;
  label: string;
  description: string;
  icon: string;
  requiresPermissions?: string[];
  /** OdaFlow platform console only — hidden for customer org sessions. */
  requiresPlatformOperator?: boolean;
  /** FMCG manufacturer and bakery selling orgs. */
  requiresFmcg?: boolean;
  /** Shown only when the org has this feature flag on. */
  requiresFeatureFlag?: string;
  /** Extra search words (synonyms people type that are not in the label or description). */
  keywords?: string[];
  /** Other names for the page. Two or more of these words together make it a best match in ⌘K. */
  aliases?: string[];
};

export type SettingsHubGroup = {
  id: string;
  title: string;
  links: SettingsHubLink[];
};

export const SETTINGS_HUB_GROUPS: SettingsHubGroup[] = [
  {
    id: "organization",
    title: "Organization",
    links: [
      { href: "/settings/company-email", label: "Company email", description: "Choose the address your customer and supplier emails are sent from", icon: "Mail", requiresPermissions: ["admin.settings"] },
      { href: "/settings/fmcg-setup", label: "FMCG operational setup", description: "Opening date, costing, Kenya tax and reconciliation checks", icon: "ClipboardCheck", requiresPermissions: ["admin.settings", "finance.close.write"], requiresFmcg: true },
      { href: "/settings/org", label: "Organization profile", description: "Org name, address, contact details and identity", icon: "Building", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/print-formats", label: "Print formats", description: "Columns and details on invoices, statements and other documents", icon: "Printer", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/email-templates", label: "Email templates", description: "Subject and message for emailing invoices, credit notes and delivery notes", icon: "Mail", requiresPermissions: ["settings.org.read"], requiresFeatureFlag: "emailTemplates", keywords: ["email", "invoice email", "message", "subject"] },
      { href: "/settings/compliance-documents", label: "Compliance documents", description: "KRA PIN, incorporation, KEBS and other certificates", icon: "FileCheck", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/environment", label: "Environment", description: "Sandbox dummy data and Go Live", icon: "FlaskConical", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/platform", label: "Platform control", description: "Cross-tenant platform settings", icon: "Shield", requiresPermissions: ["platform.read"], requiresPlatformOperator: true },
      { href: "/settings/billing", label: "Billing", description: "Subscription and invoices", icon: "CreditCard", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/organization/entities", label: "Entities", description: "Legal entities", icon: "Building2", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/branches", label: "Branches", description: "Branches and locations", icon: "MapPin", requiresPermissions: ["settings.branches.read"] },
      { href: "/settings/compliance", label: "Compliance", description: "E-invoicing and regulatory options", icon: "ShieldCheck", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/notifications", label: "Notifications", description: "Email and messaging preferences", icon: "Bell", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/migrations", label: "Migration console", description: "Imports and data migration", icon: "DatabaseZap", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/payroll", label: "Payroll", description: "Payroll configuration", icon: "CreditCard", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/ops-runbook", label: "Operations runbook", description: "Retention and operational jobs", icon: "ClipboardList", requiresPermissions: ["settings.org.read"] },
    ],
  },
  {
    id: "interface",
    title: "Interface",
    links: [
      {
        href: "/settings/display",
        label: "Display",
        description: "How product names appear across the organisation",
        icon: "CaseSensitive",
        requiresPermissions: ["settings.org.read"],
      },
      {
        href: "/settings/sidebar",
        label: "Sidebar navigation",
        description: "Arrange your own sidebar; admins set role and organisation layouts",
        icon: "PanelLeft",
        requiresPermissions: ["settings.preferences.read"],
      },
    ],
  },
  {
    id: "people",
    title: "People & access",
    links: [
      { href: "/settings/users-roles", label: "Users & roles", description: "Users, roles, and permissions", icon: "Users", requiresPermissions: ["settings.users.read"] },
      { href: "/settings/site-network", label: "Site network", description: "Permanent or temporary limit to each site’s internet connection", icon: "Wifi", requiresPermissions: ["settings.org.read", "admin.settings"] },
      { href: "/settings/teams", label: "Teams", description: "Groups of users with a lead, by branch", icon: "UsersRound", requiresPermissions: ["settings.users.read"] },
      { href: "/settings/preferences", label: "Preferences", description: "Org-wide preferences", icon: "Settings", requiresPermissions: ["settings.preferences.read"] },
      { href: "/settings/sequences", label: "Numbering sequences", description: "Document and reference numbering", icon: "Hash", requiresPermissions: ["settings.sequences.read"] },
      { href: "/settings/approval-policy", label: "Approval rules", description: "Who approves what: document type, amount, roles and levels; credit note approval", icon: "CheckCircle2", requiresPermissions: ["settings.org.read"] },
    ],
  },
  {
    id: "financial",
    title: "Financial",
    links: [
      { href: "/settings/financial", label: "Financial settings hub", description: "Currencies, COA, taxes, fiscal years, and more", icon: "Wallet", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/financial/currencies", label: "Currencies", description: "Base and enabled currencies", icon: "Banknote", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/financial/exchange-rates", label: "Exchange rates", description: "Manual and imported rates", icon: "TrendingUp", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/financial/chart-of-accounts", label: "Chart of accounts", description: "Account tree and types", icon: "ListTree", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/financial/taxes", label: "Taxes", description: "Tax codes and rates", icon: "Receipt", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/financial/fiscal-years", label: "Fiscal years", description: "Periods and year-end", icon: "Calendar", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/financial/posting-mappings", label: "Posting mappings", description: "Operational flows to ledger accounts", icon: "GitBranch", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/payment-terms", label: "Payment terms", description: "Customer and supplier terms", icon: "CalendarClock", requiresPermissions: ["settings.financial.read"] },
    ],
  },
  {
    id: "tax",
    title: "Tax (Kenya)",
    links: [
      { href: "/settings/tax/kenya", label: "Kenya profile", description: "Country tax profile", icon: "Globe", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/tax/vat", label: "VAT", description: "VAT configuration", icon: "Receipt", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/tax/withholding", label: "Withholding", description: "Income withholding tax", icon: "Percent", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/tax/vat-withholding", label: "VAT withholding", description: "KRA VAT withholding agents and certificates", icon: "Receipt", requiresPermissions: ["settings.financial.read"] },
      { href: "/settings/tax/tax-mappings", label: "Tax mappings", description: "VAT and WHT mappings", icon: "Link", requiresPermissions: ["settings.financial.read"] },
    ],
  },
  {
    id: "inventory",
    title: "Inventory & products",
    links: [
      { href: "/settings/inventory/costing", label: "Costing", description: "Inventory costing policies", icon: "Calculator", requiresPermissions: ["settings.inventory.read"] },
      { href: "/settings/uom", label: "UOM catalog", description: "Units of measure", icon: "Ruler", requiresPermissions: ["settings.inventory.read"] },
      { href: "/settings/products/pricing-rules", label: "Pricing rules", description: "Product pricing rules", icon: "Tag", requiresPermissions: ["settings.inventory.read"] },
    ],
  },
  {
    id: "sales",
    title: "Sales & customers",
    links: [
      { href: "/settings/customer-categories", label: "Customer categories", description: "Segments and category rules", icon: "Tag", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/supplier-categories", label: "Supplier categories", description: "Creditor groups for purchasing and AP", icon: "Tags", requiresPermissions: ["settings.org.read"] },
      { href: "/settings/purchasing/receiving", label: "Receiving policy", description: "Supplier invoice before receipt, and quality holds on goods received", icon: "PackageCheck", requiresPermissions: ["admin.settings"] },
      {
        href: "/settings/sales/document-flow",
        label: "Document flow",
        description: "Line entry layouts for sales orders and invoices, plus fulfilment settings",
        icon: "GitBranch",
        requiresPermissions: ["settings.org.read"],
      },
      {
        href: "/settings/sales/default-tax-tag",
        label: "Default tax tag",
        description: "VAT exclusive or inclusive for all customers, and which customers have their own",
        icon: "Receipt",
        requiresPermissions: ["sales.write", "admin.settings"],
        requiresFmcg: true,
        aliases: ["vat exclusive", "vat inclusive", "vat default", "org default", "customer tax", "all customers"],
      },
      {
        href: "/settings/sales/returns-policy",
        label: "Returns policy",
        description: "What happens to returned goods by product category, return reasons, and the returns allowance",
        icon: "Undo2",
        requiresPermissions: ["settings.org.read"],
        requiresFmcg: true,
      },
    ],
  },
  {
    id: "integrations",
    title: "Integrations",
    links: [
      {
        href: "/settings/integrations/kra",
        label: "KRA eTIMS",
        description: "Connect this organisation to KRA for signed tax invoices",
        icon: "ShieldCheck",
        requiresPermissions: ["settings.org.read"],
      },
      {
        href: "/settings/integrations/whatsapp",
        label: "WhatsApp orders",
        description: "WhatsApp Business routing and sales order defaults",
        icon: "MessageCircle",
        requiresPermissions: ["settings.org.read"],
      },
      {
        href: "/settings/integrations/odaflow",
        label: "Odaflow SFA connector",
        description: "Connect this organisation to Odaflow so People can grant ERP logins, and orders and customers sync",
        icon: "Plug",
        requiresPermissions: ["settings.org.read"],
      },
      {
        href: "/settings/integrations/failed-emails",
        label: "Failed LPO emails",
        description: "LPOs that arrived by email or WhatsApp but did not become an order, with Retry",
        icon: "MailWarning",
        requiresPermissions: ["automation.integrations.read", "sales.write"],
        aliases: ["failed emails", "failed orders", "failed lpos", "retry email", "retry lpo", "missing lpo", "email orders"],
      },
      {
        href: "/settings/integrations/coolcatch-bot",
        label: "Coolcatch bot (WhatsApp)",
        description: "External bot API keys, shop registry, and webhook URLs",
        icon: "Bot",
        requiresPermissions: ["settings.org.read"],
      },
    ],
  },
  {
    id: "customizer",
    title: "Customizer (enterprise)",
    links: [
      { href: "/settings/customizer/modules", label: "Modules", description: "Enable modules and features", icon: "Grid", requiresPermissions: ["settings.customizer.read"] },
      { href: "/settings/customizer/fields", label: "Custom fields", description: "Field definitions", icon: "FileText", requiresPermissions: ["settings.customizer.read"] },
      { href: "/settings/customizer/workflows", label: "Workflows", description: "Workflow customization", icon: "Workflow", requiresPermissions: ["settings.customizer.read"] },
      { href: "/settings/customizer/dashboards", label: "Dashboards", description: "Dashboard layouts", icon: "LayoutDashboard", requiresPermissions: ["settings.customizer.read"] },
    ],
  },
  {
    id: "audit",
    title: "Audit & governance",
    links: [
      { href: "/settings/audit-log", label: "Audit log", description: "Security and change audit", icon: "FileSearch", requiresPermissions: ["settings.audit.read"] },
      { href: "/settings/master-data-governance", label: "Master data governance", description: "Approvals for master data changes", icon: "Shield", requiresPermissions: ["settings.org.read"] },
    ],
  },
];

/** Synonyms for settings search, keyed by href, for words that are not in a link's label or description. */
export const SETTINGS_SEARCH_KEYWORDS: Record<string, string[]> = {
  "/settings/users-roles": ["user", "users", "role", "roles", "permission", "permissions", "password", "reset password", "owner", "super admin", "admin", "access", "deactivate", "reactivate", "inactive", "staff", "login"],
  "/settings/approval-policy": ["approval", "approvals", "approver", "maker checker", "limits", "threshold", "credit note approval", "approval rules"],
  "/settings/sequences": ["numbering", "prefix", "invoice number", "document number"],
  "/settings/financial/chart-of-accounts": ["coa", "ledger", "gl", "accounts"],
  "/settings/financial/taxes": ["vat", "tax rate"],
  "/settings/tax/kenya": ["kra", "pin", "etims", "kenya"],
  "/settings/uom": ["unit", "units", "unit of measure", "packaging", "pack", "carton", "bale"],
  "/settings/products/pricing-rules": ["price", "price list", "discount", "pricing"],
  "/settings/customer-categories": ["customer group", "channel", "outlet type"],
  "/settings/branches": ["location", "site", "depot"],
  "/settings/billing": ["subscription", "seats", "plan", "invoice"],
  "/settings/org": ["company", "organisation", "organization", "name", "logo", "address", "phone"],
  "/settings/print-formats": ["print", "pdf", "invoice layout", "template", "columns", "bank details", "letterhead"],
  "/settings/compliance-documents": ["kra pin certificate", "incorporation", "kebs", "permit", "certificate", "cr12", "tax compliance"],
  "/settings/company-email": ["mailbox", "connect email", "email setup", "set up", "configure", "configuration", "gmail", "outlook", "email password", "send emails", "sending"],
  "/settings/notifications": ["email", "sms", "whatsapp", "alerts"],
  "/settings/audit-log": ["history", "who changed", "log", "audit trail"],
  "/settings/customizer/modules": ["sidebar", "menu", "enable module", "features"],
  "/settings/inventory/costing": ["fifo", "average cost", "valuation", "cost"],
  "/settings/purchasing/receiving": ["grn", "goods receipt", "receiving"],
};

function normaliseSearch(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim();
}

/** Text a settings link can be found by: label, description, group, path and synonyms. */
export function settingsLinkSearchText(link: SettingsHubLink, groupTitle = ""): string {
  return normaliseSearch(
    [
      link.label,
      link.description,
      groupTitle,
      link.href.replace(/^\/settings\/?/, "").replace(/[/-]/g, " "),
      ...(link.keywords ?? []),
      ...(link.aliases ?? []),
      ...(SETTINGS_SEARCH_KEYWORDS[link.href] ?? []),
    ].join(" "),
  );
}

/**
 * Filter settings groups by a free-text query. Every word in the query must match somewhere
 * (label, description, group, path or synonyms). An empty query returns the groups unchanged.
 */
export function filterSettingsHubGroups<G extends SettingsHubGroup>(groups: G[], query: string): G[] {
  const words = normaliseSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        const text = settingsLinkSearchText(link, group.title);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.links.length > 0);
}

/** Settings links as ⌘K palette entries (caller passes groups already filtered for this session). */
export function settingsHubCommandItems(groups: SettingsHubGroup[]) {
  return groups.flatMap((group) =>
    group.links.map((link) => ({
      id: `nav-settings-${link.href.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-")}`,
      label: link.label,
      group: "nav" as const,
      href: link.href,
      icon: link.icon,
      aliases: link.aliases,
      keywords: ["settings", group.title.toLowerCase(), ...(link.keywords ?? []), ...(SETTINGS_SEARCH_KEYWORDS[link.href] ?? [])],
      _breadcrumb: `Settings › ${group.title}`,
    })),
  );
}
