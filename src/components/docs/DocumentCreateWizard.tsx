"use client";

import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { fetchJoyOrderRoute, type CollectionRoute } from "@/lib/api/joy-route-orders";
import { JoyOrderRouteFields } from "./JoyOrderRouteFields";
import { RouteDeliveryKindDialog } from "./RouteDeliveryKindDialog";
import { RouteReceivedAboveDialog, isReceivedAbovePlan, type ReceivedAbovePlan, type ReceivedAboveSource } from "./RouteReceivedAboveDialog";
import type { PickedSalesRep } from "@/components/sales/SfaSalesRepPicker";
import { fetchPartySiteApi, fetchPartySitesApi, newBranchHref, updatePartySiteApi, type PartySiteRow } from "@/lib/api/party-sites";
import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchHubDocument } from "@/lib/api/document-hub";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DocumentStepper } from "@/components/docs/DocumentStepper";
import { getDocTypeConfig } from "@/config/documents";
import type { DocTypeKey } from "@/config/documents/types";
import type { FormFieldConfig } from "@/config/documents/types";
import { ExplainThis } from "@/components/copilot/ExplainThis";
import { t } from "@/lib/terminology";
import { useTerminology, useOrgContextStore } from "@/stores/orgContextStore";
import { useAuthStore } from "@/stores/auth-store";
import { useCopilotStore } from "@/stores/copilot-store";
import { useCopilotFeatureEnabled } from "@/lib/copilot-feature";
import { useFinancialSettings } from "@/lib/org/useFinancialSettings";
import { formatMoney, toBase } from "@/lib/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import * as Icons from "lucide-react";
import Link from "next/link";
import { CreditNoteInvoicePicker } from "@/components/docs/CreditNoteInvoicePicker";
import { COMPLAINT_CREDIT_REASONS } from "@/lib/api/returns-policy";
import {
  creditExceedsInvoiceCover,
  creditInvoiceCover,
  invoiceInsideCreditWindow,
  type CreditInvoiceChoice,
} from "@/lib/docs/credit-note-invoices";
import {
  DocumentLineEditor,
  applyLineTax,
  type DocumentLine,
} from "@/components/docs/DocumentLineEditor";
import {
  documentLinesOperational,
  documentLinesOperationalErrorMessage,
} from "@/components/docs/document-lines-operational";
import { fetchRetailPosContextApi } from "@/lib/api/retail";
import {
  createDocumentApi,
  patchDocumentApi,
  previewDocumentPostingApi,
  searchPurchaseOrderLookupApi,
  fetchDocumentDetailApi,
  fetchDocumentListPageApi,
  fetchEligibleCreditInvoicesApi,
  uploadDocumentAttachmentApi,
  type DocumentPostingPreviewLine,
  type PurchaseOrderLookupOption,
  fetchLastPurchasePricesApi,
  type LastPurchasePrice,
} from "@/lib/api/documents";
import { DocumentGlLinesEditor } from "@/components/docs/DocumentGlLinesEditor";
import type { DocumentDetailRecord } from "@/lib/types/documents";
import {
  fetchPartyByIdApi,
  fetchPartyCreditSummaryApi,
  searchPartyLookupOptionsApi,
  searchPartyLookupPageApi,
  toPartyLookupOption,
  updatePartyApi,
  type PartyDetail,
  type PartyCreditSummary,
} from "@/lib/api/parties";
import { searchArCustomerOptionsApi } from "@/lib/api/payments";
import { fetchFranchiseOutletHqSupplier } from "@/lib/api/cool-catch";
import { fetchBranchOptions, fetchWarehouseOptions, headOfficeBranchId, type LookupOption } from "@/lib/api/lookups";
import { customerDeliveryAddressText } from "@/lib/docs/customer-delivery-address";
import {
  fetchCustomerDefaultPriceLists,
  fetchPriceListOptions,
  fetchSupplierDefaultCostLists,
  fetchPriceListByIdApi,
  fetchDailyPricesApi,
  fetchCatalogPricesApi,
  resolveCustomerPriceListApi,
  fetchTaxConfigsApi,
  resolveCustomerTaxConfigApi,
  type PricingOption,
  type TaxConfigRow,
} from "@/lib/api/pricing";
import { isBakeryTemplate, isPlantCatalogueTemplate } from "@/config/industry";
import { usesInlineQuantitySheet, sameEditableLines, storedEditableUnitPrice } from "@/lib/docs/inline-quantity-sheet";
import { useOperatingProfile } from "@/lib/fmcg/operating-profile";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import type { FmcgCatalogItem } from "@/lib/fmcg/pricing";
import { fetchSavedExchangeRateApi } from "@/lib/api/financial-settings";
import { fetchPaymentTermsApi } from "@/lib/api/payment-terms";
import { fetchCustomerCategoriesApi } from "@/lib/api/customer-categories";
import { fetchFinancialTaxesApi } from "@/lib/api/financial-taxes";
import { hydrateProductsFromApi, listProducts } from "@/lib/data/products.repo";
import {
  fetchProductPackagingApi,
  fetchDocumentProductDataApi,
  fetchProductPricingApi,
} from "@/lib/api/product-master";
import type { ProductPackaging, ProductPrice } from "@/lib/products/pricing-types";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteDocumentDraftApi } from "@/lib/api/document-drafts";
import { isApiConfigured } from "@/lib/api/client";
import { checkStockApi } from "@/lib/api/inventory-stock";
import { toast } from "sonner";
import { QuickAddCustomerSheet } from "@/components/customers/QuickAddCustomerSheet";
import { CustomerLink } from "@/components/customers/CustomerLink";
import { QuickAddSupplierSheet } from "@/components/suppliers/QuickAddSupplierSheet";
import { OdaflowSalesOrderCorrectionDialog } from "@/components/integrations/OdaflowSalesOrderCorrectionDialog";
import { isOdaflowSalesOrder } from "@/lib/odaflow/sales-order-source";
import {
  filterUnconfirmedOdaflowChanges,
  mergeOdaflowMappingCorrections,
  type OdaflowEditChangePreview,
  type OdaflowMappingCorrectionsPayload,
} from "@/lib/odaflow-mapping-corrections";

/** Client-side mirror of backend fulfilment warehouse ranking within a branch. */
function suggestWarehouseForBranch(warehouses: LookupOption[], branchId: string | undefined): string | undefined {
  const bid = branchId?.trim();
  if (!bid) return undefined;
  const inBranch = warehouses.filter((w) => w.branchId === bid);
  if (!inBranch.length) return undefined;
  const rank = (w: LookupOption) => {
    const L = w.label.toUpperCase();
    if (L.includes("HQ")) return 0;
    if (L.includes("MAIN")) return 1;
    return 2;
  };
  return [...inBranch].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    return a.label.localeCompare(b.label);
  })[0]?.id;
}

const schema = z.object({
  date: z.string().min(1, "Date is required"),
  party: z.string().optional(),
  reference: z.string().optional(),
  supplierInvoiceNumber: z.string().optional(),
  supplierCuInvoiceNumber: z.string().optional(),
  branch: z.string().optional(),
  dueDate: z.string().optional(),
  poRef: z.string().optional(),
  customerLpoNumber: z.string().optional(),
  warehouse: z.string().optional(),
  linesCount: z.number().optional(),
  linesAreTaxInclusive: z.boolean().optional(),
  currency: z.string().optional(),
  exchangeRate: z.number().optional(),
  fxDate: z.string().optional(),
  totalAmount: z.number().optional(),
});

type FormValues = z.infer<typeof schema>;

/**
 * Stored `exchangeRate` on documents is always **base per 1 unit of document currency**
 * (e.g. KES per 1 UGX) so `baseAmount = foreignAmount * exchangeRate`.
 * Users often think in **document per 1 base** (e.g. UGX per 1 KES); that is the inverse.
 */
/** The invoices an existing credit note covers, as picker choices. Falls back to its source invoice. */
function editCreditInvoiceSeed(doc: DocumentDetailRecord, baseCurrency: string): CreditInvoiceChoice[] {
  const rows = doc.coveredInvoices?.length
    ? doc.coveredInvoices
    : doc.sourceDocument?.typeKey === "invoice"
      ? [doc.sourceDocument]
      : [];
  return rows
    .filter((row) => row.typeKey === "invoice" && row.id)
    .map((row) => {
      const total = typeof row.total === "number" && Number.isFinite(row.total) ? row.total : doc.total ?? 0;
      return {
        id: row.id,
        number: row.number,
        date: (row.date ?? "").slice(0, 10),
        total,
        // Until refreshed, assume the invoice still covers at least this credit.
        remaining: Math.max(total, doc.total ?? 0),
        currency: ("currency" in row ? String(row.currency ?? "") : "") || doc.currency || baseCurrency,
      };
    });
}

function storedRateFromDocPerBase(docPerBase: number): number {
  if (!Number.isFinite(docPerBase) || docPerBase <= 0) return 1;
  return 1 / docPerBase;
}

function getDefaultValues(baseCurrency: string): FormValues {
  const today = todayNairobiYmd();
  return {
    date: today,
    party: "",
    reference: "",
    supplierInvoiceNumber: "",
    supplierCuInvoiceNumber: "",
    branch: "",
    dueDate: "",
    poRef: "",
    customerLpoNumber: "",
    warehouse: "",
    linesCount: 0,
    linesAreTaxInclusive: false,
    currency: baseCurrency,
    exchangeRate: 1,
    fxDate: today,
    totalAmount: 0,
  };
}

const SHIP_TO_MAIN_ID = "__main__";
const SHIP_TO_PAGE_SIZE = 10;

function shipToOption(site: PartySiteRow) {
  const description = [site.address?.line1, site.address?.city, site.address?.region].filter(Boolean).join(", ");
  return {
    id: site.id,
    label: site.code ? `${site.name} · ${site.code}` : site.name,
    description: description || undefined,
  };
}

function fieldIdToKey(id: string): keyof FormValues {
  const map: Record<string, keyof FormValues> = {
    date: "date",
    customer: "party",
    supplier: "party",
    branch: "branch",
    dueDate: "dueDate",
    poRef: "poRef",
    reference: "reference",
    supplierInvoiceNumber: "supplierInvoiceNumber",
    supplierCuInvoiceNumber: "supplierCuInvoiceNumber",
    warehouse: "warehouse",
    currency: "currency",
    exchangeRate: "exchangeRate",
    fxDate: "fxDate",
  };
  return (map[id] ?? "reference") as keyof FormValues;
}

/** Isolated so hooks run in a component that always calls them in a fixed order (not inside parent branches). */
function PartyEntityField({
  field,
  form,
  role,
  selectedPartyOption,
  onCreateNewCustomer,
  onCreateNewSupplier,
  fmcgOrg = false,
}: {
  field: FormFieldConfig;
  form: ReturnType<typeof useForm<FormValues>>;
  role: "customer" | "supplier";
  selectedPartyOption?: { id: string; label: string; description?: string } | null;
  onCreateNewCustomer?: (searchQuery: string) => void;
  onCreateNewSupplier?: (searchQuery: string) => void;
  fmcgOrg?: boolean;
}) {
  const key = fieldIdToKey(field.id);

  /** Stable reference required: AsyncSearchableSelect effect depends on loadOptions; inline arrows retrigger search every parent render. */
  const loadPartyLookupOptions = React.useCallback(
    (query: string, page?: { cursor: string | null }) =>
      searchPartyLookupPageApi({
        role,
        status: "ACTIVE",
        search: query,
        limit: 50,
        cursor: page?.cursor ?? "0",
      }),
    [role]
  );

  const loadOptions =
    role === "customer" && !fmcgOrg ? searchArCustomerOptionsApi : loadPartyLookupOptions;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <Label>
          {field.label}
          {field.required ? " *" : ""}
        </Label>
        <ExplainThis
          prompt={`Explain: ${field.label} in document context.`}
          label={`Explain ${field.label}`}
        />
      </div>
      <AsyncSearchableSelect
        key={`party-${role}`}
        value={(form.watch(key) as string | undefined) || ""}
        onValueChange={(value) => form.setValue(key, value)}
        loadOptions={loadOptions}
        selectedOption={selectedPartyOption}
        placeholder={`Select ${field.label.toLowerCase()}`}
        searchPlaceholder="Type name, code, phone, or email"
        emptyMessage={`No ${field.label.toLowerCase()}s found.`}
        recentStorageKey={role === "customer" ? "lookup:recent-customers" : "lookup:recent-suppliers"}
        onCreateNew={role === "customer" ? onCreateNewCustomer : onCreateNewSupplier}
        createNewLabel={role === "customer" ? "Add new customer" : "Add new supplier"}
      />
      {form.formState.errors[key] && (
        <p className="text-sm text-destructive">
          {form.formState.errors[key]?.message as string}
        </p>
      )}
      {role === "customer" && selectedPartyOption?.id ? (
        <CustomerLink id={selectedPartyOption.id} name="Open customer record" className="text-xs" />
      ) : null}
    </div>
  );
}

function WarehouseField({
  field,
  form,
  options = [],
  branchId,
  selectedWarehouseOption,
  optionsLoading = false,
  onCreateNewWarehouse,
  hint,
}: {
  field: FormFieldConfig;
  form: ReturnType<typeof useForm<FormValues>>;
  options?: LookupOption[];
  branchId?: string;
  selectedWarehouseOption?: { id: string; label: string } | null;
  optionsLoading?: boolean;
  onCreateNewWarehouse?: () => void;
  hint?: string;
}) {
  const key = fieldIdToKey(field.id);

  const branchWarehouses = React.useMemo(() => {
    if (!branchId?.trim()) return options;
    const inBranch = options.filter((w) => w.branchId === branchId);
    return inBranch.length ? inBranch : options;
  }, [branchId, options]);

  const loadWarehouseOptions = React.useCallback(
    async (query: string) => {
      const q = query.trim().toLowerCase();
      const filtered = q
        ? branchWarehouses.filter((option) => option.label.toLowerCase().includes(q))
        : branchWarehouses;
      return filtered.map((option) => ({ id: option.id, label: option.label }));
    },
    [branchWarehouses]
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <Label>
          {field.label}
          {field.required ? " *" : ""}
        </Label>
        <ExplainThis
          prompt={`Explain: ${field.label} in document context.`}
          label={`Explain ${field.label}`}
        />
      </div>
      <AsyncSearchableSelect
        value={(form.watch(key) as string | undefined) || ""}
        onValueChange={(value) => form.setValue(key, value, { shouldDirty: true })}
        loadOptions={loadWarehouseOptions}
        selectedOption={selectedWarehouseOption}
        placeholder={optionsLoading ? "Loading warehouses…" : `Select ${field.label.toLowerCase()}`}
        searchPlaceholder="Search warehouses…"
        emptyMessage={
          branchId
            ? "No warehouses for this branch — add one or choose another branch."
            : "No warehouses found."
        }
        disabled={optionsLoading}
        allowClear={!field.required}
        searchDebounceMs={0}
        recentStorageKey="lookup:recent-warehouses"
        onCreateNew={onCreateNewWarehouse}
        createNewLabel="Add warehouse"
        reloadToken={`${branchId ?? ""}:${branchWarehouses.length}:${optionsLoading ? "loading" : "ready"}`}
      />
      {form.formState.errors[key] && (
        <p className="text-sm text-destructive">
          {form.formState.errors[key]?.message as string}
        </p>
      )}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function RenderField({
  field,
  form,
  options,
  selectedPartyOption,
  selectedWarehouseOption,
  warehouseOptionsLoading = false,
  branchId,
  onCreateNewCustomer,
  onCreateNewSupplier,
  onCreateNewWarehouse,
  fmcgOrg = false,
  hint,
}: {
  field: FormFieldConfig;
  form: ReturnType<typeof useForm<FormValues>>;
  options?: LookupOption[];
  selectedPartyOption?: { id: string; label: string; description?: string } | null;
  selectedWarehouseOption?: { id: string; label: string } | null;
  warehouseOptionsLoading?: boolean;
  branchId?: string;
  onCreateNewCustomer?: (searchQuery: string) => void;
  onCreateNewSupplier?: (searchQuery: string) => void;
  onCreateNewWarehouse?: () => void;
  fmcgOrg?: boolean;
  hint?: string;
}) {
  const key = fieldIdToKey(field.id);
  const isDate = field.type === "date";
  const isNum = field.type === "number";
  const isPartyEntity = field.type === "entity" && (field.id === "customer" || field.id === "supplier");
  const isWarehouseField = field.id === "warehouse";
  const hasOptions = Boolean(options?.length) && (field.type === "entity" || field.type === "select");

  if (isWarehouseField) {
    return (
      <WarehouseField
        field={field}
        form={form}
        options={options}
        branchId={branchId}
        selectedWarehouseOption={selectedWarehouseOption}
        optionsLoading={warehouseOptionsLoading}
        onCreateNewWarehouse={onCreateNewWarehouse}
        hint={hint}
      />
    );
  }

  if (isPartyEntity) {
    const role = field.id === "supplier" ? "supplier" : "customer";
    return (
      <PartyEntityField
        field={field}
        form={form}
        role={role}
        selectedPartyOption={selectedPartyOption}
        onCreateNewCustomer={onCreateNewCustomer}
        onCreateNewSupplier={onCreateNewSupplier}
        fmcgOrg={fmcgOrg}
      />
    );
  }

  if (field.type === "entity" && hasOptions) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <Label>
            {field.label}
            {field.required ? " *" : ""}
          </Label>
          <ExplainThis
            prompt={`Explain: ${field.label} in document context.`}
            label={`Explain ${field.label}`}
          />
        </div>
        <SearchableSelect
          value={(form.watch(key) as string | undefined) || ""}
          onValueChange={(value) => form.setValue(key, value)}
          options={options?.map((option) => ({ id: option.id, label: option.label })) ?? []}
          placeholder={`Select ${field.label.toLowerCase()}`}
          searchPlaceholder={`Type to search ${field.label.toLowerCase()}`}
        />
        {form.formState.errors[key] && (
          <p className="text-sm text-destructive">
            {form.formState.errors[key]?.message as string}
          </p>
        )}
      </div>
    );
  }

  if (hasOptions) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <Label>
            {field.label}
            {field.required ? " *" : ""}
          </Label>
          <ExplainThis
            prompt={`Explain: ${field.label} in document context.`}
            label={`Explain ${field.label}`}
          />
        </div>
        <SearchableSelect
          value={(form.watch(key) as string | undefined) || ""}
          onValueChange={(value) => form.setValue(key, value)}
          options={options?.map((option) => ({ id: option.id, label: option.label })) ?? []}
          placeholder={`Select ${field.label.toLowerCase()}`}
          searchPlaceholder={`Type to search ${field.label.toLowerCase()}`}
        />
        {form.formState.errors[key] && (
          <p className="text-sm text-destructive">
            {form.formState.errors[key]?.message as string}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <Label>
          {field.label}
          {field.required ? " *" : ""}
        </Label>
        <ExplainThis
          prompt={`Explain: ${field.label} in document context.`}
          label={`Explain ${field.label}`}
        />
      </div>
      <Input
        type={isDate ? "date" : isNum ? "number" : "text"}
        placeholder={
          field.id === "supplierCuInvoiceNumber"
            ? "CU number on the supplier tax invoice"
            : field.id === "supplierInvoiceNumber"
              ? "Invoice number on the supplier tax invoice"
              : field.type === "entity"
                ? "Search or enter"
                : field.type === "select"
                  ? "Select..."
                  : undefined
        }
        {...form.register(key)}
      />
      {form.formState.errors[key] && (
        <p className="text-sm text-destructive">
          {form.formState.errors[key]?.message as string}
        </p>
      )}
    </div>
  );
}

interface DocumentCreateWizardProps {
  type: string;
  /** Pre-link a GRN to this PO id (hydrated from ?poId= URL param). */
  initialPoId?: string;
  /** New bill from GRN (?grnId=): prefills supplier and lines from the receipt. */
  initialGrnId?: string;
  /** When set, the wizard runs in edit mode: pre-fills from this document and PATCHes on save. */
  mode?: "create" | "edit";
  existingDocument?: DocumentDetailRecord;
  /** Route order for a delivery-note-first customer not yet delivered: what this edit is. Sent with the save. */
  routeDeliveryKind?: "GOODS_RECEIVED" | "CORRECTION";
  /** Ask on save whether the edit is a normal edit or the goods received note (Naivas, after Create, before delivery). */
  askRouteDeliveryKind?: { deliveryNoteNumber: string };
}

const STEPS = [
  { id: "header", label: "Header" },
  { id: "lines", label: "Lines" },
  { id: "review", label: "Review & Submit" },
] as const;

const EDIT_AUTOSAVE_DEBOUNCE_MS = 1500;

export function DocumentCreateWizard({
  type,
  initialPoId,
  initialGrnId,
  mode = "create",
  existingDocument,
  routeDeliveryKind,
  askRouteDeliveryKind,
}: DocumentCreateWizardProps) {
  const isEditMode = mode === "edit" && !!existingDocument;
  const router = useRouter();
  const wizardSearchParams = useSearchParams();
  const scanId = wizardSearchParams.get("scanId");
  /** "Edit lines" opens the editor on the lines step, not the header. */
  const startOnLines = wizardSearchParams.get("step") === "lines";
  const terminology = useTerminology();
  const orgRole = useOrgContextStore((s) => s.orgRole);
  const templateId = useOrgContextStore((s) => s.templateId);
  const fmcgOrg = isFmcgOrg(templateId);
  const bakeryCreditNotes = type === "credit-note" && isBakeryTemplate(templateId);
  const fmcgPurchaseDoc =
    fmcgOrg && (type === "purchase-order" || type === "grn" || type === "bill");
  const plantCatalogue = isPlantCatalogueTemplate(templateId);
  const isOdaflowFmcgEdit =
    isEditMode &&
    type === "sales-order" &&
    fmcgOrg &&
    isOdaflowSalesOrder(existingDocument);
  const copilotEnabled = useCopilotFeatureEnabled();
  const openDrawer = useCopilotStore((s) => s.openDrawer);
  const { settings: financialSettings } = useFinancialSettings();
  const baseCurrency = financialSettings.baseCurrency;
  const currentOrgId = useAuthStore((s) => s.org?.orgId);
  const operatingProfile = useOperatingProfile(currentOrgId);
  /** Route dispatch: the sales order's store is the delivery route the goods are going to. */
  const routeDeliveryStore = operatingProfile.routeDispatch && type === "sales-order";
  const joyRouteOrderEnabled = routeDeliveryStore && operatingProfile.routeCollectionsEnabled;
  const config = getDocTypeConfig(type);
  const requiredPartyLabel = config?.createFormSections.find((section) => section.id === "header")?.fields.find((field) => field.required && (field.id === "customer" || field.id === "supplier"))?.label;
  const label = config ? t(config.termKey, terminology) : type;

  const isHqDoc = orgRole === "FRANCHISEE" && (type === "purchase-order" || type === "purchase-request");
  const [step, setStep] = React.useState(isHqDoc ? 2 : 1);
  const [maxStepReached, setMaxStepReached] = React.useState(isHqDoc ? 2 : 1);
  const editAutosaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const editHydratedRef = React.useRef(false);
  const odaflowBaselineRef = React.useRef<{
    partyId: string;
    partyLabel: string;
    lines: Record<
      string,
      { productId: string; label: string; odaflowProductId?: string; odaflowProductName?: string }
    >;
  } | null>(null);
  const [odaflowCorrectionOpen, setOdaflowCorrectionOpen] = React.useState(false);
  const [odaflowChangePreview, setOdaflowChangePreview] = React.useState<OdaflowEditChangePreview | null>(null);
  const [odaflowConfirmedCorrections, setOdaflowConfirmedCorrections] =
    React.useState<OdaflowMappingCorrectionsPayload>({});
  const odaflowDialogLockRef = React.useRef(false);
  const odaflowPendingRevertRef = React.useRef<{ lineIds: string[]; revertCustomer: boolean } | null>(null);
  const allowLeaveRef = React.useRef(false);
  const submitLockRef = React.useRef(false);
  /** The answer to "what is this change" for a Naivas-type delivery note, chosen in the dialog on save. */
  const chosenDeliveryKindRef = React.useRef<"GOODS_RECEIVED" | "CORRECTION" | undefined>(undefined);
  /** The customer received more than the route delivery note carried: where the user chose to take it from. */
  const receivedAboveSourceRef = React.useRef<ReceivedAboveSource | undefined>(undefined);
  /** The delivery kind of the save that asked for that choice, so the retry does not ask it again. */
  const receivedAboveKindRef = React.useRef<"GOODS_RECEIVED" | "CORRECTION" | undefined>(undefined);
  const [receivedAbovePlan, setReceivedAbovePlan] = React.useState<ReceivedAbovePlan | null>(null);
  const [deliveryKindOpen, setDeliveryKindOpen] = React.useState(false);
  const autoFilledPartyRef = React.useRef<string | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = React.useState(false);
  const pendingLeaveRef = React.useRef<string | null>(null);
  const skipEditAutosaveRef = React.useRef(false);
  const [hqSupplierName, setHqSupplierName] = React.useState<string | null>(null);
  const [lines, setLines] = React.useState<DocumentLine[]>([]);
  const usesSalesLayout = type === "sales-order" || type === "invoice";
  const bakeryOrg = isBakeryTemplate(templateId);
  const bakeryFinishedCatalogue = bakeryOrg && (type === "credit-note" || type === "invoice" || type === "delivery-note");
  const salesLayoutReady = (!usesSalesLayout && !(bakeryOrg && (type === "credit-note" || type === "delivery-note"))) || !currentOrgId || operatingProfile.ready;
  const sheetFinishedGoods = usesInlineQuantitySheet({
    type,
    fullCatalogueSheet: operatingProfile.fullCatalogueOrderSheet,
    bakery: bakeryOrg,
  });
  const lineByLine = usesSalesLayout && operatingProfile.lineItemLayout === "line_by_line";
  /** Joy's goods receipt lists raw materials and packaging by numbered page. Rows left at zero are not received. */
  const pagedReceiving = bakeryOrg && type === "grn";
  const skipEmptyQuantities = sheetFinishedGoods || lineByLine || pagedReceiving;
  const explicitSheetEdit = isEditMode && sheetFinishedGoods;
  /** Delivery note edits save once with a reason, so each save is one entry in its edit history. */
  const deliveryNoteEdit = isEditMode && type === "delivery-note";
  const submittedSalesOrderEdit = isEditMode && type === "sales-order" && !!existingDocument && existingDocument.status !== "DRAFT";
  const [editReason, setEditReason] = React.useState("");
  const [repriceExistingRevision, setRepriceExistingRevision] = React.useState(0);
  const billableLines = React.useMemo(
    () => (skipEmptyQuantities ? lines.filter((line) => line.qty > 0) : lines),
    [lines, skipEmptyQuantities]
  );
  /** PO expense lines may be saved at 0: the cost is set when the PO is edited into a bill. */
  const linesOperationalOptions = React.useMemo(
    () => ({ allowZeroPriceExpenseLines: type === "purchase-order" }),
    [type]
  );
  const linesOperational = React.useMemo(
    () => documentLinesOperational(billableLines, linesOperationalOptions),
    [billableLines, linesOperationalOptions]
  );
  const linesBlockedMessage = React.useCallback(
    (context: "continue" | "review" | "submit") =>
      skipEmptyQuantities && lines.length > 0 && billableLines.length === 0
        ? "Enter a quantity for at least one product."
        : documentLinesOperationalErrorMessage(billableLines, context, linesOperationalOptions),
    [billableLines, lines.length, skipEmptyQuantities, linesOperationalOptions]
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [invoiceCopyFile, setInvoiceCopyFile] = React.useState<File | null>(null);
  const [loadingFxRate, setLoadingFxRate] = React.useState(false);
  const [postingPreview, setPostingPreview] = React.useState<DocumentPostingPreviewLine[]>([]);
  const [loadingPostingPreview, setLoadingPostingPreview] = React.useState(false);
  const [postingPreviewError, setPostingPreviewError] = React.useState<string | null>(null);
  const [fieldOptions, setFieldOptions] = React.useState<Record<string, LookupOption[]>>({});
  const [customerDefaultPriceLists, setCustomerDefaultPriceLists] = React.useState<Record<string, string>>({});
  const [supplierDefaultCostLists, setSupplierDefaultCostLists] = React.useState<Record<string, string>>({});
  const [fallbackPriceListId, setFallbackPriceListId] = React.useState<string>("pl-retail");
  /** All available price lists for the org (for the dropdown). */
  const [priceListOptions, setPriceListOptions] = React.useState<PricingOption[]>([]);
  /** User-selected price list override for the current order; null = use the customer's default. */
  const [overridePriceListId, setOverridePriceListId] = React.useState<string | null>(null);
  /** Maps customerId → "party" | "category" to show how the default was resolved. */
  const [customerPriceListSources, setCustomerPriceListSources] = React.useState<Record<string, "party" | "category">>({});
  const [selectedPartyDetail, setSelectedPartyDetail] = React.useState<PartyDetail | null>(null);
  const [creditSummary, setCreditSummary] = React.useState<PartyCreditSummary | null>(null);
  const [creditOverrideOpen, setCreditOverrideOpen] = React.useState(false);
  const [creditOverrideReason, setCreditOverrideReason] = React.useState("");
  const [creditOverrideGranted, setCreditOverrideGranted] = React.useState(false);
  const [coveredInvoices, setCoveredInvoices] = React.useState<CreditInvoiceChoice[]>([]);
  /**
   * A credit note started from the Credit notes screen is for goods a customer complained about:
   * it is not tied to a delivery or route, so the user picks why (expiry, mould, damages) and the
   * warehouse the goods are booked into. Credits converted from an invoice do not use this screen.
   */
  const complaintCredit = bakeryCreditNotes && (!isEditMode || existingDocument?.complaintCredit === true);
  const [complaintReason, setComplaintReason] = React.useState(
    isEditMode && existingDocument?.complaintCredit ? (existingDocument.returnReason ?? "") : "",
  );
  /** Optional: the customer's own return number for this returned note. */
  const [customerReturnNumber, setCustomerReturnNumber] = React.useState(
    isEditMode && existingDocument?.complaintCredit ? (existingDocument.customerReturnNumber ?? "") : "",
  );
  const [paymentTermsNameById, setPaymentTermsNameById] = React.useState<Record<string, string>>({});
  const [customerCategoryNameById, setCustomerCategoryNameById] = React.useState<Record<string, string>>({});
  const [taxCodes, setTaxCodes] = React.useState<Array<{ id: string; code: string; name: string; rate: number }>>([]);
  /** FMCG tax tags (VAT configurations). */
  const [taxConfigOptions, setTaxConfigOptions] = React.useState<TaxConfigRow[]>([]);
  const [overrideTaxConfigId, setOverrideTaxConfigId] = React.useState<string | null>(null);
  const [resolvedTaxConfigId, setResolvedTaxConfigId] = React.useState<string | null>(null);
  const [taxConfigSource, setTaxConfigSource] = React.useState<"party" | "org" | "first" | null>(null);
  // Org-level default tax: KE-VAT0 for the Cool Catch org.
  const DEFAULT_TAX_ORG_ID = "ada28a32-8d06-4559-be60-add8d1ab038f";
  const DEFAULT_TAX_CODE = "KE-VAT0";
  const effectiveTaxConfigId = overrideTaxConfigId ?? resolvedTaxConfigId;
  const effectiveTaxConfig = React.useMemo(
    () => taxConfigOptions.find((t) => t.id === effectiveTaxConfigId) ?? null,
    [taxConfigOptions, effectiveTaxConfigId]
  );
  const defaultLineTaxCodeId = React.useMemo(() => {
    if (fmcgOrg && effectiveTaxConfig?.taxCodeId) return effectiveTaxConfig.taxCodeId;
    if (currentOrgId !== DEFAULT_TAX_ORG_ID) return undefined;
    return taxCodes.find((t) => t.code === DEFAULT_TAX_CODE)?.id;
  }, [currentOrgId, taxCodes, fmcgOrg, effectiveTaxConfig?.taxCodeId]);
  /**
   * FMCG purchasing: one per-line tax choice per rate the org's tax tags use, labelled with the
   * purchase code from the old system (e.g. "3 · VAT 16%", "11 · Input Tax on Fuel 8%").
   * Tags sharing a rate (VAT 16% inclusive / exclusive) collapse into one option; the
   * Tax bracket still decides inclusive vs exclusive for the whole document.
   */
  const purchaseLineTaxOptions = React.useMemo(() => {
    if (!fmcgPurchaseDoc) return [];
    const byTaxCode = new Map<string, TaxConfigRow[]>();
    for (const tag of taxConfigOptions) {
      if (!tag.taxCodeId) continue;
      byTaxCode.set(tag.taxCodeId, [...(byTaxCode.get(tag.taxCodeId) ?? []), tag]);
    }
    return [...byTaxCode.entries()]
      .map(([taxCodeId, tags]) => {
        const rate = tags[0].rate;
        const code = tags.map((t) => t.externalPurchaseCode?.trim()).find(Boolean) ?? "";
        const baseName = tags.length > 1 ? `VAT ${rate}%` : tags[0].name;
        const name = baseName.includes("%") || rate === 0 ? baseName : `${baseName} ${rate}%`;
        return { taxCodeId, label: code ? `${code} · ${name}` : name, sortKey: code, rate };
      })
      .sort((a, b) => {
        const an = Number(a.sortKey);
        const bn = Number(b.sortKey);
        if (a.sortKey && b.sortKey && Number.isFinite(an) && Number.isFinite(bn) && an !== bn) return an - bn;
        if (Boolean(a.sortKey) !== Boolean(b.sortKey)) return a.sortKey ? -1 : 1;
        return b.rate - a.rate || a.label.localeCompare(b.label);
      })
      .map(({ taxCodeId, label }) => ({ taxCodeId, label }));
  }, [fmcgPurchaseDoc, taxConfigOptions]);
  const [packagingByProductId, setPackagingByProductId] = React.useState<Record<string, Awaited<ReturnType<typeof fetchProductPackagingApi>>>>({});
  const [pricingByProductId, setPricingByProductId] = React.useState<Record<string, Awaited<ReturnType<typeof fetchProductPricingApi>>>>({});
  const [costPricingByProductId, setCostPricingByProductId] = React.useState<Record<string, ProductPrice[]>>({});
  const [dailyPricesByProductId, setDailyPricesByProductId] = React.useState<Record<string, { effectivePrice: number | null; isStale: boolean; fallbackDate?: string | null }>>({});
  const [catalogPricesByProductId, setCatalogPricesByProductId] = React.useState<Record<string, number>>({});
  const [fmcgCatalogByProductId, setFmcgCatalogByProductId] = React.useState<Record<string, FmcgCatalogItem>>({});
  const [dailyPriceStaleCount, setDailyPriceStaleCount] = React.useState(0);
  const [dailyPriceListName, setDailyPriceListName] = React.useState("");
  const [linkedPoId, setLinkedPoId] = React.useState<string | null>(() =>
    type === "grn" && initialPoId ? initialPoId : null
  );
  /** For supplier bill: linked upstream doc for create payload (PO or GRN). */
  const [linkedSupplierBillId, setLinkedSupplierBillId] = React.useState<string | null>(null);
  const [billSourceLink, setBillSourceLink] = React.useState<{
    id: string;
    typeKey: "purchase-order" | "grn";
  } | null>(null);
  const [linkedPoOption, setLinkedPoOption] = React.useState<PurchaseOrderLookupOption | null>(null);
  const [showQuickAddCustomer, setShowQuickAddCustomer] = React.useState(false);
  const [quickAddInitialName, setQuickAddInitialName] = React.useState("");
  const [showQuickAddSupplier, setShowQuickAddSupplier] = React.useState(false);
  const [quickAddSupplierInitialName, setQuickAddSupplierInitialName] = React.useState("");
  const [loadingPo, setLoadingPo] = React.useState(false);
  const [branchWarehouseReady, setBranchWarehouseReady] = React.useState(false);
  const [partyDetailLoading, setPartyDetailLoading] = React.useState(false);
  const [lineCatalogReady, setLineCatalogReady] = React.useState(true);
  const [linePackagingReady, setLinePackagingReady] = React.useState(true);
  const [salesPricingReady, setSalesPricingReady] = React.useState(true);
  const [linesLoadingUiActive, setLinesLoadingUiActive] = React.useState(false);
  const [linesLoadProgress, setLinesLoadProgress] = React.useState(0);
  const packagingByProductIdRef = React.useRef(packagingByProductId);
  const pricingByProductIdRef = React.useRef(pricingByProductId);
  packagingByProductIdRef.current = packagingByProductId;
  pricingByProductIdRef.current = pricingByProductId;
  /** Resolve GRN warehouse after warehouse options load (PO may have branchId but no warehouseId). */
  const pendingGrnWarehouseFromPoRef = React.useRef<{ warehouseId?: string; branchId?: string } | null>(null);
  /** Apply retail POS primary warehouse once for new delivery notes when warehouse is unset. */
  const deliveryNoteWarehouseDefaultAppliedRef = React.useRef(false);
  const defaults = React.useMemo(
    () => getDefaultValues(baseCurrency),
    [baseCurrency]
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });

  const applyTaxConfigToLines = React.useCallback(
    (cfg: TaxConfigRow | null, codes: typeof taxCodes) => {
      if (!cfg) return;
      form.setValue("linesAreTaxInclusive", cfg.pricesAreTaxInclusive);
      setLines((prev) => {
        if (prev.length === 0) return prev;
        return prev.map((l) => {
          const merged = { ...l, taxCodeId: l.taxCodeId || cfg.taxCodeId };
          const taxed = applyLineTax(merged, codes, cfg.pricesAreTaxInclusive);
          return { ...merged, tax: taxed.tax, amount: taxed.amount };
        });
      });
    },
    [form]
  );

  const watchedBranch = form.watch("branch");
  const selectedPartyId = form.watch("party");
  const creditNoteDate = form.watch("date");
  const coveredPartyRef = React.useRef(selectedPartyId);
  React.useEffect(() => {
    if (!bakeryCreditNotes) return;
    if (coveredPartyRef.current === selectedPartyId) return;
    coveredPartyRef.current = selectedPartyId;
    setCoveredInvoices([]);
  }, [bakeryCreditNotes, selectedPartyId]);
  React.useEffect(() => {
    if (!bakeryCreditNotes || !creditNoteDate) return;
    setCoveredInvoices((prev) => prev.filter((row) => invoiceInsideCreditWindow(row.date, creditNoteDate)));
  }, [bakeryCreditNotes, creditNoteDate]);
  const showShipTo = ["sales-order", "invoice", "delivery-note"].includes(type);
  const [deliverySiteError, setDeliverySiteError] = React.useState("");
  const [deliverySiteSelection, setDeliverySiteSelection] = React.useState<{ partyId: string; id: string | null }>();
  const [shipToListVersion, setShipToListVersion] = React.useState(0);
  const [shipAddressSaving, setShipAddressSaving] = React.useState(false);
  const [shipAddressDraft, setShipAddressDraft] = React.useState<{
    partyId: string;
    siteKey: string;
    text: string;
    dirty: boolean;
  } | null>(null);
  const shipAddressSavedRef = React.useRef("");
  const shipToPartyRef = React.useRef(selectedPartyId);
  shipToPartyRef.current = selectedPartyId;
  const shipToCacheRef = React.useRef<Map<string, PartySiteRow>>(new Map());
  const [resolvedShipTo, setResolvedShipTo] = React.useState<{ partyId: string; site: PartySiteRow } | null>(null);
  const selectedDeliverySite = deliverySiteSelection?.partyId === selectedPartyId
    ? deliverySiteSelection?.id
    : existingDocument?.partyId === selectedPartyId ? existingDocument?.shipToSiteId : undefined;
  const pickedShipTo = resolvedShipTo && resolvedShipTo.partyId === selectedPartyId && resolvedShipTo.site.id === selectedDeliverySite
    ? resolvedShipTo.site
    : undefined;
  const selectedShipToOption = React.useMemo(() => {
    if (!selectedDeliverySite) return { id: SHIP_TO_MAIN_ID, label: "Customer’s main address" };
    if (pickedShipTo) return shipToOption(pickedShipTo);
    return { id: selectedDeliverySite, label: "Saved delivery location" };
  }, [pickedShipTo, selectedDeliverySite]);
  const loadShipToOptions = React.useCallback(async (query: string, page?: { cursor: string | null }) => {
    const partyId = selectedPartyId;
    if (!partyId || !isApiConfigured()) return { options: [], nextCursor: null };
    const cursor = page?.cursor && page.cursor !== "0" ? page.cursor : undefined;
    try {
      const result = await fetchPartySitesApi({
        partyId,
        status: "ACTIVE",
        search: query.trim() || undefined,
        limit: SHIP_TO_PAGE_SIZE,
        cursor,
      });
      if (shipToPartyRef.current !== partyId) return { options: [], nextCursor: null };
      for (const site of result.items) shipToCacheRef.current.set(site.id, site);
      setDeliverySiteError("");
      const options = result.items.map(shipToOption);
      const mainLabel = "Customer’s main address";
      const mainAddress = selectedPartyDetail?.id === partyId
        ? customerDeliveryAddressText(selectedPartyDetail.address)
        : "";
      const q = query.trim().toLowerCase();
      const mainMatches = !q
        || mainLabel.toLowerCase().includes(q)
        || mainAddress.toLowerCase().includes(q);
      if (!cursor && mainMatches) {
        options.unshift({
          id: SHIP_TO_MAIN_ID,
          label: mainLabel,
          description: mainAddress || "Address on the customer record",
        });
      }
      return { options, nextCursor: result.nextCursor };
    } catch {
      if (shipToPartyRef.current === partyId) setDeliverySiteError("Delivery locations could not load.");
      return { options: [], nextCursor: null };
    }
  }, [selectedPartyId, selectedPartyDetail]);
  const shipSiteKey = selectedDeliverySite ?? SHIP_TO_MAIN_ID;
  const shipAddressDraftForSelection = shipAddressDraft
    && shipAddressDraft.partyId === selectedPartyId
    && shipAddressDraft.siteKey === shipSiteKey
    ? shipAddressDraft
    : null;
  const savedShipDocument = existingDocument?.partyId === selectedPartyId ? existingDocument : undefined;
  const savedShipAddress = savedShipDocument
    && (savedShipDocument.shipToSiteId ?? null) === (selectedDeliverySite ?? null)
    ? (savedShipDocument.deliveryAddress?.trim() ?? "")
    : "";
  const partyForShip = selectedPartyDetail && selectedPartyDetail.id === selectedPartyId ? selectedPartyDetail : null;
  const locationAddress = selectedDeliverySite
    ? customerDeliveryAddressText(pickedShipTo?.address)
    : customerDeliveryAddressText(partyForShip?.address);
  const shipAddressText = shipAddressDraftForSelection
    ? shipAddressDraftForSelection.text
    : (savedShipAddress || locationAddress);
  const shipAddressTextRef = React.useRef("");
  shipAddressTextRef.current = shipAddressText;
  const hasDeliverySiteChange = deliverySiteSelection?.partyId === selectedPartyId &&
    deliverySiteSelection?.id !== (existingDocument?.shipToSiteId ?? null);

  React.useEffect(() => {
    shipToCacheRef.current.clear();
    setResolvedShipTo(null);
    setDeliverySiteError("");
    setShipAddressDraft(null);
    shipAddressSavedRef.current = "";
  }, [selectedPartyId]);

  React.useEffect(() => {
    if (!showShipTo || !shipAddressDraftForSelection?.dirty || !selectedPartyId) return;
    const text = shipAddressDraftForSelection.text.trim();
    if (!text || text === locationAddress.trim()) return;
    const partyId = selectedPartyId;
    const siteId = selectedDeliverySite ?? null;
    const siteKey = shipSiteKey;
    const saveKey = `${partyId}:${siteKey}:${text}`;
    if (shipAddressSavedRef.current === saveKey) return;
    const country = siteId
      ? pickedShipTo?.address?.country
      : selectedPartyDetail?.id === partyId ? selectedPartyDetail.address?.country : undefined;
    const address = { line1: text, ...(country ? { country } : {}) };
    const timer = window.setTimeout(() => {
      if (shipToPartyRef.current !== partyId) return;
      shipAddressSavedRef.current = saveKey;
      setShipAddressSaving(true);
      const save = siteId
        ? updatePartySiteApi(siteId, { address }).then((site) => {
            if (shipToPartyRef.current !== partyId || site.partyId !== partyId) return;
            shipToCacheRef.current.set(site.id, site);
            setResolvedShipTo({ partyId, site });
          })
        : updatePartyApi(partyId, { address }).then(() => {
            if (shipToPartyRef.current !== partyId) return;
            setSelectedPartyDetail((current) => current && current.id === partyId ? { ...current, address } : current);
          });
      void save
        .then(() => {
          if (shipToPartyRef.current !== partyId) return;
          setShipAddressDraft((current) => current && current.partyId === partyId && current.siteKey === siteKey && current.text.trim() === text
            ? { ...current, dirty: false }
            : current);
          setDeliverySiteError("");
        })
        .catch((error: Error) => {
          if (shipAddressSavedRef.current === saveKey) shipAddressSavedRef.current = "";
          if (shipToPartyRef.current === partyId) setDeliverySiteError(error.message || "Could not save this address on the customer.");
        })
        .finally(() => {
          if (shipToPartyRef.current === partyId) setShipAddressSaving(false);
        });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    showShipTo,
    shipAddressDraftForSelection,
    locationAddress,
    selectedPartyId,
    selectedDeliverySite,
    shipSiteKey,
    pickedShipTo?.address?.country,
    selectedPartyDetail,
  ]);

  // New branches are made on the Branches page (one list shared with SFA), in a new tab.
  // Coming back to this tab reloads the Ship to list so the new branch is there.
  const openNewBranch = React.useCallback((query: string) => {
    if (!selectedPartyId) return;
    window.open(newBranchHref(selectedPartyId, query), "_blank", "noopener");
  }, [selectedPartyId]);
  React.useEffect(() => {
    if (!showShipTo || !selectedPartyId) return;
    const reload = () => setShipToListVersion((version) => version + 1);
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [showShipTo, selectedPartyId]);

  React.useEffect(() => {
    if (!showShipTo || !selectedPartyId || !selectedDeliverySite || !isApiConfigured()) return;
    const cached = shipToCacheRef.current.get(selectedDeliverySite);
    if (cached?.partyId === selectedPartyId) {
      setResolvedShipTo({ partyId: selectedPartyId, site: cached });
      return;
    }
    const partyId = selectedPartyId;
    const siteId = selectedDeliverySite;
    let active = true;
    void fetchPartySiteApi(siteId)
      .then((site) => {
        if (!active || shipToPartyRef.current !== partyId || site.partyId !== partyId) return;
        shipToCacheRef.current.set(site.id, site);
        setResolvedShipTo({ partyId, site });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [showShipTo, selectedPartyId, selectedDeliverySite]);

  const watchedWarehouse = form.watch("warehouse");
  const orderDate = form.watch("date");
  const [deliveryDateOverride, setDeliveryDateOverride] = React.useState<string | undefined>(
    () => (mode === "edit" ? existingDocument?.joyRoute?.deliveryDate?.slice(0, 10) : undefined),
  );
  const routeDeliveryDate = deliveryDateOverride ?? orderDate;
  const routeLookupKey = JSON.stringify([selectedPartyId, selectedDeliverySite, routeDeliveryDate]);
  const [routeLookup, setRouteLookup] = React.useState<{
    key: string; routes: CollectionRoute[]; defaultRouteId?: string; saved?: boolean; error?: string;
  }>();
  const activeRouteLookup = routeLookup?.key === routeLookupKey ? routeLookup : undefined;
  const [routeSelection, setRouteSelection] = React.useState<{ key: string; routeId: string }>();
  const manualRoute = routeSelection?.key === routeLookupKey ? routeSelection : undefined;
  const availableDeliveryRoutes = React.useMemo(() => {
    if (!joyRouteOrderEnabled) return [];
    const configured = new Map<string, CollectionRoute>();
    if (activeRouteLookup && !activeRouteLookup.error) {
      for (const route of activeRouteLookup.routes ?? []) configured.set(route.id, route);
      for (const warehouse of fieldOptions.warehouse ?? []) {
        if (!configured.has(warehouse.id) && !/dispatch/i.test(warehouse.label)) {
          configured.set(warehouse.id, { id: warehouse.id, name: warehouse.label, collectors: [] });
        }
      }
    }
    const savedRouteId = isEditMode ? existingDocument?.warehouseId?.trim() : "";
    if (savedRouteId && !configured.has(savedRouteId)) {
      configured.set(savedRouteId, {
        id: savedRouteId,
        name: existingDocument?.joyRoute?.routeName || savedRouteId,
        collectors: [],
      });
    }
    return [...configured.values()];
  }, [joyRouteOrderEnabled, activeRouteLookup, fieldOptions.warehouse, isEditMode, existingDocument?.warehouseId, existingDocument?.joyRoute?.routeName]);
  /** Keep the order's route until the operator picks a different one. */
  const editRouteHoldRef = React.useRef<string | null>(
    mode === "edit" ? existingDocument?.warehouseId?.trim() || null : null,
  );
  const heldRouteId = editRouteHoldRef.current?.trim() || undefined;
  const chosenRouteId = manualRoute ? manualRoute.routeId : (heldRouteId || activeRouteLookup?.defaultRouteId);
  const activeCollectionRoute = availableDeliveryRoutes.find((route) => route.id === chosenRouteId);
  const [routeSalesRep, setRouteSalesRep] = React.useState<PickedSalesRep | null>(() => {
    const saved = mode === "edit" ? existingDocument?.joyRoute : undefined;
    return saved?.salesRepId && saved.salesRep
      ? { id: saved.salesRepId, name: saved.salesRep, phone: saved.salesRepPhone }
      : null;
  });
  const [routeTillChoice, setRouteTillChoice] = React.useState(
    () => (mode === "edit" ? existingDocument?.joyRoute?.tillNumber ?? "" : ""),
  );
  const onRouteSalesRepChange = React.useCallback((rep: PickedSalesRep | null) => {
    setRouteSalesRep(rep);
    setRouteTillChoice(rep?.tillNumber ?? "");
  }, []);
  const routeTills = React.useMemo(
    () => [...new Set([
      routeSalesRep?.tillNumber,
      ...(activeCollectionRoute?.collectors.map((row) => row.tillNumber) ?? []),
    ].filter(Boolean))],
    [activeCollectionRoute, routeSalesRep],
  );
  const routeKnownToLookup = Boolean(
    activeCollectionRoute &&
    activeRouteLookup &&
    !activeRouteLookup.error &&
    (activeRouteLookup.routes ?? []).some((route) => route.id === activeCollectionRoute.id),
  );
  const collectorTills = activeCollectionRoute?.collectors.map((row) => row.tillNumber).filter(Boolean) ?? [];
  const routeTill = routeTills.includes(routeTillChoice)
    ? routeTillChoice
    : routeSalesRep?.tillNumber && routeTillChoice === routeSalesRep.tillNumber
      ? routeTillChoice
      : collectorTills.length === 0 && /^\d{3,20}$/.test(routeTillChoice)
        ? routeTillChoice
        : routeKnownToLookup
          ? (routeTills[0] ?? "")
          : routeTillChoice;
  const routeReadyForSave = Boolean(
    activeCollectionRoute && (
      (isEditMode && existingDocument?.joyRoute) ||
      (activeRouteLookup && !activeRouteLookup.error && (
        routeKnownToLookup ||
        (fieldOptions.warehouse ?? []).some((warehouse) => warehouse.id === activeCollectionRoute.id)
      ))
    ),
  );
  const routeDispatchStore = React.useMemo(() => {
    const stores = fieldOptions.warehouse ?? [];
    return stores.find((store) => store.id === operatingProfile.dispatchWarehouseId)
      ?? stores.find((store) => /^dispatch\b/i.test(store.label) && !/damage/i.test(store.label));
  }, [fieldOptions.warehouse, operatingProfile.dispatchWarehouseId]);
  /** Route orders are picked from their route warehouse; stock is transferred there before the order.
   * Orders saved earlier against another pick store keep it when edited. */
  const legacyRouteSourceId = isEditMode && existingDocument?.warehouseId?.trim() && existingDocument.sourceWarehouseId !== existingDocument.warehouseId
    ? existingDocument.sourceWarehouseId || routeDispatchStore?.id || ""
    : null;
  const legacyRouteSourceLabel = legacyRouteSourceId === null ? null
    : (fieldOptions.warehouse ?? []).find((store) => store.id === legacyRouteSourceId)?.label ?? routeDispatchStore?.label ?? "DISPATCH";

  /** FMCG sales orders: the store the stock leaves from. Route orders take no stock check; the route's
   * loading note totals its orders and lists what to transfer before the truck loads. */
  const stockCheckStoreId = type !== "sales-order" || !fmcgOrg || !isApiConfigured() || joyRouteOrderEnabled
    ? ""
    : routeDeliveryStore
      ? routeDispatchStore?.id || ""
      : String(watchedWarehouse ?? "").trim();
  const stockCheckStoreLabel = (fieldOptions.warehouse ?? []).find((store) => store.id === stockCheckStoreId)?.label ?? "the chosen store";
  const stockCheckLines = React.useMemo(() => {
    const need = new Map<string, number>();
    for (const line of billableLines) {
      if (!line.productId) continue;
      const qty = Number(line.baseQty) > 0 ? Number(line.baseQty) : Number(line.qty);
      if (!(qty > 0)) continue;
      need.set(line.productId, (need.get(line.productId) ?? 0) + qty);
    }
    return [...need.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([productId, quantity]) => ({ productId, quantity: Math.round(quantity * 10000) / 10000 }));
  }, [billableLines]);
  const stockCheckKey = stockCheckStoreId && stockCheckLines.length
    ? JSON.stringify([stockCheckStoreId, stockCheckLines])
    : "";
  const [stockCheck, setStockCheck] = React.useState<{
    key: string;
    short: Record<string, { need: number; available: number }>;
    error?: string;
  } | null>(null);
  const [stockCheckNonce, setStockCheckNonce] = React.useState(0);
  React.useEffect(() => {
    if (!stockCheckKey) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void checkStockApi(stockCheckStoreId, stockCheckLines)
        .then((rows) => {
          if (!live) return;
          setStockCheck({
            key: stockCheckKey,
            short: Object.fromEntries(rows.map((row) => [row.productId, { need: row.need, available: row.available }])),
          });
        })
        .catch((error: unknown) => {
          if (!live) return;
          setStockCheck({
            key: stockCheckKey,
            short: {},
            error: error instanceof Error ? error.message : "Could not check stock.",
          });
        });
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockCheckKey, stockCheckNonce]);
  const stockCheckCurrent = stockCheckKey && stockCheck?.key === stockCheckKey ? stockCheck : null;
  const stockShortByProductId = stockCheckCurrent?.short;
  const stockShortCount = stockShortByProductId ? Object.keys(stockShortByProductId).length : 0;
  /** Coming back from a transfer tab: the route may hold the stock now. */
  React.useEffect(() => {
    if (!stockShortCount) return;
    const recheck = () => {
      if (document.visibilityState === "visible") setStockCheckNonce((value) => value + 1);
    };
    document.addEventListener("visibilitychange", recheck);
    return () => document.removeEventListener("visibilitychange", recheck);
  }, [stockShortCount]);
  /** Blocks saving while the store cannot cover the order, or while the latest check is still running. */
  const stockBlockReason = !stockCheckKey
    ? undefined
    : !stockCheckCurrent
      ? "Checking stock in the store…"
      : stockCheckCurrent.error
        ? `Could not check stock: ${stockCheckCurrent.error}`
        : stockShortCount > 0
          ? `${stockCheckStoreLabel} does not have enough stock for ${stockShortCount} product${stockShortCount === 1 ? "" : "s"}. Change the store or update the stock.`
          : undefined;

  React.useEffect(() => {
    if (!joyRouteOrderEnabled || !selectedPartyId || !routeDeliveryDate) return;
    let active = true;
    void Promise.resolve(fetchJoyOrderRoute(selectedPartyId, routeDeliveryDate, selectedDeliverySite))
      .then((result) => {
        if (active) setRouteLookup({
          key: routeLookupKey,
          routes: result?.routes ?? [],
          defaultRouteId: result?.defaultRouteId,
          saved: result?.saved,
        });
      })
      .catch((error) => {
        if (active) setRouteLookup({ key: routeLookupKey, routes: [], error: error.message || "Could not load delivery routes." });
      });
    return () => { active = false; };
  }, [joyRouteOrderEnabled, routeLookupKey, selectedPartyId, routeDeliveryDate, selectedDeliverySite]);

  React.useEffect(() => {
    if (!joyRouteOrderEnabled) return;
    if (activeCollectionRoute?.id) form.setValue("warehouse", activeCollectionRoute.id);
    else if (!isEditMode) form.setValue("warehouse", "");
  }, [joyRouteOrderEnabled, isEditMode, form, activeCollectionRoute?.id]);


  React.useEffect(() => {
    if (isEditMode) return;
    deleteDocumentDraftApi(type).catch(() => {});
  }, [type, isEditMode]);

  React.useEffect(() => {
    if (!scanId || isEditMode) return;
    let cancelled = false;
    void fetchHubDocument(scanId)
      .then((item) => {
        if (cancelled) return;
        if (item.fields.partyId) form.setValue("party", item.fields.partyId);
        if (item.fields.documentDate) form.setValue("date", item.fields.documentDate.slice(0, 10));
        if (item.fields.dueDate) form.setValue("dueDate", item.fields.dueDate.slice(0, 10));
        if (item.fields.currency) form.setValue("currency", item.fields.currency);
        const number = item.fields.invoiceNumber || item.fields.documentNumber;
        if (number) {
          form.setValue("supplierInvoiceNumber", number);
          form.setValue("reference", number);
        }
        if (item.fields.poReference) form.setValue("poRef", item.fields.poReference);
        if (item.fields.total != null) form.setValue("totalAmount", item.fields.total);
        const scannedLines = item.fields.lines.filter((line) => line.productId);
        if (!scannedLines.length) return;
        setLines(scannedLines.map((line, index) => {
          const qty = line.quantity && line.quantity > 0 ? line.quantity : 1;
          const amount = line.amount ?? (line.unitPrice ?? 0) * qty;
          return {
            id: `scan-${index}`,
            productId: line.productId ?? "",
            sku: line.itemCode ?? "",
            name: line.description,
            uom: line.uom ?? "ea",
            qty,
            baseQty: qty,
            price: line.unitPrice ?? amount / qty,
            priceReason: "Scanned document",
            amount,
          };
        }));
        setStep(2);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [form, isEditMode, scanId]);

  // Pre-populate from existingDocument when in edit mode
  React.useEffect(() => {
    if (!isEditMode || !existingDocument) return;
    editHydratedRef.current = false;
    skipEditAutosaveRef.current = true;
    const doc = existingDocument;
    editRouteHoldRef.current = doc.warehouseId?.trim() || null;
    setRouteSelection(undefined);
    setDeliveryDateOverride(doc.joyRoute?.deliveryDate?.slice(0, 10));
    setRouteTillChoice(doc.joyRoute?.tillNumber ?? "");
    setRouteSalesRep(
      doc.joyRoute?.salesRepId && doc.joyRoute.salesRep
        ? { id: doc.joyRoute.salesRepId, name: doc.joyRoute.salesRep, phone: doc.joyRoute.salesRepPhone }
        : null,
    );
    setRepriceExistingRevision(0);
    previousPricingParty.current = doc.partyId ?? "";
    allowLeaveRef.current = false;
    const storedRate = doc.exchangeRate ?? 1;
    form.reset({
      date: doc.date ? doc.date.slice(0, 10) : todayNairobiYmd(),
      party: doc.partyId ?? "",
      reference: "",
      supplierInvoiceNumber: doc.supplierInvoiceNumber ?? "",
      supplierCuInvoiceNumber: doc.supplierCuInvoiceNumber ?? "",
      branch: doc.branchId ?? "",
      dueDate: (doc as { dueDate?: string }).dueDate?.slice(0, 10) ?? "",
      poRef: "",
      customerLpoNumber: doc.customerLpoNumber ?? "",
      warehouse: doc.warehouseId ?? "",
      linesCount: doc.lines?.length ?? 0,
      linesAreTaxInclusive: doc.linesAreTaxInclusive ?? false,
      currency: doc.currency ?? baseCurrency,
      exchangeRate: storedRate,
      fxDate: doc.date ? doc.date.slice(0, 10) : todayNairobiYmd(),
      totalAmount: doc.total ?? 0,
    });
    const prefilled: DocumentLine[] = (doc.lines ?? []).map((l, i) => {
      const qty = l.qty ?? 1;
      const price = storedEditableUnitPrice(l, doc.linesAreTaxInclusive ?? false);
      const discount =
        typeof l.discount === "number" && Number.isFinite(l.discount) && l.discount >= 0
          ? l.discount
          : undefined;
      return {
        id: l.id ?? `edit-line-${i}`,
        productId: l.productId ?? "",
        sku: l.productSku ?? "",
        // The matched ERP product's name, not the customer's PO wording.
        name: l.productName || l.description || "",
        uom: l.unit ?? "EA",
        qty,
        baseQty: qty,
        price,
        priceReason:
          discount != null && discount > 0
            ? `Existing (−${discount}%)`
            : discount === 0
              ? "Existing (0% discount)"
              : "Existing",
        ...(discount != null ? { discount } : {}),
        amount: l.amount ?? 0,
        tax: l.tax ?? 0,
        taxCodeId: l.taxCodeId ?? l.effectiveTaxCodeId ?? undefined,
        sourceLineId: l.id,
        ...(!l.productId && l.accountId
          ? {
              isGl: true,
              accountId: l.accountId,
              sku: l.accountCode ?? "",
              uom: l.unit ?? "",
              ...(l.sourceDocumentType === "purchase-order" && l.sourceDocumentId && l.sourceLineId
                ? { poLine: { documentId: l.sourceDocumentId, lineId: l.sourceLineId } }
                : {}),
            }
          : {}),
      };
    });
    setLines(prefilled);
    if (isOdaflowFmcgEdit) {
      odaflowBaselineRef.current = {
        partyId: doc.partyId ?? "",
        partyLabel: doc.party ?? doc.partyId ?? "",
        lines: Object.fromEntries(
          (doc.lines ?? []).map((l, i) => {
            const lineKey = l.id ?? `edit-line-${i}`;
            return [
              lineKey,
              {
                productId: l.productId ?? "",
                label: l.productName ?? l.description ?? l.productId ?? "Product",
                odaflowProductId: l.odaflowProductId,
                odaflowProductName: l.description,
              },
            ] as const;
          })
        ),
      };
    } else {
      odaflowBaselineRef.current = null;
    }
    setOverridePriceListId(doc.priceListId ?? null);
    setOverrideTaxConfigId(doc.taxConfigId ?? null);
    setStep(startOnLines && prefilled.length > 0 ? 2 : 1);
    setMaxStepReached(prefilled.length > 0 ? 2 : 1);
    editHydratedRef.current = true;
    queueMicrotask(() => {
      skipEditAutosaveRef.current = false;
    });
    deliveryNoteWarehouseDefaultAppliedRef.current = false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, existingDocument?.id]);

  // Editing a credit note: keep the invoices it already covers instead of asking for them again.
  React.useEffect(() => {
    if (!bakeryCreditNotes || !isEditMode || !existingDocument) return;
    const doc = existingDocument;
    const seed = editCreditInvoiceSeed(doc, baseCurrency);
    coveredPartyRef.current = doc.partyId ?? "";
    setCoveredInvoices(seed);
    const date = doc.date?.slice(0, 10);
    if (!doc.partyId || !date || seed.length === 0) return;
    let active = true;
    // Refresh what each invoice still has room for, leaving this credit's own claim out.
    void Promise.all(
      seed.map((row) =>
        fetchEligibleCreditInvoicesApi({
          customerId: doc.partyId!,
          date,
          search: row.number,
          limit: 5,
          excludeCreditNoteId: doc.id,
        })
          .then((page) => page.items.find((item) => item.id === row.id) ?? null)
          .catch(() => null),
      ),
    ).then((fresh) => {
      if (!active) return;
      setCoveredInvoices((prev) =>
        prev.map((row) => {
          const hit = fresh.find((item) => item?.id === row.id);
          return hit ? { ...row, date: hit.date.slice(0, 10), total: hit.total, remaining: hit.remaining, vat: hit.vat, vatRemaining: hit.vatRemaining, currency: hit.currency || row.currency } : row;
        }),
      );
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bakeryCreditNotes, isEditMode, existingDocument?.id]);

  React.useEffect(() => {
    let cancelled = false;
    // Fast path: branches and warehouses resolve in one round trip so step-1
    // selectors are interactive immediately, before products or price lists load.
    Promise.all([fetchBranchOptions(), fetchWarehouseOptions()])
      .then(([branches, warehouses]) => {
        if (cancelled) return;
        setFieldOptions({ branch: branches, warehouse: warehouses });
        setBranchWarehouseReady(true);
        if (!isEditMode && !String(form.getValues("branch") ?? "").trim()) {
          const headOfficeId = headOfficeBranchId(branches);
          if (headOfficeId) form.setValue("branch", headOfficeId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFieldOptions({});
          setBranchWarehouseReady(true);
        }
      });
    // Deferred: secondary metadata (price lists, party defaults, categories, products).
    // These are needed for step 2 but must not block branch/warehouse rendering.
    Promise.all([
      fetchCustomerDefaultPriceLists(),
      fetchSupplierDefaultCostLists(),
      fetchPriceListOptions(),
      fetchPaymentTermsApi(),
      fetchCustomerCategoriesApi(),
      hydrateProductsFromApi(),
    ])
      .then(([customerDefaults, supplierCostLists, priceLists, paymentTerms, customerCategories]) => {
        if (cancelled) return;
        setCustomerDefaultPriceLists(
          Object.fromEntries(customerDefaults.map((item) => [item.customerId, item.priceListId]))
        );
        setCustomerPriceListSources(
          Object.fromEntries(customerDefaults.map((item) => [item.customerId, item.source ?? "party"]))
        );
        setSupplierDefaultCostLists(
          Object.fromEntries(supplierCostLists.map((item) => [item.supplierId, item.costListId]))
        );
        setFallbackPriceListId(priceLists[0]?.id ?? "pl-retail");
        setPriceListOptions(priceLists);
        setPaymentTermsNameById(Object.fromEntries(paymentTerms.map((item) => [item.id, item.name])));
        setCustomerCategoryNameById(
          Object.fromEntries(customerCategories.map((item) => [item.id, item.name]))
        );
      })
      .catch(() => {
        if (!cancelled) {
          setCustomerDefaultPriceLists({});
          setSupplierDefaultCostLists({});
          setFallbackPriceListId("pl-retail");
          setPaymentTermsNameById({});
          setCustomerCategoryNameById({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (type !== "grn") return;
    const pending = pendingGrnWarehouseFromPoRef.current;
    if (!pending) return;
    const opts = fieldOptions["warehouse"] ?? [];
    if (!opts.length) return;
    if (form.getValues("warehouse")) {
      pendingGrnWarehouseFromPoRef.current = null;
      return;
    }
    if (pending.warehouseId) {
      const ok = opts.some((o) => o.id === pending.warehouseId);
      if (ok) {
        form.setValue("warehouse", pending.warehouseId);
      }
      pendingGrnWarehouseFromPoRef.current = null;
      return;
    }
    if (pending.branchId) {
      const match = opts.find((o) => o.branchId === pending.branchId);
      if (match) {
        form.setValue("warehouse", match.id);
        toast.success(`Warehouse set to ${match.label} (from PO branch).`);
      }
      pendingGrnWarehouseFromPoRef.current = null;
    }
  }, [type, fieldOptions, form]);

  React.useEffect(() => {
    if (type !== "delivery-note") return;
    if (deliveryNoteWarehouseDefaultAppliedRef.current) return;
    const opts = fieldOptions["warehouse"] ?? [];
    if (!opts.length) return;
    if (String(form.getValues("warehouse") ?? "").trim()) {
      deliveryNoteWarehouseDefaultAppliedRef.current = true;
      return;
    }
    let cancelled = false;
    fetchRetailPosContextApi()
      .then((ctx) => {
        if (cancelled) return;
        const wid = ctx.defaultWarehouseId;
        if (wid && opts.some((o) => o.id === wid)) {
          form.setValue("warehouse", wid);
        }
        deliveryNoteWarehouseDefaultAppliedRef.current = true;
      })
      .catch(() => {
        if (!cancelled) deliveryNoteWarehouseDefaultAppliedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [type, fieldOptions, form]);

  React.useEffect(() => {
    if (type !== "delivery-note") return;
    const opts = fieldOptions["warehouse"] ?? [];
    if (!opts.length) return;
    if (String(form.getValues("warehouse") ?? "").trim()) return;
    const sug = suggestWarehouseForBranch(opts, watchedBranch);
    if (sug) {
      form.setValue("warehouse", sug);
    }
  }, [type, fieldOptions, watchedBranch, form]);

  React.useEffect(() => {
    if (step === 2) void hydrateProductsFromApi();
  }, [step]);

  React.useEffect(() => {
    if ((step !== 2 && step !== 3) || !isApiConfigured()) return;
    if (taxCodes.length > 0) return; // already loaded
    let cancelled = false;
    fetchFinancialTaxesApi()
      .then((items) => {
        if (!cancelled) setTaxCodes(items.map((t) => ({ id: t.id, code: t.code, name: t.name, rate: t.rate })));
      })
      .catch(() => {
        if (!cancelled) setTaxCodes([]);
      });
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  React.useEffect(() => {
    if (step !== 2) {
      setLineCatalogReady(true);
      return;
    }
    setLineCatalogReady(false);
  }, [step]);

  const prefetchLineProductData = React.useCallback(
    async (productIds: string[], isCancelled?: () => boolean) => {
      if (!productIds.length) {
        setLinePackagingReady(true);
        return;
      }
      const missing = productIds.filter(
        (id) =>
          packagingByProductIdRef.current[id] === undefined ||
          pricingByProductIdRef.current[id] === undefined
      );
      if (!missing.length) {
        setLinePackagingReady(true);
        return;
      }
      setLinePackagingReady(false);
      try {
        const rows = await Promise.all(
          missing.map((id) =>
            Promise.all([fetchProductPackagingApi(id), fetchProductPricingApi(id)]).then(
              ([packaging, pricing]) => ({ id, packaging, pricing })
            )
          )
        );
        if (isCancelled?.()) return;
        setPackagingByProductId((prev) => {
          const next = { ...prev };
          for (const row of rows) next[row.id] = row.packaging;
          return next;
        });
        setPricingByProductId((prev) => {
          const next = { ...prev };
          for (const row of rows) next[row.id] = row.pricing;
          return next;
        });
        setLinePackagingReady(true);
      } catch {
        if (!isCancelled?.()) setLinePackagingReady(true);
      }
    },
    []
  );

  const lineProductIdsKey = React.useMemo(
    () => JSON.stringify([...new Set(lines.map((line) => line.productId).filter(Boolean))]),
    [lines]
  );
  React.useEffect(() => {
    if (step !== 2) return;
    // Purchasing docs use cost-based / manual pricing; bulk prefetching all packaging
    // and price-list data for every product creates hundreds of parallel API calls.
    // Skip for purchasing flows — data will be fetched lazily per selected line.
    if (!salesLayoutReady || sheetFinishedGoods) return;
    const isPurchasingDoc =
      type === "bill" || type === "purchase-order" || type === "grn" ||
      type === "purchase-request" || type === "purchase-credit-note" || type === "purchase-debit-note";
    if (isPurchasingDoc) {
      setPackagingByProductId({});
      setPricingByProductId({});
      setLinePackagingReady(true);
      return;
    }
    const productIds: string[] = JSON.parse(lineProductIdsKey);
    if (!productIds.length) {
      setLinePackagingReady(true);
      return;
    }
    let cancelled = false;
    void prefetchLineProductData(productIds, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [step, type, lineProductIdsKey, prefetchLineProductData, salesLayoutReady, sheetFinishedGoods]);

  const selectedPartyOption = React.useMemo(() => {
    if (selectedPartyDetail) return toPartyLookupOption(selectedPartyDetail);
    if (isEditMode && existingDocument?.partyId && selectedPartyId === existingDocument.partyId) {
      const label = existingDocument.party?.trim() || existingDocument.partyId;
      return { id: existingDocument.partyId, label };
    }
    return null;
  }, [selectedPartyDetail, isEditMode, existingDocument?.partyId, existingDocument?.party, selectedPartyId]);

  const selectedWarehouseOption = React.useMemo(() => {
    const warehouseId = (watchedWarehouse as string | undefined) || "";
    if (!warehouseId) return null;
    const fromOptions = (fieldOptions["warehouse"] ?? []).find((w) => w.id === warehouseId);
    if (fromOptions) return { id: fromOptions.id, label: fromOptions.label };
    return { id: warehouseId, label: warehouseId };
  }, [fieldOptions, watchedWarehouse]);

  const headerStepReady = React.useMemo(() => {
    if (!branchWarehouseReady) return false;
    if (!selectedPartyId) return true;
    if (isEditMode && existingDocument?.partyId === selectedPartyId && existingDocument?.party) {
      return true;
    }
    return !partyDetailLoading;
  }, [
    branchWarehouseReady,
    selectedPartyId,
    isEditMode,
    existingDocument?.partyId,
    existingDocument?.party,
    partyDetailLoading,
  ]);

  const linesStepReady = salesLayoutReady && lineCatalogReady && linePackagingReady && salesPricingReady;

  React.useEffect(() => {
    if (step !== 2) {
      setLinesLoadingUiActive(false);
      setLinesLoadProgress(0);
      return;
    }
    if (!linesStepReady) {
      setLinesLoadingUiActive(true);
      const done = [lineCatalogReady, linePackagingReady, salesPricingReady].filter(Boolean).length;
      setLinesLoadProgress((prev) => Math.max(prev, Math.round((done / 3) * 100)));
      return;
    }
    const timer = window.setTimeout(() => {
      setLinesLoadingUiActive(false);
      setLinesLoadProgress(0);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [step, linesStepReady, lineCatalogReady, linePackagingReady, salesPricingReady]);

  const selectedPartyIdForCost = selectedPartyId;
  const lineEditorModeForCost =
    type === "bill" || type === "purchase-order" || type === "grn" ||
    type === "purchase-request" || type === "purchase-credit-note" || type === "purchase-debit-note"
      ? "purchasing" : "sales";
  const supplierCostListId =
    lineEditorModeForCost === "purchasing" && selectedPartyIdForCost
      ? supplierDefaultCostLists[selectedPartyIdForCost]
      : undefined;

  React.useEffect(() => {
    if (!supplierCostListId || step !== 2) {
      setCostPricingByProductId({});
      return;
    }
    let cancelled = false;
    fetchPriceListByIdApi(supplierCostListId)
      .then((costList) => {
        if (cancelled || !costList) return;
        const byProduct: Record<string, ProductPrice[]> = {};
        for (const item of costList.items ?? []) {
          byProduct[item.productId] = [
            {
              productId: item.productId,
              priceListId: supplierCostListId,
              tiers: [{ minQty: 1, price: item.price, uom: "EA" }],
            },
          ];
        }
        setCostPricingByProductId(byProduct);
      })
      .catch(() => {
        if (!cancelled) setCostPricingByProductId({});
      });
    return () => {
      cancelled = true;
    };
  }, [supplierCostListId, step]);

  const handleLinesChange = React.useCallback(
    (next: DocumentLine[] | ((prev: DocumentLine[]) => DocumentLine[])) => {
      setLines((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        const counted = skipEmptyQuantities ? resolved.filter((line) => line.qty > 0) : resolved;
        const total = counted.reduce((s, l) => s + l.amount, 0);
        form.setValue("linesCount", counted.length);
        form.setValue("totalAmount", total);
        return resolved;
      });
    },
    [form, skipEmptyQuantities]
  );

  /** Supplier bills and supplier credit/debit notes also take expense (GL) lines. */
  const glLinesEnabled = type === "purchase-order" || type === "bill" || type === "purchase-credit-note" || type === "purchase-debit-note";
  const productLines = React.useMemo(() => lines.filter((line) => !line.isGl), [lines]);
  const glLines = React.useMemo(() => lines.filter((line) => line.isGl), [lines]);
  // Each editor sees only its own rows; the document keeps one list for totals and saving.
  const handleProductLinesChange = React.useCallback(
    (next: DocumentLine[] | ((prev: DocumentLine[]) => DocumentLine[])) =>
      handleLinesChange((prev) => {
        const products = prev.filter((line) => !line.isGl);
        const resolved = typeof next === "function" ? next(products) : next;
        return resolved === products ? prev : [...resolved, ...prev.filter((line) => line.isGl)];
      }),
    [handleLinesChange]
  );
  const handleGlLinesChange = React.useCallback(
    (next: DocumentLine[] | ((prev: DocumentLine[]) => DocumentLine[])) =>
      handleLinesChange((prev) => {
        const gl = prev.filter((line) => line.isGl);
        const resolved = typeof next === "function" ? next(gl) : next;
        return resolved === gl ? prev : [...prev.filter((line) => !line.isGl), ...resolved];
      }),
    [handleLinesChange]
  );

  const handlePackagingUpdated = React.useCallback((productId: string, items: ProductPackaging[]) => {
    setPackagingByProductId((prev) => ({ ...prev, [productId]: items }));
  }, []);

  const handleDocumentProductData = React.useCallback((data: Awaited<ReturnType<typeof fetchDocumentProductDataApi>>) => {
    setPackagingByProductId((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(data).map(([id, row]) => [id, row.packaging])) }));
    setPricingByProductId((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(data).map(([id, row]) => [id, row.pricing])) }));
  }, []);

  /** Fetch packaging / pricing for products added from search or browse. */
  const handleProductsAdded = React.useCallback(
    (productIds: string[]) => {
      const isPurchasingDoc =
        type === "bill" ||
        type === "purchase-order" ||
        type === "grn" ||
        type === "purchase-request" ||
        type === "purchase-credit-note" ||
        type === "purchase-debit-note";
      if (isPurchasingDoc) return;
      if (sheetFinishedGoods) {
        if (!isApiConfigured()) return;
        const missing = productIds.filter((id) => packagingByProductId[id] === undefined);
        if (!missing.length) return;
        void fetchDocumentProductDataApi(missing).then(handleDocumentProductData).catch(() => {});
        return;
      }
      const missing = productIds.filter(
        (id) => packagingByProductId[id] === undefined || pricingByProductId[id] === undefined
      );
      if (!missing.length) return;
      void Promise.all(
        missing.map((id) =>
          Promise.all([fetchProductPackagingApi(id), fetchProductPricingApi(id)]).then(
            ([packaging, pricing]) => ({ id, packaging, pricing })
          )
        )
      )
        .then((rows) => {
          setPackagingByProductId((prev) => {
            const next = { ...prev };
            for (const row of rows) next[row.id] = row.packaging;
            return next;
          });
          setPricingByProductId((prev) => {
            const next = { ...prev };
            for (const row of rows) next[row.id] = row.pricing;
            return next;
          });
        })
        .catch(() => {});
    },
    [handleDocumentProductData, packagingByProductId, pricingByProductId, type, sheetFinishedGoods]
  );

  /** A supplier bill starts on its order's date. A date the user typed or scanned stays. */
  const autoBillDateRef = React.useRef(todayNairobiYmd());
  const applyOrderDateToBill = React.useCallback(
    (orderDate?: string) => {
      const next = orderDate?.slice(0, 10);
      if (!next || form.getValues("date") !== autoBillDateRef.current) return;
      autoBillDateRef.current = next;
      form.setValue("date", next);
    },
    [form]
  );

  const handlePoSelect = React.useCallback(
    async (poId: string, option: PurchaseOrderLookupOption | null) => {
      setLinkedPoId(poId);
      setLinkedPoOption(option);
      if (!poId) {
        form.setValue("poRef", "");
        return;
      }
      setLoadingPo(true);
      try {
        const po = await fetchDocumentDetailApi("purchase-order", poId);
        if (!po) return;
        // When arriving from a deep-link (?poId=) the option is null — build it from fetched PO data
        // so the AsyncSearchableSelect renders the PO number instead of the placeholder.
        if (!option) {
          setLinkedPoOption({
            id: poId,
            label: po.number ?? poId,
            description: po.party ?? po.partyId ?? undefined,
            status: po.status ?? "APPROVED",
            partyId: po.partyId,
            date: po.date,
            currency: po.currency,
            total: po.total,
          });
        }
        if (po.partyId) form.setValue("party", po.partyId);
        if (po.branchId) form.setValue("branch", po.branchId);
        if (type === "bill") applyOrderDateToBill(po.date);
        if (type === "grn") {
          pendingGrnWarehouseFromPoRef.current = {
            warehouseId: po.warehouseId,
            branchId: po.branchId,
          };
          if (po.warehouseId) {
            form.setValue("warehouse", po.warehouseId);
          } else {
            form.setValue("warehouse", "");
          }
        }
        if (po.currency) form.setValue("currency", po.currency);
        form.setValue("poRef", po.number);
        if (po.taxConfigId) setOverrideTaxConfigId(po.taxConfigId);
        if (typeof po.linesAreTaxInclusive === "boolean") {
          form.setValue("linesAreTaxInclusive", po.linesAreTaxInclusive);
        }
        if (type === "bill") {
          setBillSourceLink({ id: poId, typeKey: "purchase-order" });
        }
        const receivable = (po.lines ?? []).filter(
          (l) => l.productId && (l.remainingQuantity ?? l.qty ?? 0) > 0.01
        );
        // A bill also takes the order's expense lines that are not billed yet; they are never received.
        const expenseLines: DocumentLine[] = type === "bill"
          ? (po.lines ?? [])
              .filter((l) => !l.productId && l.accountId && l.id && (l.remainingQuantity ?? l.qty ?? 0) > 0.01)
              .map((l, i) => {
                const qty = l.remainingQuantity ?? l.qty ?? 1;
                const unitPrice = l.unitPrice ?? (l.qty && l.qty > 0 ? (l.amount ?? 0) / l.qty : 0);
                return {
                  id: `po-${poId}-gl-${i}`,
                  isGl: true,
                  accountId: l.accountId,
                  productId: "",
                  sku: l.accountCode ?? "",
                  name: l.description ?? "",
                  uom: l.unit ?? "",
                  qty,
                  baseQty: qty,
                  price: unitPrice,
                  priceReason: "From PO",
                  amount: Math.round(unitPrice * qty * 100) / 100,
                  taxCodeId: l.taxCodeId ?? l.effectiveTaxCodeId ?? undefined,
                  poLine: { documentId: poId, lineId: l.id! },
                };
              })
          : [];
        if (receivable.length > 0 || expenseLines.length > 0) {
          const prefilled: DocumentLine[] = [...receivable.map((l, i) => {
            const qty = l.remainingQuantity ?? l.qty ?? 1;
            const unitPrice = l.unitPrice ?? (l.qty && l.qty > 0 ? (l.amount ?? 0) / l.qty : 0);
            const amount = Math.round(unitPrice * qty * 100) / 100;
            return {
              id: `po-${poId}-line-${i}`,
              productId: l.productId!,
              sku: l.productSku ?? "",
              name: l.description ?? l.productName ?? "",
              uom: l.unit ?? "EA",
              qty,
              baseQty: qty,
              poQty: l.qty ?? qty,
              price: unitPrice,
              priceReason: "From PO",
              amount,
              taxCodeId: l.taxCodeId ?? l.effectiveTaxCodeId ?? undefined,
              sourceLineId: l.id,
            };
          }), ...expenseLines];
          setLines(prefilled);
          form.setValue("linesCount", prefilled.length);
          form.setValue("totalAmount", prefilled.reduce((s, l) => s + l.amount, 0));
          toast.success(`Linked to ${po.number} — ${prefilled.length} line(s) prefilled.`);
        } else {
          setLines([]);
          form.setValue("linesCount", 0);
          form.setValue("totalAmount", 0);
          toast.info(`Linked to ${po.number}. All lines fully received — add lines manually if needed.`);
        }
      } catch {
        toast.error("Could not load PO details.");
      } finally {
        setLoadingPo(false);
      }
    },
    [form, type, applyOrderDateToBill]
  );

  /** Prefill supplier bill from a GRN (?grnId=…) — supplier and lines match the receipt. */
  const handleBillFromGrn = React.useCallback(
    async (grnId: string) => {
      setLoadingPo(true);
      try {
        const grn = await fetchDocumentDetailApi("grn", grnId);
        if (!grn) return;
        if (grn.partyId) form.setValue("party", grn.partyId);
        if (grn.branchId) form.setValue("branch", grn.branchId);
        if (grn.currency) form.setValue("currency", grn.currency);
        if (grn.supplierInvoiceNumber) form.setValue("supplierInvoiceNumber", grn.supplierInvoiceNumber);
        const order =
          grn.sourceDocument?.typeKey === "purchase-order"
            ? await fetchDocumentDetailApi("purchase-order", grn.sourceDocument.id).catch(() => null)
            : null;
        applyOrderDateToBill(order?.date ?? grn.date);
        if (grn.taxConfigId) setOverrideTaxConfigId(grn.taxConfigId);
        if (typeof grn.linesAreTaxInclusive === "boolean") {
          form.setValue("linesAreTaxInclusive", grn.linesAreTaxInclusive);
        }
        if (grn.warehouseId) form.setValue("warehouse", grn.warehouseId);
        const poNum = grn.sourceDocument?.typeKey === "purchase-order" ? grn.sourceDocument.number : "";
        if (poNum) form.setValue("poRef", poNum);
        setBillSourceLink({ id: grnId, typeKey: "grn" });
        setLinkedPoId(grn.sourceDocument?.typeKey === "purchase-order" ? grn.sourceDocument.id : null);
        const prefilled: DocumentLine[] = (grn.lines ?? []).map((l, i) => {
          const lineQty = l.qty ?? 1;
          const qty =
            typeof l.remainingQuantity === "number" ? l.remainingQuantity : lineQty;
          const unitPrice =
            l.unitPrice ?? (lineQty > 0 ? (l.amount ?? 0) / lineQty : 0);
          const safeQty = Math.max(qty, 0);
          const amount = Math.round(unitPrice * safeQty * 100) / 100;
          return {
            id: `grn-${grnId}-line-${i}`,
            productId: l.productId ?? "",
            sku: l.productSku ?? "",
            name: l.description ?? l.productName ?? "",
            uom: l.unit ?? "EA",
            qty: safeQty || 1,
            baseQty: safeQty || 1,
            price: unitPrice,
            priceReason: "From GRN",
            amount,
            taxCodeId: l.taxCodeId ?? l.effectiveTaxCodeId ?? undefined,
            sourceLineId: l.id,
          };
        }).filter((line) => line.productId);
        if (prefilled.length > 0) {
          setLines(prefilled);
          form.setValue("linesCount", prefilled.length);
          form.setValue("totalAmount", prefilled.reduce((s, l) => s + l.amount, 0));
          toast.success(`Prefilled from ${grn.number} — ${prefilled.length} line(s).`);
        } else {
          setLines([]);
          form.setValue("linesCount", 0);
          form.setValue("totalAmount", 0);
          toast.info(`Linked to ${grn.number}. Add lines manually if needed.`);
        }
      } catch {
        toast.error("Could not load GRN details.");
      } finally {
        setLoadingPo(false);
      }
    },
    [form, applyOrderDateToBill]
  );

  const handlePoClear = React.useCallback(() => {
    pendingGrnWarehouseFromPoRef.current = null;
    setLinkedPoId(null);
    setLinkedPoOption(null);
    setBillSourceLink(null);
    form.setValue("poRef", "");
    setLines([]);
    form.setValue("linesCount", 0);
    form.setValue("totalAmount", 0);
  }, [form]);

  // Deep-link: GRN from PO (?poId=), or supplier bill from PO / from GRN (?poId= / ?grnId=)
  React.useEffect(() => {
    if (type === "bill" && initialGrnId) {
      void handleBillFromGrn(initialGrnId);
      return;
    }
    if ((type === "grn" || type === "bill") && initialPoId) {
      void handlePoSelect(initialPoId, null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buildDraftPayload = React.useCallback(
    () => {
      const selectedCurrency = form.getValues("currency") || baseCurrency;
      const exchangeRate = selectedCurrency === baseCurrency ? 1 : (form.getValues("exchangeRate") || 1);
      return {
        date: form.getValues("date"),
        branchId: form.getValues("branch") || undefined,
        partyId: form.getValues("party") || undefined,
        ...(showShipTo && hasDeliverySiteChange ? { shipToSiteId: selectedDeliverySite ?? null } : {}),
        ...(showShipTo
          ? (() => {
              // Branch pick → document ship-to is the branch name. Main address / typed text keep the street.
              const shipToLabel = selectedDeliverySite
                ? (pickedShipTo?.name?.trim()
                  || shipToCacheRef.current.get(selectedDeliverySite)?.name?.trim()
                  || "")
                : shipAddressTextRef.current.trim();
              return shipToLabel ? { deliveryAddress: shipToLabel } : {};
            })()
          : {}),
        warehouseId: joyRouteOrderEnabled
          ? (activeCollectionRoute?.id || (isEditMode ? form.getValues("warehouse") || undefined : undefined))
          : form.getValues("warehouse") || undefined,
        ...(joyRouteOrderEnabled && routeReadyForSave && (activeCollectionRoute?.id || form.getValues("warehouse")) ? {
          joyRouteOrder: {
            deliveryDate: routeDeliveryDate,
            ...(routeSalesRep ? { salesRepId: routeSalesRep.id } : {}),
            ...(routeTill ? { tillNumber: routeTill } : {}),
          },
        } : {}),
        ...(joyRouteOrderEnabled && legacyRouteSourceId === null && activeCollectionRoute?.id ? { sourceWarehouseId: activeCollectionRoute.id } : {}),
        priceListId: (() => {
          // Snapshot price tag on FMCG sales docs only — seafood keeps CoolCatch daily pricing.
          if (!fmcgOrg) return undefined;
          const isSalesDoc = ![
            "bill",
            "purchase-order",
            "grn",
            "purchase-request",
            "purchase-credit-note",
            "purchase-debit-note",
          ].includes(type);
          if (!isSalesDoc) return undefined;
          const party = form.getValues("party") || "";
          return (
            overridePriceListId ??
            (party ? customerDefaultPriceLists[party] : undefined) ??
            fallbackPriceListId ??
            undefined
          );
        })(),
        taxConfigId: (() => {
          if (!fmcgOrg) return undefined;
          const purchasing = type === "bill" || type === "purchase-order" || type === "grn";
          const isSalesDoc = ![
            "bill",
            "purchase-order",
            "grn",
            "purchase-request",
            "purchase-credit-note",
            "purchase-debit-note",
          ].includes(type);
          if (!isSalesDoc && !purchasing) return undefined;
          return effectiveTaxConfigId ?? undefined;
        })(),
        poRef: form.getValues("poRef") || undefined,
        ...(bakeryOrg && (type === "sales-order" || type === "invoice" || type === "delivery-note" || type === "credit-note")
          ? { customerLpoNumber: form.getValues("customerLpoNumber")?.trim() ?? "" }
          : {}),
        reference: form.getValues("reference") || undefined,
        ...(["bill", "purchase-credit-note", "purchase-debit-note", "grn"].includes(type)
          ? {
              supplierInvoiceNumber: form.getValues("supplierInvoiceNumber")?.trim() ?? "",
              supplierCuInvoiceNumber: form.getValues("supplierCuInvoiceNumber")?.trim() ?? "",
              ...(type === "grn" && linkedSupplierBillId
                ? { linkedSupplierBillId }
                : {}),
            }
          : {}),
        dueDate: form.getValues("dueDate") || undefined,
        ...(type === "bill" && billSourceLink
          ? {
              sourceDocumentId: billSourceLink.id,
              sourceDocumentType: billSourceLink.typeKey,
              sourceDocumentNumber: form.getValues("poRef") || undefined,
            }
          : linkedPoId
            ? {
                sourceDocumentId: linkedPoId,
                sourceDocumentType: "purchase-order" as const,
                sourceDocumentNumber: form.getValues("poRef") || undefined,
              }
            : {}),
        lines: billableLines.map((line) => line.isGl ? ({
          accountId: line.accountId,
          description: line.name,
          quantity: line.qty,
          ...(line.uom ? { unit: line.uom } : {}),
          unitPrice: line.price,
          ...(line.taxCodeId && { taxCodeId: line.taxCodeId }),
          ...(line.tax != null && line.tax > 0 && { tax: line.tax }),
          amount: line.amount,
          ...(line.sourceLineId ? { lineId: line.sourceLineId } : {}),
          ...(line.poLine
            ? { sourceDocumentId: line.poLine.documentId, sourceDocumentType: "purchase-order" as const, sourceLineId: line.poLine.lineId }
            : {}),
        }) : ({
          productId: line.productId,
          description: line.name,
          quantity: line.qty,
          unit: line.uom,
          unitPrice: line.price,
          ...(line.discount != null && Number.isFinite(line.discount) ? { discount: line.discount } : {}),
          ...(line.taxCodeId && { taxCodeId: line.taxCodeId }),
          ...(line.tax != null && line.tax > 0 && { tax: line.tax }),
          amount: line.amount,
          ...(line.sourceLineId ? { sourceLineId: line.sourceLineId, lineId: line.sourceLineId } : {}),
        })),
        subtotal: billableLines.reduce((s, l) => s + l.qty * l.price, 0),
        tax: billableLines.reduce((s, l) => s + (l.tax ?? 0), 0) || undefined,
        total: form.getValues("totalAmount") ?? 0,
        currency: selectedCurrency,
        ...(selectedCurrency !== baseCurrency && { exchangeRate }),
        ...(bakeryCreditNotes ? { coveredInvoiceIds: coveredInvoices.map((row) => row.id) } : {}),
        ...(complaintCredit && complaintReason
          ? {
              ...(isEditMode ? {} : { complaintCredit: true }),
              adjustmentEffect: "PHYSICAL_RETURN" as const,
              returnReason: complaintReason,
              ...(isEditMode || customerReturnNumber.trim()
                ? { customerReturnNumber: customerReturnNumber.trim() }
                : {}),
            }
          : {}),
        linesAreTaxInclusive: form.getValues("linesAreTaxInclusive") ?? false,
      };
    },
    [
      showShipTo,
      hasDeliverySiteChange,
      selectedDeliverySite,
      pickedShipTo,
      joyRouteOrderEnabled,
      isEditMode,
      activeCollectionRoute,
      routeReadyForSave,
      routeSalesRep,
      routeTill,
      routeDeliveryDate,
      legacyRouteSourceId,
      baseCurrency,
      form,
      billableLines,
      linkedPoId,
      type,
      billSourceLink,
      linkedSupplierBillId,
      overridePriceListId,
      customerDefaultPriceLists,
      fallbackPriceListId,
      fmcgOrg,
      effectiveTaxConfigId,
      bakeryCreditNotes,
      coveredInvoices,
      complaintCredit,
      complaintReason,
      customerReturnNumber,
      bakeryOrg,
    ]
  );

  const persistCreateDraft = React.useCallback((_immediate = false) => {
    // Create mode no longer keeps a server draft. Opening New always starts empty.
  }, []);

  const persistEditDraft = React.useCallback(
    (immediate = false) => {
      if (!salesLayoutReady || explicitSheetEdit || deliveryNoteEdit || submittedSalesOrderEdit || !isEditMode || !existingDocument || !editHydratedRef.current || skipEditAutosaveRef.current || !isApiConfigured()) return;
      const doSave = () => {
        if (isOdaflowFmcgEdit && odaflowBaselineRef.current) {
          const baseline = odaflowBaselineRef.current;
          const partyChanged = (form.getValues("party") || "") !== baseline.partyId;
          const productChanged = lines.some((line) => {
            const lineKey = line.sourceLineId ?? line.id;
            const previous = baseline.lines[lineKey];
            return Boolean(previous && line.productId && previous.productId !== line.productId);
          });
          if (partyChanged || productChanged) return;
        }
        void patchDocumentApi(type as DocTypeKey, existingDocument.id, buildDraftPayload()).catch(() => {});
      };
      if (editAutosaveTimerRef.current) {
        clearTimeout(editAutosaveTimerRef.current);
        editAutosaveTimerRef.current = null;
      }
      if (immediate) {
        doSave();
        return;
      }
      editAutosaveTimerRef.current = setTimeout(doSave, EDIT_AUTOSAVE_DEBOUNCE_MS);
    },
    [buildDraftPayload, existingDocument, form, isEditMode, explicitSheetEdit, deliveryNoteEdit, submittedSalesOrderEdit, isOdaflowFmcgEdit, lines, salesLayoutReady, type]
  );

  const persistWizardProgress = React.useCallback(
    (immediate = false) => {
      if (isEditMode) persistEditDraft(immediate);
      else persistCreateDraft(immediate);
    },
    [isEditMode, persistCreateDraft, persistEditDraft]
  );

  React.useEffect(() => {
    if (!isEditMode) return;
    const sub = form.watch(() => {
      persistEditDraft();
    });
    return () => sub.unsubscribe();
  }, [form, isEditMode, persistEditDraft]);

  React.useEffect(() => {
    if (!isEditMode) return;
    persistEditDraft();
  }, [step, lines, overridePriceListId, overrideTaxConfigId, isEditMode, persistEditDraft]);

  React.useEffect(() => {
    return () => {
      if (editAutosaveTimerRef.current) clearTimeout(editAutosaveTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    setMaxStepReached((prev) => Math.max(prev, step));
  }, [step]);

  const rejectMissingDeliveryWarehouse = React.useCallback(() => {
    if (joyRouteOrderEnabled && (!activeCollectionRoute || !routeDeliveryDate || (routeTills.length > 0 && !routeTill))) {
      toast.error(activeCollectionRoute && routeDeliveryDate ? "Choose a till." : "Choose a delivery date and route.");
      return true;
    }
    if (!routeDeliveryStore || joyRouteOrderEnabled) return false;
    if (String(form.getValues("warehouse") ?? "").trim()) return false;
    form.setError("warehouse", {
      type: "required",
      message: "Select the route warehouse. That store is the route this order is going to.",
    });
    toast.error("Select the route warehouse. That store is the route this order is going to.");
    return true;
  }, [form, routeDeliveryStore, joyRouteOrderEnabled, activeCollectionRoute, routeTills.length, routeTill, routeDeliveryDate]);

  const rejectBakeryCreditCover = React.useCallback((when: "header" | "lines") => {
    if (!bakeryCreditNotes) return false;
    if (complaintCredit && !complaintReason) {
      toast.error("Choose the reason for this credit note: expiry, mould or damages.");
      return true;
    }
    if (complaintCredit && !String(form.getValues("warehouse") ?? "").trim()) {
      toast.error("Choose the warehouse the credited goods go to.");
      return true;
    }
    if (coveredInvoices.length === 0) {
      toast.error("Choose at least one invoice from 30 days before this date up to today.");
      return true;
    }
    if (when === "header") return false;
    const goods = form.getValues("totalAmount") ?? 0;
    const cover = creditInvoiceCover(coveredInvoices);
    if (!creditExceedsInvoiceCover(goods, cover)) return false;
    const moneyCurrency = coveredInvoices[0]?.currency || form.getValues("currency") || baseCurrency;
    toast.error(`These goods total ${formatMoney(goods, moneyCurrency)}. The selected invoices have at most ${formatMoney(cover, moneyCurrency)} left. Add an invoice with a larger total.`);
    return true;
  }, [bakeryCreditNotes, baseCurrency, coveredInvoices, form, complaintCredit, complaintReason]);

  const goToStep = React.useCallback(
    async (targetStep: number) => {
      if (targetStep === step || targetStep < 1 || targetStep > STEPS.length) return;

      if (targetStep < step) {
        persistWizardProgress(true);
        setStep(targetStep);
        return;
      }

      if (rejectMissingDeliveryWarehouse()) return;
      if (step >= 2 && rejectBakeryCreditCover("lines")) return;
      if (step === 1 && targetStep > step && targetStep <= maxStepReached && rejectBakeryCreditCover("header")) return;

      if (targetStep === 3) {
        if (step === 1 && rejectBakeryCreditCover("header")) return;
        if (rejectBakeryCreditCover("lines")) return;
        if (explicitSheetEdit && step === 1) { setStep(2); return; }
        if (!linesStepReady) {
          toast.error("Line items are still loading. Please wait a moment.");
          return;
        }
        if (!linesOperational) {
          toast.error(linesBlockedMessage("continue"));
          return;
        }
        persistWizardProgress(true);
        setStep(3);
        return;
      }

      if (targetStep <= maxStepReached) {
        persistWizardProgress(true);
        setStep(targetStep);
        return;
      }

      if (targetStep === step + 1) {
        if (step === 1) {
          if (!headerStepReady) {
            toast.error("Header fields are still loading. Please wait a moment.");
            return;
          }
          if (requiredPartyLabel && !String(form.getValues("party") ?? "").trim()) {
            form.setError("party", { type: "required", message: `${requiredPartyLabel} is required` });
            toast.error(`Select the ${requiredPartyLabel.toLowerCase()}.`);
            return;
          }
          const valid = await form.trigger(["date", "party", "branch", "warehouse", "dueDate", "poRef", "reference"]);
          if (!valid) return;
          if (type === "grn" && !String(form.getValues("warehouse") ?? "").trim()) {
            toast.error("Select a warehouse — stock must be received into a specific location.");
            return;
          }
          if (fmcgOrg && type === "grn") {
            if (!String(form.getValues("party") ?? "").trim()) {
              toast.error("Select the supplier.");
              return;
            }
            if (!String(form.getValues("supplierInvoiceNumber") ?? "").trim() && !linkedSupplierBillId) {
              toast.error("Enter the supplier invoice number. The goods receipt has to be linked to a supplier invoice.");
              return;
            }
          }
          if (rejectBakeryCreditCover("header")) return;
        }
        if (step === 2) {
          if (!linesStepReady) {
            toast.error("Line items are still loading. Please wait a moment.");
            return;
          }
          if (!linesOperational) {
            toast.error(linesBlockedMessage("continue"));
            return;
          }
        }
        persistWizardProgress(true);
        setStep(targetStep);
      }
    },
    [
      form,
      requiredPartyLabel,
      fmcgOrg,
      linkedSupplierBillId,
      headerStepReady,
      explicitSheetEdit,
      lines,
      linesBlockedMessage,
      linesOperational,
      linesStepReady,
      maxStepReached,
      persistWizardProgress,
      rejectBakeryCreditCover,
      rejectMissingDeliveryWarehouse,
      step,
      type,
    ]
  );

  const onReview = async () => {
    if (rejectMissingDeliveryWarehouse()) return;
    if (step === 1 && rejectBakeryCreditCover("header")) return;
    if (rejectBakeryCreditCover("lines")) return;
    if (explicitSheetEdit && step === 1) { setStep(2); return; }
    if (!linesStepReady) {
      toast.error("Line items are still loading. Please wait a moment.");
      setStep(2);
      return;
    }
    if (!linesOperational) {
      toast.error(linesBlockedMessage("review"));
      setStep(2);
      return;
    }
    if (fmcgOrg && type === "grn") {
      if (!String(form.getValues("party") ?? "").trim()) {
        toast.error("Select the supplier.");
        setStep(1);
        return;
      }
      if (!String(form.getValues("supplierInvoiceNumber") ?? "").trim() && !linkedSupplierBillId) {
        toast.error("Enter the supplier invoice number. The goods receipt has to be linked to a supplier invoice.");
        setStep(1);
        return;
      }
    }
    // Joy Superbakers cutover: unpaid history and low limits must not stop the order.
    // Backend credit-control.ts uses the same org id. Remove both when payments are in use.
    const creditChecksPaused = currentOrgId === "org-sfa-6a890b7765042fb41c9d89a6";
    if (
      !creditChecksPaused &&
      creditSummary?.isOverCredit &&
      !creditOverrideGranted &&
      (creditSummary?.creditControlMode === "AMOUNT" || creditSummary?.creditControlMode === "HYBRID")
    ) {
      setCreditOverrideOpen(true);
      return;
    }
    setStep(3);
    persistWizardProgress(true);
    setPostingPreviewError(null);
    try {
      setLoadingPostingPreview(true);
      const payload = buildDraftPayload();
      let items = await previewDocumentPostingApi(type as DocTypeKey, payload);
      // Older APIs return nothing for customer orders. Those orders post on the invoice,
      // so fall back to that entry when the order itself has a total.
      if (
        items.length === 0 &&
        (type === "sales-order" || type === "quote") &&
        (payload.total ?? 0) > 0
      ) {
        const invoiceLines = await previewDocumentPostingApi("invoice", payload);
        items = invoiceLines.map((row) => ({
          ...row,
          memo: row.memo.replace(/^Invoice PREVIEW/, "Posts on invoice"),
        }));
      }
      setPostingPreview(items);
    } catch (error) {
      const err = error as Error & { status?: number; silent?: boolean };
      if (err.silent) return;
      if (err.status === 403 || err.message?.toLowerCase().includes("forbidden")) {
        const msg = "You don't have permission to create this document. Sign out and back in, or contact your administrator.";
        setPostingPreviewError(msg);
        toast.error(msg);
      } else {
        const msg = err.message || "Failed to load posting preview.";
        setPostingPreviewError(msg);
      }
      setPostingPreview([]);
    } finally {
      setLoadingPostingPreview(false);
    }
  };

  const validateAndNext = async () => {
    if (rejectMissingDeliveryWarehouse()) return;
    if (step >= 2 && rejectBakeryCreditCover("lines")) return;
    if (step === 1) {
      if (!headerStepReady) {
        toast.error("Header fields are still loading. Please wait a moment.");
        return;
      }
      if (requiredPartyLabel && !String(form.getValues("party") ?? "").trim()) {
        form.setError("party", { type: "required", message: `${requiredPartyLabel} is required` });
        toast.error(`Select the ${requiredPartyLabel.toLowerCase()}.`);
        return;
      }
      const valid = await form.trigger(["date", "party", "branch", "warehouse", "dueDate", "poRef", "reference"]);
      if (!valid) return;
      if (type === "grn" && !String(form.getValues("warehouse") ?? "").trim()) {
        toast.error("Select a warehouse — stock must be received into a specific location.");
        return;
      }
      if (fmcgOrg && type === "grn") {
        if (!String(form.getValues("party") ?? "").trim()) {
          toast.error("Select the supplier.");
          return;
        }
        if (!String(form.getValues("supplierInvoiceNumber") ?? "").trim() && !linkedSupplierBillId) {
          toast.error("Enter the supplier invoice number. The goods receipt has to be linked to a supplier invoice.");
          return;
        }
      }
      if (rejectBakeryCreditCover("header")) return;
    }
    if (step === 2) {
      if (!linesStepReady) {
        toast.error("Line items are still loading. Please wait a moment.");
        return;
      }
      if (!linesOperational) {
        toast.error(linesBlockedMessage("continue"));
        return;
      }
    }
    setStep((s) => Math.min(3, s + 1));
    persistWizardProgress(true);
  };

  const buildOdaflowChangePreview = React.useCallback((): OdaflowEditChangePreview | null => {
    const baseline = odaflowBaselineRef.current;
    if (!baseline || !isOdaflowFmcgEdit) return null;

    const nextPartyId = form.getValues("party") || "";
    const preview: OdaflowEditChangePreview = { products: [] };

    if (nextPartyId && baseline.partyId && nextPartyId !== baseline.partyId) {
      preview.customer = {
        fromPartyId: baseline.partyId,
        fromLabel: baseline.partyLabel || baseline.partyId,
        toPartyId: nextPartyId,
        toLabel: selectedPartyDetail?.name ?? nextPartyId,
        odaflowCustomerId: existingDocument?.odaflowCustomerId,
        odaflowCustomerName: existingDocument?.party,
      };
    }

    for (const line of lines) {
      const lineKey = line.sourceLineId ?? line.id;
      const prev = baseline.lines[lineKey];
      if (!prev || !line.productId || prev.productId === line.productId) continue;
      preview.products.push({
        lineId: lineKey,
        fromProductId: prev.productId,
        fromLabel: prev.label,
        toProductId: line.productId,
        toLabel: line.name || line.productId,
        odaflowProductId: prev.odaflowProductId,
        odaflowProductName: prev.odaflowProductName,
      });
    }

    if (!preview.customer && preview.products.length === 0) return null;
    return preview;
  }, [form, isOdaflowFmcgEdit, lines, selectedPartyDetail, existingDocument]);

  const openOdaflowCorrectionDialog = React.useCallback((preview: OdaflowEditChangePreview) => {
    odaflowPendingRevertRef.current = {
      lineIds: preview.products.map((product) => product.lineId),
      revertCustomer: Boolean(preview.customer),
    };
    setOdaflowChangePreview(preview);
    setOdaflowCorrectionOpen(true);
  }, []);

  const revertOdaflowPendingChanges = React.useCallback(() => {
    const pending = odaflowPendingRevertRef.current;
    const baseline = odaflowBaselineRef.current;
    if (!pending || !baseline) return;

    odaflowDialogLockRef.current = true;
    if (pending.revertCustomer) {
      form.setValue("party", baseline.partyId, { shouldDirty: true });
    }
    if (pending.lineIds.length) {
      setLines((prev) =>
        prev.map((line) => {
          const lineKey = line.sourceLineId ?? line.id;
          if (!pending.lineIds.includes(lineKey)) return line;
          const previous = baseline.lines[lineKey];
          if (!previous) return line;
          return {
            ...line,
            productId: previous.productId,
            name: previous.label,
            sku: previous.label,
          };
        })
      );
    }
    odaflowPendingRevertRef.current = null;
    window.setTimeout(() => {
      odaflowDialogLockRef.current = false;
    }, 0);
  }, [form]);

  const applyConfirmedCorrectionsToBaseline = React.useCallback(
    (corrections: OdaflowMappingCorrectionsPayload) => {
      const baseline = odaflowBaselineRef.current;
      if (!baseline) return;

      if (corrections.customer) {
        baseline.partyId = corrections.customer.newPartyId;
        baseline.partyLabel = selectedPartyDetail?.name ?? corrections.customer.newPartyId;
      }

      for (const product of corrections.products ?? []) {
        const previous = baseline.lines[product.lineId];
        if (!previous) continue;
        const line = lines.find((entry) => (entry.sourceLineId ?? entry.id) === product.lineId);
        baseline.lines[product.lineId] = {
          ...previous,
          productId: product.newProductId,
          label: line?.name ?? previous.label,
        };
      }
    },
    [lines, selectedPartyDetail]
  );

  const saveEditedDocument = React.useCallback(
    async (corrections?: OdaflowMappingCorrectionsPayload) => {
      if (!existingDocument) return;
      const payload = {
        ...buildDraftPayload(),
        ...(corrections ? { odaflowMappingCorrections: corrections } : {}),
        ...(deliveryNoteEdit && editReason.trim() ? { editReason: editReason.trim() } : {}),
        ...((routeDeliveryKind ?? chosenDeliveryKindRef.current)
          ? { routeDeliveryKind: routeDeliveryKind ?? chosenDeliveryKindRef.current }
          : {}),
        ...(receivedAboveSourceRef.current ? { receivedAboveSource: receivedAboveSourceRef.current } : {}),
      };
      const patched = await patchDocumentApi(type as DocTypeKey, existingDocument.id, payload);
      toast.success(`${label} updated.`);
      if (patched.pickPackSyncWarning) toast.warning(patched.pickPackSyncWarning);
      if (type === "bill" && invoiceCopyFile) {
        try {
          await uploadDocumentAttachmentApi("bill", existingDocument.id, invoiceCopyFile);
          toast.success(`Invoice copy ${invoiceCopyFile.name} attached.`);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Upload failed.";
          toast.error(`The bill was saved, but the invoice copy did not upload. ${message}`);
        }
      }
      allowLeaveRef.current = true;
      router.push(`/docs/${type}/${existingDocument.id}`);
    },
    [buildDraftPayload, deliveryNoteEdit, editReason, existingDocument, invoiceCopyFile, label, router, routeDeliveryKind, type]
  );

  const confirmOdaflowCorrectionReasons = React.useCallback(
    (corrections: OdaflowMappingCorrectionsPayload) => {
      const merged = mergeOdaflowMappingCorrections(odaflowConfirmedCorrections, corrections);
      applyConfirmedCorrectionsToBaseline(merged);
      setOdaflowConfirmedCorrections(merged);
      setOdaflowCorrectionOpen(false);
      setOdaflowChangePreview(null);
      odaflowPendingRevertRef.current = null;
      toast.success("Reason saved for this change.");
    },
    [applyConfirmedCorrectionsToBaseline, odaflowConfirmedCorrections]
  );

  const handleOdaflowCorrectionOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open && odaflowCorrectionOpen) {
        revertOdaflowPendingChanges();
      }
      setOdaflowCorrectionOpen(open);
      if (!open) {
        setOdaflowChangePreview(null);
      }
    },
    [odaflowCorrectionOpen, revertOdaflowPendingChanges]
  );

  const hasOdaflowConfirmedCorrections = Boolean(
    odaflowConfirmedCorrections.customer || (odaflowConfirmedCorrections.products?.length ?? 0) > 0
  );

  const attachInvoiceCopy = async (docId: string) => {
    if (type !== "bill" || !invoiceCopyFile) return;
    try {
      await uploadDocumentAttachmentApi("bill", docId, invoiceCopyFile);
      toast.success(`Invoice copy ${invoiceCopyFile.name} attached.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      toast.error(`The bill was saved, but the invoice copy did not upload. ${message}`);
    }
  };

  const onSubmit = async () => {
    if (submitLockRef.current) return;
    if (!linesOperational) {
      toast.error(linesBlockedMessage("submit"));
      setStep(2);
      return;
    }
    if (rejectBakeryCreditCover("lines")) {
      setStep(
        coveredInvoices.length === 0 ||
          (complaintCredit && (!complaintReason || !String(form.getValues("warehouse") ?? "").trim()))
          ? 1
          : 2,
      );
      return;
    }
    if (stockBlockReason) {
      toast.error(stockBlockReason);
      return;
    }
    if (fmcgOrg && type === "grn") {
      if (!String(form.getValues("party") ?? "").trim()) {
        toast.error("Select the supplier.");
        setStep(1);
        return;
      }
      if (!String(form.getValues("supplierInvoiceNumber") ?? "").trim() && !linkedSupplierBillId) {
        toast.error("Enter the supplier invoice number. The goods receipt has to be linked to a supplier invoice.");
        setStep(1);
        return;
      }
    }
    if (isEditMode && existingDocument) {
      const mappingChanges = buildOdaflowChangePreview();
      if (mappingChanges) {
        const unconfirmed = filterUnconfirmedOdaflowChanges(mappingChanges, odaflowConfirmedCorrections);
        if (unconfirmed.customer || unconfirmed.products.length) {
          toast.error("Choose a reason for each Odaflow customer or product change before saving.");
          return;
        }
      }
      if (askRouteDeliveryKind && !routeDeliveryKind && !chosenDeliveryKindRef.current) {
        setDeliveryKindOpen(true);
        return;
      }
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      if (isEditMode && existingDocument) {
        await saveEditedDocument(hasOdaflowConfirmedCorrections ? odaflowConfirmedCorrections : undefined);
        setOdaflowConfirmedCorrections({});
        return;
      }
      const payload = buildDraftPayload();
      if (creditOverrideGranted && creditOverrideReason) {
        (payload as Record<string, unknown>).notes = `[Credit override: ${creditOverrideReason}]`;
      }
      const result = await createDocumentApi(type as DocTypeKey, payload);
      allowLeaveRef.current = true;
      toast.success(`${label} draft created.`);
      if (result.pickPackSyncWarning) toast.warning(result.pickPackSyncWarning);
      void deleteDocumentDraftApi(type).catch(() => {});
      void attachInvoiceCopy(result.id);
      router.push(`/docs/${type}/${result.id}`);
    } catch (error) {
      submitLockRef.current = false;
      setSubmitting(false);
      const err = error as Error & { status?: number; silent?: boolean; body?: { code?: string; details?: unknown } };
      if (err.silent) return;
      if (isEditMode && err.body?.code === "ROUTE_STOCK_CHOICE" && isReceivedAbovePlan(err.body.details)) {
        receivedAboveKindRef.current = chosenDeliveryKindRef.current;
        setReceivedAbovePlan(err.body.details);
        return;
      }
      if (err.status === 403 || err.message?.toLowerCase().includes("forbidden")) {
        toast.error(`You don't have permission to ${isEditMode ? "update" : "create"} this document.`);
      } else {
        toast.error(err.message || `Failed to ${isEditMode ? "update" : "create"} document.`);
      }
    }
  };

  const headerSection = config?.createFormSections.find((s) => s.id === "header");
  const baseHeaderFields = headerSection?.fields ?? [];
  const deliveryWarehouseField: FormFieldConfig = {
    id: "warehouse",
    label: "Route warehouse",
    type: "select",
    required: true,
  };
  const headerFields =
    routeDeliveryStore && !baseHeaderFields.some((field) => field.id === "warehouse")
      ? (() => {
          const branchIndex = baseHeaderFields.findIndex((field) => field.id === "branch");
          if (branchIndex < 0) return [deliveryWarehouseField, ...baseHeaderFields];
          return [
            ...baseHeaderFields.slice(0, branchIndex),
            deliveryWarehouseField,
            ...baseHeaderFields.slice(branchIndex),
          ];
        })()
      : baseHeaderFields;

  React.useEffect(() => {
    if (
      !isOdaflowFmcgEdit ||
      !editHydratedRef.current ||
      odaflowDialogLockRef.current ||
      odaflowCorrectionOpen
    ) {
      return;
    }

    const mappingChanges = buildOdaflowChangePreview();
    if (!mappingChanges) return;

    const unconfirmed = filterUnconfirmedOdaflowChanges(mappingChanges, odaflowConfirmedCorrections);
    if (!unconfirmed.customer && unconfirmed.products.length === 0) return;

    openOdaflowCorrectionDialog(unconfirmed);
  }, [
    buildOdaflowChangePreview,
    isOdaflowFmcgEdit,
    lines,
    odaflowConfirmedCorrections,
    odaflowCorrectionOpen,
    openOdaflowCorrectionDialog,
    selectedPartyId,
  ]);

  const selectedCurrency = form.watch("currency") || baseCurrency;
  const selectedFxDate = form.watch("fxDate") || form.watch("date") || todayNairobiYmd();
  /** Stored: base per 1 doc unit. Shown in UI: doc per 1 base (inverse). */
  const storedExchangeRate = form.watch("exchangeRate") ?? 1;
  const displayDocPerBaseRate =
    selectedCurrency !== baseCurrency &&
    storedExchangeRate > 0 &&
    Number.isFinite(storedExchangeRate)
      ? 1 / storedExchangeRate
      : "";
  const resolvedPriceListId =
    (selectedPartyId ? customerDefaultPriceLists[selectedPartyId] : undefined) ?? fallbackPriceListId;
  const lineEditorMode =
    type === "bill" || type === "purchase-order" || type === "grn" ||
    type === "purchase-request" || type === "purchase-credit-note" || type === "purchase-debit-note"
      ? "purchasing" : "sales";
  const useCostPricing = lineEditorMode === "purchasing" && !supplierCostListId;
  // For sales docs, the user may override the price list; otherwise fall back to customer default or org default.
  const effectiveSalesPriceListId = overridePriceListId ?? resolvedPriceListId;
  const lineEditorPriceListId = lineEditorMode === "purchasing"
    ? (supplierCostListId ?? "")
    : effectiveSalesPriceListId;
  const lineEditorPricingByProductId = lineEditorMode === "purchasing" && supplierCostListId
    ? costPricingByProductId
    : pricingByProductId;

  // Purchasing: remember the last cost typed for each item (same supplier first), like Sage.
  const [lastPurchasePricesByProductId, setLastPurchasePricesByProductId] = React.useState<Record<string, LastPurchasePrice[]>>({});
  const lastPriceProductKey = React.useMemo(
    () => [...new Set(productLines.map((line) => line.productId).filter(Boolean))].sort().join(","),
    [productLines]
  );
  const existingDocumentId = existingDocument?.id;
  React.useEffect(() => {
    if (lineEditorMode !== "purchasing" || step !== 2 || !lastPriceProductKey || !isApiConfigured()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchLastPurchasePricesApi({
        productIds: lastPriceProductKey.split(","),
        supplierId: selectedPartyId || undefined,
        excludeDocumentId: isEditMode ? existingDocumentId : undefined,
      })
        .then((rows) => {
          if (cancelled) return;
          const grouped: Record<string, LastPurchasePrice[]> = {};
          for (const row of rows) (grouped[row.key] ??= []).push(row);
          setLastPurchasePricesByProductId(grouped);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [lineEditorMode, step, lastPriceProductKey, selectedPartyId, isEditMode, existingDocumentId]);

  // Pricing load: FMCG uses piece-based catalog; seafood/CoolCatch uses daily prices only.
  React.useEffect(() => {
    if (step !== 2 || lineEditorMode !== "sales" || !lineEditorPriceListId || !isApiConfigured()) {
      setDailyPricesByProductId({});
      setCatalogPricesByProductId({});
      setFmcgCatalogByProductId({});
      setDailyPriceStaleCount(0);
      setDailyPriceListName("");
      setSalesPricingReady(true);
      return;
    }
    let cancelled = false;
    setSalesPricingReady(false);

    if (fmcgOrg) {
      // FMCG: piece prices + discount from price tag (no CoolCatch daily path).
      setDailyPricesByProductId({});
      setDailyPriceStaleCount(0);
      fetchCatalogPricesApi(lineEditorPriceListId)
        .then((catalogRes) => {
          if (cancelled) return;
          const fmap: Record<string, FmcgCatalogItem> = {};
          for (const item of catalogRes.items) {
            if (item.price == null || item.price <= 0) continue;
            fmap[item.productId] = {
              productId: item.productId,
              pricePerPiece: item.pricePerPiece ?? item.price,
              discountPercent: item.discountPercent ?? 0,
              packPrices: item.packPrices,
            };
          }
          setFmcgCatalogByProductId(fmap);
          setCatalogPricesByProductId({});
          setDailyPriceListName(catalogRes.priceListName);
        })
        .catch(() => {
          if (!cancelled) {
            setFmcgCatalogByProductId({});
            setCatalogPricesByProductId({});
            setDailyPriceListName("");
          }
        })
        .finally(() => {
          if (!cancelled) setSalesPricingReady(true);
        });
    } else {
      // Seafood / other: CoolCatch daily prices only — do not inject FMCG catalog.
      setFmcgCatalogByProductId({});
      setCatalogPricesByProductId({});
      fetchDailyPricesApi(lineEditorPriceListId)
        .then((dailyRes) => {
          if (cancelled) return;
          const map: Record<string, { effectivePrice: number | null; isStale: boolean; fallbackDate?: string | null }> = {};
          for (const item of dailyRes.items) {
            map[item.productId] = {
              effectivePrice: item.effectivePrice,
              isStale: item.isStale,
              fallbackDate: item.fallbackDate,
            };
          }
          setDailyPricesByProductId(map);
          const hasAnyDaily = dailyRes.items.some(
            (i) => i.todayPrice != null || i.fallbackPrice != null || i.inheritedPrice != null
          );
          setDailyPriceStaleCount(hasAnyDaily ? dailyRes.staleCount : 0);
          setDailyPriceListName(dailyRes.priceListName);
        })
        .catch(() => {
          if (!cancelled) {
            setDailyPricesByProductId({});
            setDailyPriceStaleCount(0);
            setDailyPriceListName("");
          }
        })
        .finally(() => {
          if (!cancelled) setSalesPricingReady(true);
        });
    }

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, lineEditorPriceListId, lineEditorMode, fmcgOrg]);

  const previousPricingParty = React.useRef(existingDocument?.partyId ?? "");
  React.useEffect(() => {
    // Hydrating an existing customer must retain this document's stored tags.
    if (!selectedPartyId || previousPricingParty.current === selectedPartyId) return;
    previousPricingParty.current = selectedPartyId;
    setOverridePriceListId(null);
    setOverrideTaxConfigId(null);
    if (sheetFinishedGoods) setRepriceExistingRevision((n) => n + 1);
  }, [selectedPartyId, sheetFinishedGoods]);

  // Resolve party → category → org price tag (FMCG tags; harmless for seafood if lists exist).
  React.useEffect(() => {
    if (!fmcgOrg || !selectedPartyId || lineEditorMode !== "sales" || !isApiConfigured()) return;
    let cancelled = false;
    resolveCustomerPriceListApi(selectedPartyId)
      .then((resolved) => {
        if (cancelled || !resolved.priceListId) return;
        setCustomerDefaultPriceLists((prev) => ({
          ...prev,
          [selectedPartyId]: resolved.priceListId!,
        }));
        setCustomerPriceListSources((prev) => ({
          ...prev,
          [selectedPartyId]: resolved.source === "none" ? "party" : resolved.source === "org" ? "party" : resolved.source,
        }));
        if (resolved.source === "org") {
          setFallbackPriceListId(resolved.priceListId);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedPartyId, lineEditorMode, fmcgOrg]);

  // Load FMCG tax tags for sales documents and for purchasing (PO, GRN, supplier bill).
  React.useEffect(() => {
    const wantsTaxTags = fmcgOrg && (lineEditorMode === "sales" || fmcgPurchaseDoc);
    if (!wantsTaxTags || !isApiConfigured()) return;
    let cancelled = false;
    fetchTaxConfigsApi()
      .then((items) => {
        if (!cancelled) setTaxConfigOptions(items.filter((t) => t.isActive !== false));
      })
      .catch(() => {
        if (!cancelled) setTaxConfigOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [fmcgOrg, fmcgPurchaseDoc, lineEditorMode]);

  // Resolve party → org tax tag and apply to lines / inclusive flag.
  React.useEffect(() => {
    if (!fmcgOrg || lineEditorMode !== "sales" || !isApiConfigured()) return;
    let cancelled = false;
    resolveCustomerTaxConfigApi(selectedPartyId || undefined)
      .then((resolved) => {
        if (cancelled || !resolved.config) return;
        setResolvedTaxConfigId(resolved.taxConfigId);
        setTaxConfigSource(resolved.source);
        if (!overrideTaxConfigId) {
          applyTaxConfigToLines(resolved.config, taxCodes);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedPartyId, lineEditorMode, fmcgOrg, applyTaxConfigToLines, overrideTaxConfigId, taxCodes]);

  // Purchasing documents default to VAT inclusive. A tag copied from a PO or GRN wins.
  React.useEffect(() => {
    if (!fmcgPurchaseDoc || isEditMode || overrideTaxConfigId) return;
    const inclusive =
      taxConfigOptions.find((tag) => tag.code === "VAT16-INCL") ??
      taxConfigOptions.find((tag) => tag.pricesAreTaxInclusive && tag.rate === 16);
    if (!inclusive) return;
    setResolvedTaxConfigId(inclusive.id);
    setTaxConfigSource("org");
    applyTaxConfigToLines(inclusive, taxCodes);
  }, [
    applyTaxConfigToLines,
    fmcgPurchaseDoc,
    isEditMode,
    overrideTaxConfigId,
    taxCodes,
    taxConfigOptions,
  ]);

  // When tax codes finish loading, re-apply the active tax tag so VAT amounts compute correctly.
  React.useEffect(() => {
    if (!fmcgOrg || !effectiveTaxConfig || taxCodes.length === 0) return;
    applyTaxConfigToLines(effectiveTaxConfig, taxCodes);
  }, [fmcgOrg, effectiveTaxConfig?.id, taxCodes.length, applyTaxConfigToLines]);

  React.useEffect(() => {
    if (!selectedPartyId) {
      setSelectedPartyDetail(null);
      setCreditSummary(null);
      setCreditOverrideGranted(false);
      setPartyDetailLoading(false);
      return;
    }
    let cancelled = false;
    setPartyDetailLoading(true);
    Promise.all([
      fetchPartyByIdApi(selectedPartyId),
      fetchPartyCreditSummaryApi(selectedPartyId),
    ]).then(([party, credit]) => {
      if (!cancelled) {
        setSelectedPartyDetail(party);
        setCreditSummary(credit);
        setCreditOverrideGranted(false);
        setPartyDetailLoading(false);
      }
    }).catch(() => {
      if (!cancelled) {
        setSelectedPartyDetail(null);
        setCreditSummary(null);
        setPartyDetailLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [selectedPartyId]);

  React.useEffect(() => {
    if (selectedCurrency === baseCurrency) {
      form.setValue("exchangeRate", 1);
      return;
    }
    let cancelled = false;
    setLoadingFxRate(true);
    fetchSavedExchangeRateApi({
      fromCurrency: selectedCurrency,
      toCurrency: baseCurrency,
      date: selectedFxDate,
    })
      .then((rate) => {
        if (!cancelled) {
          form.setValue("exchangeRate", rate.rate);
        }
      })
      .catch(() => {
        if (!cancelled) {
          form.setValue("exchangeRate", form.getValues("exchangeRate") || 1);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingFxRate(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [baseCurrency, form, selectedCurrency, selectedFxDate]);

  // For franchise outlets creating a PO or PR: auto-set the HQ supplier and jump to step 2.
  React.useEffect(() => {
    const isSupplierDoc = type === "purchase-order" || type === "purchase-request";
    if (orgRole !== "FRANCHISEE" || !isSupplierDoc) return;
    let cancelled = false;
    fetchFranchiseOutletHqSupplier()
      .then((hq) => {
        if (cancelled) return;
        autoFilledPartyRef.current = hq.id;
        form.setValue("party", hq.id);
        setHqSupplierName(hq.name);
        setStep(2);
      })
      .catch(() => {
        // Fallback: try first active supplier from party search
        return searchPartyLookupOptionsApi({ role: "supplier", status: "ACTIVE", limit: 1 }).then((options) => {
          if (cancelled || !options.length) return;
          const hq = options[0];
          autoFilledPartyRef.current = hq.id;
          form.setValue("party", hq.id);
          setHqSupplierName(hq.label);
          setStep(2);
        });
      })
      .catch(() => {
        // If still no HQ supplier found, remain on step 1 but don't block.
      });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgRole, type]);

  const bakeryCoverTotal = creditInvoiceCover(coveredInvoices);
  const bakeryGoodsTotal = form.watch("totalAmount") ?? 0;
  const bakeryCoverBlocked =
    bakeryCreditNotes &&
    (coveredInvoices.length === 0 || creditExceedsInvoiceCover(bakeryGoodsTotal, bakeryCoverTotal));
  const bakeryCoverCurrency = coveredInvoices[0]?.currency || selectedCurrency;
  const stepAdvanceBlocked =
    (step === 1 && !headerStepReady) ||
    (step === 2 && (!linesStepReady || !linesOperational || Boolean(stockBlockReason) || bakeryCoverBlocked));
  const stepAdvanceBlockReason =
    step === 1 && !headerStepReady
      ? "Loading header fields…"
      : step === 2 && !linesStepReady
        ? "Loading line items and product catalog…"
        : step === 2 && !linesOperational
          ? linesBlockedMessage("continue")
          : step === 2 && stockBlockReason
            ? stockBlockReason
            : undefined;

  const formDirty = form.formState.isDirty;
  const partyValue = (form.getValues("party") || "").trim();
  const hasInlineEditChanges = explicitSheetEdit && existingDocument && (
    formDirty || hasDeliverySiteChange || selectedPartyId !== (existingDocument.partyId ?? "") ||
    (overridePriceListId ?? existingDocument.priceListId) !== existingDocument.priceListId ||
    (overrideTaxConfigId ?? existingDocument.taxConfigId) !== existingDocument.taxConfigId ||
    !sameEditableLines(existingDocument.lines, billableLines, existingDocument.linesAreTaxInclusive ?? false)
  );
  const hasUserEntries = Boolean(hasInlineEditChanges) || !isEditMode &&
    (formDirty || hasDeliverySiteChange ||
      lines.some((line) => Number.isFinite(line.qty) && line.qty > 0) ||
      Boolean(partyValue && partyValue !== autoFilledPartyRef.current) ||
      Boolean((form.getValues("reference") || "").trim()) ||
      Boolean((form.getValues("supplierInvoiceNumber") || "").trim()) ||
      Boolean((form.getValues("supplierCuInvoiceNumber") || "").trim()) ||
      Boolean((form.getValues("poRef") || "").trim()) ||
      Boolean((form.getValues("dueDate") || "").trim()));
  const hasEntriesRef = React.useRef(false);
  hasEntriesRef.current = hasUserEntries;

  React.useEffect(() => {
    if (isEditMode && !explicitSheetEdit) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowLeaveRef.current || !hasEntriesRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (allowLeaveRef.current || !hasEntriesRef.current) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      const next = `${url.pathname}${url.search}${url.hash}`;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (next === current) return;
      event.preventDefault();
      event.stopPropagation();
      pendingLeaveRef.current = `${url.pathname}${url.search}`;
      setLeaveConfirmOpen(true);
    };
    const currentUrl = window.location.href;
    window.history.pushState({ docCreateGuard: type }, "", currentUrl);
    const onPopState = () => {
      if (allowLeaveRef.current) return;
      if (!hasEntriesRef.current) {
        allowLeaveRef.current = true;
        window.history.back();
        return;
      }
      window.history.pushState({ docCreateGuard: type }, "", currentUrl);
      pendingLeaveRef.current = "back";
      setLeaveConfirmOpen(true);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
    };
  }, [isEditMode, explicitSheetEdit, type]);

  const denseLines = bakeryOrg && sheetFinishedGoods && step === 2;

  return (
    <div className={cn("space-y-4", isEditMode && "space-y-3", denseLines && "space-y-1.5")}>
      {hqSupplierName && (type === "purchase-order" || type === "purchase-request") && (
        <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-sm">
          <Icons.Store className="h-4 w-4 text-primary shrink-0" />
          <span>Ordering from <strong>{hqSupplierName}</strong></span>
        </div>
      )}
      {explicitSheetEdit && !deliveryNoteEdit ? <p role="status" className="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground"><Icons.Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />Changes stay in this form until you choose Save changes. Customer defaults are not changed.</p> : null}
      {submittedSalesOrderEdit && !explicitSheetEdit ? <p role="status" className="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground"><Icons.Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />This order is already submitted. Lines, route warehouse, and ship to stay in this form until you choose Save changes.</p> : null}
      {deliveryNoteEdit ? <p role="status" className="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground"><Icons.Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />Changes stay in this form until you choose Save changes. You can add a reason when you save. The delivery note keeps each saved version in its edit history.</p> : null}
      <DocumentStepper
        step={step}
        maxStepReached={maxStepReached}
        maxForwardStep={explicitSheetEdit && step === 1 ? 2 : linesStepReady ? STEPS.length : Math.min(maxStepReached, 2)}
        steps={STEPS}
        onStepSelect={(s) => void goToStep(s)}
        compact={denseLines || isEditMode}
      />

      {step === 1 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle>1. Header</CardTitle>
            {copilotEnabled ? (
              <Button type="button" variant="ghost" size="sm" onClick={openDrawer}>
                <Icons.Sparkles className="mr-2 h-4 w-4" />
                Generate draft with Copilot
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="pt-2 pb-4">
            {!branchWarehouseReady ? (
              <div className="mb-4 flex items-center gap-2 rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                <Icons.Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                Loading header fields…
              </div>
            ) : null}
            {type === "bill" && loadingPo && (
              <p className="mb-3 text-xs text-muted-foreground">Loading supplier and lines from linked document…</p>
            )}
            {fmcgOrg && type === "bill" ? (
              <div className="mb-4 space-y-2 rounded-lg border bg-muted/30 p-4">
                <Label>Goods receipt</Label>
                <AsyncSearchableSelect
                  value={billSourceLink?.typeKey === "grn" ? billSourceLink.id : ""}
                  onValueChange={(grnId) => {
                    if (!grnId) {
                      setBillSourceLink(null);
                      return;
                    }
                    void handleBillFromGrn(grnId);
                  }}
                  loadOptions={async (q) => {
                    const page = await fetchDocumentListPageApi("grn", {
                      search: q,
                      limit: 20,
                      partyId: form.getValues("party") || undefined,
                    });
                    return page.items
                      .filter((item) => item.status !== "CANCELLED")
                      .map((item) => ({
                        id: item.id,
                        label: item.number,
                        description: [item.party, item.status, item.date].filter(Boolean).join(" · "),
                      }));
                  }}
                  placeholder="Link a goods receipt"
                  searchPlaceholder="GRN number"
                  emptyMessage="No goods receipts found."
                  allowClear
                  disabled={loadingPo}
                />
                <p className="text-xs text-muted-foreground">
                  Optional. Linking a goods receipt fills the supplier, lines, and tax bracket from what was received.
                </p>
              </div>
            ) : null}
            <form data-arrow-nav="" className={cn("space-y-4", !branchWarehouseReady && "pointer-events-none opacity-60")}>
              {type === "grn" && (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                  <div className="flex items-start gap-2">
                    <Icons.Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                    <p className="text-sm text-muted-foreground">
                      Select a Purchase Order to auto-fill supplier, warehouse, and line items (remaining quantities). Skip if receiving goods without a PO.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label>Purchase Order</Label>
                    <AsyncSearchableSelect
                      value={linkedPoId ?? ""}
                      onValueChange={(poId) => {
                        if (!poId) {
                          handlePoClear();
                        } else {
                          void handlePoSelect(poId, null);
                        }
                      }}
                      onOptionSelect={(opt) => {
                        if (opt && linkedPoId === opt.id) return;
                        if (opt) void handlePoSelect(opt.id, opt as PurchaseOrderLookupOption);
                      }}
                      loadOptions={async (q) => {
                        const items = await searchPurchaseOrderLookupApi(q);
                        return items.map((item) => ({
                          id: item.id,
                          label: item.label,
                          description: item.description,
                          badges: [{ label: item.status, variant: item.status === "APPROVED" ? "default" : "secondary" as const }],
                        }));
                      }}
                      selectedOption={linkedPoOption ? { id: linkedPoOption.id, label: linkedPoOption.label, description: linkedPoOption.description } : null}
                      placeholder="Search by PO number..."
                      searchPlaceholder="Type PO number or reference"
                      emptyMessage="No purchase orders found."
                      allowClear
                      disabled={loadingPo}
                      recentStorageKey="lookup:recent-pos"
                    />
                    {loadingPo && (
                      <p className="text-xs text-muted-foreground">Loading PO details...</p>
                    )}
                    {linkedPoId && !loadingPo && !form.watch("warehouse") && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        This PO has no warehouse set — please select a warehouse below.
                      </p>
                    )}
                    {linkedPoId && !loadingPo && form.watch("warehouse") && (
                      <p className="text-xs text-green-600 dark:text-green-400">
                        Supplier, warehouse, and lines have been prefilled from this PO. You can still edit them below.
                      </p>
                    )}
                  </div>
                  {fmcgOrg ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <RenderField
                        field={{ id: "supplier", label: "Supplier", type: "entity", entityType: "supplier", required: true }}
                        form={form}
                        options={fieldOptions.supplier}
                        selectedPartyOption={selectedPartyOption}
                        selectedWarehouseOption={selectedWarehouseOption}
                        warehouseOptionsLoading={!branchWarehouseReady}
                        branchId={watchedBranch}
                        fmcgOrg={fmcgOrg}
                        onCreateNewSupplier={(query) => {
                          setQuickAddSupplierInitialName(query);
                          setShowQuickAddSupplier(true);
                        }}
                      />
                      <div className="space-y-2">
                        <Label>Supplier invoice no.</Label>
                        <Input
                          {...form.register("supplierInvoiceNumber")}
                          placeholder="Invoice number on the supplier tax invoice"
                        />
                        <p className="text-xs text-muted-foreground">
                          Required. Posting this receipt creates or links the supplier invoice.
                        </p>
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label>Existing supplier invoice</Label>
                        <AsyncSearchableSelect
                          value={linkedSupplierBillId ?? ""}
                          onValueChange={(billId) => {
                            if (!billId) {
                              setLinkedSupplierBillId(null);
                              return;
                            }
                            setLinkedSupplierBillId(billId);
                          }}
                          onOptionSelect={(opt) => {
                            if (!opt) return;
                            setLinkedSupplierBillId(opt.id);
                            const invoiceNo = opt.description?.match(/^Invoice ([^·]+)/)?.[1]?.trim();
                            if (invoiceNo) form.setValue("supplierInvoiceNumber", invoiceNo);
                          }}
                          loadOptions={async (q) => {
                            const page = await fetchDocumentListPageApi("bill", {
                              search: q,
                              limit: 20,
                              partyId: form.getValues("party") || undefined,
                            });
                            return page.items
                              .filter((item) => item.status !== "CANCELLED")
                              .map((item) => ({
                                id: item.id,
                                label: item.supplierInvoiceNumber || item.number,
                                description: [
                                  item.supplierInvoiceNumber ? `Invoice ${item.supplierInvoiceNumber}` : item.number,
                                  item.party,
                                  item.status,
                                ]
                                  .filter(Boolean)
                                  .join(" · "),
                              }));
                          }}
                          placeholder="Link a supplier invoice you already entered"
                          searchPlaceholder="Invoice number or bill number"
                          emptyMessage="No supplier invoices found."
                          allowClear
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {headerFields.filter((f) => {
                  if (f.type === "po-search" || (joyRouteOrderEnabled && f.id === "warehouse")) return false;
                  // For franchise outlets, the HQ supplier is auto-set — hide the party picker.
                  if (isHqDoc && f.id === "party") return false;
                  return true;
                }).map((f) => (
                    <RenderField
                      key={f.id}
                      field={f}
                      form={form}
                      options={
                        routeDeliveryStore && f.id === "warehouse"
                          ? (fieldOptions[f.id] ?? []).filter((option) => !/dispatch/i.test(option.label))
                          : fieldOptions[f.id]
                      }
                      selectedPartyOption={selectedPartyOption}
                      selectedWarehouseOption={selectedWarehouseOption}
                      warehouseOptionsLoading={!branchWarehouseReady}
                      branchId={routeDeliveryStore && f.id === "warehouse" ? undefined : watchedBranch}
                      hint={
                        routeDeliveryStore && f.id === "warehouse"
                          ? "This store is the route the order is delivered on."
                          : undefined
                      }
                      fmcgOrg={fmcgOrg}
                      onCreateNewCustomer={(query) => {
                        setQuickAddInitialName(query);
                        setShowQuickAddCustomer(true);
                      }}
                      onCreateNewSupplier={(query) => {
                        setQuickAddSupplierInitialName(query);
                        setShowQuickAddSupplier(true);
                      }}
                      onCreateNewWarehouse={() => {
                        window.open("/master/warehouses", "_blank", "noopener,noreferrer");
                      }}
                    />
                ))}
              </div>
              {bakeryOrg &&
              (type === "sales-order" ||
                type === "invoice" ||
                type === "delivery-note" ||
                (type === "credit-note" && !complaintCredit)) ? (
                <div className="max-w-xl space-y-2">
                  <Label htmlFor="customer-lpo">Customer L.P.O. number</Label>
                  <Input
                    id="customer-lpo"
                    {...form.register("customerLpoNumber")}
                    placeholder="Optional"
                  />
                  <p className="text-xs text-muted-foreground">
                    {type === "sales-order"
                      ? "Type this when the customer gave a purchase order number. It is copied to the delivery note."
                      : "Type this when the customer gave a purchase order number. Leave it blank when they did not."}
                  </p>
                </div>
              ) : null}
              {showShipTo && selectedPartyId && (
                <div className="mt-3 max-w-xl space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor="ship-to-site">Ship to</Label>
                    <AsyncSearchableSelect
                      id="ship-to-site"
                      value={selectedDeliverySite ?? SHIP_TO_MAIN_ID}
                      onValueChange={(id) => {
                        const siteId = !id || id === SHIP_TO_MAIN_ID ? null : id;
                        setShipAddressDraft(null);
                        setDeliverySiteSelection({ partyId: selectedPartyId, id: siteId });
                        if (!siteId) {
                          setResolvedShipTo(null);
                          return;
                        }
                        const site = shipToCacheRef.current.get(siteId);
                        if (site?.partyId === selectedPartyId) setResolvedShipTo({ partyId: selectedPartyId, site });
                      }}
                      loadOptions={loadShipToOptions}
                      selectedOption={selectedShipToOption}
                      placeholder="Customer’s main address"
                      searchPlaceholder="Search this customer's branches"
                      emptyMessage="No branch matches. Use Save new branch to add it."
                      onCreateNew={openNewBranch}
                      createNewLabel="Save new branch"
                      reloadToken={`${selectedPartyId}:${shipToListVersion}`}
                      recentStorageKey={`lookup:recent-ship-to:${selectedPartyId}`}
                    />
                    <p className="text-xs text-muted-foreground">
                      These are the customer’s branches from the Branches page, the same list SFA reps see.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="delivery-address">Delivery address</Label>
                    <Textarea
                      id="delivery-address"
                      value={shipAddressText}
                      onChange={(event) => {
                        setDeliverySiteError("");
                        setShipAddressDraft({
                          partyId: selectedPartyId,
                          siteKey: selectedDeliverySite ?? SHIP_TO_MAIN_ID,
                          text: event.target.value,
                          dirty: true,
                        });
                      }}
                      placeholder={selectedDeliverySite
                        ? "Type the delivery address for this location"
                        : "Type the address on the customer record"}
                      rows={2}
                      className="min-h-[60px] resize-y"
                    />
                    <p className="text-xs text-muted-foreground">
                      {shipAddressSaving
                        ? "Saving on the customer…"
                        : selectedDeliverySite
                          ? "This delivery address stays on the customer. Edit it here and the next order can pick the updated one."
                          : "This is the address on the customer record. Edit it here and the customer keeps the new one."}
                    </p>
                  </div>
                  {deliverySiteError && <p className="text-xs text-destructive">{deliverySiteError}</p>}
                </div>
              )}
              {joyRouteOrderEnabled && (
                <JoyOrderRouteFields
                  date={routeDeliveryDate}
                  onDateChange={setDeliveryDateOverride}
                  routes={availableDeliveryRoutes}
                  route={activeCollectionRoute}
                  savedRoute={activeRouteLookup?.saved}
                  onRouteChange={(routeId) => {
                    editRouteHoldRef.current = null;
                    setRouteSelection({ key: routeLookupKey, routeId });
                  }}
                  salesRep={routeSalesRep}
                  onSalesRepChange={onRouteSalesRepChange}
                  tillNumber={routeTill}
                  onTillChange={setRouteTillChoice}
                  legacyPickStoreLabel={legacyRouteSourceLabel}
                  hasCustomer={!!selectedPartyId}
                  captions={!isEditMode}
                  loading={!!selectedPartyId && !!routeDeliveryDate && !activeRouteLookup}
                  error={activeRouteLookup?.error}
                />
              )}
              {complaintCredit && (
                <div className="grid gap-4 sm:grid-cols-2 mt-4">
                  <div className="space-y-2">
                    <Label htmlFor="credit-note-reason">Reason *</Label>
                    <Select value={complaintReason} onValueChange={setComplaintReason}>
                      <SelectTrigger id="credit-note-reason" aria-label="Credit note reason">
                        <SelectValue placeholder="Select reason" />
                      </SelectTrigger>
                      <SelectContent>
                        {COMPLAINT_CREDIT_REASONS.map((reason) => (
                          <SelectItem key={reason.code} value={reason.code}>
                            {reason.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Why the customer is credited. The goods are booked into the warehouse above under this reason.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="customer-return-number">Return number (optional)</Label>
                    <Input
                      id="customer-return-number"
                      value={customerReturnNumber}
                      maxLength={60}
                      autoComplete="off"
                      placeholder="The customer's return number"
                      onChange={(event) => setCustomerReturnNumber(event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      This note is numbered RT (returned). Credit notes from an invoice keep CN.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="credit-note-lpo">L.P.O. number (optional)</Label>
                    <Input
                      id="credit-note-lpo"
                      {...form.register("customerLpoNumber")}
                      maxLength={80}
                      autoComplete="off"
                      placeholder="The customer's L.P.O. number"
                    />
                    <p className="text-xs text-muted-foreground">
                      Printed on the credit note. Leave it blank when the customer gave none.
                    </p>
                  </div>
                </div>
              )}
              {type === "delivery-note" ? (
                <p className="text-xs text-muted-foreground mt-2">
                  Warehouse is optional. If unset, stock and pick-pack use your branch&apos;s default fulfilment warehouse (HQ / Main).
                </p>
              ) : null}
              <div className="border-t pt-4 mt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1">
                      <Label>Currency</Label>
                      <ExplainThis
                        prompt="Explain: Currency vs base currency in this ERP."
                        label="Explain currency"
                      />
                    </div>
                    <Select
                      value={selectedCurrency}
                      onValueChange={(v) => {
                        form.setValue("currency", v);
                        form.setValue(
                          "exchangeRate",
                          v === baseCurrency ? 1 : form.watch("exchangeRate") || 1
                        );
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {financialSettings.enabledCurrencies.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {selectedCurrency !== baseCurrency && (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-center gap-1">
                          <Label>
                            Exchange rate ({selectedCurrency} per 1 {baseCurrency})
                          </Label>
                          <ExplainThis
                            prompt="Explain: This field is how many units of the document currency equal one unit of base currency (e.g. how many UGX per 1 KES). The system stores the inverse internally so totals in base stay correct: base total = document amount ÷ this value."
                            label="Explain exchange rate"
                          />
                        </div>
                        <Input
                          type="number"
                          step="any"
                          value={displayDocPerBaseRate === "" ? "" : displayDocPerBaseRate}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "" || raw === "-") return;
                            const v = parseFloat(raw);
                            if (!Number.isFinite(v) || v <= 0) return;
                            form.setValue("exchangeRate", storedRateFromDocPerBase(v), {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                          }}
                        />
                        <p className="text-xs text-muted-foreground">
                          {loadingFxRate
                            ? `Loading saved ${selectedCurrency} per 1 ${baseCurrency}…`
                            : `Saved ${selectedCurrency} per 1 ${baseCurrency} for ${selectedFxDate}. You can still override it.`}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label>FX date</Label>
                        <Input type="date" {...form.register("fxDate")} />
                      </div>
                    </>
                  )}
                </div>
              </div>
              {bakeryCreditNotes && (
                <CreditNoteInvoicePicker
                  customerId={selectedPartyId || undefined}
                  creditDate={creditNoteDate}
                  currency={selectedCurrency}
                  selected={coveredInvoices}
                  onChange={setCoveredInvoices}
                  excludeCreditNoteId={isEditMode ? existingDocument?.id : undefined}
                />
              )}
              {selectedPartyDetail && (
                <CreditPanel
                  partyDetail={selectedPartyDetail}
                  creditSummary={creditSummary}
                  orderTotal={form.watch("totalAmount") ?? 0}
                  currency={selectedCurrency}
                  categoryName={selectedPartyDetail.customerCategoryId ? (customerCategoryNameById[selectedPartyDetail.customerCategoryId] ?? selectedPartyDetail.customerCategoryId) : undefined}
                  paymentTermsName={selectedPartyDetail.paymentTermsId ? (paymentTermsNameById[selectedPartyDetail.paymentTermsId] ?? selectedPartyDetail.paymentTermsId) : undefined}
                  overrideGranted={creditOverrideGranted}
                />
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card className="relative">
          {linesLoadingUiActive ? (
            <>
              <div
                className="h-1 w-full overflow-hidden bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={linesLoadProgress}
                aria-label="Loading line items"
              >
                <div
                  className="h-full bg-primary transition-[width] duration-500 ease-out"
                  style={{ width: `${linesLoadProgress}%` }}
                />
              </div>
              <div className="flex items-center gap-2 border-b border-border/60 bg-muted/30 px-6 py-2.5 text-sm text-muted-foreground">
                <Icons.Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span aria-live="polite">
                  Loading products, pricing, and line details… {linesLoadProgress}%
                </span>
              </div>
            </>
          ) : null}
          {bakeryCreditNotes && (
            <div
              role={bakeryCoverBlocked ? "alert" : "status"}
              className={cn(
                "mx-6 mt-4 flex flex-wrap items-baseline justify-between gap-2 rounded-md border px-3 py-2 text-sm",
                bakeryCoverBlocked ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/30"
              )}
            >
              <p>
                {coveredInvoices.length === 0
                  ? "Choose the invoices on the header before adding goods."
                  : `${coveredInvoices.length === 1 ? "1 invoice" : `${coveredInvoices.length} invoices`} selected`}
              </p>
              <p className="font-medium tabular-nums">
                Goods {formatMoney(bakeryGoodsTotal, bakeryCoverCurrency)}
                {coveredInvoices.length > 0 ? ` of ${formatMoney(bakeryCoverTotal, bakeryCoverCurrency)} cover` : ""}
              </p>
            </div>
          )}
          <CardHeader className={cn("flex flex-row flex-wrap items-center justify-between gap-3 space-y-0", denseLines && "p-3 pb-1")}>
            <CardTitle className={denseLines ? "text-base" : undefined}>2. Lines</CardTitle>
            <div className="flex items-center gap-2">
              {fmcgOrg && (lineEditorMode === "sales" || fmcgPurchaseDoc) && (
                <div className="flex flex-wrap items-end justify-end gap-3">
                  {lineEditorMode === "sales" && priceListOptions.length > 0 && (
                    <div className="flex flex-col items-end gap-0.5">
                      <div className="flex items-center gap-2">
                        <Label className="text-xs text-muted-foreground whitespace-nowrap">Price tag</Label>
                        <Select
                          value={effectiveSalesPriceListId}
                          onValueChange={(newId) => {
                            setOverridePriceListId(newId);
                            if (sheetFinishedGoods) setRepriceExistingRevision((n) => n + 1);

                          }}
                        >
                          <SelectTrigger className="h-auto min-h-8 w-44 gap-2 text-left text-xs [&>span]:line-clamp-none [&>span]:whitespace-normal [&>span]:[overflow-wrap:anywhere] [&>svg]:shrink-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {priceListOptions.map((pl) => (
                              <SelectItem key={pl.id} value={pl.id} className="whitespace-normal text-xs [overflow-wrap:anywhere]">
                                {pl.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {!denseLines && selectedPartyId && !overridePriceListId && customerPriceListSources[selectedPartyId] === "category" && (
                        <span className="text-[10px] text-muted-foreground pr-0.5">
                          From customer category
                        </span>
                      )}
                    </div>
                  )}
                  {taxConfigOptions.length > 0 && (
                    <div className="flex flex-col items-end gap-0.5">
                      <div className="flex items-center gap-2">
                        <Label className="text-xs text-muted-foreground whitespace-nowrap">Tax bracket</Label>
                        <Select
                          value={effectiveTaxConfigId ?? undefined}
                          onValueChange={(newId) => {
                            setOverrideTaxConfigId(newId);
                            const cfg = taxConfigOptions.find((t) => t.id === newId) ?? null;
                            applyTaxConfigToLines(cfg, taxCodes);

                          }}
                        >
                          <SelectTrigger className="h-8 w-[180px] text-xs">
                            <SelectValue placeholder="Select tax tag" />
                          </SelectTrigger>
                          <SelectContent>
                            {taxConfigOptions.map((tc) => {
                              const oldCode = (fmcgPurchaseDoc ? tc.externalPurchaseCode : tc.externalSalesCode)?.trim();
                              return (
                                <SelectItem key={tc.id} value={tc.id} className="text-xs">
                                  {oldCode ? `${oldCode} · ${tc.name}` : tc.name}
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                      </div>
                      {!denseLines && effectiveTaxConfig ? (
                        <span className="text-[10px] text-muted-foreground pr-0.5">
                          {effectiveTaxConfig.rate}% ·{" "}
                          {effectiveTaxConfig.pricesAreTaxInclusive ? "Inclusive" : "Exclusive"}
                          {!overrideTaxConfigId && taxConfigSource === "party" ? " · Customer default" : null}
                          {!overrideTaxConfigId && taxConfigSource === "org" ? " · Org default" : null}
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
              {copilotEnabled ? (
                <Button type="button" variant="ghost" size="sm" onClick={openDrawer}>
                  <Icons.Sparkles className="mr-2 h-4 w-4" />
                  Generate draft with Copilot
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className={denseLines ? "px-3 pb-2" : undefined}>
            {type === "grn" && linkedPoId && (
              <div className="mb-4 flex items-center gap-2 rounded-md bg-blue-500/10 px-3 py-2 text-sm text-blue-700 dark:text-blue-300">
                <Icons.Link className="h-3.5 w-3.5 shrink-0" />
                Lines prefilled from PO <span className="font-medium">{form.watch("poRef")}</span> · Edit quantities to match actual goods received.
              </div>
            )}
            {lineEditorMode === "sales" && dailyPriceStaleCount > 0 && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-700 dark:text-amber-300">
                <div className="flex items-center gap-2">
                  <Icons.AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <span className="font-semibold">{dailyPriceStaleCount} product{dailyPriceStaleCount !== 1 ? "s" : ""}</span>
                    {" "}in <span className="font-medium">{dailyPriceListName}</span> haven&apos;t been priced today — using yesterday&apos;s rate.
                    {" "}Prices marked <span className="font-semibold">⚠ Stale</span> in the Price reason column.
                  </span>
                </div>
                <a
                  href={`/pricing/price-lists/${lineEditorPriceListId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded bg-amber-500/20 px-2.5 py-1 text-xs font-medium hover:bg-amber-500/30"
                >
                  Update prices →
                </a>
              </div>
            )}
            <div className={cn(!linesStepReady && !skipEmptyQuantities && "pointer-events-none opacity-60")}>
            {salesLayoutReady ? <DocumentLineEditor
              sheetFinishedGoods={sheetFinishedGoods}
              denseCatalogue={bakeryOrg && sheetFinishedGoods}
              finishedGoodsOnly={bakeryFinishedCatalogue}
              fixedOrderSheet={lineEditorMode === "sales" && operatingProfile.fixedOrderSheet}
              lineByLine={lineByLine}
              pagedReceiving={pagedReceiving}
              packSizeFromName={operatingProfile.packSizeFromName && lineEditorMode === "sales"}
              repriceExistingRevision={repriceExistingRevision}
              priceListId={lineEditorPriceListId}
              useCostPricing={useCostPricing}
              currency={selectedCurrency}
              lines={productLines}
              onLinesChange={handleProductLinesChange}
              mode={lineEditorMode}
              lastPurchasePricesByProductId={lineEditorMode === "purchasing" ? lastPurchasePricesByProductId : undefined}
              productFilter={lineEditorMode === "purchasing" ? "purchasable" : "sellable"}
              packagingByProductId={packagingByProductId}
              pricingByProductId={lineEditorPricingByProductId}
              dailyPricesByProductId={
                lineEditorMode === "sales" && !fmcgOrg ? dailyPricesByProductId : undefined
              }
              catalogPricesByProductId={
                lineEditorMode === "sales" && !fmcgOrg ? catalogPricesByProductId : undefined
              }
              fmcgCatalogByProductId={
                lineEditorMode === "sales" && fmcgOrg && (!operatingProfile.packSizeFromName || salesPricingReady)
                  ? fmcgCatalogByProductId : undefined
              }
              fmcgOrg={fmcgOrg}
              plantCatalogue={plantCatalogue}
              taxCodes={taxCodes}
              defaultLineTaxCodeId={defaultLineTaxCodeId}
              lineTaxOptions={purchaseLineTaxOptions}
              linesAreTaxInclusive={form.watch("linesAreTaxInclusive") ?? false}
              onProductsAdded={handleProductsAdded}
              onPackagingUpdated={handlePackagingUpdated}
              onCatalogReadyChange={setLineCatalogReady}
              onDocumentProductData={handleDocumentProductData}
              stockShortByProductId={stockShortByProductId}
              lineColumnLabels={
                type === "grn"
                  ? {
                      qtyHeader: "Received qty",
                      qtyTooltip:
                        "The quantity physically received — enter the actual amount from your weigh slip, count sheet, or delivery note.",
                      baseQtyHeader: "Stock qty",
                      baseQtyBasis: "stock",
                      baseQtyTooltip:
                        "Received quantity converted to the product’s inventory unit. This is not the outstanding purchase order quantity.",
                    }
                  : undefined
              }
            /> : null}
            {glLinesEnabled && salesLayoutReady ? (
              <DocumentGlLinesEditor
                lines={glLines}
                onLinesChange={handleGlLinesChange}
                currency={selectedCurrency}
                supplierId={selectedPartyId || undefined}
                excludeDocumentId={isEditMode ? existingDocument?.id : undefined}
                taxCodes={taxCodes}
                lineTaxOptions={purchaseLineTaxOptions}
                defaultLineTaxCodeId={defaultLineTaxCodeId}
                linesAreTaxInclusive={form.watch("linesAreTaxInclusive") ?? false}
              />
            ) : null}
            </div>
            {denseLines ? null : fmcgOrg && effectiveTaxConfig ? (
              <div className="mt-4 flex items-center gap-1 text-sm">
                <span>{effectiveTaxConfig.name}</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex rounded p-1 text-muted-foreground hover:text-foreground"
                      aria-label="About this tax tag"
                    >
                      <Icons.Info className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-80 p-3 text-xs leading-relaxed text-muted-foreground">
                    The tax tag sets whether prices include VAT. Each product keeps its own rate (16% or 0%). Change the tag to switch exclusive or inclusive. Manage tags under Pricing, Tax tags.
                  </PopoverContent>
                </Popover>
              </div>
            ) : (
              <div className="mt-4 flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Prices are tax-inclusive</Label>
                  <p className="text-xs text-muted-foreground">
                    Enable if unit prices already include VAT. Tax will be back-calculated.
                  </p>
                </div>
                <Switch
                  checked={form.watch("linesAreTaxInclusive") ?? false}
                  onCheckedChange={(v) => form.setValue("linesAreTaxInclusive", v)}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>3. Review & Submit</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 text-sm">
                <div className="space-y-1">
                  <span className="text-muted-foreground">Date</span>
                  <p className="font-medium">{form.watch("date") || "—"}</p>
                </div>
                {(selectedPartyDetail?.name || form.watch("reference")) && (
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Party / Reference</span>
                    <p className="font-medium">
                      {selectedPartyDetail?.name || form.watch("reference") || "—"}
                    </p>
                  </div>
                )}
                {form.watch("poRef") && (
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Purchase Order</span>
                    <p className="font-medium">{form.watch("poRef")}</p>
                  </div>
                )}
                <div className="space-y-1">
                  <span className="text-muted-foreground">Lines</span>
                  <p className="font-medium">
                    {form.watch("linesCount") ?? 0} line(s)
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground">Tax pricing</span>
                  <p className="font-medium">
                    {fmcgOrg && effectiveTaxConfig
                      ? `${effectiveTaxConfig.name} · ${effectiveTaxConfig.rate}% ${
                          effectiveTaxConfig.pricesAreTaxInclusive ? "inclusive" : "exclusive"
                        }`
                      : form.watch("linesAreTaxInclusive")
                        ? "Tax-inclusive (VAT in price)"
                        : "Tax-exclusive (VAT added on top)"}
                  </p>
                </div>
                {routeDeliveryStore ? (
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Route warehouse</span>
                    <p className="font-medium">
                      {activeCollectionRoute?.name || (fieldOptions["warehouse"] ?? []).find((w) => w.id === form.watch("warehouse"))?.label ||
                        form.watch("warehouse") ||
                        "—"}
                    </p>
                  </div>
                ) : null}
                {joyRouteOrderEnabled && legacyRouteSourceLabel ? (
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Pick from store</span>
                    <p className="font-medium">{legacyRouteSourceLabel}</p>
                  </div>
                ) : null}
                {joyRouteOrderEnabled && activeCollectionRoute && (
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Delivery and collection</span>
                    <p className="font-medium">
                      {[routeDeliveryDate, routeSalesRep?.name ?? "No sales rep yet", routeTill ? `Till ${routeTill}` : ""].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                )}
                {type === "delivery-note" ? (
                  <>
                    <div className="space-y-1">
                      <span className="text-muted-foreground">Branch</span>
                      <p className="font-medium">
                        {(fieldOptions["branch"] ?? []).find((b) => b.id === form.watch("branch"))?.label ||
                          form.watch("branch") ||
                          "—"}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground">Fulfilment warehouse</span>
                      <p className="font-medium">
                        {(() => {
                          const wid = (form.watch("warehouse") ?? "").trim();
                          if (!wid)
                            return "Branch default (HQ / Main — applied automatically if left blank)";
                          return (fieldOptions["warehouse"] ?? []).find((w) => w.id === wid)?.label ?? wid;
                        })()}
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
              {bakeryCreditNotes && (
                <div className="space-y-2 border-t pt-4 text-sm">
                  <span className="text-muted-foreground">Invoices</span>
                  {coveredInvoices.length === 0 ? (
                    <p className="font-medium">None selected</p>
                  ) : (
                    <ul className="space-y-1">
                      {coveredInvoices.map((row) => (
                        <li key={row.id} className="flex items-baseline justify-between gap-3">
                          <span className="font-medium">{row.number}</span>
                          <span className="tabular-nums text-muted-foreground">
                            {formatMoney(row.remaining, row.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className={cn("font-medium tabular-nums", bakeryCoverBlocked && "text-destructive")}>
                    Goods {formatMoney(bakeryGoodsTotal, bakeryCoverCurrency)} of {formatMoney(bakeryCoverTotal, bakeryCoverCurrency)} cover
                  </p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2 border-t pt-4">
                <div className="space-y-1">
                  <span className="text-muted-foreground">Total (Document Currency)</span>
                  <p className="font-medium">
                    {formatMoney(
                      form.watch("totalAmount") ?? 0,
                      selectedCurrency
                    )}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground">Total (Base Currency Equivalent)</span>
                  <p className="font-medium">
                    {formatMoney(
                      toBase(
                        form.watch("totalAmount") ?? 0,
                        form.watch("exchangeRate") ?? 1
                      ),
                      baseCurrency
                    )}
                  </p>
                </div>
              </div>
              {type === "bill" ? (
                <div className="space-y-1 border-t pt-4 text-sm">
                  <span className="text-muted-foreground">Invoice copy</span>
                  <p className="font-medium">{invoiceCopyFile?.name ?? "None"}</p>
                </div>
              ) : null}
              <p className="text-sm text-muted-foreground">
                {isEditMode ? "Review your changes and save." : "Confirm and create draft. You can edit after creation."}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Posting Preview</CardTitle>
              <p className="text-sm text-muted-foreground">
                {type === "sales-order" || type === "quote"
                  ? "This document does not post to the ledger. These are the lines that post when you invoice, in base currency."
                  : type === "purchase-order" || type === "purchase-request"
                    ? "This document does not post to the ledger. Stock and payables post on the goods receipt or supplier bill."
                    : "Preview draft GL impact in base currency before creation."}
              </p>
            </CardHeader>
            <CardContent>
              <div className="rounded border text-sm">
                <div className="grid grid-cols-4 gap-2 p-2 bg-muted/50 font-medium">
                  <span>Account</span>
                  <span>Debit</span>
                  <span>Credit</span>
                  <span>Memo</span>
                </div>
                {loadingPostingPreview ? (
                  <div className="p-3 text-sm text-muted-foreground">Loading posting preview…</div>
                ) : postingPreviewError ? (
                  <div className="p-3 text-sm text-destructive">
                    Preview failed: {postingPreviewError}. Check that posting accounts are configured in Financial Settings.
                  </div>
                ) : postingPreview.length > 0 ? (
                  postingPreview.map((row, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-4 gap-2 p-2 border-t"
                    >
                      <span>{row.accountCode} · {row.accountName}</span>
                      <span>{row.debit ? formatMoney(row.debit, baseCurrency) : "—"}</span>
                      <span>{row.credit ? formatMoney(row.credit, baseCurrency) : "—"}</span>
                      <span>{row.memo}</span>
                    </div>
                  ))
                ) : (
                  <div className="p-3 text-sm text-muted-foreground">
                    {type === "purchase-order" || type === "purchase-request"
                      ? "No ledger lines on this document. Entries are created when the linked goods receipt or supplier bill is posted."
                      : type === "delivery-note"
                        ? "Delivery notes do not post to the ledger. Revenue and receivables post when you invoice."
                        : (buildDraftPayload().total ?? 0) > 0
                          ? type === "grn"
                            ? "Ledger preview is unavailable here. Authorized receipt posting calculates inventory and supplier entries using the receipt quantities, costs and configured accounts."
                            : "Ledger preview is unavailable for this non-zero document. Review posting configuration before posting."
                          : "No GL lines to preview — the document total is zero."}
                  </div>
                )}
                {selectedCurrency !== baseCurrency && (
                  <div className="p-2 border-t bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs">
                    FX gain/loss line will be included if document and base currency differ.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {deliveryNoteEdit && step === 3 ? (
        <Card>
          <CardContent className="space-y-2 pt-4">
            <Label htmlFor="delivery-note-edit-reason">Reason for this edit (optional)</Label>
            <Textarea
              id="delivery-note-edit-reason"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="For example: customer reduced the order by phone"
              rows={2}
              className="max-w-3xl"
            />
            <p className="text-xs text-muted-foreground">Optional. If given, it shows in the delivery note edit history with your name and the time.</p>
          </CardContent>
        </Card>
      ) : null}

      {step >= 2 && stockCheckCurrent && (stockShortCount > 0 || stockCheckCurrent.error) ? (
        <div role="alert" className="rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2.5 text-sm text-red-700 dark:text-red-300">
          <p className="font-medium">{stockBlockReason}</p>
          {stockShortCount > 0 ? (
            <ul className="mt-1 list-disc pl-5 text-xs">
              {Object.entries(stockShortByProductId ?? {}).map(([productId, row]) => (
                <li key={productId}>
                  {billableLines.find((line) => line.productId === productId)?.name || productId}: {row.available} available, needs {row.need}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className={cn("sticky bottom-0 z-30 -mx-4 flex justify-between border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6", denseLines && "py-1.5 [&_button]:h-8")}>
        <div className="flex gap-2">
          {step > 1 && (
            <Button
              variant="outline"
              disabled={submitting}
              onClick={() => {
                persistWizardProgress(true);
                setStep((s) => s - 1);
              }}
            >
              Back
            </Button>
          )}
          {submitting ? (
            <Button variant="outline" disabled>
              Cancel
            </Button>
          ) : (
            <Button variant="outline" asChild>
              <Link href={isEditMode && existingDocument ? `/docs/${type}/${existingDocument.id}` : `/docs/${type}`}>
                Cancel
              </Link>
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          {step < 3 && !(lineByLine && step === 2) ? (
            <Button
              onClick={() => void validateAndNext()}
              disabled={stepAdvanceBlocked}
              title={stepAdvanceBlockReason}
            >
              Next
            </Button>
          ) : step === 3 ? (
            <Button
              className="shrink-0"
              onClick={() => void onSubmit()}
              disabled={submitting || Boolean(stockBlockReason) || bakeryCoverBlocked}
              aria-busy={submitting}
              title={stockBlockReason}
            >
              {submitting ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {submitting ? (isEditMode ? "Saving…" : "Creating…") : (isEditMode ? "Save changes" : "Create draft")}
            </Button>
          ) : null}
          {step < 3 && (
            <Button
              variant={lineByLine && step === 2 ? "default" : "outline"}
              onClick={() => void onReview()}
              disabled={step === 2 && (!linesStepReady || !linesOperational || Boolean(stockBlockReason) || bakeryCoverBlocked)}
              title={
                step === 2 && !linesStepReady
                  ? "Loading line items and product catalog…"
                  : step === 2 && !linesOperational
                    ? linesBlockedMessage("review")
                    : step === 2 && stockBlockReason
                      ? stockBlockReason
                      : undefined
              }
            >
              Review & Submit
            </Button>
          )}
        </div>
      </div>

      {/* Credit override dialog */}
      {creditOverrideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-lg shadow-xl p-6 w-full max-w-md mx-4">
            <div className="flex items-center gap-2 mb-3">
              <Icons.AlertTriangle className="h-5 w-5 text-destructive" />
              <h3 className="text-base font-semibold">Credit limit exceeded</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              This customer is over their credit limit. You can override and continue, but a reason is required for the audit trail.
            </p>
            <div className="mb-4">
              <Label className="text-xs mb-1 block">Reason for override *</Label>
              <Input
                placeholder="e.g. Approved by sales manager, urgent order..."
                value={creditOverrideReason}
                onChange={(e) => setCreditOverrideReason(e.target.value)}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setCreditOverrideOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={!creditOverrideReason.trim()}
                onClick={() => {
                  setCreditOverrideGranted(true);
                  setCreditOverrideOpen(false);
                  void onReview();
                }}
              >
                Override & Continue
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Quick-add customer sheet — available from any customer field in the document wizard */}
      <QuickAddCustomerSheet
        open={showQuickAddCustomer}
        onOpenChange={setShowQuickAddCustomer}
        initialName={quickAddInitialName}
        onSuccess={(newCustomer) => {
          form.setValue("party", newCustomer.id);
          setSelectedPartyDetail({
            id: newCustomer.id,
            name: newCustomer.name,
            code: newCustomer.code,
            type: "customer",
            roles: newCustomer.roles ?? ["customer"],
            customerType: newCustomer.customerType,
            email: newCustomer.email,
            phone: newCustomer.phone,
            status: newCustomer.status ?? "ACTIVE",
          });
        }}
      />

      {/* Quick-add supplier sheet — available from any supplier field in the document wizard */}
      <QuickAddSupplierSheet
        open={showQuickAddSupplier}
        onOpenChange={setShowQuickAddSupplier}
        initialName={quickAddSupplierInitialName}
        onSuccess={(newSupplier) => {
          form.setValue("party", newSupplier.id);
          setSelectedPartyDetail({
            id: newSupplier.id,
            name: newSupplier.name,
            code: newSupplier.code,
            type: "supplier",
            roles: newSupplier.roles ?? ["supplier"],
            supplierType: newSupplier.supplierType,
            email: newSupplier.email,
            phone: newSupplier.phone,
            status: newSupplier.status ?? "ACTIVE",
          });
        }}
      />

      <OdaflowSalesOrderCorrectionDialog
        open={odaflowCorrectionOpen}
        onOpenChange={handleOdaflowCorrectionOpenChange}
        changes={odaflowChangePreview}
        submitting={submitting}
        confirmLabel="Confirm"
        onConfirm={confirmOdaflowCorrectionReasons}
      />
      {askRouteDeliveryKind ? (
        <RouteDeliveryKindDialog
          open={deliveryKindOpen}
          deliveryNoteNumber={askRouteDeliveryKind.deliveryNoteNumber}
          onCancel={() => setDeliveryKindOpen(false)}
          onChoose={(kind) => {
            chosenDeliveryKindRef.current = kind;
            setDeliveryKindOpen(false);
            void onSubmit().finally(() => { chosenDeliveryKindRef.current = undefined; });
          }}
        />
      ) : null}
      <RouteReceivedAboveDialog
        plan={receivedAbovePlan}
        submitting={submitting}
        onCancel={() => setReceivedAbovePlan(null)}
        onChoose={(source) => {
          setReceivedAbovePlan(null);
          receivedAboveSourceRef.current = source;
          chosenDeliveryKindRef.current = receivedAboveKindRef.current;
          void onSubmit().finally(() => {
            receivedAboveSourceRef.current = undefined;
            chosenDeliveryKindRef.current = undefined;
          });
        }}
      />
      {(!isEditMode || explicitSheetEdit) ? (
        <ConfirmDialog
          open={leaveConfirmOpen}
          onOpenChange={(open) => {
            setLeaveConfirmOpen(open);
            if (!open) pendingLeaveRef.current = null;
          }}
          title={`Cancel this ${label.toLowerCase()}?`}
          description="Your entries will be discarded."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          variant="destructive"
          onConfirm={() => {
            const href = pendingLeaveRef.current;
            allowLeaveRef.current = true;
            if (explicitSheetEdit) {
              if (href === "back") window.history.go(-2);
              else if (href) router.push(href);
              return;
            }
            void deleteDocumentDraftApi(type)
              .catch(() => {})
              .finally(() => {
                if (href === "back") window.history.go(-2);
                else if (href) router.push(href);
              });
          }}
        />
      ) : null}
    </div>
  );
}

// ─── Credit Panel sub-component ───────────────────────────────────────────────

function CreditPanel({
  partyDetail,
  creditSummary,
  orderTotal,
  currency,
  categoryName,
  paymentTermsName,
  overrideGranted,
}: {
  partyDetail: PartyDetail;
  creditSummary: PartyCreditSummary | null;
  orderTotal: number;
  currency: string;
  categoryName?: string;
  paymentTermsName?: string;
  overrideGranted: boolean;
}) {
  const hasTerms =
    creditSummary?.creditLimitAmount != null || partyDetail.paymentTermsId;

  const projected =
    creditSummary?.creditLimitAmount != null && creditSummary.creditLimitAmount > 0
      ? Math.round(
          ((creditSummary.outstandingBalance + orderTotal) / creditSummary.creditLimitAmount) * 100
        )
      : null;

  const isOverAfterOrder =
    creditSummary?.creditLimitAmount != null &&
    creditSummary.creditLimitAmount > 0 &&
    creditSummary.outstandingBalance + orderTotal > creditSummary.creditLimitAmount;

  const panelColor = overrideGranted
    ? "border-amber-400 bg-amber-50 dark:bg-amber-950/20"
    : isOverAfterOrder
    ? "border-destructive/50 bg-destructive/5"
    : creditSummary?.isNearLimit
    ? "border-amber-400/50 bg-amber-50 dark:bg-amber-950/20"
    : "border-border bg-muted/30";

  return (
    <div className={`border rounded-lg p-3 mt-4 text-sm ${panelColor}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="font-medium text-xs uppercase tracking-wide text-muted-foreground">Credit &amp; Terms</span>
        {overrideGranted && (
          <span className="text-xs bg-amber-200 text-amber-800 rounded px-2 py-0.5">Override granted</span>
        )}
        {!overrideGranted && isOverAfterOrder && (
          <span className="text-xs bg-destructive/20 text-destructive rounded px-2 py-0.5 font-medium">Over limit</span>
        )}
        {!overrideGranted && !isOverAfterOrder && creditSummary?.isNearLimit && (
          <span className="text-xs bg-amber-200 text-amber-800 rounded px-2 py-0.5">Near limit</span>
        )}
      </div>
      {!hasTerms ? (
        <p className="text-muted-foreground text-xs">
          No credit terms configured.{" "}
          <a href={`/master/parties`} className="underline text-primary">Edit party →</a>
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          {categoryName && (
            <>
              <span className="text-muted-foreground">Category</span>
              <span>{categoryName}</span>
            </>
          )}
          {paymentTermsName && (
            <>
              <span className="text-muted-foreground">Payment terms</span>
              <span>{paymentTermsName}</span>
            </>
          )}
          {creditSummary?.creditLimitAmount != null && (
            <>
              <span className="text-muted-foreground">Outstanding</span>
              <span>
                {formatMoney(creditSummary.outstandingBalance, currency)}{" "}
                / {formatMoney(creditSummary.creditLimitAmount, currency)}
                {creditSummary.utilizationPct != null && (
                  <span className="text-muted-foreground ml-1">({creditSummary.utilizationPct}%)</span>
                )}
              </span>
            </>
          )}
          {projected != null && orderTotal > 0 && (
            <>
              <span className="text-muted-foreground">After this order</span>
              <span className={isOverAfterOrder ? "text-destructive font-medium" : ""}>
                {formatMoney(creditSummary!.outstandingBalance + orderTotal, currency)}{" "}
                ({projected}%)
              </span>
            </>
          )}
          {partyDetail.maxOutstandingInvoiceAgeDays != null && (
            <>
              <span className="text-muted-foreground">Max invoice age</span>
              <span>{partyDetail.maxOutstandingInvoiceAgeDays} days</span>
            </>
          )}
        </div>
      )}
      {creditSummary?.creditLimitAmount != null && (
        <div className="mt-2">
          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isOverAfterOrder ? "bg-destructive" : creditSummary.isNearLimit ? "bg-amber-400" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, projected ?? creditSummary.utilizationPct ?? 0)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
