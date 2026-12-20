/**
 * Pieces expressed in the SKU's own packs, biggest first, remainder into the next pack,
 * then loose pieces: 80 with CARTON=72 and OUTER=6 → "1 CARTON + 1 OUTER + 2 PCS".
 * Null when the SKU has no pack bigger than a piece. Mirrors the backend packBreakdown.
 */
export function packBreakdown(
  pieces: number,
  rows: Array<{ uom: string; unitsPer: number }>,
  pieceUom = "PCS"
): string | null {
  const packs = [
    ...new Map(
      rows
        .filter((row) => Number.isFinite(row.unitsPer) && row.unitsPer > 1 && row.uom?.trim())
        .sort((a, b) => b.unitsPer - a.unitsPer)
        .map((row) => [row.unitsPer, row.uom.trim().toUpperCase()] as const)
    ).entries(),
  ];
  if (packs.length === 0) return null;
  let left = Number.isFinite(pieces) && pieces > 0 ? pieces : 0;
  const parts: string[] = [];
  for (const [unitsPer, uom] of packs) {
    const count = Math.floor(left / unitsPer + 1e-9);
    if (count > 0) {
      parts.push(`${count} ${uom}`);
      left = Math.round((left - count * unitsPer) * 1000) / 1000;
    }
  }
  if (left > 0 || parts.length === 0) parts.push(`${left} ${pieceUom}`);
  return parts.join(" + ");
}

/** "1 CARTON = 72 PCS · 1 OUTER = 6 PCS", biggest first. */
export function packDefinitions(rows: Array<{ uom: string; unitsPer: number }>, pieceUom = "PCS"): string {
  return rows
    .filter((row) => Number.isFinite(row.unitsPer) && row.unitsPer > 1 && row.uom?.trim())
    .sort((a, b) => b.unitsPer - a.unitsPer)
    .map((row) => `1 ${row.uom.trim().toUpperCase()} = ${row.unitsPer} ${pieceUom}`)
    .join(" · ");
}

/** "TOP FOOD PILAU WHOLE POUCH" + "50GM" → "TOP FOOD PILAU WHOLE POUCH 50GM", unless the name already says it. */
export function nameWithSize(name: string | undefined, size: string | undefined): string {
  const base = (name ?? "").trim();
  const s = (size ?? "").trim();
  if (!s) return base;
  const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  return squash(base).includes(squash(s)) ? base : `${base} ${s}`.trim();
}
