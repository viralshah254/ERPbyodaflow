/** Joy pick-list crates. Numbers sort as numbers, so 2 comes before 10. Blank codes go last. */

export function compareJoySku(a?: string | null, b?: string | null): number {
  const left = (a ?? "").trim();
  const right = (b ?? "").trim();
  if (left === right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return left.localeCompare(right, "en", { numeric: true, sensitivity: "base" });
}

export function sortByJoySku<T extends { sku?: string | null; name?: string | null }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => compareJoySku(a.sku, b.sku) || (a.name ?? "").localeCompare(b.name ?? ""),
  );
}

export function crateSplit(
  pieces: number,
  piecesPerCrate: number | null | undefined,
): { crates: number; loose: number } | null {
  if (piecesPerCrate == null || !(piecesPerCrate > 1)) return null;
  const qty = Math.max(0, Math.round(Number(pieces) || 0));
  const crates = Math.floor(qty / piecesPerCrate);
  const loose = qty - crates * piecesPerCrate;
  return { crates, loose };
}

export function parseCrateDraft(raw: string): { ok: true; piecesPerCrate: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, piecesPerCrate: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false };
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 2 || n > 9999) return { ok: false };
  return { ok: true, piecesPerCrate: n };
}

export type CrateDraftRow = {
  productId: string;
  piecesPerCrate?: number | null;
  crateSkipped?: boolean;
  savedPiecesPerCrate?: number | null;
};

export function draftForCrate(row: CrateDraftRow): string {
  if (row.crateSkipped || row.piecesPerCrate == null) return "";
  return String(row.piecesPerCrate);
}

export function crateRowStamp(rows: CrateDraftRow[]): string {
  return rows
    .map((row) => `${row.productId}:${row.crateSkipped ? "s" : (row.piecesPerCrate ?? "")}:${row.savedPiecesPerCrate ?? ""}`)
    .join("|");
}

const CRATE_MESSAGE = "Pieces in a crate must be a whole number from 2 up, or leave the box empty.";

export function crateSizesFromDrafts(
  rows: Array<{ productId: string }>,
  drafts: Record<string, string>,
): { ok: true; items: Array<{ productId: string; piecesPerCrate: number | null }> } | { ok: false; message: string } {
  const items: Array<{ productId: string; piecesPerCrate: number | null }> = [];
  for (const row of rows) {
    const parsed = parseCrateDraft(drafts[row.productId] ?? "");
    if (!parsed.ok) return { ok: false, message: CRATE_MESSAGE };
    items.push({ productId: row.productId, piecesPerCrate: parsed.piecesPerCrate });
  }
  return { ok: true, items };
}

/** Filled counts that differ from the size already stored on the product. */
export function productCrateChanges(
  rows: Array<{ productId: string; savedPiecesPerCrate?: number | null }>,
  drafts: Record<string, string>,
): { ok: true; items: Array<{ productId: string; piecesPerCrate: number }> } | { ok: false; message: string } {
  const items: Array<{ productId: string; piecesPerCrate: number }> = [];
  for (const row of rows) {
    const parsed = parseCrateDraft(drafts[row.productId] ?? "");
    if (!parsed.ok) return { ok: false, message: CRATE_MESSAGE };
    if (parsed.piecesPerCrate != null && parsed.piecesPerCrate !== (row.savedPiecesPerCrate ?? null)) {
      items.push({ productId: row.productId, piecesPerCrate: parsed.piecesPerCrate });
    }
  }
  return { ok: true, items };
}

export function crateSheetDirty(
  rows: CrateDraftRow[],
  drafts: Record<string, string>,
): { ok: true; items: Array<{ productId: string; piecesPerCrate: number | null }>; dirty: boolean } | { ok: false; message: string } {
  const parsed = crateSizesFromDrafts(rows, drafts);
  if (!parsed.ok) return parsed;
  const dirty = parsed.items.some((item) => {
    const row = rows.find((candidate) => candidate.productId === item.productId);
    const current = row?.crateSkipped || row?.piecesPerCrate == null ? null : row.piecesPerCrate;
    return item.piecesPerCrate !== current;
  });
  return { ok: true, items: parsed.items, dirty };
}
