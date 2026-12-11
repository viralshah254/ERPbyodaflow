/**
 * Persist the active list filters so refresh / navigation keeps the same selection.
 * Key: erp.list-filters.${scope}
 */

export type PersistedListFilters = Record<string, string>;

const PREFIX = "erp.list-filters.";

function isPlainStringRecord(value: unknown): value is PersistedListFilters {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((entry) => typeof entry === "string");
}

export function readListFilters(scope: string): PersistedListFilters {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PREFIX + scope);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return isPlainStringRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writeListFilters(scope: string, filters: PersistedListFilters): void {
  if (typeof window === "undefined") return;
  const cleaned: PersistedListFilters = {};
  for (const [key, value] of Object.entries(filters)) {
    const trimmed = value.trim();
    if (trimmed) cleaned[key] = trimmed;
  }
  try {
    if (Object.keys(cleaned).length === 0) {
      window.localStorage.removeItem(PREFIX + scope);
    } else {
      window.localStorage.setItem(PREFIX + scope, JSON.stringify(cleaned));
    }
  } catch {
    /* private mode / quota */
  }
}

export function clearListFilters(scope: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PREFIX + scope);
  } catch {
    /* ignore */
  }
}
