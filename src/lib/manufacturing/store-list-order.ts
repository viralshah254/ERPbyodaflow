const SHELF_PURPOSES = new Set(["STORAGE", "RECEIVING", "DISPATCH"]);

/** Joy bakery finished goods that receive into DISPATCH after baking (item codes). */
const JOY_BAKERY_DISPATCH_OUTPUT_CODES = (() => {
  const codes = new Set<string>();
  for (let n = 1; n <= 31; n += 1) codes.add(String(n));
  for (let n = 48; n <= 53; n += 1) codes.add(String(n));
  for (let n = 60; n <= 62; n += 1) codes.add(String(n));
  return codes;
})();

type StoreRow = {
  id: string;
  code?: string | null;
  name?: string | null;
  purpose?: string | null;
};

function purposeOf(store: StoreRow): string {
  return store.purpose?.trim().toUpperCase() ?? "";
}

/** Leading item code from a SKU or label like `4` or `4 — JOY QUEEN CAKES`. */
export function productItemCode(skuOrLabel?: string | null): string {
  const raw = (skuOrLabel ?? "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d+)\b/);
  return match ? match[1] : raw;
}

/** Joy bakery: these finished goods should recommend DISPATCH as the output store. */
export function bakeryReceivesIntoDispatch(skuOrLabel?: string | null): boolean {
  return JOY_BAKERY_DISPATCH_OUTPUT_CODES.has(productItemCode(skuOrLabel));
}

/** Storage, Receiving, and Dispatch hold stock that can show on the shelf. A route store has no purpose. */
export function isShelfStore(store: StoreRow): boolean {
  return SHELF_PURPOSES.has(purposeOf(store));
}

export function looksLikeProductionStore(store: StoreRow): boolean {
  const code = store.code?.trim().toLowerCase() ?? "";
  const name = store.name?.trim().toLowerCase() ?? "";
  return code === "prd" || name.includes("production");
}

/** Exact DISPATCH only — do not match DMG / damaged dispatch. */
export function looksLikeDispatchStore(store: StoreRow): boolean {
  const code = store.code?.trim().toLowerCase() ?? "";
  const name = store.name?.trim().toLowerCase() ?? "";
  if (code === "dmg" || name.includes("damage")) return false;
  if (code === "dispatch") return true;
  if (purposeOf(store) === "DISPATCH") return true;
  return name === "dispatch warehouse" || /^dispatch\b/.test(name);
}

/** Joy bakery (and similar) keep ingredients and finished stock in the production warehouse. */
export function findProductionStore<T extends StoreRow>(stores: T[]): T | undefined {
  return stores.find(looksLikeProductionStore);
}

export function findDispatchStore<T extends StoreRow>(stores: T[]): T | undefined {
  const matches = stores.filter(looksLikeDispatchStore);
  return (
    matches.find((store) => store.code?.trim().toLowerCase() === "dispatch")
    ?? matches.find((store) => purposeOf(store) === "DISPATCH")
    ?? matches[0]
  );
}

/**
 * Recommended store, then other shelf stores, then route stores.
 * A route can still be the recommended input when the ingredients are there.
 */
export function compareStoresForBatch<T extends StoreRow>(
  a: T,
  b: T,
  recommendedId?: string,
  label: (store: T) => string = (store) => [store.code, store.name].filter(Boolean).join(" "),
): number {
  const rank = (store: T) => {
    if (recommendedId && store.id === recommendedId) return 0;
    if (isShelfStore(store)) return 1;
    return 2;
  };
  const delta = rank(a) - rank(b);
  if (delta) return delta;
  return label(a).localeCompare(label(b), undefined, { sensitivity: "base" });
}

/** Output recommendation is a shelf store. A formula shelf store wins. Otherwise the production store. */
export function recommendOutputStore<T extends StoreRow>(stores: T[], preferredId?: string): T | undefined {
  const shelf = stores.filter(isShelfStore);
  if (preferredId) {
    const chosen = shelf.find((store) => store.id === preferredId);
    if (chosen) return chosen;
  }
  const ranked = [...shelf].sort((a, b) => compareStoresForBatch(a, b));
  return ranked.find(looksLikeProductionStore) ?? ranked[0];
}
