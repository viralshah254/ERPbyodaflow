import type { ProductPackaging } from "@/lib/products/pricing-types";
import { activeDocumentAlternates, documentLineBaseUom } from "@/lib/docs/default-line-uom";
import { displayItemCode } from "@/lib/products/item-code";
import { productTypeLabel } from "@/lib/products/product-type";
import type { ProductRow } from "@/lib/types/masters";

/**
 * For companies that identify products by barcode (Top Food). Their product code is either the
 * barcode again or the barcode with a digit added, so only the barcode is shown; an item without
 * one (raw materials, packaging) shows its SKU.
 */
export function barcodeItemId(product: Pick<ProductRow, "barcode" | "sku" | "code">): string {
  return product.barcode?.trim() || product.sku?.trim() || displayItemCode(product);
}

/** Unit and packs in one label, e.g. "PCS · CARTON = 24 PCS · OUTER = 6 PCS". */
export function uomSummary(product: Pick<ProductRow, "unit" | "baseUom">, packaging?: ProductPackaging[]): string {
  const base = documentLineBaseUom(product, true);
  const packs = activeDocumentAlternates(packaging)
    .filter((row) => row.uom.trim().toUpperCase() !== base)
    .map((row) => `${row.uom.trim().toUpperCase()} = ${row.unitsPer.toLocaleString("en-KE", { maximumFractionDigits: 3 })} ${base}`);
  return [base, ...packs].join(" · ");
}

/** Size only when it is a real size ("100g") that the name does not already carry ("100GM", "100 GMS"). */
function sizeNotInName(product: Pick<ProductRow, "name" | "size">): string | undefined {
  const size = product.size?.trim();
  const amount = size?.match(/^(\d+(?:\.\d+)?)\s*[a-z]{1,6}$/i)?.[1];
  if (!size || !amount) return undefined;
  const inName = new RegExp(`(^|[^0-9.])${amount.replace(".", "\\.")}([^0-9.]|$)`).test(product.name);
  return inName ? undefined : size;
}

/** Everything under the product name, with nothing said twice: size, unit and packs, category, type. */
export function barcodeProductDetails(product: ProductRow, packaging?: ProductPackaging[]): string {
  return [
    uomSummary(product, packaging),
    sizeNotInName(product),
    product.categoryName?.trim(),
    productTypeLabel(product.productType),
  ].filter(Boolean).join(" · ");
}
