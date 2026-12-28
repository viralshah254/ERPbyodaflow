import { apiRequest, requireLiveApi } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth-store";

export interface LookupOption {
  id: string;
  label: string;
  /** Head-office branch. New documents select this when the user has not chosen one. */
  isDefault?: boolean;
  /** When set, warehouse belongs to this branch (for defaulting GRN warehouse from PO branch). */
  branchId?: string;
  /** Store purpose when the caller asked for disposition hints. */
  purpose?: string;
  /** Approved stock disposition when the caller asked for disposition hints. */
  stockDisposition?: string;
  /** Why stock cannot be transferred out of this store. */
  transferSourceBlock?: string;
  transferSourceIssue?: TransferSourceIssue;
  /** Why stock cannot be transferred into this store. */
  transferTargetIssue?: TransferSourceIssue;
}

/** Headquarters, marked on the branch or named as the head office. */
export function headOfficeBranchId(branches: LookupOption[]): string | undefined {
  const marked = branches.find((branch) => branch.isDefault);
  if (marked) return marked.id;
  return branches.find((branch) =>
    /\b(headquarters|head office)\b/i.test(branch.label) || /(^|[^A-Za-z])HQ([^A-Za-z]|$)/i.test(branch.label)
  )?.id;
}

/** The main store (code MAIN): the one in this branch, otherwise one that belongs to no branch. */
export function mainWarehouseId(warehouses: LookupOption[], branchId?: string): string | undefined {
  const main = warehouses.filter((warehouse) => /^MAIN( - |$)/i.test(warehouse.label.trim()));
  if (!branchId?.trim()) return main[0]?.id;
  return (main.find((warehouse) => warehouse.branchId === branchId) ?? main.find((warehouse) => !warehouse.branchId))?.id;
}

export async function fetchBranchOptions(): Promise<LookupOption[]> {
  requireLiveApi("Branch options");
  const payload = await apiRequest<{ items: Array<{ id: string; name: string; code?: string; isDefault?: boolean }> }>("/api/branches");
  return (payload.items ?? []).map((item) => ({
    id: item.id,
    label: item.code ? `${item.code} - ${item.name}` : item.name,
    ...(item.isDefault ? { isDefault: true } : {}),
  }));
}

export type TransferSourceIssue = {
  /** Short tag beside the store in the picker. */
  label: string;
  /** What is wrong, in plain words. */
  reason: string;
  /** What to change on the store. */
  fix: string;
  href: string;
};

function transferSourceIssue(warehouse: {
  id: string; name: string; status?: string; purpose?: string; stockDisposition?: string; dispositionPending?: string;
}): TransferSourceIssue | undefined {
  const { id, name, status, purpose, stockDisposition, dispositionPending } = warehouse;
  const href = `/master/warehouses?edit=${encodeURIComponent(id)}`;
  if (status?.trim().toUpperCase() === "INACTIVE") {
    return { label: "Switched off", reason: `${name} is switched off, so nothing can be sent from it.`, fix: "Switch the store back on", href };
  }
  const use = purpose?.trim().toUpperCase();
  const disposition = stockDisposition?.trim().toUpperCase();
  if (disposition === "TRANSIT") {
    return { label: "Goods in transit", reason: `${name} only holds goods on the road. They leave it when the receiving store confirms them.`, fix: "Open the store", href };
  }
  if (use === "QUARANTINE") {
    return { label: "Quality hold", reason: `${name} holds stock waiting for quality checks. It moves out when QC releases it.`, fix: "Open the store", href };
  }
  if (use !== "STORAGE" && use !== "RECEIVING" && use !== "DISPATCH" && use !== "TRANSIT") {
    return {
      label: "Purpose not set",
      reason: `${name} has no purpose set, so the ERP cannot tell if its stock may be sent out.`,
      fix: "Set its purpose, for example Transit for a route store",
      href,
    };
  }
  const pending = dispositionPending?.trim().toUpperCase();
  const holdPending = pending === "QUARANTINE" || pending === "DAMAGED" || pending === "EXPIRED" || pending === "TRANSIT";
  if ((disposition && disposition !== "USABLE") || holdPending) {
    const why = (holdPending ? pending : disposition)!.toLowerCase();
    return { label: "Stock on hold", reason: `Stock in ${name} is marked ${why}, so it cannot be sent out.`, fix: "Release it as usable", href };
  }
}

function transferTargetIssue(warehouse: { id: string; name: string; status?: string; purpose?: string; stockDisposition?: string }): TransferSourceIssue | undefined {
  const href = `/master/warehouses?edit=${encodeURIComponent(warehouse.id)}`;
  if (warehouse.status?.trim().toUpperCase() === "INACTIVE") {
    return { label: "Switched off", reason: `${warehouse.name} is switched off, so it cannot receive stock.`, fix: "Switch the store back on", href };
  }
  const use = warehouse.purpose?.trim().toUpperCase();
  if (!use) {
    return {
      label: "Purpose not set",
      reason: `${warehouse.name} has no purpose set, so the ERP will not put stock into it.`,
      fix: "Set its purpose, for example Transit for a route store",
      href,
    };
  }
  if (warehouse.stockDisposition?.trim().toUpperCase() === "TRANSIT") {
    return { label: "Goods in transit", reason: `${warehouse.name} is a transit store. Transfers go to the real receiving store instead.`, fix: "Change its purpose", href };
  }
}

export async function fetchWarehouseOptions({
  includeTransferEligibility = false,
  includeDisposition = false,
}: {
  includeTransferEligibility?: boolean;
  includeDisposition?: boolean;
} = {}): Promise<LookupOption[]> {
  requireLiveApi("Warehouse options");
  const rows = await warehouseRows();
  return rows.map((item) => ({
    id: item.id,
    label: item.code ? `${item.code} - ${item.name}` : item.name,
    branchId: item.branchId,
    ...(includeDisposition ? {
      ...(item.purpose ? { purpose: item.purpose } : {}),
      ...(item.stockDisposition ? { stockDisposition: item.stockDisposition } : {}),
    } : {}),
    ...(includeTransferEligibility ? (() => {
      const named = { ...item, name: item.code ? `${item.code} - ${item.name}` : item.name };
      const issue = transferSourceIssue(named);
      const target = transferTargetIssue(named);
      return {
        ...(issue ? { transferSourceBlock: issue.label, transferSourceIssue: issue } : {}),
        ...(target ? { transferTargetIssue: target } : {}),
      };
    })() : {}),
  }));
}

/** Delivery routes are kept as warehouses, mostly Transit or Receiving. Those come first; other stores stay findable. */
export async function fetchRouteOptions(): Promise<Array<{ id: string; label: string; code: string }>> {
  requireLiveApi("Route options");
  const rank = (row: WarehouseRow) => (/^(TRANSIT|RECEIVING)$/i.test(row.purpose?.trim() ?? "") ? 0 : 1);
  return (await warehouseRows())
    .filter((row) => row.status?.trim().toUpperCase() !== "INACTIVE")
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((row) => ({ id: row.id, label: row.name, code: row.code ?? "" }));
}

type WarehouseRow = { id: string; name: string; code?: string; branchId?: string; status?: string; purpose?: string; stockDisposition?: string; dispositionPending?: string };

/**
 * Store pickers on most pages each loaded the whole warehouse list: 21k calls on 11 Dec 2026.
 * Share one load per org and branch for a minute; saving a warehouse clears it.
 */
const WAREHOUSE_ROWS_TTL_MS = 60_000;
let warehouseRowsCache: { key: string; at: number; value: Promise<WarehouseRow[]> } | null = null;

export function clearWarehouseOptionsCache(): void {
  warehouseRowsCache = null;
}

function warehouseRows(): Promise<WarehouseRow[]> {
  const { org, currentBranch } = useAuthStore.getState();
  const key = `${org?.orgId ?? ""}|${currentBranch?.branchId ?? ""}`;
  const hit = warehouseRowsCache;
  if (hit && hit.key === key && Date.now() - hit.at < WAREHOUSE_ROWS_TTL_MS) return hit.value;
  const value = loadWarehouseRows();
  const entry = { key, at: Date.now(), value };
  warehouseRowsCache = entry;
  value.catch(() => {
    if (warehouseRowsCache === entry) warehouseRowsCache = null;
  });
  return value;
}

async function loadWarehouseRows(): Promise<WarehouseRow[]> {
  const result: WarehouseRow[] = [], seen = new Set<string>();
  for (let offset = 0; offset < 5000; offset += 50) {
    const payload = await apiRequest<{ items: WarehouseRow[] }>("/api/master/warehouses", { params: { limit: "50", offset: String(offset) } });
    if (!Array.isArray(payload.items)) throw new Error("Warehouse options could not be loaded completely. Refresh before selecting a store.");
    for (const item of payload.items) {
      if (!item.id || seen.has(item.id)) throw new Error("Warehouse pagination is incomplete. Refresh or contact your administrator.");
      seen.add(item.id);
      result.push(item);
    }
    if (payload.items.length < 50) return result;
  }
  throw new Error("Narrow the warehouse catalogue before loading more than 5,000 stores.");
}
