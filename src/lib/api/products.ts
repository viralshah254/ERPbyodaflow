import type { ProductRow } from "@/lib/types/masters";
import { apiRequest, requireLiveApi } from "./client";
import { encodePathId } from "./path-id";

type BackendProduct = {
  id: string;
  sku?: string;
  code?: string;
  legacySku?: string;
  name: string;
  barcode?: string | null;
  size?: string | null;
  productFamily?: string | null;
  category?: string;
  categoryName?: string;
  unit?: string;
  baseUom?: string;
  unitPrice?: number | null;
  productType?: "RAW" | "FINISHED" | "BOTH";
  itemRole?: "FINISHED" | "RAW" | "PACKAGING" | "SEMI";
  defaultTaxCodeId?: string;
  grossWeightKg?: number | null;
  grossVolumeM3?: number | null;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  description?: string;
  currentStock?: number;
  availableQuantity?: number;
  /** Pack units (CTN, BALE…) and pieces per pack, returned with stock. */
  stockUnits?: Array<{ uom: string; unitsPer: number; reporting?: boolean }>;
};

export type ProductPayload = {
  sku?: string;
  code?: string;
  name: string;
  barcode?: string;
  size?: string;
  productFamily?: string;
  category?: string;
  unit?: string;
  baseUom?: string;
  productType?: "RAW" | "FINISHED" | "BOTH";
  itemRole?: "FINISHED" | "RAW" | "PACKAGING" | "SEMI";
  defaultTaxCodeId?: string;
  grossWeightKg?: number | null;
  grossVolumeM3?: number | null;
  status?: "ACTIVE" | "INACTIVE";
  description?: string;
};

function mapProduct(item: BackendProduct & { categoryId?: string; categoryName?: string; uom?: string; updatedAt?: string }): ProductRow {
  const category = item.category ?? item.categoryId;
  const uom = item.unit ?? item.baseUom ?? item.uom;
  return {
    id: item.id,
    sku: item.sku ?? item.id,
    code: item.code,
    legacySku: item.legacySku || undefined,
    name: item.name,
    barcode: item.barcode ?? undefined,
    size: item.size ?? undefined,
    productFamily: item.productFamily ?? undefined,
    category,
    categoryName: item.categoryName ?? undefined,
    unit: uom,
    baseUom: uom,
    unitPrice: typeof item.unitPrice === "number" && Number.isFinite(item.unitPrice) ? item.unitPrice : undefined,
    productType: item.productType,
    itemRole: item.itemRole,
    defaultTaxCodeId: item.defaultTaxCodeId,
    grossWeightKg: typeof item.grossWeightKg === "number" ? item.grossWeightKg : undefined,
    grossVolumeM3: typeof item.grossVolumeM3 === "number" ? item.grossVolumeM3 : undefined,
    status: item.status ?? "ACTIVE",
    description: item.description,
    currentStock: typeof item.currentStock === "number" ? item.currentStock : undefined,
    availableQuantity:
      typeof item.availableQuantity === "number" ? item.availableQuantity : undefined,
    stockUnits: Array.isArray((item as { stockUnits?: unknown }).stockUnits)
      ? (item as { stockUnits: Array<{ uom: string; unitsPer: number; reporting?: boolean }> }).stockUnits
      : undefined,
    updatedAt: item.updatedAt,
  };
}

export type FetchProductsOptions = {
  search?: string;
  status?: string;
  purchasable?: boolean;
  sellable?: boolean;
  /** With sellable: also list active raw SKUs that have a barcode and are not labels. */
  includeBarcodedRaw?: boolean;
  productType?: "RAW" | "FINISHED" | "BOTH";
  itemRole?: "FINISHED" | "RAW" | "PACKAGING" | "SEMI";
  /** Any of these roles, e.g. raw materials and packaging for a goods receipt. */
  itemRoles?: Array<"FINISHED" | "RAW" | "PACKAGING" | "SEMI">;
  /** Ask the server for `total`, the number of rows matching the filters. */
  includeTotal?: boolean;
  categoryId?: string;
  departmentId?: string;
  productFamily?: string;
  stockBand?: "low" | "out" | "in_stock";
  /** Server caps at 100; use for document line pickers. */
  limit?: number;
  /** Pagination offset (server skip). Omit for first page. */
  cursor?: string;
  /** Restrict to these product ids (max 100 on the server). */
  ids?: string[];
  /** Whether to include on-hand stock totals in each row. */
  includeStock?: boolean;
  /** Restrict stock aggregation to this fulfilment warehouse (with includeStock). */
  warehouseId?: string;
  /** `itemCode`: whole-number item codes ascending, then name. */
  sortBy?: "name" | "sku" | "barcode" | "size" | "itemCode";
  sortDir?: "asc" | "desc";
  size?: string;
  pricedOnPriceListId?: string;
  pricedStatus?: "priced" | "unpriced";
  /** Active finished goods whose item code is a whole number. */
  numericItemCode?: boolean;
};

export type FetchProductsPageResult = {
  items: ProductRow[];
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
  /** Present when `includeTotal` was requested. */
  total?: number;
};

export async function fetchProductsPageApi(opts: FetchProductsOptions = {}): Promise<FetchProductsPageResult> {
  requireLiveApi("Products");
  const params = new URLSearchParams();
  if (opts.search?.trim()) params.set("search", opts.search.trim());
  if (opts.status) params.set("status", opts.status);
  if (opts.purchasable) params.set("purchasable", "true");
  if (opts.sellable) params.set("sellable", "true");
  if (opts.includeBarcodedRaw) params.set("includeBarcodedRaw", "true");
  if (opts.productType) params.set("productType", opts.productType);
  if (opts.itemRole) params.set("itemRole", opts.itemRole);
  if (opts.itemRoles?.length) params.set("itemRoles", opts.itemRoles.join(","));
  if (opts.includeTotal) params.set("includeTotal", "true");
  if (opts.categoryId?.trim()) params.set("categoryId", opts.categoryId.trim());
  if (opts.departmentId?.trim()) params.set("departmentId", opts.departmentId.trim());
  if (opts.productFamily?.trim()) params.set("productFamily", opts.productFamily.trim());
  if (opts.stockBand) params.set("stockBand", opts.stockBand);
  if (opts.includeStock !== undefined) params.set("includeStock", opts.includeStock ? "true" : "false");
  if (opts.warehouseId?.trim()) params.set("warehouseId", opts.warehouseId.trim());
  if (opts.sortBy) params.set("sortBy", opts.sortBy);
  if (opts.sortDir) params.set("sortDir", opts.sortDir);
  if (opts.size?.trim()) params.set("size", opts.size.trim());
  if (opts.pricedOnPriceListId?.trim()) params.set("pricedOnPriceListId", opts.pricedOnPriceListId.trim());
  if (opts.pricedStatus) params.set("pricedStatus", opts.pricedStatus);
  if (opts.numericItemCode) params.set("numericItemCode", "true");
  const lim = opts.limit != null && opts.limit > 0 ? Math.min(opts.limit, 100) : 25;
  params.set("limit", String(lim));
  if (opts.cursor != null && opts.cursor !== "") params.set("cursor", opts.cursor);
  if (opts.ids?.length) params.set("ids", opts.ids.slice(0, 100).join(","));
  const data = await apiRequest<{
    items: BackendProduct[];
    limit?: number;
    offset?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
    total?: number;
  }>("/api/products", { params });
  const limit = typeof data.limit === "number" ? data.limit : lim;
  const parsedOffset =
    typeof data.offset === "number"
      ? data.offset
      : opts.cursor != null && opts.cursor !== ""
        ? Number(opts.cursor) || 0
        : 0;
  const items = data.items.map(mapProduct);
  const hasMore =
    typeof data.hasMore === "boolean"
      ? data.hasMore
      : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (
    data.nextCursor !== undefined &&
    data.nextCursor !== null &&
    String(data.nextCursor) !== ""
  ) {
    nextCursor = String(data.nextCursor);
  } else if (hasMore) {
    nextCursor = String(parsedOffset + items.length);
  } else {
    nextCursor = null;
  }
  return {
    items,
    limit,
    offset: parsedOffset,
    hasMore,
    nextCursor,
    ...(typeof data.total === "number" ? { total: data.total } : {}),
  };
}

export async function fetchProductsApi(
  searchOrOptions?: string | FetchProductsOptions,
  status?: string
): Promise<ProductRow[]> {
  if (typeof searchOrOptions === "object" && searchOrOptions != null) {
    const page = await fetchProductsPageApi(searchOrOptions);
    return page.items;
  }
  const page = await fetchProductsPageApi({
    search: searchOrOptions,
    status,
  } as FetchProductsOptions);
  return page.items;
}

/** Fetch all SKUs in the org (no pagination). Use for Existing SKUs list when creating products. */
export async function fetchProductSkusApi(): Promise<string[]> {
  requireLiveApi("Product SKUs");
  const data = await apiRequest<{ skus: string[] }>("/api/products/skus");
  return data.skus ?? [];
}

/** Fetch all product codes in the org. Used by New Product form to suggest the next sequential code. */
export async function fetchProductCodesApi(): Promise<string[]> {
  requireLiveApi("Product codes");
  const data = await apiRequest<{ codes: string[] }>("/api/products/codes");
  return data.codes ?? [];
}

/** Fetch the distinct product families in the org. Used to populate the list filter. */
export async function fetchProductFamiliesApi(): Promise<string[]> {
  requireLiveApi("Product families");
  const data = await apiRequest<{ families: string[] }>("/api/products/families");
  return data.families ?? [];
}

export async function fetchProductApi(id: string): Promise<ProductRow | null> {
  requireLiveApi("Product detail");
  const data = await apiRequest<BackendProduct>(`/api/products/${encodePathId(id)}`);
  return mapProduct(data);
}

export async function createProductApi(payload: ProductPayload): Promise<{ id: string }> {
  requireLiveApi("Product creation");
  return apiRequest<{ id: string }>("/api/products", {
    method: "POST",
    body: {
      sku: payload.sku,
      code: payload.code,
      name: payload.name,
      barcode: payload.barcode,
      size: payload.size,
      productFamily: payload.productFamily,
      category: payload.category,
      unit: payload.unit,
      baseUom: payload.baseUom,
      productType: payload.productType,
      itemRole: payload.itemRole,
      defaultTaxCodeId: payload.defaultTaxCodeId,
      status: payload.status,
      description: payload.description,
    },
  });
}

export type ProductPatchPayload = Partial<
  Pick<
    ProductPayload,
    | "sku"
    | "code"
    | "name"
    | "barcode"
    | "size"
    | "productFamily"
    | "category"
    | "unit"
    | "baseUom"
    | "productType"
    | "itemRole"
    | "defaultTaxCodeId"
    | "grossWeightKg"
    | "grossVolumeM3"
    | "status"
    | "description"
  >
> & {
  /** Required with Base UOM change when stock/transactions exist (admin). */
  confirmBaseUomChange?: boolean;
};

export async function patchProductApi(id: string, payload: ProductPatchPayload): Promise<void> {
  requireLiveApi("Product patch");
  await apiRequest(`/api/products/${encodePathId(id)}`, {
    method: "PATCH",
    body: {
      sku: payload.sku,
      code: payload.code,
      name: payload.name,
      barcode: payload.barcode,
      size: payload.size,
      productFamily: payload.productFamily,
      confirmBaseUomChange: payload.confirmBaseUomChange,
      category: payload.category,
      unit: payload.unit,
      baseUom: payload.baseUom,
      productType: payload.productType,
      itemRole: payload.itemRole,
      defaultTaxCodeId: payload.defaultTaxCodeId,
      ...(payload.grossWeightKg !== undefined ? { grossWeightKg: payload.grossWeightKg } : {}),
      ...(payload.grossVolumeM3 !== undefined ? { grossVolumeM3: payload.grossVolumeM3 } : {}),
      status: payload.status,
      description: payload.description,
    },
  });
}

export async function deleteProductApi(id: string): Promise<void> {
  requireLiveApi("Product delete");
  await apiRequest(`/api/products/${encodePathId(id)}`, {
    method: "DELETE",
  });
}

export async function applyProductPricingTemplateApi(productId: string, templateId: string): Promise<void> {
  requireLiveApi("Apply product pricing template");
  await apiRequest(`/api/products/${encodePathId(productId)}/pricing/apply-template`, {
    method: "POST",
    body: { templateId },
  });
}
