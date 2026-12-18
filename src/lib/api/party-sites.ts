import { apiRequest, requireLiveApi } from "./client";

export type PartySiteType = "BRANCH" | "DEPOT" | "OUTLET";

export type PartySiteRow = {
  id: string;
  partyId: string;
  siteType: PartySiteType;
  name: string;
  code?: string;
  email?: string;
  phone?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  status: string;
  /** With `withDetails`: the customer's name. */
  partyName?: string;
  /** With `withDetails`: SFA holds it, SFA should but does not yet, or the ERP's own (direct customer). */
  sfa?: "in_sfa" | "not_in_sfa" | "erp_only";
  /** With `withDetails`: this is a second copy of that branch, which SFA has. `exact` when the names match. */
  duplicateOf?: BranchTwin;
};

export type BranchTwin = { siteId: string; name: string; exact: boolean };

export type PartySitePayload = {
  partyId: string;
  siteType?: PartySiteType;
  name: string;
  code?: string;
  email?: string;
  phone?: string;
  address?: PartySiteRow["address"];
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  status?: "ACTIVE" | "INACTIVE";
  /** New branch that is this existing SFA branch: link it instead of adding one to SFA. */
  odaflowBranchId?: string;
};

/** What happened in SFA when a branch was saved. `applies` is false when the customer has no SFA branches. */
export type PartySiteSfaSync = {
  synced: boolean;
  applies: boolean;
  message: string;
  odaflowBranchId?: string;
  /** Not sent: the customer already has this branch in SFA under that name. */
  duplicateOf?: BranchTwin;
};

export async function fetchPartySitesApi(params?: {
  partyId?: string;
  status?: string;
  limit?: number;
  search?: string;
  cursor?: string | null;
  /** Add customer name and SFA state to each row. */
  withDetails?: boolean;
  /** Only branches of supermarket customers that SFA does not hold yet. */
  sfaMissing?: boolean;
}): Promise<{ items: PartySiteRow[]; nextCursor: string | null }> {
  requireLiveApi("party sites");
  const qs = new URLSearchParams();
  if (params?.partyId) qs.set("partyId", params.partyId);
  if (params?.status) qs.set("status", params.status);
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.search) qs.set("search", params.search);
  if (params?.cursor) qs.set("cursor", params.cursor);
  if (params?.withDetails) qs.set("withDetails", "1");
  if (params?.sfaMissing) qs.set("sfa", "missing");
  const query = qs.toString();
  const data = await apiRequest<{ items: PartySiteRow[]; nextCursor?: string | null }>(
    `/api/party-sites${query ? `?${query}` : ""}`
  );
  return { items: data.items ?? [], nextCursor: data.nextCursor ?? null };
}

export async function fetchPartySiteApi(id: string): Promise<PartySiteRow> {
  requireLiveApi("party site");
  return apiRequest<PartySiteRow>(`/api/party-sites/${id}`);
}

export async function createPartySiteApi(payload: PartySitePayload): Promise<{ id: string; sfaSync?: PartySiteSfaSync }> {
  requireLiveApi("create party site");
  return apiRequest<{ id: string; sfaSync?: PartySiteSfaSync }>("/api/party-sites", { method: "POST", body: payload });
}

export async function updatePartySiteApi(
  id: string,
  payload: Partial<PartySitePayload>
): Promise<PartySiteRow & { sfaSync?: PartySiteSfaSync }> {
  requireLiveApi("update party site");
  return apiRequest<PartySiteRow & { sfaSync?: PartySiteSfaSync }>(`/api/party-sites/${id}`, { method: "PATCH", body: payload });
}

/** Send a branch to SFA again. */
export async function syncPartySiteToSfaApi(id: string, options?: { force?: boolean }): Promise<{ sfaSync: PartySiteSfaSync }> {
  requireLiveApi("send branch to SFA");
  return apiRequest<{ sfaSync: PartySiteSfaSync }>(`/api/party-sites/${encodeURIComponent(id)}/sync-sfa`, {
    method: "POST",
    body: options?.force ? { force: true } : {},
  });
}

export type PartySiteMergeResult = {
  fromSiteId: string;
  intoSiteId: string;
  intoName: string;
  documents: number;
  expectedOrders: number;
  loadNotes: number;
  movedSfaLink: boolean;
};

/** A duplicate branch: move its orders and deliveries to `intoSiteId`, then remove it from the list. */
export async function mergePartySiteApi(id: string, intoSiteId: string): Promise<PartySiteMergeResult> {
  requireLiveApi("merge branches");
  return apiRequest<PartySiteMergeResult>(`/api/party-sites/${encodeURIComponent(id)}/merge`, {
    method: "POST",
    body: { intoSiteId },
  });
}

/** The Branches page, opened on a customer with the add form showing (e.g. from an order's Ship to). */
export function newBranchHref(partyId: string, name?: string): string {
  const params = new URLSearchParams({ customer: partyId, add: "1" });
  const typed = name?.replace(/\s+/g, " ").trim();
  if (typed) params.set("name", typed.slice(0, 120));
  return `/sales/customer-branches?${params.toString()}`;
}

/** A branch SFA's shared master has for this supermarket that this ERP does not have yet. */
export type SfaBranchSuggestion = {
  odaflowBranchId: string;
  name: string;
  code?: string;
  address?: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
};

/** Branches that may already be the one being typed. */
export async function fetchSimilarPartySitesApi(params: {
  partyId: string;
  name: string;
  excludeId?: string;
}): Promise<{ erp: PartySiteRow[]; sfa: SfaBranchSuggestion[]; sfaChecked: boolean }> {
  requireLiveApi("similar branches");
  const qs = new URLSearchParams({ partyId: params.partyId, name: params.name });
  if (params.excludeId) qs.set("excludeId", params.excludeId);
  const data = await apiRequest<{ erp?: PartySiteRow[]; sfa?: SfaBranchSuggestion[]; sfaChecked?: boolean }>(
    `/api/party-sites/similar?${qs.toString()}`
  );
  return { erp: data.erp ?? [], sfa: data.sfa ?? [], sfaChecked: Boolean(data.sfaChecked) };
}

/** A customer that has branches, for the Branches page. */
export type BranchCustomerRow = {
  partyId: string;
  name: string;
  code?: string;
  supermarket: boolean;
  branchCount: number;
  /** With a search: how many of its branch names match. */
  matchedBranches?: number;
};

export async function fetchBranchCustomersApi(search?: string): Promise<BranchCustomerRow[]> {
  requireLiveApi("branch customers");
  const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  const data = await apiRequest<{ items?: BranchCustomerRow[] }>(`/api/party-sites/customers${qs}`);
  return data.items ?? [];
}
