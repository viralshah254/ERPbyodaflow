import { toast } from "sonner";

export type UnitConversionNotice = {
  message: string;
  description: string;
  href?: string;
};

type UnitGapDetails = {
  productId?: string;
  productName?: string;
  fromUom?: string;
  toUom?: string;
  kind?: string;
  reason?: string;
  href?: string;
  unitGap?: UnitGapDetails;
};

function asDetails(value: unknown): UnitGapDetails | undefined {
  return value && typeof value === "object" ? (value as UnitGapDetails) : undefined;
}

function productUnitsHref(productId: string): string {
  return `/master/products/${encodeURIComponent(productId)}?tab=packaging`;
}

function fixDescription(gap: UnitGapDetails, message: string): string {
  const stock = gap.toUom ? ` (${gap.toUom})` : "";
  const missing = gap.kind === "missing" || /stocked in|configure .+ to .+ conversion/i.test(message);
  if (missing && gap.fromUom && gap.toUom) {
    return `This product is stocked in ${gap.toUom}, and a recipe uses ${gap.fromUom}. On the product's units, add how many ${gap.toUom} make one ${gap.fromUom}, then try again.`;
  }
  const reason = gap.reason?.trim();
  const lead = reason ? `${reason}. ` : "";
  return `${lead}Open the product's units and correct the conversions so each one resolves to the stock unit${stock}. Then try again.`;
}

/** Unit-conversion failures include the product screen that fixes them. */
export function unitConversionNotice(error: unknown): UnitConversionNotice | null {
  const err = error as { message?: string; code?: string; body?: { error?: string; code?: string; details?: unknown } };
  const body = err.body;
  const code = err.code ?? body?.code;
  const message = (typeof body?.error === "string" && body.error) || err.message || "";
  const details = asDetails(body?.details);
  const nested = asDetails(details?.unitGap);
  const gap = { ...details, ...nested };
  const recognized = code === "UNIT_CONVERSION" || /invalid unit conversions|conversion for /i.test(message);
  if (!recognized) return null;
  const productId = typeof gap.productId === "string" ? gap.productId.trim() : "";
  const href = typeof details?.href === "string" && details.href.startsWith("/")
    ? details.href
    : typeof gap.href === "string" && gap.href.startsWith("/")
      ? gap.href
      : productId
        ? productUnitsHref(productId)
        : undefined;
  return {
    message: message || "Unit conversions need to be fixed before planning.",
    description: fixDescription(gap, message),
    href,
  };
}

/** Toast the error, and open the product units when this failure is one the ERP can fix. */
export function toastWithUnitFix(error: unknown, fallback: string): UnitConversionNotice | null {
  const notice = unitConversionNotice(error);
  if (!notice) {
    toast.error(error instanceof Error ? error.message : fallback);
    return null;
  }
  toast.error(notice.message, {
    id: notice.href ? `unit-conversion:${notice.href}` : "unit-conversion",
    description: notice.description,
    ...(notice.href
      ? { action: { label: "Open product units", onClick: () => { window.location.href = notice.href!; } } }
      : {}),
    duration: 20000,
  });
  return notice;
}
