import type { SidebarLayout } from "@/config/navigation/sidebar-layout";
import { apiRequest, requireLiveApi } from "./client";

/** The sidebar layers that apply to the signed-in user, least specific first. */
export type SidebarLayoutLayers = {
  org: SidebarLayout | null;
  role: { roleId: string; layout: SidebarLayout } | null;
  user: SidebarLayout | null;
};

export async function fetchSidebarLayoutLayersApi(): Promise<SidebarLayoutLayers> {
  requireLiveApi("Sidebar layout");
  const data = await apiRequest<Partial<SidebarLayoutLayers>>("/api/settings/sidebar-layout");
  return { org: data.org ?? null, role: data.role ?? null, user: data.user ?? null };
}

/** Saves the user's own layout; `null` goes back to their role or organisation layout. */
export async function saveMySidebarLayoutApi(layout: SidebarLayout | null): Promise<SidebarLayout | null> {
  requireLiveApi("Save sidebar layout");
  const data = await apiRequest<{ layout: SidebarLayout | null }>("/api/settings/sidebar-layout/me", {
    method: "PUT",
    body: { layout },
  });
  return data.layout ?? null;
}

export async function fetchRoleSidebarLayoutApi(roleId: string): Promise<SidebarLayout | null> {
  requireLiveApi("Role sidebar layout");
  const data = await apiRequest<{ layout: SidebarLayout | null }>(
    `/api/settings/sidebar-layout/roles/${encodeURIComponent(roleId)}`,
  );
  return data.layout ?? null;
}

export async function saveRoleSidebarLayoutApi(
  roleId: string,
  layout: SidebarLayout | null,
): Promise<SidebarLayout | null> {
  requireLiveApi("Save role sidebar layout");
  const data = await apiRequest<{ layout: SidebarLayout | null }>(
    `/api/settings/sidebar-layout/roles/${encodeURIComponent(roleId)}`,
    { method: "PUT", body: { layout } },
  );
  return data.layout ?? null;
}
