/**
 * Whether a document's prices include VAT, for the header line "Prices exclusive of VAT".
 * Same rule as the printed PDF: the stored flag, else a document whose total equals its
 * subtotal while carrying VAT has its VAT inside the prices.
 */
export type VatBasis = "inclusive" | "exclusive";

const NO_PRICES = new Set(["journal", "purchase-request"]);

export function documentVatBasis(
  typeKey: string,
  doc: { linesAreTaxInclusive?: boolean; subtotal?: number; tax?: number; total?: number },
): VatBasis | null {
  if (NO_PRICES.has(typeKey)) return null;
  if (doc.linesAreTaxInclusive === true) return "inclusive";
  if (doc.linesAreTaxInclusive === false) return "exclusive";
  const tax = doc.tax ?? 0;
  if (tax > 0 && Math.abs((doc.subtotal ?? 0) - (doc.total ?? 0)) <= 0.05) return "inclusive";
  return "exclusive";
}

export function vatBasisLabel(basis: VatBasis): string {
  return basis === "inclusive" ? "Prices inclusive of VAT" : "Prices exclusive of VAT";
}
