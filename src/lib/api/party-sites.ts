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
};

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
};

/** What happened in SFA when a branch was saved. `applies` is false when the customer has no SFA branches. */
export type PartySiteSfaSync = {
  synced: boolean;
  applies: boolean;
  message: string;
  odaflowBranchId?: string;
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
export async function syncPartySiteToSfaApi(id: string): Promise<{ sfaSync: PartySiteSfaSync }> {
  requireLiveApi("send branch to SFA");
  return apiRequest<{ sfaSync: PartySiteSfaSync }>(`/api/party-sites/${encodeURIComponent(id)}/sync-sfa`, { method: "POST" });
}
