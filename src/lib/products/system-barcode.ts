/** Matches the backend: "SYS-…" codes stand in for a barcode when a product has none. */
export function isSystemBarcode(value: string | null | undefined): boolean {
  return String(value ?? "").trim().toUpperCase().startsWith("SYS-");
}
