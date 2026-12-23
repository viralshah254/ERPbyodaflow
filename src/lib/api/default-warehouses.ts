import { apiRequest, requireLiveApi } from "./client";

export type ItemRoleKey = "FINISHED" | "RAW" | "PACKAGING" | "SEMI";
export type DefaultWarehouses = Partial<Record<ItemRoleKey, string>>;

export const ITEM_ROLE_STORE_LABELS: Array<{ role: ItemRoleKey; label: string }> = [
  { role: "FINISHED", label: "Finished goods" },
  { role: "RAW", label: "Raw materials" },
  { role: "PACKAGING", label: "Packaging" },
  { role: "SEMI", label: "Semi-finished" },
];

/** Org default store per product type (used when a sheet or form leaves the store blank). */
export async function fetchDefaultWarehousesApi(): Promise<DefaultWarehouses> {
  requireLiveApi("Default stores");
  const data = await apiRequest<{ defaults: DefaultWarehouses }>("/api/settings/default-warehouses");
  return data.defaults ?? {};
}

export async function saveDefaultWarehousesApi(defaults: DefaultWarehouses): Promise<DefaultWarehouses> {
  requireLiveApi("Default stores");
  const data = await apiRequest<{ defaults: DefaultWarehouses }>("/api/settings/default-warehouses", {
    method: "PUT",
    body: { defaults },
  });
  return data.defaults ?? {};
}
