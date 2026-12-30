"use client";

import {
  customerInvoicePaymentMethod,
  INVOICE_PAYMENT_LABELS,
  INVOICE_PAYMENT_METHODS,
  parseInvoicePaymentMethod,
  type InvoicePaymentMethod,
} from "@/lib/docs/invoice-payment-method";
import { fetchDistributionRoutes } from "@/lib/api/distribution";
import * as React from "react";
import Link from "next/link";
import { useHistorySystem } from "@/lib/org/history-system";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { BusinessTitlePicker, useBusinessTitles } from "@/components/masters/BusinessTitlePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { KraTaxPinField } from "@/components/parties/KraTaxPinField";
import {
  AsyncSearchableSelect,
  type AsyncSearchableSelectOption,
} from "@/components/ui/async-searchable-select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  CUSTOMER_KIND_OPTIONS,
  CUSTOMER_KIND_OPTIONS_FOR_CREATE,
  type CustomerKindId,
} from "@/lib/fmcg/sfa-customer";
import { paymentTermDisplayName, sortPaymentTerms } from "@/lib/fmcg/payment-class";
import { creditModeUses } from "@/lib/customers/format-credit-limit";
import {
  createPartyApi,
  fetchNextCustomerCodeApi,
  fetchPartiesApi,
  fetchPartyByIdApi,
  fetchPartyContactsApi,
  fetchSalesRepsApi,
  syncPartyContactsApi,
  updatePartyApi,
  type PartyPayload,
} from "@/lib/api/parties";
import { fetchPaymentTermsApi } from "@/lib/api/payment-terms";
import {
  fetchPriceListOptions,
  fetchTaxConfigsApi,
  type TaxConfigRow,
} from "@/lib/api/pricing";
import type { ArApGroup, CustomerType } from "@/lib/types/masters";
import { Textarea } from "@/components/ui/textarea";
import {
  LocationPickerField,
  type ResolvedLocation,
} from "@/components/location/LocationPickerField";
import { normalizeKenyaPhone, normalizeKenyaPhoneOptional } from "@/lib/phone";
import { Plus, Trash2 } from "lucide-react";

const DRAFT_STORAGE_KEY = "erp.customer-create-draft.v3";

const GENERIC_CUSTOMER_TYPES: { value: CustomerType; label: string }[] = [
  { value: "RETAILER", label: "Retailer" },
  { value: "WHOLESALER", label: "Wholesaler" },
  { value: "DISTRIBUTOR", label: "Distributor" },
  { value: "MULTICHAIN", label: "Multichain" },
  { value: "HORECA", label: "HoReCa" },
  { value: "CASH", label: "Cash" },
  { value: "EXPORT", label: "Export" },
  { value: "INDUSTRY", label: "Industry" },
  { value: "END_CUSTOMER", label: "End customer" },
];

const AR_AP_GROUPS: { value: ArApGroup; label: string }[] = [
  { value: "CASH", label: "Cash" },
  { value: "CREDIT", label: "Credit" },
  { value: "SALES", label: "Sales" },
  { value: "BAD_DEBT", label: "Bad debt" },
];

type ContactDraft = {
  key: string;
  id?: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  designation: string;
  billingEmail?: boolean;
};

type FormState = {
  kindId: CustomerKindId;
  customerType: CustomerType;
  name: string;
  tradingName: string;
  code: string;
  contacts: ContactDraft[];
  taxId: string;
  sageDcLink: string;
  arApGroup: "" | ArApGroup;
  invoicePaymentMethod: "" | InvoicePaymentMethod;
  onHold: boolean;
  deliveryNoteFirst: boolean;
  notes: string;
  addressLine1: string;
  city: string;
  region: string;
  route: string;
  latitude: string;
  longitude: string;
  googlePlaceId: string;
  creditLimit: string;
  creditDays: string;
  paymentTermsId: string;
  salesRepId: string;
  defaultPriceListId: string;
  defaultTaxConfigId: string;
  creditControlMode: "AMOUNT" | "DAYS" | "HYBRID";
};

/** Route names from Distribution → Routes, offered as suggestions on the customer's sales route. */
function useRouteMasterNames(enabled: boolean): string[] {
  const [names, setNames] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (!enabled) return;
    let current = true;
    fetchDistributionRoutes()
      .then((rows) => { if (current) setNames([...new Set(rows.map((row) => row.name).filter(Boolean))].sort()); })
      .catch(() => { if (current) setNames([]); });
    return () => { current = false; };
  }, [enabled]);
  return names;
}

function RouteField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const names = useRouteMasterNames(true);
  const listId = `${id}-routes`;
  const unknown = Boolean(value.trim()) && names.length > 0 && !names.some((n) => n.toUpperCase() === value.trim().toUpperCase());
  return (
    <>
      <Input id={id} list={listId} value={value} onChange={(e) => onChange(e.target.value)} placeholder={names[0] ? `e.g. ${names[0]}` : "e.g. ATHIRIVER"} />
      <datalist id={listId}>
        {names.map((name) => <option key={name} value={name} />)}
      </datalist>
      {unknown ? (
        <p className="text-xs text-amber-700">Not in Distribution → Routes. Pick a listed route so loading and route reports include this customer.</p>
      ) : null}
    </>
  );
}

function newContactKey() {
  return `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyContact(partial?: Partial<ContactDraft>): ContactDraft {
  return {
    key: partial?.key ?? newContactKey(),
    id: partial?.id,
    firstName: partial?.firstName ?? "",
    lastName: partial?.lastName ?? "",
    phone: partial?.phone ?? "",
    email: partial?.email ?? "",
    designation: partial?.designation ?? "",
    billingEmail: partial?.billingEmail,
  };
}

function contactHasDetails(contact: ContactDraft) {
  return Boolean(
    contact.firstName.trim() ||
      contact.lastName.trim() ||
      contact.phone.trim() ||
      contact.email.trim() ||
      contact.designation.trim()
  );
}

function splitContactName(name: string): { firstName: string; lastName: string } {
  const trimmed = name.trim();
  if (!trimmed) return { firstName: "", lastName: "" };
  const space = trimmed.indexOf(" ");
  if (space < 0) return { firstName: trimmed, lastName: "" };
  return { firstName: trimmed.slice(0, space), lastName: trimmed.slice(space + 1).trim() };
}

function joinContactName(firstName: string, lastName: string) {
  return `${firstName.trim()} ${lastName.trim()}`.trim();
}

function primaryContactDetails(contacts: ContactDraft[]) {
  const primary = contacts.find(contactHasDetails);
  return {
    contactPersonFirstName: primary?.firstName.trim() || undefined,
    contactPersonLastName: primary?.lastName.trim() || undefined,
    phone: primary?.phone.trim() ? normalizeKenyaPhoneOptional(primary.phone) : undefined,
    email: primary?.email.trim() || undefined,
  };
}

function normalizeContactsFromDraft(form: Partial<FormState> & {
  phone?: string;
  email?: string;
  contactPersonFirstName?: string;
  contactPersonLastName?: string;
}): ContactDraft[] {
  if (Array.isArray(form.contacts) && form.contacts.length > 0) {
    return form.contacts.map((c, index) =>
      emptyContact({
        key: c.key || newContactKey(),
        id: c.id,
        firstName: c.firstName ?? "",
        lastName: c.lastName ?? "",
        phone: c.phone ?? (index === 0 ? form.phone ?? "" : ""),
        email: c.email ?? (index === 0 ? form.email ?? "" : ""),
        designation: c.designation,
        billingEmail: c.billingEmail,
      })
    );
  }
  return [
    emptyContact({
      firstName: form.contactPersonFirstName ?? "",
      lastName: form.contactPersonLastName ?? "",
      phone: form.phone ?? "",
      email: form.email ?? "",
    }),
  ];
}

const emptyForm = (kindId: CustomerKindId = "general-trade"): FormState => ({
  kindId,
  customerType: "RETAILER",
  name: "",
  tradingName: "",
  code: "",
  contacts: [emptyContact()],
  taxId: "",
  sageDcLink: "",
  arApGroup: "",
  invoicePaymentMethod: "",
  onHold: false,
  deliveryNoteFirst: false,
  notes: "",
  addressLine1: "",
  city: "",
  region: "",
  route: "",
  latitude: "",
  longitude: "",
  googlePlaceId: "",
  creditLimit: "",
  creditDays: "",
  paymentTermsId: "",
  salesRepId: "",
  defaultPriceListId: "",
  defaultTaxConfigId: "",
  creditControlMode: "AMOUNT",
});

function locationFromForm(form: FormState): ResolvedLocation | null {
  if (
    !form.addressLine1.trim() &&
    !form.latitude.trim() &&
    !form.longitude.trim() &&
    !form.googlePlaceId.trim()
  ) {
    return null;
  }
  return {
    formattedAddress: form.addressLine1.trim(),
    line1: form.addressLine1.trim() || undefined,
    city: form.city.trim() || undefined,
    region: form.region.trim() || undefined,
    latitude: form.latitude.trim() ? Number(form.latitude) : undefined,
    longitude: form.longitude.trim() ? Number(form.longitude) : undefined,
    placeId: form.googlePlaceId.trim() || undefined,
  };
}

type DraftPayload = {
  step: number;
  form: FormState;
  fmcg: boolean;
  updatedAt: string;
};

function loadDraft(fmcg: boolean): DraftPayload | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftPayload;
    if (!parsed?.form || typeof parsed.step !== "number") return null;
    if (parsed.fmcg !== fmcg) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveDraft(draft: DraftPayload) {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    /* ignore quota / private mode */
  }
}

function clearDraft() {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** "Org default (VAT 16% Exclusive)", so the user sees what the default is. */
function orgDefaultTaxLabel(taxConfigs: TaxConfigRow[]): string {
  const name = taxConfigs.find((t) => t.isDefault)?.name;
  return name ? `Org default (${name})` : "Org default";
}

function limitInput(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return "";
  return String(value);
}

function validateCreditFields(form: FormState): Record<string, string> {
  const next: Record<string, string> = {};
  const { amount, days } = creditModeUses(form.creditControlMode);
  if (amount && form.creditLimit.trim()) {
    const n = Number(form.creditLimit);
    if (!Number.isFinite(n) || n < 0) next.creditLimit = "Credit limit must be zero or greater.";
  }
  if (days && form.creditDays.trim()) {
    const n = Number(form.creditDays);
    if (!Number.isInteger(n) || n < 0) next.creditDays = "Credit days must be a whole number, zero or greater.";
  }
  return next;
}

function creditLimitReview(form: FormState): string {
  const { amount, days } = creditModeUses(form.creditControlMode);
  const parts: string[] = [];
  if (amount && form.creditLimit.trim()) parts.push(form.creditLimit.trim());
  if (days && form.creditDays.trim()) parts.push(`${form.creditDays.trim()} days`);
  return parts.length ? parts.join(" + ") : "Not set";
}

function creditPayload(form: FormState): Pick<
  PartyPayload,
  "creditLimit" | "creditLimitAmount" | "maxOutstandingInvoiceAgeDays" | "perInvoiceDaysToPayCap" | "creditControlMode"
> {
  const { amount, days } = creditModeUses(form.creditControlMode);
  const amountValue = amount && form.creditLimit.trim() ? Number(form.creditLimit) : null;
  const daysValue = days && form.creditDays.trim() ? Number(form.creditDays) : null;
  return {
    creditLimit: amountValue,
    creditLimitAmount: amountValue,
    maxOutstandingInvoiceAgeDays: daysValue,
    perInvoiceDaysToPayCap: daysValue,
    creditControlMode: form.creditControlMode,
  };
}

function FieldLabel({
  htmlFor,
  children,
  required,
  optional,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
  optional?: boolean;
}) {
  return (
    <Label htmlFor={htmlFor} className="flex flex-wrap items-baseline gap-1.5">
      <span>{children}</span>
      {required ? <span className="text-xs font-medium text-destructive">Required</span> : null}
      {optional ? <span className="text-xs font-normal text-muted-foreground">Optional</span> : null}
    </Label>
  );
}

function CreditLimitFields({
  form,
  setField,
  errors,
  idPrefix,
}: {
  form: FormState;
  setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  errors: Record<string, string>;
  idPrefix: string;
}) {
  const { amount, days } = creditModeUses(form.creditControlMode);
  return (
    <>
      <div className="space-y-2">
        <FieldLabel optional>Credit control</FieldLabel>
        <Select
          value={form.creditControlMode}
          onValueChange={(v) => setField("creditControlMode", v as FormState["creditControlMode"])}
        >
          <SelectTrigger id={`${idPrefix}-mode`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="AMOUNT">Amount limit</SelectItem>
            <SelectItem value="DAYS">Days</SelectItem>
            <SelectItem value="HYBRID">Amount limit and days</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Limit by cash, by how long invoices can stay unpaid, or by both.
        </p>
      </div>
      {amount ? (
        <div className="space-y-2">
          <FieldLabel htmlFor={`${idPrefix}-amount`} optional>
            Cash credit amount limit
          </FieldLabel>
          <Input
            id={`${idPrefix}-amount`}
            type="number"
            min={0}
            placeholder="Type the limit amount"
            value={form.creditLimit}
            onChange={(e) => setField("creditLimit", e.target.value)}
          />
          {errors.creditLimit ? <p className="text-xs text-destructive">{errors.creditLimit}</p> : null}
        </div>
      ) : null}
      {days ? (
        <div className="space-y-2">
          <FieldLabel htmlFor={`${idPrefix}-days`} optional>
            Credit days
          </FieldLabel>
          <Input
            id={`${idPrefix}-days`}
            type="number"
            min={0}
            step={1}
            placeholder="Leave blank for no day limit"
            value={form.creditDays}
            onChange={(e) => setField("creditDays", e.target.value)}
          />
          {errors.creditDays ? <p className="text-xs text-destructive">{errors.creditDays}</p> : null}
          <p className="text-xs text-muted-foreground">
            New credit sales stop when an unpaid invoice is older than this, or when this invoice&apos;s terms are longer.
          </p>
        </div>
      ) : null}
    </>
  );
}

function CustomerStepper({
  step,
  steps,
  onStepSelect,
}: {
  step: number;
  steps: readonly { id: string; label: string; short: string }[];
  /** Jump to a completed step (index < current). */
  onStepSelect?: (index: number) => void;
}) {
  const progress = ((step + 1) / steps.length) * 100;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">
          Step {step + 1} of {steps.length}
        </span>
        <span className="text-muted-foreground">{steps[step]?.label}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-1" role="tablist" aria-label="Customer form steps">
        {steps.map((s, index) => {
          const isCurrent = index === step;
          const isCompleted = index < step;
          const isFuture = index > step;
          const clickable = isCompleted && Boolean(onStepSelect);

          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              aria-current={isCurrent ? "step" : undefined}
              disabled={!clickable}
              title={
                clickable
                  ? `Go back to ${s.label}`
                  : isFuture
                    ? "Complete earlier steps first"
                    : s.label
              }
              onClick={() => {
                if (clickable) onStepSelect?.(index);
              }}
              className={cn(
                "flex-1 truncate text-center text-[10px] sm:text-xs py-1.5 px-0.5 rounded-md transition-colors",
                isCurrent && "bg-primary/10 text-primary font-medium",
                isCompleted &&
                  "text-muted-foreground underline-offset-2 hover:bg-muted hover:text-foreground hover:underline cursor-pointer",
                isFuture && "text-muted-foreground/50 cursor-not-allowed",
                !clickable && !isCurrent && "pointer-events-none"
              )}
            >
              {s.short}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type CustomerFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fmcg: boolean;
  initialKindId?: CustomerKindId;
  /** Lock type step when creating a supermarket from the branch flow. */
  lockKind?: boolean;
  /**
   * When set, create/edit a modern-trade branch under this supermarket HQ.
   * Uses the full customer stepper; branch is a real AR customer.
   */
  parentPartyId?: string | null;
  parentPartyName?: string | null;
  /** Edit existing customer by id (single-page, no draft). */
  customerId?: string | null;
  /** Pre-fill legal / display name when creating from another flow (e.g. Odaflow order). */
  initialName?: string | null;
  onSuccess?: (customer?: {
    id: string;
    name: string;
    kindId?: CustomerKindId;
    /** True when a new party was created (not an update). */
    created?: boolean;
  }) => void;
};

export function CustomerFormSheet({
  open,
  onOpenChange,
  fmcg,
  initialKindId,
  lockKind = false,
  parentPartyId = null,
  parentPartyName = null,
  customerId = null,
  initialName = null,
  onSuccess,
}: CustomerFormSheetProps) {
  const editing = Boolean(customerId);
  const kindIdForMode = initialKindId as CustomerKindId | undefined;
  const supermarketOnly = lockKind && kindIdForMode === "modern-trade" && !parentPartyId;
  const branchMode =
    Boolean(parentPartyId?.trim()) || kindIdForMode === "modern-trade-branch";

  const createSteps = React.useMemo(() => {
    const all = [
      { id: "type", label: "Customer type", short: "Type" },
      { id: "identity", label: "Identity & contact", short: "Identity" },
      { id: "location", label: "Location", short: "Location" },
      { id: "credit", label: "Credit & billing", short: "Credit" },
      { id: "review", label: "Review & create", short: "Review" },
    ] as const;
    if (supermarketOnly || branchMode) {
      return all.filter((s) => s.id !== "type");
    }
    return all;
  }, [supermarketOnly, branchMode]);

  const [step, setStep] = React.useState(0);
  const [form, setForm] = React.useState<FormState>(() => emptyForm(initialKindId ?? "general-trade"));
  const [stepErrors, setStepErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [customerLoadFailed, setCustomerLoadFailed] = React.useState(false);
  const [terms, setTerms] = React.useState<Array<{ id: string; name: string; code?: string }>>([]);
  const [salesReps, setSalesReps] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [priceLists, setPriceLists] = React.useState<Array<{ id: string; name: string }>>([]);
  const [taxConfigs, setTaxConfigs] = React.useState<TaxConfigRow[]>([]);
  const [uomAliases, setUomAliases] = React.useState<
    Array<{ customerUom: string; erpUom: string }>
  >([]);
  const [nextCodePreview, setNextCodePreview] = React.useState("");
  const [draftRestored, setDraftRestored] = React.useState(false);
  const [loadedParentPartyId, setLoadedParentPartyId] = React.useState<string | null>(null);
  const [loadedParentPartyName, setLoadedParentPartyName] = React.useState<string | null>(null);
  /** When creating from Type step: new supermarket HQ vs branch under an existing HQ. */
  const [mtCreateMode, setMtCreateMode] = React.useState<"hq" | "branch">("hq");
  const [selectedHqId, setSelectedHqId] = React.useState("");
  const [selectedHqName, setSelectedHqName] = React.useState("");
  const [selectedHqOption, setSelectedHqOption] = React.useState<AsyncSearchableSelectOption | null>(
    null
  );
  const [sheetPortalHost, setSheetPortalHost] = React.useState<HTMLElement | null>(null);
  const hydratedRef = React.useRef(false);

  const kind = CUSTOMER_KIND_OPTIONS.find((k) => k.id === form.kindId) ?? CUSTOMER_KIND_OPTIONS[1];
  const isBranchCustomer =
    branchMode ||
    form.kindId === "modern-trade-branch" ||
    (form.kindId === "modern-trade" && mtCreateMode === "branch") ||
    Boolean(parentPartyId?.trim() || loadedParentPartyId);
  // HQ hides route/geo; branches need outlet address/location like any customer.
  const showRouteAndGeo = !fmcg || isBranchCustomer || form.kindId !== "modern-trade";
  const stepId = createSteps[step]?.id ?? "identity";
  const lockedParentPartyId =
    parentPartyId?.trim() ||
    loadedParentPartyId ||
    (mtCreateMode === "branch" && selectedHqId ? selectedHqId : null);
  const displayParentName =
    parentPartyName?.trim() ||
    loadedParentPartyName ||
    (mtCreateMode === "branch" ? selectedHqName : null);

  React.useEffect(() => {
    if (!open) {
      hydratedRef.current = false;
      return;
    }

    void fetchPaymentTermsApi()
      .then((items) => setTerms(items.map((t) => ({ id: t.id, name: t.name, code: t.code }))))
      .catch(() => setTerms([]));
    void fetchSalesRepsApi()
      .then(setSalesReps)
      .catch(() => setSalesReps([]));
    void fetchPriceListOptions()
      .then(setPriceLists)
      .catch(() => setPriceLists([]));
    if (fmcg) {
      void fetchTaxConfigsApi()
        .then((items) => setTaxConfigs(items.filter((t) => t.isActive !== false)))
        .catch(() => setTaxConfigs([]));
    } else {
      setTaxConfigs([]);
    }

    if (customerId) {
      setDraftRestored(false);
      setStep(0);
      setStepErrors({});
      setLoadedParentPartyId(null);
      setLoadedParentPartyName(null);
      setLoading(true);
      setCustomerLoadFailed(false);
      void fetchPartyByIdApi(customerId)
        .then(async (party) => {
          if (!party) throw new Error("Customer could not be loaded.");
          const matchedKind =
            CUSTOMER_KIND_OPTIONS.find((k) => k.sfaSegment === party.sfaSegment)?.id ??
            (party.channel === "MODERN_TRADE"
              ? party.parentPartyId
                ? "modern-trade-branch"
                : "modern-trade"
              : "general-trade");
          if (party.parentPartyId) {
            setLoadedParentPartyId(party.parentPartyId);
            try {
              const parent = await fetchPartyByIdApi(party.parentPartyId);
              if (parent?.name) setLoadedParentPartyName(parent.name);
            } catch {
              /* parent name is optional for display */
            }
          }
          let contacts: ContactDraft[] = [];
          try {
            const partyContacts = await fetchPartyContactsApi(customerId);
            contacts = partyContacts.map((c) => {
              const parts = splitContactName(c.name);
              return emptyContact({
                id: c.id,
                firstName: parts.firstName,
                lastName: parts.lastName,
                phone: c.phone ?? "",
                email: c.email ?? "",
                designation: c.role ?? "",
                billingEmail: c.billingEmail,
              });
            });
          } catch {
            throw new Error("Contacts could not be loaded. Reopen the customer to retry.");
          }
          if (contacts.length === 0) {
            contacts = [
              emptyContact({
                firstName: party.contactPersonFirstName ?? "",
                lastName: party.contactPersonLastName ?? "",
                phone: party.phone ?? "",
                email: party.email ?? "",
              }),
            ];
          } else if (
            contacts[0] &&
            !contacts[0].phone.trim() &&
            !contacts[0].email.trim() &&
            (party.phone || party.email)
          ) {
            contacts = [
              {
                ...contacts[0],
                phone: contacts[0].phone || party.phone || "",
                email: contacts[0].email || party.email || "",
              },
              ...contacts.slice(1),
            ];
          }
          setForm({
            kindId: matchedKind,
            customerType: party.customerType ?? "RETAILER",
            name: party.name ?? "",
            tradingName: party.tradingName ?? "",
            code: party.code ?? "",
            contacts,
            taxId: party.taxId ?? "",
            sageDcLink: party.sageDcLink != null ? String(party.sageDcLink) : "",
            arApGroup: party.arApGroup ?? "",
            invoicePaymentMethod: parseInvoicePaymentMethod(party.invoicePaymentMethod) ?? "",
            onHold: Boolean(party.onHold),
            deliveryNoteFirst: Boolean(party.deliveryNoteFirst),
            notes: party.notes ?? "",
            addressLine1: party.address?.line1 ?? "",
            city: party.address?.city ?? "",
            region: party.address?.region ?? "",
            route: party.route ?? "",
            latitude:
              party.latitude != null
                ? String(party.latitude)
                : party.lastKnownLatitude != null
                  ? String(party.lastKnownLatitude)
                  : "",
            longitude:
              party.longitude != null
                ? String(party.longitude)
                : party.lastKnownLongitude != null
                  ? String(party.lastKnownLongitude)
                  : "",
            googlePlaceId: party.googlePlaceId ?? "",
            creditLimit: limitInput(party.creditLimitAmount ?? party.creditLimit),
            creditDays: limitInput(party.maxOutstandingInvoiceAgeDays ?? party.perInvoiceDaysToPayCap),
            paymentTermsId: party.paymentTermsId ?? "",
            salesRepId: party.salesRepId ?? "",
            defaultPriceListId: party.defaultPriceListId ?? "",
            defaultTaxConfigId: party.defaultTaxConfigId ?? "",
            creditControlMode: party.creditControlMode ?? "AMOUNT",
          });
          setUomAliases(
            Array.isArray(party.uomAliases)
              ? party.uomAliases.map((a) => ({
                  customerUom: a.customerUom,
                  erpUom: a.erpUom,
                }))
              : []
          );
        })
        .catch((err) => {
          setCustomerLoadFailed(true);
          toast.error(err instanceof Error ? err.message : "Failed to load customer");
        })
        .finally(() => {
          setLoading(false);
          hydratedRef.current = true;
        });
      return;
    }

    const kindId: CustomerKindId = branchMode
      ? "modern-trade-branch"
      : (initialKindId ?? "general-trade");
    const kindOpt = CUSTOMER_KIND_OPTIONS.find((k) => k.id === kindId);

    if (supermarketOnly || branchMode) {
      // Supermarket/branch from dedicated flows — don't reuse a general customer draft
      clearDraft();
      setForm({
        ...emptyForm(kindId),
        customerType: kindOpt?.customerType ?? "RETAILER",
        ...(initialName?.trim() ? { name: initialName.trim() } : {}),
      });
      setStep(0);
      setDraftRestored(false);
    } else {
      const draft = loadDraft(fmcg);
      if (draft) {
        const merged = { ...emptyForm(kindId), ...draft.form, creditDays: draft.form.creditDays ?? "" };
        setForm({ ...merged, contacts: normalizeContactsFromDraft(draft.form) });
        setStep(Math.min(Math.max(draft.step, 0), createSteps.length - 1));
        setDraftRestored(true);
      } else {
        setForm({
          ...emptyForm(kindId),
          customerType: kindOpt?.customerType ?? "RETAILER",
          ...(initialName?.trim() ? { name: initialName.trim() } : {}),
        });
        setStep(0);
        setDraftRestored(false);
      }
    }
    setStepErrors({});
    setNextCodePreview("");
    setMtCreateMode(branchMode ? "branch" : "hq");
    setSelectedHqId("");
    setSelectedHqName("");
    setSelectedHqOption(null);
    void fetchNextCustomerCodeApi()
      .then((code) => setNextCodePreview(code))
      .catch(() => setNextCodePreview(""));
    hydratedRef.current = true;
  }, [open, customerId, initialKindId, initialName, fmcg, createSteps.length, supermarketOnly, branchMode]);

  React.useEffect(() => {
    if (!open || editing || supermarketOnly || branchMode || !hydratedRef.current) return;
    saveDraft({ step, form, fmcg, updatedAt: new Date().toISOString() });
  }, [open, editing, supermarketOnly, branchMode, step, form, fmcg]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (stepErrors[key]) setStepErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const patchContact = (
    key: string,
    patch: Partial<Pick<ContactDraft, "firstName" | "lastName" | "phone" | "email" | "designation" | "billingEmail">>
  ) => {
    setForm((prev) => ({
      ...prev,
      contacts: prev.contacts.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    }));
  };

  const addContact = () => {
    setForm((prev) => ({ ...prev, contacts: [...prev.contacts, emptyContact()] }));
  };

  const removeContact = (key: string) => {
    setForm((prev) => {
      const next = prev.contacts.filter((c) => c.key !== key);
      return { ...prev, contacts: next.length > 0 ? next : [emptyContact()] };
    });
  };

  const handleKindChange = (kindId: CustomerKindId) => {
    const kindOpt = CUSTOMER_KIND_OPTIONS.find((k) => k.id === kindId);
    setForm((prev) => ({
      ...prev,
      kindId,
      customerType: kindOpt?.customerType ?? prev.customerType,
    }));
    if (stepErrors.kindId) setStepErrors((prev) => ({ ...prev, kindId: "" }));
  };

  const loadHqOptions = React.useCallback(async (query: string) => {
    const rows = await fetchPartiesApi({
      role: "customer",
      sfaSegment: "MODERN_TRADE_HQ",
      status: "ACTIVE",
      search: query,
      limit: 5,
    });
    return rows.map((p) => ({
      id: p.id,
      label: p.name,
      description: p.code ? `Code ${p.code}` : undefined,
    }));
  }, []);

  const validateStep = (index: number): boolean => {
    const id = createSteps[index]?.id;
    const next: Record<string, string> = {};
    if (id === "type") {
      if (fmcg && !form.kindId) next.kindId = "Select a customer type to continue.";
      if (!fmcg && !form.customerType) next.customerType = "Select a customer type to continue.";
      if (
        fmcg &&
        form.kindId === "modern-trade" &&
        mtCreateMode === "branch" &&
        !parentPartyId?.trim() &&
        !selectedHqId
      ) {
        next.kindId = "Select the supermarket this branch belongs to.";
      }
    }
    if (id === "identity") {
      if (!form.name.trim()) next.name = "Name is required.";
      const badEmail = form.contacts.find(
        (c) => (c.billingEmail || c.email.trim()) && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(c.email.trim())
      );
      if (badEmail) next.email = "Enter a valid email address for each contact.";
    }
    if (id === "location") {
      if (form.latitude.trim() && !Number.isFinite(Number(form.latitude))) {
        next.latitude = "Latitude must be a number.";
      }
      if (form.longitude.trim() && !Number.isFinite(Number(form.longitude))) {
        next.longitude = "Longitude must be a number.";
      }
    }
    if (id === "credit") {
      Object.assign(next, validateCreditFields(form));
    }
    setStepErrors(next);
    if (Object.keys(next).length > 0) {
      const first = Object.values(next)[0];
      toast.error(first);
      return false;
    }
    return true;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    setStep((s) => Math.min(s + 1, createSteps.length - 1));
  };

  const goBack = () => setStep((s) => Math.max(s - 1, 0));

  const buildPayload = (): PartyPayload => {
    const primary = primaryContactDetails(form.contacts);
    const payload: PartyPayload = {
      name: form.name.trim(),
      roles: ["customer"],
      tradingName: form.tradingName.trim() || form.name.trim() || undefined,
      code: form.code.trim() || undefined,
      phone: primary.phone,
      email: primary.email,
      contactPersonFirstName: primary.contactPersonFirstName,
      contactPersonLastName: primary.contactPersonLastName,
      taxId: form.taxId.trim() || undefined,
      sageDcLink: form.sageDcLink.trim() ? Number(form.sageDcLink) : undefined,
      arApGroup: form.arApGroup || undefined,
      invoicePaymentMethod: form.invoicePaymentMethod,
      onHold: form.onHold,
      deliveryNoteFirst: form.deliveryNoteFirst,
      notes: form.notes.trim() || undefined,
      address: {
        line1: form.addressLine1.trim() || undefined,
        city: form.city.trim() || undefined,
        region: form.region.trim() || undefined,
      },
      route: form.route.trim() || undefined,
      latitude: form.latitude.trim() ? Number(form.latitude) : undefined,
      longitude: form.longitude.trim() ? Number(form.longitude) : undefined,
      googlePlaceId: form.googlePlaceId.trim() || undefined,
      ...creditPayload(form),
      paymentTermsId: form.paymentTermsId || undefined,
      salesRepId: form.salesRepId || undefined,
      status: "ACTIVE",
      customerType: fmcg ? kind.customerType : form.customerType,
    };
    if (fmcg) {
      const effectiveKind = isBranchCustomer
        ? CUSTOMER_KIND_OPTIONS.find((k) => k.id === "modern-trade-branch")!
        : kind;
      payload.sfaSegment = effectiveKind.sfaSegment;
      payload.channel = effectiveKind.channel;
      payload.customerType = effectiveKind.customerType;
      // Blank on edit clears the customer's own tag, so they follow the org default.
      payload.defaultPriceListId = form.defaultPriceListId || (editing ? "" : undefined);
      payload.defaultTaxConfigId = form.defaultTaxConfigId || (editing ? "" : undefined);
      payload.uomAliases = uomAliases
        .map((a) => ({
          customerUom: a.customerUom.trim().toUpperCase(),
          erpUom: a.erpUom.trim().toUpperCase(),
        }))
        .filter((a) => a.customerUom && a.erpUom);
      if (isBranchCustomer && lockedParentPartyId) {
        payload.parentPartyId = lockedParentPartyId;
      }
    }
    return payload;
  };

  const handleSave = async () => {
    if (editing && customerLoadFailed) return;
    if (!editing) {
      for (let i = 0; i < createSteps.length - 1; i++) {
        if (!validateStep(i)) {
          setStep(i);
          return;
        }
      }
    } else if (!form.name.trim()) {
      toast.error("Name is required.");
      return;
    } else {
      const creditErrors = validateCreditFields(form);
      const badEmail = form.contacts.find(
        (c) => (c.billingEmail || c.email.trim()) && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(c.email.trim())
      );
      if (badEmail) {
        setStepErrors({ ...creditErrors, email: "Enter a valid email address for each contact." });
        toast.error("Enter a valid email address for each contact.");
        return;
      }
      const first = Object.values(creditErrors)[0];
      if (first) {
        setStepErrors(creditErrors);
        toast.error(first);
        return;
      }
    }

    setSaving(true);
    try {
      const payload = buildPayload();
      const contactRows = form.contacts.map((c) => ({
        id: c.id,
        name: joinContactName(c.firstName, c.lastName),
        phone: normalizeKenyaPhoneOptional(c.phone),
        email: c.email.trim() || undefined,
        role: c.designation,
        billingEmail: c.billingEmail,
      }));
      if (editing && customerId) {
        // Send blanks too: a left-out field keeps its old value, so a removed email would still be used.
        await updatePartyApi(customerId, {
          ...payload,
          phone: payload.phone ?? "",
          email: payload.email ?? "",
          contactPersonFirstName: payload.contactPersonFirstName ?? "",
          contactPersonLastName: payload.contactPersonLastName ?? "",
        });
        await syncPartyContactsApi(customerId, contactRows);
        toast.success(isBranchCustomer ? "Branch updated" : "Customer updated");
        onOpenChange(false);
        onSuccess?.({
          id: customerId,
          name: payload.name,
          kindId: isBranchCustomer ? "modern-trade-branch" : form.kindId,
          created: false,
        });
      } else {
        const created = await createPartyApi(payload);
        await syncPartyContactsApi(created.id, contactRows);
        clearDraft();
        toast.success(
          supermarketOnly || (!isBranchCustomer && form.kindId === "modern-trade")
            ? "Supermarket created in ERP — syncing to the shared SFA catalog. You can add branches next."
            : isBranchCustomer
              ? "Branch created in ERP — syncing to the shared SFA catalog for orders."
              : "Customer created in ERP — syncing to SFA when the connector is active."
        );
        onOpenChange(false);
        onSuccess?.({
          id: created.id,
          name: created.name,
          kindId: isBranchCustomer ? "modern-trade-branch" : form.kindId,
          created: true,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save customer");
    } finally {
      setSaving(false);
    }
  };

  const discardDraft = () => {
    clearDraft();
    const kindId = initialKindId ?? "general-trade";
    const kindOpt = CUSTOMER_KIND_OPTIONS.find((k) => k.id === kindId);
    setForm({
      ...emptyForm(kindId),
      customerType: kindOpt?.customerType ?? "RETAILER",
    });
    setStep(0);
    setStepErrors({});
    setDraftRestored(false);
    setSelectedHqId("");
    setSelectedHqName("");
    setSelectedHqOption(null);
    toast.message("Draft discarded");
  };

  const priceTagName = form.defaultPriceListId
    ? priceLists.find((pl) => pl.id === form.defaultPriceListId)?.name ?? form.defaultPriceListId
    : "Org default";
  const taxTagName = form.defaultTaxConfigId
    ? taxConfigs.find((t) => t.id === form.defaultTaxConfigId)?.name ?? form.defaultTaxConfigId
    : orgDefaultTaxLabel(taxConfigs);
  const termName = form.paymentTermsId
    ? paymentTermDisplayName(terms.find((t) => t.id === form.paymentTermsId))
    : "None";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        ref={setSheetPortalHost}
        className="w-full flex flex-col gap-0 p-0"
      >
        <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0 space-y-3">
          <div>
            <SheetTitle>
              {editing
                ? isBranchCustomer
                  ? "Edit branch"
                  : "Edit customer"
                : supermarketOnly
                  ? "New supermarket"
                  : branchMode
                    ? "New branch"
                    : "New customer"}
            </SheetTitle>
            <SheetDescription>
              {editing
                ? isBranchCustomer
                  ? displayParentName
                    ? `Outlet under ${displayParentName}. Same fields as any customer — credit, price tag, and contact.`
                    : "Outlet customer — same fields as any customer for ordering and invoicing."
                  : "Update identity, Google address, credit, and price tag. Finance can also raise credit limits later."
                : supermarketOnly
                  ? "Create the chain HQ, then you’ll return to add its branch."
                  : branchMode
                    ? displayParentName
                      ? `Full customer under ${displayParentName}. Completes the same steps as a normal customer.`
                      : "Full customer under a supermarket. Completes the same steps as a normal customer."
                    : "Complete each step. Your progress is saved automatically if you close or refresh."}
            </SheetDescription>
          </div>
          {!editing ? (
            <CustomerStepper
              step={step}
              steps={createSteps}
              onStepSelect={(index) => {
                if (index < step) {
                  setStepErrors({});
                  setStep(index);
                }
              }}
            />
          ) : null}
          {!editing && draftRestored ? (
            <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Draft restored from this device</span>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={discardDraft}>
                Discard
              </Button>
            </div>
          ) : null}
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {loading ? (
            <p className="text-sm text-muted-foreground py-8 text-center">Loading…</p>
          ) : editing ? (
            <EditAllFields
              fmcg={fmcg}
              form={form}
              kind={kind}
              showRouteAndGeo={showRouteAndGeo}
              stepErrors={stepErrors}
              setField={setField}
              setForm={setForm}
              setStepErrors={setStepErrors}
              terms={terms}
              priceLists={priceLists}
              taxConfigs={taxConfigs}
              onPatchContact={patchContact}
              onAddContact={addContact}
              onRemoveContact={removeContact}
            />
          ) : (
            <>
              {stepId === "type" ? (
                <div className="space-y-3">
                  <FieldLabel required>Customer type</FieldLabel>
                  {fmcg ? (
                    <div className="grid gap-2">
                      {CUSTOMER_KIND_OPTIONS_FOR_CREATE.map((option) => {
                        const selected = form.kindId === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => {
                              handleKindChange(option.id);
                              if (option.id !== "modern-trade") {
                                setMtCreateMode("hq");
                                setSelectedHqId("");
                                setSelectedHqName("");
                                setSelectedHqOption(null);
                              }
                            }}
                            className={cn(
                              "rounded-lg border px-3 py-2.5 text-left transition-colors",
                              selected
                                ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                                : "border-border hover:bg-muted/50"
                            )}
                          >
                            <p className="text-sm font-medium">{option.label}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <Select
                      value={form.customerType}
                      onValueChange={(v) => setField("customerType", v as CustomerType)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {GENERIC_CUSTOMER_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {fmcg && form.kindId === "modern-trade" && !parentPartyId?.trim() ? (
                    <div className="space-y-3 rounded-lg border p-3">
                      <p className="text-sm font-medium text-foreground">Multichain</p>
                      <p className="text-xs text-muted-foreground">
                        New supermarket HQs and branches from SFA appear here automatically.
                        Tax ID and credit stay on this ERP organisation only.
                      </p>
                      <div className="grid gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMtCreateMode("hq");
                            setSelectedHqId("");
                            setSelectedHqName("");
                            setSelectedHqOption(null);
                          }}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left text-sm",
                            mtCreateMode === "hq"
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/50"
                          )}
                        >
                          New supermarket (HQ)
                        </button>
                        <button
                          type="button"
                          onClick={() => setMtCreateMode("branch")}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left text-sm",
                            mtCreateMode === "branch"
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/50"
                          )}
                        >
                          Branch under existing supermarket
                        </button>
                      </div>
                      {mtCreateMode === "branch" ? (
                        <div className="space-y-2">
                          <FieldLabel required>Supermarket</FieldLabel>
                          <AsyncSearchableSelect
                            value={selectedHqId}
                            selectedOption={selectedHqOption}
                            onValueChange={(id) => {
                              setSelectedHqId(id);
                              if (stepErrors.kindId) {
                                setStepErrors((prev) => ({ ...prev, kindId: "" }));
                              }
                            }}
                            onOptionSelect={(option) => {
                              setSelectedHqOption(option);
                              setSelectedHqName(option?.label ?? "");
                            }}
                            loadOptions={loadHqOptions}
                            placeholder="Select supermarket HQ"
                            searchPlaceholder="Search supermarket name or code"
                            emptyMessage="No supermarkets match. Try another name or code."
                            recentStorageKey="lookup:recent-supermarket-hqs"
                            listMaxHeightClassName="max-h-56"
                            portalContainer={sheetPortalHost}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {stepErrors.kindId || stepErrors.customerType ? (
                    <p className="text-xs text-destructive">
                      {stepErrors.kindId || stepErrors.customerType}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {stepId === "identity" ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <FieldLabel htmlFor="cust-name" required>
                      {form.kindId === "modern-trade-branch" || branchMode
                        ? "Branch name"
                        : form.kindId === "modern-trade"
                          ? "Company / chain name"
                          : "Name"}
                    </FieldLabel>
                    <Input
                      id="cust-name"
                      value={form.name}
                      onChange={(e) => setField("name", e.target.value)}
                      placeholder={
                        form.kindId === "modern-trade-branch" || branchMode
                          ? "e.g. Naivas Westlands"
                          : form.kindId === "modern-trade"
                            ? "e.g. Naivas Limited"
                            : "Customer name"
                      }
                      autoFocus
                    />
                    {stepErrors.name ? <p className="text-xs text-destructive">{stepErrors.name}</p> : null}
                  </div>
                  <div className="space-y-2">
                    <FieldLabel htmlFor="cust-trading" optional>
                      Trading name
                    </FieldLabel>
                    <Input
                      id="cust-trading"
                      value={form.tradingName}
                      onChange={(e) => setField("tradingName", e.target.value)}
                      placeholder="Shop-front name if different"
                    />
                  </div>
                  <div className="space-y-2">
                    <FieldLabel htmlFor="cust-code" optional>
                      Code
                    </FieldLabel>
                    <Input
                      id="cust-code"
                      value={form.code}
                      onChange={(e) => setField("code", e.target.value)}
                      placeholder={nextCodePreview ? `Auto: ${nextCodePreview}` : "Auto: 001"}
                    />
                    <p className="text-xs text-muted-foreground">
                      Leave blank to auto-assign{" "}
                      <span className="font-mono font-medium text-foreground">
                        {nextCodePreview || "001"}
                      </span>
                      .
                    </p>
                  </div>
                  <CustomerContactsFields
                    idPrefix="cust"
                    contacts={form.contacts}
                    onPatch={patchContact}
                    onAdd={addContact}
                    onRemove={removeContact}
                    emailError={stepErrors.email}
                  />
                  <div className="space-y-2">
                    <FieldLabel optional>KRA PIN</FieldLabel>
                    <KraTaxPinField value={form.taxId} onChange={(taxId) => setField("taxId", taxId)} />
                  </div>
                  <SageAccountFields form={form} setField={setField} />
                </div>
              ) : null}

              {stepId === "location" ? (
                <div className="space-y-4">
                  <LocationPickerField
                    optional
                    value={locationFromForm(form)}
                    onChange={(loc) => {
                      setForm((prev) => ({
                        ...prev,
                        addressLine1: loc?.formattedAddress ?? loc?.line1 ?? "",
                        city: loc?.city ?? "",
                        region: loc?.region ?? "",
                        latitude:
                          loc?.latitude != null && Number.isFinite(loc.latitude)
                            ? String(loc.latitude)
                            : "",
                        longitude:
                          loc?.longitude != null && Number.isFinite(loc.longitude)
                            ? String(loc.longitude)
                            : "",
                        googlePlaceId: loc?.placeId ?? "",
                      }));
                      if (stepErrors.latitude || stepErrors.longitude) {
                        setStepErrors((prev) => ({ ...prev, latitude: "", longitude: "" }));
                      }
                    }}
                    error={stepErrors.latitude || stepErrors.longitude || undefined}
                  />
                  {showRouteAndGeo ? (
                    <div className="space-y-2">
                      <FieldLabel htmlFor="cust-route" optional>
                        Sales route
                      </FieldLabel>
                      <RouteField id="cust-route" value={form.route} onChange={(value) => setField("route", value)} />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground rounded-md border bg-muted/20 px-3 py-2">
                      After creating this chain, use <span className="font-medium">Add branch</span> on
                      the customer list for each outlet (with its own address).
                    </p>
                  )}
                </div>
              ) : null}

              {stepId === "credit" ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    All fields on this step are optional. You can set credit now, or leave blank — Finance
                    can raise limits later on this customer.
                  </p>
                  <CreditLimitFields form={form} setField={setField} errors={stepErrors} idPrefix="cust-credit" />
                  <div className="space-y-2">
                    <FieldLabel>Cash or credit</FieldLabel>
                    <Select
                      value={form.paymentTermsId || "__none__"}
                      onValueChange={(v) => setField("paymentTermsId", v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select Cash or Credit (Debtors)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {sortPaymentTerms(terms).map((term) => (
                          <SelectItem key={term.id} value={term.id}>
                            {paymentTermDisplayName(term)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Cash = pay on invoice. Credit (Debtors) = sundry debtors / account.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <FieldLabel optional>Sales rep</FieldLabel>
                    <Select
                      value={form.salesRepId || "__none__"}
                      onValueChange={(v) => setField("salesRepId", v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="No sales rep" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No sales rep</SelectItem>
                        {salesReps.map((rep) => (
                          <SelectItem key={rep.id} value={rep.id}>
                            {rep.code} — {rep.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {fmcg ? (
                    <div className="space-y-2">
                      <FieldLabel optional>Price tag</FieldLabel>
                      <Select
                        value={form.defaultPriceListId || "__none__"}
                        onValueChange={(v) => setField("defaultPriceListId", v === "__none__" ? "" : v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Org default" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Org default</SelectItem>
                          {priceLists.map((pl) => (
                            <SelectItem key={pl.id} value={pl.id}>
                              {pl.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        FMCG price tag (e.g. Naivas, Premium). Piece prices on the tag; pack prices calculate from packaging.
                      </p>
                    </div>
                  ) : null}
                  {fmcg ? (
                    <div className="space-y-2">
                      <FieldLabel optional>Customer UOM aliases</FieldLabel>
                      <p className="text-xs text-muted-foreground">
                        Map their words (e.g. CASE) to your ERP UOM (e.g. CTN). Does not create pack
                        conversions — only terminology.
                      </p>
                      <div className="space-y-2">
                        {uomAliases.map((alias, idx) => (
                          <div key={idx} className="flex flex-wrap items-center gap-2">
                            <Input
                              className="h-8 w-28 font-mono uppercase"
                              placeholder="CASE"
                              value={alias.customerUom}
                              onChange={(e) => {
                                const next = [...uomAliases];
                                next[idx] = {
                                  ...alias,
                                  customerUom: e.target.value.toUpperCase(),
                                };
                                setUomAliases(next);
                              }}
                            />
                            <span className="text-xs text-muted-foreground">→</span>
                            <Input
                              className="h-8 w-28 font-mono uppercase"
                              placeholder="CTN"
                              value={alias.erpUom}
                              onChange={(e) => {
                                const next = [...uomAliases];
                                next[idx] = { ...alias, erpUom: e.target.value.toUpperCase() };
                                setUomAliases(next);
                              }}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setUomAliases(uomAliases.filter((_, i) => i !== idx))
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        ))}
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setUomAliases([...uomAliases, { customerUom: "", erpUom: "" }])
                          }
                        >
                          Add alias
                        </Button>
                      </div>
                    </div>
                  ) : null}
                  {fmcg ? (
                    <div className="space-y-2">
                      <FieldLabel optional>Tax tag</FieldLabel>
                      <Select
                        value={form.defaultTaxConfigId || "__none__"}
                        onValueChange={(v) => setField("defaultTaxConfigId", v === "__none__" ? "" : v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Org default" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">{orgDefaultTaxLabel(taxConfigs)}</SelectItem>
                          {taxConfigs.map((tc) => (
                            <SelectItem key={tc.id} value={tc.id}>
                              {tc.name} ({tc.rate}% {tc.pricesAreTaxInclusive ? "incl." : "excl."})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Default VAT configuration on sales orders and invoices (exclusive vs inclusive).{" "}
                        <Link href="/settings/sales/default-tax-tag" target="_blank" className="text-primary underline-offset-4 hover:underline">
                          Change the default for all customers
                        </Link>
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {stepId === "review" ? (
                <div className="space-y-3 rounded-lg border p-4 text-sm">
                  <p className="font-medium">Review before creating</p>
                  <dl className="space-y-2 text-muted-foreground">
                    <div className="flex justify-between gap-3">
                      <dt>Type</dt>
                      <dd className="text-foreground font-medium text-right">
                        {fmcg ? kind.label : form.customerType.replace(/_/g, " ")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>Name</dt>
                      <dd className="text-foreground font-medium text-right">{form.name.trim() || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>Code</dt>
                      <dd className="text-foreground font-mono text-right">
                        {form.code.trim() || nextCodePreview || "Auto"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>Contacts</dt>
                      <dd className="text-foreground text-right">
                        {form.contacts
                          .filter(contactHasDetails)
                          .map((c) => {
                            const name = joinContactName(c.firstName, c.lastName);
                            const bits = [name, c.designation.trim(), c.phone.trim(), c.email.trim(), c.billingEmail ? "Billing email" : ""].filter(Boolean);
                            return bits.join(" · ");
                          })
                          .join("; ") || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>Credit limit</dt>
                      <dd className="text-foreground text-right">{creditLimitReview(form)}</dd>
                    </div>
                    {fmcg ? (
                      <div className="flex justify-between gap-3">
                        <dt>Price tag</dt>
                        <dd className="text-foreground text-right">{priceTagName}</dd>
                        <dt>Tax tag</dt>
                        <dd className="text-foreground text-right">{taxTagName}</dd>
                      </div>
                    ) : null}
                    <div className="flex justify-between gap-3">
                      <dt>Cash or credit</dt>
                      <dd className="text-foreground text-right">{termName}</dd>
                    </div>
                  </dl>
                </div>
              ) : null}
            </>
          )}
        </div>

        <SheetFooter className="px-6 py-4 border-t shrink-0 gap-2 sm:justify-between">
          {editing ? (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="button" onClick={() => void handleSave()} disabled={saving || loading || (editing && customerLoadFailed)}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => (step === 0 ? onOpenChange(false) : goBack())}
                disabled={saving}
              >
                {step === 0 ? "Cancel" : "Back"}
              </Button>
              {step < createSteps.length - 1 ? (
                <Button type="button" onClick={goNext} disabled={saving || loading || (editing && customerLoadFailed)}>
                  Continue
                </Button>
              ) : (
                <Button type="button" onClick={() => void handleSave()} disabled={saving || loading || (editing && customerLoadFailed)}>
                  {saving ? "Creating…" : "Create customer"}
                </Button>
              )}
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function CustomerContactsFields({
  idPrefix,
  contacts,
  onPatch,
  onAdd,
  onRemove,
  emailError,
}: {
  idPrefix: string;
  contacts: ContactDraft[];
  onPatch: (
    key: string,
    patch: Partial<Pick<ContactDraft, "firstName" | "lastName" | "phone" | "email" | "designation" | "billingEmail">>
  ) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
  emailError?: string;
}) {
  const designations = useBusinessTitles("customer-designations");
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <FieldLabel optional>Contacts</FieldLabel>
          <p className="text-xs text-muted-foreground">Choose who receives invoices, credit notes, debit notes and statements by default.</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="h-8" onClick={onAdd}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Add contact
        </Button>
      </div>
      <div className="space-y-3">
        {contacts.map((contact, index) => (
          <div key={contact.key} className="space-y-3 rounded-md border border-border/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Contact {index + 1}
                {index === 0 ? " · Primary" : ""}
              </p>
              {contacts.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-muted-foreground hover:text-destructive"
                  onClick={() => onRemove(contact.key)}
                  aria-label={`Remove contact ${index + 1}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <FieldLabel htmlFor={`${idPrefix}-contact-first-${contact.key}`} optional>
                  First name
                </FieldLabel>
                <Input
                  id={`${idPrefix}-contact-first-${contact.key}`}
                  value={contact.firstName}
                  onChange={(e) => onPatch(contact.key, { firstName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <FieldLabel htmlFor={`${idPrefix}-contact-last-${contact.key}`} optional>
                  Last name
                </FieldLabel>
                <Input
                  id={`${idPrefix}-contact-last-${contact.key}`}
                  value={contact.lastName}
                  onChange={(e) => onPatch(contact.key, { lastName: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <FieldLabel htmlFor={`${idPrefix}-contact-role-${contact.key}`} optional>Designation</FieldLabel>
              <BusinessTitlePicker
                id={`${idPrefix}-contact-role-${contact.key}`}
                kind="customer-designations"
                value={contact.designation}
                onChange={(designation) => onPatch(contact.key, { designation })}
                catalogue={designations}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <FieldLabel htmlFor={`${idPrefix}-contact-phone-${contact.key}`} optional>
                  Phone
                </FieldLabel>
                <Input
                  id={`${idPrefix}-contact-phone-${contact.key}`}
                  value={contact.phone}
                  onChange={(e) => onPatch(contact.key, { phone: e.target.value })}
                  onBlur={() => {
                    if (!contact.phone.trim()) return;
                    onPatch(contact.key, { phone: normalizeKenyaPhone(contact.phone) });
                  }}
                  placeholder="07… or 254…"
                />
              </div>
              <div className="space-y-2">
                <FieldLabel htmlFor={`${idPrefix}-contact-email-${contact.key}`} optional>
                  Email
                </FieldLabel>
                <Input
                  id={`${idPrefix}-contact-email-${contact.key}`}
                  type="email"
                  value={contact.email}
                  onChange={(e) => onPatch(contact.key, { email: e.target.value })}
                  placeholder="email@example.com"
                />
              </div>
            </div>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md bg-muted/50 px-3 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={contact.billingEmail === true}
                onChange={(event) => onPatch(contact.key, { billingEmail: event.target.checked })}
              />
              Use for billing emails
            </label>
          </div>
        ))}
      </div>
      {emailError ? <p className="text-xs text-destructive">{emailError}</p> : null}
    </div>
  );
}

function SageAccountFields({
  form,
  setField,
}: {
  form: FormState;
  setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}) {
  const fromSage = useHistorySystem() === "Sage";
  return (
    <>
      <div className={fromSage ? "grid grid-cols-2 gap-3" : undefined}>
        {fromSage ? <div className="space-y-2">
          <FieldLabel htmlFor="sage-dclink" optional>
            Sage customer ID
          </FieldLabel>
          <Input
            id="sage-dclink"
            value={form.sageDcLink}
            onChange={(e) => setField("sageDcLink", e.target.value.replace(/[^\d]/g, ""))}
            placeholder="From Sage"
            inputMode="numeric"
          />
        </div> : null}
        <div className="space-y-2">
          <FieldLabel>Account group</FieldLabel>
          <Select
            value={form.arApGroup || "__none__"}
            onValueChange={(v) => setField("arApGroup", v === "__none__" ? "" : (v as ArApGroup))}
          >
            <SelectTrigger>
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">None</SelectItem>
              {AR_AP_GROUPS.map((g) => (
                <SelectItem key={g.value} value={g.value}>
                  {g.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <FieldLabel>Invoice payment</FieldLabel>
        <Select
          value={form.invoicePaymentMethod || "__group__"}
          onValueChange={(v) => setField("invoicePaymentMethod", v === "__group__" ? "" : (v as InvoicePaymentMethod))}
        >
          <SelectTrigger aria-label="Invoice payment">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__group__">
              {(() => {
                const fromGroup = customerInvoicePaymentMethod({ arApGroup: form.arApGroup });
                return fromGroup
                  ? `From account group (${INVOICE_PAYMENT_LABELS[fromGroup]})`
                  : "Ask when invoicing";
              })()}
            </SelectItem>
            {INVOICE_PAYMENT_METHODS.map((method) => (
              <SelectItem key={method} value={method}>
                {INVOICE_PAYMENT_LABELS[method]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Used on every invoice, so you are not asked each time. Credit customers default to cheque, cash customers to cash.</p>
      </div>
      <div className="space-y-2">
        <FieldLabel>On hold</FieldLabel>
        <Select
          value={form.onHold ? "yes" : "no"}
          onValueChange={(v) => setField("onHold", v === "yes")}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="no">No — can invoice</SelectItem>
            <SelectItem value="yes">Yes — block new invoices</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <FieldLabel>Route documents</FieldLabel>
        <Select
          value={form.deliveryNoteFirst ? "note-first" : "both"}
          onValueChange={(v) => setField("deliveryNoteFirst", v === "note-first")}
        >
          <SelectTrigger aria-label="Route documents">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="both">Invoice with the delivery note</SelectItem>
            <SelectItem value="note-first">Delivery note first, invoice after their goods received note (e.g. Naivas)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <FieldLabel htmlFor="sage-notes" optional>
          Notes
        </FieldLabel>
        <Textarea
          id="sage-notes"
          value={form.notes}
          onChange={(e) => setField("notes", e.target.value)}
          rows={2}
        />
      </div>
    </>
  );
}

/** Compact edit mode — identity, Google address, and credit / price tag (same as create). */
function EditAllFields({
  fmcg,
  form,
  kind,
  showRouteAndGeo,
  stepErrors,
  setField,
  setForm,
  setStepErrors,
  terms,
  priceLists,
  taxConfigs,
  onPatchContact,
  onAddContact,
  onRemoveContact,
}: {
  fmcg: boolean;
  form: FormState;
  kind: (typeof CUSTOMER_KIND_OPTIONS)[number];
  showRouteAndGeo: boolean;
  stepErrors: Record<string, string>;
  setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  setStepErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  terms: Array<{ id: string; name: string }>;
  priceLists: Array<{ id: string; name: string }>;
  taxConfigs: TaxConfigRow[];
  onPatchContact: (
    key: string,
    patch: Partial<Pick<ContactDraft, "firstName" | "lastName" | "phone" | "email" | "designation" | "billingEmail">>
  ) => void;
  onAddContact: () => void;
  onRemoveContact: (key: string) => void;
}) {
  return (
    <div className="space-y-4">
      {fmcg ? (
        <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Type · </span>
          <span className="font-medium">{kind.label}</span>
        </div>
      ) : (
        <div className="space-y-2">
          <FieldLabel required>Customer type</FieldLabel>
          <Select
            value={form.customerType}
            onValueChange={(v) => setField("customerType", v as CustomerType)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GENERIC_CUSTOMER_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-2">
        <FieldLabel htmlFor="edit-name" required>
          Name
        </FieldLabel>
        <Input id="edit-name" value={form.name} onChange={(e) => setField("name", e.target.value)} />
        {stepErrors.name ? <p className="text-xs text-destructive">{stepErrors.name}</p> : null}
      </div>
      <div className="space-y-2">
        <FieldLabel htmlFor="edit-trading" optional>
          Trading name
        </FieldLabel>
        <Input
          id="edit-trading"
          value={form.tradingName}
          onChange={(e) => setField("tradingName", e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <FieldLabel htmlFor="edit-code" optional>
          Code
        </FieldLabel>
        <Input id="edit-code" value={form.code} onChange={(e) => setField("code", e.target.value)} />
      </div>
      <CustomerContactsFields
        idPrefix="edit"
        contacts={form.contacts}
        onPatch={onPatchContact}
        onAdd={onAddContact}
        onRemove={onRemoveContact}
      />
      <div className="space-y-2">
        <FieldLabel optional>KRA PIN</FieldLabel>
        <KraTaxPinField value={form.taxId} onChange={(taxId) => setField("taxId", taxId)} />
      </div>
      <SageAccountFields form={form} setField={setField} />

      <div className="space-y-1.5">
        <LocationPickerField
          optional
          label="Address"
          placeholder="Search Google Places or type manually…"
          value={locationFromForm(form)}
          onChange={(loc) => {
            setForm((prev) => ({
              ...prev,
              addressLine1: loc?.formattedAddress ?? loc?.line1 ?? "",
              city: loc?.city ?? "",
              region: loc?.region ?? "",
              latitude:
                loc?.latitude != null && Number.isFinite(loc.latitude) ? String(loc.latitude) : "",
              longitude:
                loc?.longitude != null && Number.isFinite(loc.longitude)
                  ? String(loc.longitude)
                  : "",
              googlePlaceId: loc?.placeId ?? "",
            }));
            if (stepErrors.latitude || stepErrors.longitude) {
              setStepErrors((prev) => ({ ...prev, latitude: "", longitude: "" }));
            }
          }}
          error={stepErrors.latitude || stepErrors.longitude || undefined}
        />
        <p className="text-xs text-muted-foreground">
          Start typing to see place suggestions. You can also use current location or paste coordinates.
        </p>
      </div>

      {showRouteAndGeo ? (
        <div className="space-y-2">
          <FieldLabel htmlFor="edit-route" optional>
            Sales route
          </FieldLabel>
          <RouteField id="edit-route" value={form.route} onChange={(value) => setField("route", value)} />
        </div>
      ) : null}

      <div className="space-y-3 pt-2 border-t">
        <p className="text-sm font-medium">Credit &amp; billing</p>
        <p className="text-xs text-muted-foreground">
          Optional. Finance can also raise limits later under Customer credit.
        </p>
        <CreditLimitFields form={form} setField={setField} errors={stepErrors} idPrefix="edit-credit" />
        <div className="space-y-2">
          <FieldLabel>Cash or credit</FieldLabel>
          <Select
            value={form.paymentTermsId || "__none__"}
            onValueChange={(v) => setField("paymentTermsId", v === "__none__" ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select Cash or Credit (Debtors)" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">None</SelectItem>
              {sortPaymentTerms(terms).map((term) => (
                <SelectItem key={term.id} value={term.id}>
                  {paymentTermDisplayName(term)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Cash = pay on invoice. Credit (Debtors) = sundry debtors / account.
          </p>
        </div>
        {fmcg ? (
          <div className="space-y-2">
            <FieldLabel optional>Price tag</FieldLabel>
            <Select
              value={form.defaultPriceListId || "__none__"}
              onValueChange={(v) => setField("defaultPriceListId", v === "__none__" ? "" : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Org default" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Org default</SelectItem>
                {priceLists.map((pl) => (
                  <SelectItem key={pl.id} value={pl.id}>
                    {pl.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              FMCG price tag (e.g. Naivas, Premium). Piece prices on the tag; pack prices calculate from
              packaging.
            </p>
          </div>
        ) : null}
        {fmcg ? (
          <div className="space-y-2">
            <FieldLabel optional>Tax tag</FieldLabel>
            <Select
              value={form.defaultTaxConfigId || "__none__"}
              onValueChange={(v) => setField("defaultTaxConfigId", v === "__none__" ? "" : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Org default" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{orgDefaultTaxLabel(taxConfigs)}</SelectItem>
                {taxConfigs.map((tc) => (
                  <SelectItem key={tc.id} value={tc.id}>
                    {tc.name} ({tc.rate}% {tc.pricesAreTaxInclusive ? "incl." : "excl."})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Default VAT configuration on sales orders and invoices (exclusive vs inclusive).{" "}
              <Link href="/settings/sales/default-tax-tag" target="_blank" className="text-primary underline-offset-4 hover:underline">
                Change the default for all customers
              </Link>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
