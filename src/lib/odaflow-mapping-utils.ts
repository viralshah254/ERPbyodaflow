import { normalizeFmcgSize } from "@/lib/products/fmcg-size";

export type SfaProductKind = "modern_trade" | "general_trade";

export function sfaProductKindFromOrderChannel(channel?: string): SfaProductKind | undefined {
  if (channel === "modern_trade") return "modern_trade";
  if (channel === "direct" || channel === "distributor" || channel === "van_sales") {
    return "general_trade";
  }
  return undefined;
}

export function sfaProductKindLabel(kind?: SfaProductKind): string | undefined {
  if (kind === "modern_trade") return "Modern Trade";
  if (kind === "general_trade") return "General Trade";
  return undefined;
}

export type ExistingProductMapping = {
  externalId: string;
  odaflowPackSize?: string;
  odaflowName?: string;
  odaflowBarcode?: string;
  sfaProductKind?: SfaProductKind;
};

const CANONICAL_SIZE_RE = /^\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?(?:g|kg|ml|l|cl|pcs)$/i;

/** An SFA product id. Email LPO lines carry "unmatched-line:N" or the supermarket's own item code instead. */
export function isSfaProductId(value?: string): boolean {
  return /^[0-9a-f]{24}$/i.test(value?.trim() ?? "");
}

/**
 * "60G", "60 GM", and "60GM" all become "60g". A label with no weight or volume in it
 * ("BALE", "CARTON", "JAR") is a packing word, not a size, so it counts as unknown.
 */
function normalizePackSizeLabel(value?: string): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  // A supermarket item number in the size column (Shivling "672905") is not a size.
  if (/^\d{5,9}$/.test(trimmed)) return "";
  const sized = normalizeFmcgSize(trimmed);
  if (sized && CANONICAL_SIZE_RE.test(sized)) return sized.toLowerCase();
  return "";
}

/** The size from the pack size column, else the size written in the name ("… 200GM (JAR)"). */
function effectivePackSize(packSize?: string, name?: string): string | undefined {
  if (normalizePackSizeLabel(packSize)) return packSize;
  if (normalizePackSizeLabel(name)) return name;
  return undefined;
}

function plainLabel(value?: string): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function plainBarcode(value?: string): string {
  return (value ?? "").replace(/\s+/g, "");
}

/**
 * The ERP product is already this SFA product: same id, same barcode, or the same name and size.
 * That pick is accepted. It is not an error.
 */
export function isSameLinkedSfaProduct(input: {
  currentExternalId?: string;
  currentName?: string;
  currentBarcode?: string;
  currentPackSize?: string;
  mapping: ExistingProductMapping;
}): boolean {
  const currentId = input.currentExternalId?.trim();
  if (currentId && input.mapping.externalId === currentId) return true;

  const currentBarcode = plainBarcode(input.currentBarcode);
  const mappedBarcode = plainBarcode(input.mapping.odaflowBarcode);
  if (currentBarcode && mappedBarcode && currentBarcode === mappedBarcode) return true;

  const currentName = plainLabel(input.currentName);
  const mappedName = plainLabel(input.mapping.odaflowName);
  if (
    currentName &&
    mappedName &&
    currentName === mappedName &&
    isSameOdaflowPackSize(input.currentPackSize, input.mapping.odaflowPackSize)
  ) {
    return true;
  }
  return false;
}

/** True when sizes match, or when either side is unknown. */
export function isSameOdaflowPackSize(a?: string, b?: string): boolean {
  const left = normalizePackSizeLabel(a);
  const right = normalizePackSizeLabel(b);
  if (!left || !right) return true;
  return left === right;
}

/**
 * A saved link conflicts only when this line is a different size.
 * The same size may already be linked in Modern Trade and General Trade,
 * or under another SFA id that spells the size differently.
 */
export function filterConflictingProductMappings(
  currentExternalId: string,
  currentPackSize: string | undefined,
  _currentKind: SfaProductKind | undefined,
  existing: ExistingProductMapping[],
  current?: { name?: string; barcode?: string }
): ExistingProductMapping[] {
  return existing.filter((mapping) => {
    if (
      isSameLinkedSfaProduct({
        currentExternalId,
        currentName: current?.name,
        currentBarcode: current?.barcode,
        currentPackSize,
        mapping,
      })
    ) {
      return false;
    }
    return !isSameOdaflowPackSize(
      effectivePackSize(currentPackSize, current?.name),
      effectivePackSize(mapping.odaflowPackSize, mapping.odaflowName)
    );
  });
}

export function hasSameCatalogConflict(
  currentKind: SfaProductKind | undefined,
  currentExternalId: string,
  mapping: ExistingProductMapping
): boolean {
  return (
    mapping.externalId !== currentExternalId &&
    Boolean(currentKind && mapping.sfaProductKind && currentKind === mapping.sfaProductKind)
  );
}
