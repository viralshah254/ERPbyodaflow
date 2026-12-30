/**
 * Industry template schema — config-driven, scalable.
 * Adding a new industry = add one entry to the registry; no nav rewrites.
 */

export type TemplateOrgType = "MANUFACTURER" | "DISTRIBUTOR" | "RETAIL";

export type ModuleKey =
  | "dashboard"
  | "masters"
  | "inventory"
  | "sales"
  | "purchasing"
  | "pricing"
  | "finance"
  | "manufacturing"
  | "distribution"
  | "franchise"
  | "retail"
  | "crm"
  | "projects"
  | "payroll"
  | "reports"
  | "automation"
  | "analytics"
  | "settings"
  | "docs";

/** Feature flags gating nav items and capabilities */
export type FeatureFlagKey =
  | "batchExpiry"
  | "approvals"
  | "costing"
  | "bomMrpWorkOrders"
  | "routesPromotionsPos"
  | "multiWarehouse"
  | "workOrders"
  | "deliveries"
  | "collections"
  | "replenishment"
  | "promotions"
  | "storePerformance"
  // Cool Catch / franchise & VAS (offerable to other customers)
  | "procurementAuditCashWeight"
  | "subcontracting"
  | "commissionEngine"
  | "vmiReplenishment"
  | "franchiseLightErp"
  | "franchiseNetworkMonitoring"
  | "franchiseNetworkAnalytics"
  | "franchiseSettlement"
  | "franchiseOutletOrdering"
  | "reverseBom"
  | "landedCostMultiCurrency"
  | "logisticsTrips"
  | "massBalanceYield"
  /** AI assistant (org-level product; off until enabled in platform / org flags) */
  | "copilot"
  /** Document lines: Qty before UOM, a unit price column, and the add-line search under the lines (Top Food). */
  | "docLinesQtyFirst"
  /** "Alt qty" print column and report column: the quantity in the product's other unit (Top Food). */
  | "alternateUomQty"
  /** Email templates per document type, several To/CC addresses when sending (Top Food). */
  | "emailTemplates"
  /** Pick & pack: rejected scans stay listed in red above Confirm until cleared (Top Food). */
  | "packWrongScanList"
  /** Pick & pack can be saved part-way as a draft and finished later (Top Food). */
  | "pickPackDraft"
  /** Open any receipt or supplier payment from its list and correct it (Top Food). */
  | "paymentEditing"
  /** History was imported from Tally, not Sage: list filters say so and Sage-only fields are hidden (Top Food). */
  | "tallyHistory"
  /** MRP plans to each product's minimum stock level, and Stock Levels shows it (Top Food). */
  | "minimumStockPlanning"
  /** Customer returns without a stock cost, from the customer and invoice, including Tally invoices (Top Food). */
  | "uncostedReturns"
  /** Statements on a schedule and signed invoices, emailed to picked customers from the company mailbox. */
  | "automaticEmails";

export type NavSectionKey =
  | "core"
  | "processing"
  | "masters"
  | "inventory"
  | "warehouse"
  | "logistics"
  | "treasury"
  | "assets"
  | "projects"
  | "intercompany"
  | "sales"
  | "sfa-sync"
  | "purchasing"
  | "pricing"
  | "distribution"
  | "franchise"
  | "retail"
  | "finance"
  | "crm"
  | "reports"
  | "automation"
  | "analytics"
  | "settings"
  | "docs"
  | "help";

/** Terminology keys — t(key) resolves from template.terminology. Align with documents/types for doc labels. */
export type TerminologyKey =
  | "customer"
  | "supplier"
  | "product"
  | "warehouse"
  | "branch"
  | "outlet"
  | "salesOrder"
  | "purchaseOrder"
  | "goodsReceipt"
  | "invoice"
  | "creditNote"
  | "debitNote"
  | "purchaseCreditNote"
  | "purchaseDebitNote"
  | "journalEntry"
  | "workOrder"
  | "bom"
  | "route"
  | "delivery"
  | "collection"
  | "replenishment"
  | "promotion"
  | "store"
  | "quote"
  | "deliveryNote"
  | "purchaseRequest"
  | "bill"
  | "franchisee"
  | "commission"
  /** Sidebar subheading + breadcrumb parent for /manufacturing/* (e.g. "Processing" on Cool-Catch, "Manufacturing" default). */
  | "processing"
  | "franchiseSecurityDeposit";

export type TerminologyOverrides = Partial<Record<TerminologyKey, string>>;

export interface DefaultKpiConfig {
  kpiId: string;
  label: string;
  order: number;
}

export interface DefaultRoleDashboardConfig {
  roleId: string;
  widgetIds: string[];
}

export interface OnboardingDefaults {
  currency: string;
  taxMode: "inclusive" | "exclusive";
  fiscalYearStartMonth: number; // 1-12
  warehouseMode: "single" | "multi";
  defaultCountry?: string;
  defaultTimezone?: string;
}

export interface IndustryTemplateDefinition {
  id: string;
  name: string;
  description: string;
  orgType: TemplateOrgType;
  /** Module keys enabled for this template */
  enabledModules: ModuleKey[];
  /** Section keys in display order; omitted sections are hidden */
  defaultNav: NavSectionKey[];
  featureFlags: Partial<Record<FeatureFlagKey, boolean>>;
  terminology: TerminologyOverrides;
  defaultKPIs: DefaultKpiConfig[];
  defaultRoleDashboards: DefaultRoleDashboardConfig[];
  onboardingDefaults: OnboardingDefaults;
  /** Icon key for lucide */
  icon: string;
  /**
   * When true, sidebar shows only sections listed in defaultNav (no appending extra sections).
   * Used for seafood / perishable vertical focused navigation.
   */
  strictNavSections?: boolean;
  /**
   * When true, dashboard hides onboarding/guided cards for a calmer ops view.
   */
  compactOperationalDashboard?: boolean;
  /**
   * When true, this template is internal/client-specific and excluded from the
   * public template selector shown in org settings.
   */
  hidden?: boolean;
}

export type TemplateId = string;
