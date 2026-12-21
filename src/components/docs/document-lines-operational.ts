import type { DocumentLine } from "./DocumentLineEditor";

export type DocumentLinesOperationalOptions = {
  /**
   * Expense (ledger account) lines may have a price of 0. Purchase orders use this: the cost
   * of a repair or service is often unknown until the PO is edited and converted to a bill.
   */
  allowZeroPriceExpenseLines?: boolean;
};

function priceMissing(line: DocumentLine, options?: DocumentLinesOperationalOptions): boolean {
  if (!Number.isFinite(line.price)) return true;
  if (line.isGl && options?.allowZeroPriceExpenseLines) return line.price < 0;
  return line.price <= 0;
}

/** True when every line has a product and positive qty and unit price. */
export function documentLinesOperational(lines: DocumentLine[], options?: DocumentLinesOperationalOptions): boolean {
  if (lines.length === 0) return false;
  for (const line of lines) {
    if (line.isGl ? !line.accountId?.trim() : !line.productId?.trim()) return false;
    if (!Number.isFinite(line.qty) || line.qty <= 0) return false;
    if (priceMissing(line, options)) return false;
  }
  return true;
}

function lineLabel(line: DocumentLine): string {
  return line.name?.trim() || line.sku?.trim() || "A line";
}

function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** User-facing copy when `documentLinesOperational` is false. */
export function documentLinesOperationalErrorMessage(
  lines: DocumentLine[],
  context: "continue" | "review" | "submit",
  options?: DocumentLinesOperationalOptions
): string {
  if (lines.length === 0) {
    if (context === "review") return "Add at least one line item before reviewing.";
    if (context === "submit") return "Add at least one line item before submitting.";
    return "Add at least one line item before continuing.";
  }
  const ready = (line: DocumentLine) => Boolean(line.isGl ? line.accountId?.trim() : line.productId?.trim());
  const missingProduct = lines.filter((line) => !line.isGl && !line.productId?.trim()).map(lineLabel);
  const missingAccount = lines.filter((line) => line.isGl && !line.accountId?.trim()).map((line) => line.name?.trim() || "An expense line");
  const missingQty = lines
    .filter((line) => ready(line) && (!Number.isFinite(line.qty) || line.qty <= 0))
    .map(lineLabel);
  const missingPrice = lines
    .filter(
      (line) =>
        ready(line) &&
        Number.isFinite(line.qty) &&
        line.qty > 0 &&
        priceMissing(line, options)
    )
    .map(lineLabel);
  const parts: string[] = [];
  if (missingProduct.length) parts.push(`${joinNames(missingProduct)} needs a product.`);
  if (missingAccount.length) parts.push(`${joinNames(missingAccount)} needs a ledger account.`);
  if (missingQty.length) parts.push(`${joinNames(missingQty)} needs a quantity above 0.`);
  if (missingPrice.length) {
    parts.push(
      `${joinNames(missingPrice)} ${missingPrice.length === 1 ? "has" : "have"} no unit price. Set a price above 0, or pick a price tag that prices ${missingPrice.length === 1 ? "it" : "them"}.`
    );
  }
  return parts.join(" ") || "Each line needs a product, a quantity above 0, and a unit price above 0.";
}
