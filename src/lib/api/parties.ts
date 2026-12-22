import {
  type ArApGroup,
  type CustomerType,
  type CoolcatchSupplierKind,
  type PartyChannel,
  type PartyRole,
  type PartyRow,
  type SfaSegment,
  type SupplierType,
} from "@/lib/types/masters";
import { apiRequest, requireLiveApi, uploadFormData } from "./client";

type BackendParty = {
  id: string;
  name: string;
  tradingName?: string;
  code?: string;
  roles?: PartyRole[];
  customerType?: CustomerType;
  supplierType?: SupplierType;
  channel?: PartyChannel;
  sfaSegment?: SfaSegment;
  parentPartyId?: string;
  multichainBillTo?: "PARENT" | "BRANCH";
  customerCategoryId?: string;
  supplierCategoryId?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  vatWithholding?: {
    agent: boolean;
    source?: "KRA_CERTIFICATE" | "MANUAL";
    matchMethod?: "PIN" | "LEGAL_NAME";
    withholderName?: string;
    pin?: string;
    appointedAt?: string;
  };
  sageDcLink?: number;
  arApGroup?: ArApGroup;
  onHold?: boolean;
  /** Route loads: delivery note first, invoice after the customer's goods received note (Naivas). */
  deliveryNoteFirst?: boolean;
  notes?: string;
  creditLimit?: number;
  creditLimitAmount?: number;
  creditControlMode?: "AMOUNT" | "DAYS" | "HYBRID";
  maxOutstandingInvoiceAgeDays?: number;
  perInvoiceDaysToPayCap?: number;
  creditWarningThresholdPct?: number;
  paymentTermsId?: string;
  invoicePaymentMethod?: "CASH" | "CHEQUE" | "MPESA" | "BANK_TRANSFER";
  salesRepId?: string;
  defaultPriceListId?: string;
  defaultTaxConfigId?: string;
  defaultCurrency?: string;
  /** Customer UOM wording → ERP UOM (e.g. CASE → CTN). */
  uomAliases?: Array<{ customerUom: string; erpUom: string }>;
  status?: string;
  hiddenInOrgAt?: string | Date | null;
  /** Set on a duplicate that was merged into another customer. */
  mergedIntoPartyId?: string | null;
  coolcatchSupplierKind?: CoolcatchSupplierKind;
  contactPersonFirstName?: string;
  contactPersonLastName?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
  route?: string;
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
  pinCertificateUrl?: string;
  companyRegistrationUrl?: string;
  supplierPaymentMethod?: "BANK" | "MPESA" | "PAYBILL" | "TILL";
  supplierBankName?: string;
  supplierBankAccountName?: string;
  supplierBankAccountNumber?: string;
  supplierBankBranchName?: string;
};

export type PartyPayload = {
  name: string;
  roles: PartyRole[];
  tradingName?: string;
  code?: string;
  customerType?: CustomerType;
  channel?: PartyChannel;
  sfaSegment?: SfaSegment;
  parentPartyId?: string;
  multichainBillTo?: "PARENT" | "BRANCH";
  supplierType?: SupplierType;
  customerCategoryId?: string;
  supplierCategoryId?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  /** Turn Kenya VAT withholding on or off for this customer. A valid KRA PIN is required to turn it on. */
  vatWithholding?: { agent: boolean };
  sageDcLink?: number;
  arApGroup?: ArApGroup;
  onHold?: boolean;
  /** Route loads: delivery note first, invoice after the customer's goods received note (Naivas). */
  deliveryNoteFirst?: boolean;
  /** How invoices are paid; "" clears it (then the account group decides). */
  invoicePaymentMethod?: "" | "CASH" | "CHEQUE" | "MPESA" | "BANK_TRANSFER";
  notes?: string;
  creditLimit?: number | null;
  creditLimitAmount?: number | null;
  creditControlMode?: "AMOUNT" | "DAYS" | "HYBRID";
  maxOutstandingInvoiceAgeDays?: number | null;
  perInvoiceDaysToPayCap?: number | null;
  creditWarningThresholdPct?: number;
  paymentTermsId?: string;
  salesRepId?: string;
  defaultPriceListId?: string;
  defaultTaxConfigId?: string;
  defaultCurrency?: string;
  uomAliases?: Array<{ customerUom: string; erpUom: string }>;
  status?: "ACTIVE" | "INACTIVE";
  coolcatchSupplierKind?: CoolcatchSupplierKind;
  contactPersonFirstName?: string;
  contactPersonLastName?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
  route?: string;
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
  supplierPaymentMethod?: "BANK" | "MPESA" | "PAYBILL" | "TILL";
  supplierBankName?: string;
  supplierBankAccountName?: string;
  supplierBankAccountNumber?: string;
  supplierBankBranchName?: string;
};

export type PartyDetail = PartyRow & {
  /** Set on a duplicate that was merged into another customer. */
  mergedIntoPartyId?: string | null;
  customerCategoryId?: string;
  supplierCategoryId?: string;
  taxId?: string;
  creditLimit?: number;
  creditLimitAmount?: number;
  creditControlMode?: "AMOUNT" | "DAYS" | "HYBRID";
  maxOutstandingInvoiceAgeDays?: number;
  perInvoiceDaysToPayCap?: number;
  creditWarningThresholdPct?: number;
  paymentTermsId?: string;
  invoicePaymentMethod?: "CASH" | "CHEQUE" | "MPESA" | "BANK_TRANSFER";
  salesRepId?: string;
  defaultPriceListId?: string;
  defaultTaxConfigId?: string;
  defaultCurrency?: string;
  coolcatchSupplierKind?: CoolcatchSupplierKind;
  contactPersonFirstName?: string;
  contactPersonLastName?: string;
  address?: PartyRow["address"];
  pinCertificateUrl?: string;
  companyRegistrationUrl?: string;
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
};

export type PartyLookupOption = {
  id: string;
  label: string;
  description?: string;
  /** Amount shown between the name and the badges, for example an unpaid balance. */
  aside?: string;
  code?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  badges?: Array<{
    label: string;
    variant?: "default" | "secondary" | "destructive" | "outline";
  }>;
};

function buildPartyLookupDescription(item: {
  code?: string;
  phone?: string;
  email?: string;
  taxId?: string;
}) {
  const parts = [item.code, item.phone, item.email, item.taxId].filter(Boolean);
  return parts.length ? parts.join(" · ") : undefined;
}

export function scorePartyLookupOption(option: PartyLookupOption, query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return 0;
  const label = option.label.toLowerCase();
  const code = option.code?.toLowerCase() ?? "";
  const phone = option.phone?.toLowerCase() ?? "";
  const email = option.email?.toLowerCase() ?? "";
  const taxId = option.taxId?.toLowerCase() ?? "";
  if (code === normalized) return 0;
  if (phone === normalized) return 1;
  if (taxId === normalized) return 2;
  if (email === normalized) return 3;
  if (label === normalized) return 4;
  if (code.startsWith(normalized)) return 5;
  if (label.startsWith(normalized)) return 6;
  if (phone.includes(normalized)) return 7;
  if (email.includes(normalized)) return 8;
  if (taxId.includes(normalized)) return 9;
  if (label.includes(normalized)) return 10;
  return 99;
}

export function sortPartyLookupOptions(options: PartyLookupOption[], query: string) {
  return [...options].sort((left, right) => {
    const leftScore = scorePartyLookupOption(left, query);
    const rightScore = scorePartyLookupOption(right, query);
    if (leftScore !== rightScore) return leftScore - rightScore;
    return left.label.localeCompare(right.label);
  });
}

export function toPartyLookupOption(item: {
  id?: string;
  partyId?: string;
  name: string;
  code?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  customerType?: CustomerType;
  supplierType?: SupplierType;
  status?: string;
  creditLimit?: number;
  creditLimitAmount?: number;
  outstandingBalance?: number;
  sfaSegment?: SfaSegment | string | null;
  parentPartyId?: string | null;
  parentPartyName?: string | null;
}): PartyLookupOption {
  const effectiveCreditLimit = item.creditLimitAmount ?? item.creditLimit;
  const isOverCredit =
    effectiveCreditLimit != null &&
    effectiveCreditLimit > 0 &&
    (item.outstandingBalance ?? 0) > effectiveCreditLimit;

  const segmentBadge =
    item.sfaSegment === "MODERN_TRADE_HQ"
      ? { label: "Supermarket", variant: "secondary" as const }
      : item.sfaSegment === "MODERN_TRADE_BRANCH"
        ? { label: "Branch", variant: "outline" as const }
        : null;

  const badges: PartyLookupOption["badges"] = [
    segmentBadge,
    item.customerType && !segmentBadge
      ? {
          label: item.customerType.replace(/_/g, " ").toLowerCase().replace(/(^|\s)\w/g, (match) => match.toUpperCase()),
          variant: "secondary",
        }
      : null,
    item.supplierType
      ? {
          label: item.supplierType.replace(/_/g, " ").toLowerCase().replace(/(^|\s)\w/g, (match) => match.toUpperCase()),
          variant: "secondary",
        }
      : null,
    item.status && item.status !== "ACTIVE"
      ? {
          label: "Inactive",
          variant: "outline",
        }
      : null,
    isOverCredit
      ? {
          label: "Over credit",
          variant: "destructive",
        }
      : null,
  ].filter(Boolean) as NonNullable<PartyLookupOption["badges"]>;

  const baseDescription = buildPartyLookupDescription(item);
  const branchUnder =
    item.sfaSegment === "MODERN_TRADE_BRANCH" && item.parentPartyName?.trim()
      ? `Under ${item.parentPartyName.trim()}`
      : item.sfaSegment === "MODERN_TRADE_BRANCH"
        ? "Branch"
        : null;
  const description = [branchUnder, baseDescription].filter(Boolean).join(" · ") || undefined;

  return {
    id: item.id ?? item.partyId ?? "",
    label: item.name,
    description,
    code: item.code,
    email: item.email,
    phone: item.phone,
    taxId: item.taxId,
    badges,
  };
}

function mapParty(item: BackendParty): PartyRow {
  const roles = item.roles ?? [];
  return {
    id: item.id,
    name: item.name,
    tradingName: item.tradingName,
    code: item.code,
    type: roles.includes("supplier") ? "supplier" : "customer",
    roles,
    customerType: item.customerType,
    channel: item.channel,
    sfaSegment: item.sfaSegment,
    parentPartyId: item.parentPartyId,
    multichainBillTo: item.multichainBillTo === "BRANCH" ? "BRANCH" : "PARENT",
    supplierType: item.supplierType,
    coolcatchSupplierKind: item.coolcatchSupplierKind,
    contactPersonFirstName: item.contactPersonFirstName,
    contactPersonLastName: item.contactPersonLastName,
    customerCategoryId: item.customerCategoryId,
    supplierCategoryId: item.supplierCategoryId,
    email: item.email,
    phone: item.phone,
    taxId: item.taxId,
    vatWithholding: item.vatWithholding?.agent ? item.vatWithholding : undefined,
    sageDcLink: item.sageDcLink,
    arApGroup: item.arApGroup,
    onHold: item.onHold,
    deliveryNoteFirst: item.deliveryNoteFirst,
    notes: item.notes,
    paymentTermsId: item.paymentTermsId,
    salesRepId: item.salesRepId,
    address: item.address,
    route: item.route,
    latitude: item.latitude,
    longitude: item.longitude,
    googlePlaceId: item.googlePlaceId,
    pinCertificateUrl: item.pinCertificateUrl,
    companyRegistrationUrl: item.companyRegistrationUrl,
    supplierPaymentMethod: item.supplierPaymentMethod,
    supplierBankName: item.supplierBankName,
    supplierBankAccountName: item.supplierBankAccountName,
    supplierBankAccountNumber: item.supplierBankAccountNumber,
    supplierBankBranchName: item.supplierBankBranchName,
    lastKnownLatitude: item.lastKnownLatitude,
    lastKnownLongitude: item.lastKnownLongitude,
    defaultPriceListId: item.defaultPriceListId,
    defaultTaxConfigId: item.defaultTaxConfigId,
    uomAliases: Array.isArray(item.uomAliases)
      ? item.uomAliases
          .map((a) => ({
            customerUom: String(a.customerUom ?? "").trim().toUpperCase(),
            erpUom: String(a.erpUom ?? "").trim().toUpperCase(),
          }))
          .filter((a) => a.customerUom && a.erpUom)
      : [],
    status: item.status ?? "ACTIVE",
    hiddenInOrgAt: item.hiddenInOrgAt ? String(item.hiddenInOrgAt) : null,
  };
}

export function formatPartyDisplayName(party: {
  name?: string | null;
  code?: string | null;
  hiddenInOrgAt?: string | Date | null;
}): string {
  const name = String(party.name ?? "").trim() || String(party.code ?? "").trim();
  if (!name) return "";
  if (party.hiddenInOrgAt) return `${name} (deleted customer)`;
  return name;
}

/** Preview next supplier code (su0001, …). Server allocates the real code on create. */
export async function fetchNextSupplierCodeApi(): Promise<string> {
  requireLiveApi("Supplier code preview");
  const data = await apiRequest<{ code: string }>("/api/parties/next-code", {
    params: new URLSearchParams({ role: "supplier" }),
  });
  return data.code;
}

/** Preview next customer code (001, 002, …). Server allocates the real code on create when omitted. */
export async function fetchNextCustomerCodeApi(): Promise<string> {
  requireLiveApi("Customer code preview");
  const data = await apiRequest<{ code: string }>("/api/parties/next-code", {
    params: new URLSearchParams({ role: "customer" }),
  });
  return data.code;
}

type PartyListFilters = {
  role?: PartyRole;
  customerType?: CustomerType | "";
  customerCategoryId?: string;
  supplierCategoryId?: string;
  channel?: PartyChannel;
  sfaSegment?: SfaSegment;
  /** Customers with no supermarket or route segment. Sage account customers. */
  unsegmented?: boolean;
  /** Sales customer directory: master list or a channel derived from it. */
  directory?: "all" | "multichain" | "general-trade" | "distributors" | "van-sales";
  /** Modern-trade branches under this supermarket HQ. */
  parentPartyId?: string;
  supplierType?: SupplierType | "";
  status?: string;
  search?: string;
  paymentClass?: "CASH" | "CREDIT";
  limit?: number;
  cursor?: string;
};

export async function fetchPartiesPageApi(filters?: PartyListFilters): Promise<{
  items: PartyRow[];
  nextCursor: string | null;
  totalCount?: number;
}> {
  requireLiveApi("Parties");
  const params = new URLSearchParams();
  if (filters?.role) params.set("role", filters.role);
  if (filters?.customerType) params.set("customerType", filters.customerType);
  if (filters?.customerCategoryId) params.set("customerCategoryId", filters.customerCategoryId);
  if (filters?.channel) params.set("channel", filters.channel);
  if (filters?.directory) params.set("directory", filters.directory);
  else if (filters?.unsegmented) params.set("unsegmented", "1");
  else if (filters?.sfaSegment) params.set("sfaSegment", filters.sfaSegment);
  if (filters?.parentPartyId) params.set("parentPartyId", filters.parentPartyId);
  if (filters?.supplierType) params.set("supplierType", filters.supplierType);
  if (filters?.status) params.set("status", filters.status);
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.paymentClass) params.set("paymentClass", filters.paymentClass);
  if (filters?.limit) params.set("limit", String(Math.min(Math.max(filters.limit, 1), 100)));
  if (filters?.cursor) params.set("cursor", filters.cursor);
  const data = await apiRequest<{
    items: BackendParty[];
    nextCursor?: string | null;
    totalCount?: number;
  }>("/api/parties", {
    params,
  });
  return {
    items: data.items.map(mapParty),
    nextCursor: data.nextCursor ?? null,
    totalCount: typeof data.totalCount === "number" ? data.totalCount : undefined,
  };
}

export { fetchCustomerDirectorySummaryApi } from "./customer-directory";

export async function fetchPartiesApi(filters?: PartyListFilters): Promise<PartyRow[]> {
  const page = await fetchPartiesPageApi(filters);
  return page.items;
}

export async function createPartyApi(payload: PartyPayload): Promise<PartyRow> {
  requireLiveApi("Party creation");
  const created = await apiRequest<{ id: string; code?: string }>("/api/parties", {
    method: "POST",
    body: payload,
  });
  return {
    id: created.id,
    name: payload.name,
    tradingName: payload.tradingName,
    code: created.code ?? payload.code,
    type: payload.roles.includes("supplier") ? "supplier" : "customer",
    roles: payload.roles,
    customerType: payload.customerType,
    channel: payload.channel,
    sfaSegment: payload.sfaSegment,
    parentPartyId: payload.parentPartyId,
    supplierType: payload.supplierType,
    coolcatchSupplierKind: payload.coolcatchSupplierKind,
    contactPersonFirstName: payload.contactPersonFirstName,
    contactPersonLastName: payload.contactPersonLastName,
    customerCategoryId: payload.customerCategoryId,
    supplierCategoryId: payload.supplierCategoryId,
    email: payload.email,
    phone: payload.phone,
    taxId: payload.taxId,
    address: payload.address,
    route: payload.route,
    latitude: payload.latitude,
    longitude: payload.longitude,
    defaultPriceListId: payload.defaultPriceListId,
    defaultTaxConfigId: payload.defaultTaxConfigId,
    uomAliases: payload.uomAliases,
    status: payload.status ?? "ACTIVE",
  };
}

export async function updatePartyApi(id: string, payload: Partial<PartyPayload>): Promise<PartyRow> {
  requireLiveApi("Party update");
  const updated = await apiRequest<BackendParty>(`/api/parties/${id}`, {
    method: "PATCH",
    body: payload,
  });
  return mapParty(updated);
}

export async function hidePartyInOrgApi(id: string): Promise<{
  id: string;
  alreadyHidden: boolean;
  hiddenCount: number;
  branchCount: number;
  cascadedHq: boolean;
}> {
  requireLiveApi("Hide party in organisation");
  return apiRequest(`/api/parties/${encodeURIComponent(id)}/hide-in-org`, {
    method: "POST",
  });
}

export async function fetchSalesRepsApi(): Promise<Array<{ id: string; code: string; name: string }>> {
  requireLiveApi("Sales reps");
  const data = await apiRequest<{ items: Array<{ id: string; code: string; name: string }> }>("/api/master/sales-reps");
  return data.items ?? [];
}

export async function fetchPartyByIdApi(id: string): Promise<PartyDetail | null> {
  requireLiveApi("Party detail");
  const data = await apiRequest<BackendParty>(`/api/parties/${id}`);
  const mapped = mapParty(data);
  return {
    ...mapped,
    mergedIntoPartyId: data.mergedIntoPartyId ?? null,
    taxId: data.taxId,
    creditLimit: data.creditLimit,
    creditLimitAmount: data.creditLimitAmount ?? data.creditLimit,
    creditControlMode: data.creditControlMode,
    maxOutstandingInvoiceAgeDays: data.maxOutstandingInvoiceAgeDays,
    perInvoiceDaysToPayCap: data.perInvoiceDaysToPayCap,
    creditWarningThresholdPct: data.creditWarningThresholdPct,
    customerCategoryId: data.customerCategoryId,
    paymentTermsId: data.paymentTermsId,
    invoicePaymentMethod: data.invoicePaymentMethod,
    defaultPriceListId: data.defaultPriceListId,
    defaultTaxConfigId: data.defaultTaxConfigId,
    defaultCurrency: data.defaultCurrency,
    coolcatchSupplierKind: data.coolcatchSupplierKind,
    contactPersonFirstName: data.contactPersonFirstName,
    contactPersonLastName: data.contactPersonLastName,
    address: data.address,
    pinCertificateUrl: data.pinCertificateUrl,
    companyRegistrationUrl: data.companyRegistrationUrl,
    lastKnownLatitude: data.lastKnownLatitude,
    lastKnownLongitude: data.lastKnownLongitude,
    supplierPaymentMethod: data.supplierPaymentMethod,
    supplierBankName: data.supplierBankName,
    supplierBankAccountName: data.supplierBankAccountName,
    supplierBankAccountNumber: data.supplierBankAccountNumber,
    supplierBankBranchName: data.supplierBankBranchName,
  };
}

export type PartyCreditSummary = {
  outstandingBalance: number;
  openOrderBalance?: number;
  creditUsed?: number;
  availableCredit?: number | null;
  creditLimitAmount: number | null;
  creditControlMode: "AMOUNT" | "DAYS" | "HYBRID" | null;
  utilizationPct: number | null;
  warningThresholdPct: number;
  isOverCredit: boolean;
  isNearLimit: boolean;
  generalTrade?: boolean;
  creditDays?: number | null;
  oldestUnpaidAgeDays?: number;
  maxOutstandingInvoiceAgeDays: number | null;
  paymentTermsId: string | null;
};

export async function fetchPartyCreditSummaryApi(id: string): Promise<PartyCreditSummary | null> {
  requireLiveApi("Party credit summary");
  try {
    return await apiRequest<PartyCreditSummary>(`/api/parties/${id}/credit-summary`);
  } catch {
    return null;
  }
}

/**
 * Check whether a customer with the given phone or email already exists in the franchise network.
 * Returns the shared networkCustomerId if found, allowing the UI to inform the user and optionally
 * link the new customer to the same identity.
 */
export async function checkCustomerIdentityApi(params: {
  phone?: string;
  email?: string;
}): Promise<{ found: false } | { found: true; networkCustomerId: string; matchedOn: { name?: string; phone?: string; email?: string } }> {
  requireLiveApi("Customer identity check");
  const query = new URLSearchParams();
  if (params.phone?.trim()) query.set("phone", params.phone.trim());
  if (params.email?.trim()) query.set("email", params.email.trim());
  return apiRequest("/api/parties/check-identity", { params: query });
}

export async function searchPartyLookupPageApi(filters?: {
  role?: PartyRole;
  customerType?: CustomerType | "";
  customerCategoryId?: string;
  supplierCategoryId?: string;
  channel?: PartyChannel;
  sfaSegment?: SfaSegment;
  parentPartyId?: string;
  supplierType?: SupplierType | "";
  status?: string;
  search?: string;
  limit?: number;
  cursor?: string;
}): Promise<{ options: PartyLookupOption[]; nextCursor: string | null }> {
  requireLiveApi("Party lookup");
  const params = new URLSearchParams();
  if (filters?.role) params.set("role", filters.role);
  if (filters?.customerType) params.set("customerType", filters.customerType);
  if (filters?.customerCategoryId) params.set("customerCategoryId", filters.customerCategoryId);
  if (filters?.channel) params.set("channel", filters.channel);
  if (filters?.sfaSegment) params.set("sfaSegment", filters.sfaSegment);
  if (filters?.parentPartyId) params.set("parentPartyId", filters.parentPartyId);
  if (filters?.supplierType) params.set("supplierType", filters.supplierType);
  if (filters?.status) params.set("status", filters.status);
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.limit) params.set("limit", String(Math.min(Math.max(filters.limit, 1), 100)));
  if (filters?.cursor) params.set("cursor", filters.cursor);
  const data = await apiRequest<{ items: BackendParty[]; nextCursor?: string | null }>("/api/parties", {
    params,
  });
  // Resolve supermarket names for branch rows so pickers can show "Under Naivas".
  const parentIds = [
    ...new Set(
      data.items
        .map((p) => p.parentPartyId)
        .filter((id): id is string => Boolean(id?.trim()))
    ),
  ];
  const parentNameById = new Map<string, string>();
  if (parentIds.length > 0) {
    const parents = await Promise.all(
      parentIds.map((id) =>
        apiRequest<BackendParty>(`/api/parties/${encodeURIComponent(id)}`).catch(() => null)
      )
    );
    for (const p of parents) {
      if (p?.id) parentNameById.set(p.id, p.name);
    }
  }
  return {
    options: sortPartyLookupOptions(
      data.items.map((item) =>
        toPartyLookupOption({
          ...item,
          parentPartyName: item.parentPartyId
            ? parentNameById.get(item.parentPartyId) ?? undefined
            : undefined,
        })
      ),
      filters?.search ?? ""
    ),
    nextCursor: data.nextCursor ?? null,
  };
}

export async function searchPartyLookupOptionsApi(
  filters?: Parameters<typeof searchPartyLookupPageApi>[0]
): Promise<PartyLookupOption[]> {
  const page = await searchPartyLookupPageApi(filters);
  return page.options;
}

export async function uploadPartyPinCertificateApi(partyId: string, file: File): Promise<{ storageKey: string; fileName: string }> {
  requireLiveApi("PIN certificate upload");
  const formData = new FormData();
  formData.append("file", file);
  return uploadFormData<{ storageKey: string; fileName: string }>(
    `/api/parties/${encodeURIComponent(partyId)}/pin-certificate`,
    formData
  );
}

export async function uploadPartyCompanyRegistrationApi(
  partyId: string,
  file: File,
): Promise<{ storageKey: string; fileName: string }> {
  requireLiveApi("Company registration upload");
  const formData = new FormData();
  formData.append("file", file);
  return uploadFormData<{ storageKey: string; fileName: string }>(
    `/api/parties/${encodeURIComponent(partyId)}/company-registration`,
    formData
  );
}

export async function viewPartyPinCertificateApi(partyId: string): Promise<void> {
  requireLiveApi("PIN certificate view");
  const { fetchApiBinary } = await import("@/lib/api/client");
  const blob = await fetchApiBinary(
    `/api/parties/${encodeURIComponent(partyId)}/pin-certificate?inline=1`,
  );
  if (!blob) throw new Error("Could not load KRA PIN certificate.");
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadPartyPinCertificateApi(
  partyId: string,
  onError: (message: string) => void,
): Promise<void> {
  requireLiveApi("PIN certificate download");
  const { downloadFile } = await import("@/lib/api/client");
  await downloadFile(
    `/api/parties/${encodeURIComponent(partyId)}/pin-certificate`,
    "kra-pin-certificate",
    onError,
  );
}

export async function viewPartyCompanyRegistrationApi(partyId: string): Promise<void> {
  requireLiveApi("Company registration view");
  const { fetchApiBinary } = await import("@/lib/api/client");
  const blob = await fetchApiBinary(
    `/api/parties/${encodeURIComponent(partyId)}/company-registration?inline=1`,
  );
  if (!blob) throw new Error("Could not load company registration document.");
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadPartyCompanyRegistrationApi(
  partyId: string,
  onError: (message: string) => void,
): Promise<void> {
  requireLiveApi("Company registration download");
  const { downloadFile } = await import("@/lib/api/client");
  await downloadFile(
    `/api/parties/${encodeURIComponent(partyId)}/company-registration`,
    "company-registration",
    onError,
  );
}

export type PartyContactRow = {
  id: string;
  partyId: string;
  name: string;
  role?: string;
  billingEmail?: boolean;
  email?: string;
  phone?: string;
  isPrimary: boolean;
  isActive: boolean;
};

export type PartyContactPayload = {
  name: string;
  role?: string;
  billingEmail?: boolean;
  email?: string;
  phone?: string;
  isPrimary?: boolean;
  isActive?: boolean;
};

export async function fetchPartyContactsApi(partyId: string): Promise<PartyContactRow[]> {
  requireLiveApi("Party contacts");
  const data = await apiRequest<{ items: Array<Record<string, unknown>> }>(
    `/api/parties/${encodeURIComponent(partyId)}/contacts`
  );
  return (data.items ?? [])
    .map((item) => ({
      id: String(item.id ?? item._id ?? ""),
      partyId: String(item.partyId ?? partyId),
      name: String(item.name ?? ""),
      role: item.role != null ? String(item.role) : undefined,
      email: item.email != null ? String(item.email) : undefined,
      phone: item.phone != null ? String(item.phone) : undefined,
      billingEmail: typeof item.billingEmail === "boolean" ? item.billingEmail : undefined,
      isPrimary: item.isPrimary === true,
      isActive: item.isActive !== false,
    }))
    .filter((item) => item.id && item.isActive);
}

export async function createPartyContactApi(
  partyId: string,
  payload: PartyContactPayload
): Promise<{ id: string }> {
  requireLiveApi("Party contact create");
  return apiRequest<{ id: string }>(`/api/parties/${encodeURIComponent(partyId)}/contacts`, {
    method: "POST",
    body: payload,
  });
}

export async function updatePartyContactApi(
  partyId: string,
  contactId: string,
  payload: Partial<PartyContactPayload>
): Promise<PartyContactRow> {
  requireLiveApi("Party contact update");
  const updated = await apiRequest<Record<string, unknown>>(
    `/api/parties/${encodeURIComponent(partyId)}/contacts/${encodeURIComponent(contactId)}`,
    {
      method: "PATCH",
      body: payload,
    }
  );
  return {
    id: String(updated.id ?? updated._id ?? contactId),
    partyId: String(updated.partyId ?? partyId),
    name: String(updated.name ?? ""),
    role: updated.role != null ? String(updated.role) : undefined,
    email: updated.email != null ? String(updated.email) : undefined,
    phone: updated.phone != null ? String(updated.phone) : undefined,
    billingEmail: typeof updated.billingEmail === "boolean" ? updated.billingEmail : undefined,
    isPrimary: updated.isPrimary === true,
    isActive: updated.isActive !== false,
  };
}

/** Create/update/remove party contacts to match the form list. First filled row is primary. */
export async function syncPartyContactsApi(
  partyId: string,
  contacts: Array<Pick<PartyContactPayload, "name" | "phone" | "email" | "role" | "billingEmail"> & { id?: string }>
): Promise<void> {
  const filled = contacts
    .map((c) => ({
      id: c.id?.trim() || undefined,
      name: c.name.trim(),
      role: c.role?.trim(),
      billingEmail: c.billingEmail,
      phone: c.phone?.trim() || undefined,
      email: c.email?.trim() || undefined,
    }))
    .filter((c) => c.name || c.phone || c.email || c.role);
  const existing = await fetchPartyContactsApi(partyId);
  const keepIds = new Set(filled.map((c) => c.id).filter((id): id is string => Boolean(id)));

  for (const row of existing) {
    if (!keepIds.has(row.id)) {
      await updatePartyContactApi(partyId, row.id, { isActive: false, isPrimary: false });
    }
  }

  for (let i = 0; i < filled.length; i++) {
    const row = filled[i]!;
    const isPrimary = i === 0;
    const payload: PartyContactPayload = {
      name: row.name || [row.phone, row.email].filter(Boolean).join(" · ") || "Contact",
      // Always send so clears reach PATCH (omitted keys leave stale phone/email).
      phone: row.phone ?? "",
      email: row.email ?? "",
      role: row.role,
      billingEmail: row.billingEmail,
      isPrimary,
      isActive: true,
    };
    if (row.id) {
      await updatePartyContactApi(partyId, row.id, payload);
    } else {
      await createPartyContactApi(partyId, {
        ...payload,
        phone: row.phone,
        email: row.email,
      });
    }
  }
}
