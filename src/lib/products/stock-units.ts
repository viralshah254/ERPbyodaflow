/** Stock in each of a product's units: the base unit, and packs such as CTN or BALE. */
/** `reporting`: the pack marked "Reporting" in the product master's alternate units. */
export type StockUnit = { uom: string; unitsPer: number; reporting?: boolean };

const fmt = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 2 });

/** "58 PCS". */
export function baseStockLabel(qty: number | undefined, baseUom: string | undefined): string {
  if (qty == null) return "—";
  const uom = (baseUom || "").trim().toUpperCase();
  return uom ? `${fmt(qty)} ${uom}` : fmt(qty);
}

/**
 * Stock in one pack unit: "4 CTN 10 PCS" (whole packs and loose pieces), "4 CTN" when exact.
 * Negative stock is shown as a decimal. "—" when the product has no such unit.
 */
export function packStockLabel(
  qty: number | undefined,
  baseUom: string | undefined,
  units: StockUnit[] | undefined,
  uom: string,
): string {
  const unit = units?.find((u) => u.uom === uom);
  if (qty == null || !unit || !(unit.unitsPer > 1)) return "—";
  if (qty < 0) return `${fmt(qty / unit.unitsPer)} ${uom}`;
  const packs = Math.floor(qty / unit.unitsPer + 1e-9);
  const loose = Math.round((qty - packs * unit.unitsPer) * 100) / 100;
  const base = (baseUom || "PCS").trim().toUpperCase();
  return loose > 0 ? `${packs} ${uom} ${fmt(loose)} ${base}` : `${packs} ${uom}`;
}

/**
 * The product's alternate unit, as set in its product master: the pack marked "Reporting",
 * else its largest pack (the same unit the "Alt qty" print column uses). Undefined when it has no pack.
 */
export function alternateStockUnit(units: StockUnit[] | undefined): StockUnit | undefined {
  const packs = (units ?? []).filter((u) => u.unitsPer > 1);
  return packs.find((u) => u.reporting) ?? [...packs].sort((a, b) => b.unitsPer - a.unitsPer)[0];
}

/** Pack units found on the loaded products, most common first. */
export function packUomsOnPage(rows: Array<{ stockUnits?: StockUnit[] }>): string[] {
  const count = new Map<string, number>();
  for (const row of rows) for (const u of row.stockUnits ?? []) count.set(u.uom, (count.get(u.uom) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([uom]) => uom);
}
