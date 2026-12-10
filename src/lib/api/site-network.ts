import { apiRequest } from "@/lib/api/client";

export type SiteNetworkRule = {
  id: string;
  label: string;
  cidr: string;
};

export type SiteNetworkUser = {
  id: string;
  name: string;
  email: string;
};

export type SiteNetworkExemption = {
  userId: string;
  until: string | null;
};

export type SiteNetworkSettings = {
  enabled: boolean;
  enabledUntil: string | null;
  networks: SiteNetworkRule[];
  exemptions: SiteNetworkExemption[];
  observedIp: string;
  users: SiteNetworkUser[];
};

export type SiteNetworkSaveBody = {
  enabled: boolean;
  enabledUntil: string | null;
  networks: Array<{ id?: string; label: string; cidr: string }>;
  exemptions: SiteNetworkExemption[];
};

export function fetchSiteNetworkApi(): Promise<SiteNetworkSettings> {
  return apiRequest<SiteNetworkSettings>("/api/settings/site-network");
}

export function saveSiteNetworkApi(body: SiteNetworkSaveBody): Promise<SiteNetworkSettings> {
  return apiRequest<SiteNetworkSettings>("/api/settings/site-network", {
    method: "PUT",
    body,
  });
}

export function fetchPlatformSiteNetworkApi(orgId: string): Promise<SiteNetworkSettings> {
  return apiRequest<SiteNetworkSettings>(`/api/platform/orgs/${encodeURIComponent(orgId)}/site-network`);
}

export function savePlatformSiteNetworkApi(orgId: string, body: SiteNetworkSaveBody): Promise<SiteNetworkSettings> {
  return apiRequest<SiteNetworkSettings>(`/api/platform/orgs/${encodeURIComponent(orgId)}/site-network`, {
    method: "PUT",
    body,
  });
}
