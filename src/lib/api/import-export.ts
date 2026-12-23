"use client";

import {
  apiRequest,
  downloadFile,
  fetchApiBinary,
  isApiConfigured,
  requireLiveApi,
  uploadFormData,
} from "./client";

/** Export products as CSV. */
export function exportProductsCsvApi(onError: (msg: string) => void): void {
  requireLiveApi("Products export");
  downloadFile("/api/import/products/export", `products-export-${new Date().toISOString().slice(0, 10)}.csv`, onError);
}

export type PartySheetExportFormat = "xlsx" | "csv";

/** Fetch a CSV API path and save as Excel or CSV. */
async function downloadCsvPathAsFormat(
  path: string,
  stem: string,
  format: PartySheetExportFormat,
  onError: (msg: string) => void
): Promise<boolean> {
  if (format === "csv") {
    return downloadFile(path, `${stem}.csv`, onError);
  }

  try {
    const blob = await fetchApiBinary(path);
    if (!blob) {
      onError("Could not download the file. Try again or use CSV.");
      return false;
    }
    const csvText = await blob.text();
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(csvText, { type: "string" });
    const out = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const xlsxBlob = new Blob([out], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(xlsxBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${stem}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch (e) {
    onError(e instanceof Error ? e.message : "Excel download failed.");
    return false;
  }
}

/** Optional customerKind filter for Credit & tax sheet download. */
export type PartySheetExportKind =
  | "all"
  | "modern-trade"
  | "modern-trade-hq"
  | "general-trade"
  | "distributor"
  | "van-sales"
  | "gt-all";

/**
 * Download customers/suppliers for Credit & tax editing.
 * Excel (xlsx) is the default-friendly option for Windows/Mac; CSV suits Google Sheets.
 * For customers, pass `kind` to download modern-trade only, GT-only, etc.
 */
export async function exportPartiesSheetApi(
  type: "customer" | "supplier",
  format: PartySheetExportFormat,
  onError: (msg: string) => void,
  options?: { kind?: PartySheetExportKind }
): Promise<boolean> {
  requireLiveApi("Parties export");
  const date = new Date().toISOString().slice(0, 10);
  const kind = type === "customer" ? options?.kind ?? "all" : "all";
  const kindSlug = kind !== "all" ? `-${kind}` : "";
  const stem =
    type === "customer" ? `customers-sheet${kindSlug}-${date}` : `suppliers-sheet-${date}`;
  const qs = new URLSearchParams({ type });
  if (type === "customer" && kind !== "all") qs.set("kind", kind);
  return downloadCsvPathAsFormat(`/api/import/parties/export?${qs.toString()}`, stem, format, onError);
}

/** Export all customers as CSV (open in Google Sheets to edit taxId / credit). */
export function exportCustomersCsvApi(onError: (msg: string) => void): void {
  void exportPartiesSheetApi("customer", "csv", onError);
}

/** Export suppliers as CSV. */
export function exportSuppliersCsvApi(onError: (msg: string) => void): void {
  void exportPartiesSheetApi("supplier", "csv", onError);
}

/** Export product packaging as CSV. */
export function exportProductPackagingCsvApi(onError: (msg: string) => void): void {
  requireLiveApi("Product packaging export");
  downloadFile("/api/import/product-packaging/export", `product-packaging-export-${new Date().toISOString().slice(0, 10)}.csv`, onError);
}

/** Export product variants as CSV. */
export function exportProductVariantsCsvApi(onError: (msg: string) => void): void {
  requireLiveApi("Product variants export");
  downloadFile("/api/import/product-variants/export", `product-variants-export-${new Date().toISOString().slice(0, 10)}.csv`, onError);
}

export type ImportTemplateEntity =
  | "customers"
  | "suppliers"
  | "products"
  | "product-packaging"
  | "product-variants"
  | "price-lists"
  | "opening-stock"
  | "ar-opening-balances"
  | "ap-opening-balances";

/** Download CSV template for import. */
export function downloadImportTemplateApi(
  entityType: ImportTemplateEntity,
  onError: (msg: string) => void
): void {
  void downloadImportTemplateAsFormatApi(entityType, "csv", onError);
}

/** Download import template as Excel or CSV. */
export async function downloadImportTemplateAsFormatApi(
  entityType: ImportTemplateEntity,
  format: PartySheetExportFormat,
  onError: (msg: string) => void
): Promise<boolean> {
  requireLiveApi("Import template");
  return downloadCsvPathAsFormat(
    `/api/import/templates/${entityType}`,
    `${entityType}-import-template`,
    format,
    onError
  );
}

function buildProductsTemplateCsv(opts?: { fmcg?: boolean }): string {
  return opts?.fmcg
    ? [
        "name,barcode,sku,size,category,vatCategory,grossWeightKg,grossVolumeM3,carton (optional),bale (optional),outer (optional)",
        "Classic Cola 500ml,6001234567890,COLA-500,500ml,Beverages,standard,0.55,0.0012,24,,",
        "Classic Cola 12x330ml,6001234567891,COLA-12X330,12x330ml,Beverages,standard,4.2,0.008,12,,",
        "Cooking Oil 2L,6009876543210,OIL-2L,2L,Edible Oils,zero,2.1,0.0025,,,",
      ].join("\n")
    : [
        "code,name,baseUom,productType,category,productFamily,vatCategory,grossWeightKg,grossVolumeM3",
        "00001,Tilapia Whole,KG,Finished product,Fish,Tilapia,standard,,",
        "00002,Ice 5kg Bag,EA,Purchased product,Packaging,,zero,,",
        "00003,Nile Perch Fillet,KG,Stock product,Fish,Nile Perch,export,,",
      ].join("\n");
}

/**
 * Generate and download a products import template client-side.
 * FMCG matches the New Finished SKU form (name, barcode, sku, size, category).
 * Type/base UOM are implied (FINISHED + PCS) and not collected in the file.
 * Seafood keeps CoolCatch samples with explicit type/UOM.
 */
export function downloadProductsTemplateCsv(opts?: { fmcg?: boolean }): void {
  void downloadProductsTemplateAsFormatApi("csv", opts);
}

/** Download products import template as Excel or CSV. */
export async function downloadProductsTemplateAsFormatApi(
  format: PartySheetExportFormat,
  opts?: { fmcg?: boolean }
): Promise<boolean> {
  const csv = buildProductsTemplateCsv(opts);
  const stem = "products-import-template";

  if (format === "csv") {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${stem}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  }

  try {
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(csv, { type: "string" });
    const out = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const xlsxBlob = new Blob([out], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(xlsxBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${stem}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

async function toCsvUploadFile(file: File): Promise<File> {
  if (!isExcelFile(file)) return file;
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) throw new Error("The Excel file has no sheets.");
  const csv = XLSX.utils.sheet_to_csv(wb.Sheets[firstSheetName]);
  return new File([csv], file.name.replace(/\.(xlsx|xls)$/i, ".csv"), { type: "text/csv" });
}

export interface ImportPartiesResult {
  imported: number;
  type: string;
  skipped?: Array<{ row: number; code?: string; reason: string }>;
  warnings?: Array<{ row: number; code?: string; reason: string }>;
}

export interface PatchPartiesResult {
  updated: number;
  unchanged: number;
  type: string;
  skipped?: Array<{ row: number; code?: string; reason: string }>;
}

/**
 * Apply Google Sheets / Excel edits to existing customers (by code).
 * Updates taxId, creditLimitAmount, and other present columns — never creates rows.
 */
export async function patchPartiesFromSheetApi(
  file: File,
  type: "customer" | "supplier"
): Promise<PatchPartiesResult> {
  requireLiveApi("Parties sheet update");
  const uploadFile = await toCsvUploadFile(file);
  const formData = new FormData();
  formData.append("file", uploadFile);
  formData.append("type", type);
  return uploadFormData<PatchPartiesResult>("/api/import/parties/patch", formData);
}

export interface ImportRowIssue {
  row: number;
  code: string;
  reason: string;
}

export interface TallyMissingBarcodeRow {
  row: number;
  name: string;
  category: string;
  subcategory?: string;
}

export interface ImportProductsResult {
  imported: number;
  created?: number;
  updated?: number;
  skipped?: ImportRowIssue[];
  warnings?: ImportRowIssue[];
  /** Names of categories auto-created from the file during import. */
  categoriesCreated?: string[];
  missingBarcode?: TallyMissingBarcodeRow[];
}

export type ImportProductsProgress = {
  phase: "preparing" | "importing" | "done";
  /** Rows processed so far (0…total). */
  done: number;
  /** Total data rows in the file. */
  total: number;
};

const PRODUCT_IMPORT_BATCH_SIZE = 25;

export interface ImportProductPackagingResult {
  imported: number;
}

export interface ImportProductVariantsResult {
  imported: number;
}

/** Import parties (customers or suppliers) from CSV / Excel file. */
export async function importPartiesApi(file: File, type: "customer" | "supplier"): Promise<ImportPartiesResult> {
  requireLiveApi("Parties import");
  const uploadFile = await toCsvUploadFile(file);
  const formData = new FormData();
  formData.append("file", uploadFile);
  formData.append("type", type);
  return uploadFormData<ImportPartiesResult>("/api/import/parties", formData);
}

/** True for Excel files we transparently convert to CSV before upload. */
function isExcelFile(file: File): boolean {
  return /\.(xlsx|xls)$/i.test(file.name);
}

/**
 * Parse a products CSV into row objects the import API accepts as `body.rows`.
 * Mirrors server header mapping so batched JSON imports behave like a full-file upload.
 */
function parseProductsCsvToRows(csv: string): Array<Record<string, string | number | undefined>> {
  const lines = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter((line) => {
      const t = line.trim();
      return t.length > 0 && !t.startsWith("#");
    });
  if (lines.length < 2) return [];

  const parseLine = (line: string): string[] => {
    const parts: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        inQuotes = !inQuotes;
      } else if ((c === "," && !inQuotes) || (c === "\t" && !inQuotes)) {
        parts.push(current.trim());
        current = "";
      } else {
        current += c;
      }
    }
    parts.push(current.trim());
    return parts;
  };

  const header = parseLine(lines[0]).map((h) =>
    h.replace(/\s*\((required|optional)\)\s*$/i, "").trim()
  );
  const idx = (re: RegExp) => header.findIndex((h) => re.test(h));
  const nameIdx = idx(/name/i);
  const barcodeIdx = idx(/^\s*(bar[\s_]?code|barcode|ean|upc)\s*$/i);
  const skuIdx = idx(/^sku$/i);
  const sizeIdx = idx(/^\s*(size|pack[\s_]?size)\s*$/i);
  const catIdx = idx(/category|cat/i);
  const vatIdx = idx(/vat/i);
  const codeIdx = (() => {
    const exact = header.findIndex((h) =>
      /^\s*(product[\s_]?code|code|item[\s_]?code)\s*$/i.test(h)
    );
    if (exact >= 0) return exact;
    return header.findIndex((h) => /code/i.test(h) && !/category|brand|bar/i.test(h));
  })();
  const typeIdx = idx(/^(producttype|product type|type|kind)$/i);
  const familyIdx = idx(/^\s*(product[\s_]?family|family|product[\s_]?line)\s*$/i);
  const uomIdx = idx(/uom|unit|baseuom/i);
  const brandIdx = idx(/brand/i);
  const statusIdx = idx(/status/i);
  const grossWIdx = idx(/gross[\s_]?weight/i);
  const grossVIdx = idx(/gross[\s_]?volume/i);
  const cartonIdx = idx(/^\s*cartons?\s*$/i);
  const baleIdx = idx(/^\s*bales?\s*$/i);
  const outerIdx = idx(/^\s*outers?\s*$/i);

  const rows: Array<Record<string, string | number | undefined>> = [];
  for (let i = 1; i < lines.length; i++) {
    const r = parseLine(lines[i]);
    const get = (col: number) => (col >= 0 ? (r[col] ?? "").toString().trim() : "");
    const name = get(nameIdx >= 0 ? nameIdx : 0);
    const barcode = get(barcodeIdx);
    const code = get(codeIdx);
    if (!name && !barcode && !code) continue;
    const gwRaw = get(grossWIdx);
    const gvRaw = get(grossVIdx);
    rows.push({
      __row: i + 1,
      code,
      name: name || get(0),
      sku: get(skuIdx),
      barcode,
      size: get(sizeIdx),
      category: get(catIdx),
      vatCategory: get(vatIdx),
      brandCode: get(brandIdx),
      status: get(statusIdx) || "ACTIVE",
      productType: get(typeIdx),
      productFamily: get(familyIdx),
      uom: get(uomIdx),
      grossWeightKg: gwRaw !== "" ? Number(gwRaw) : undefined,
      grossVolumeM3: gvRaw !== "" ? Number(gvRaw) : undefined,
      carton: get(cartonIdx),
      bale: get(baleIdx),
      outer: get(outerIdx),
    });
  }
  return rows;
}

function mergeImportProductsResults(into: ImportProductsResult, part: ImportProductsResult): void {
  into.imported = (into.imported ?? 0) + (part.imported ?? 0);
  into.created = (into.created ?? 0) + (part.created ?? 0);
  into.updated = (into.updated ?? 0) + (part.updated ?? 0);
  into.skipped = [...(into.skipped ?? []), ...(part.skipped ?? [])];
  into.warnings = [...(into.warnings ?? []), ...(part.warnings ?? [])];
  const cats = new Set([...(into.categoriesCreated ?? []), ...(part.categoriesCreated ?? [])]);
  into.categoriesCreated = [...cats];
}

/**
 * Import products from a CSV or Excel (.xlsx/.xls) file.
 * Excel is parsed in the browser (first sheet) and converted to CSV, so the backend
 * keeps a single CSV code path and no server-side Excel dependency is needed.
 * Large files are sent in batches so the UI can show real progress.
 */
export async function importProductsApi(
  file: File,
  onProgress?: (progress: ImportProductsProgress) => void
): Promise<ImportProductsResult> {
  requireLiveApi("Products import");
  onProgress?.({ phase: "preparing", done: 0, total: 0 });
  const uploadFile = await toCsvUploadFile(file);
  const csv = await uploadFile.text();
  const rows = parseProductsCsvToRows(csv);
  if (!rows.length) {
    throw new Error("No product rows found in the file.");
  }

  const total = rows.length;
  onProgress?.({ phase: "importing", done: 0, total });

  const merged: ImportProductsResult = {
    imported: 0,
    created: 0,
    updated: 0,
    skipped: [],
    warnings: [],
    categoriesCreated: [],
  };

  for (let i = 0; i < rows.length; i += PRODUCT_IMPORT_BATCH_SIZE) {
    const batch = rows.slice(i, i + PRODUCT_IMPORT_BATCH_SIZE);
    const part = await apiRequest<ImportProductsResult>("/api/import/products", {
      method: "POST",
      body: { rows: batch },
    });
    mergeImportProductsResults(merged, part);
    onProgress?.({
      phase: "importing",
      done: Math.min(i + batch.length, total),
      total,
    });
  }

  onProgress?.({ phase: "done", done: total, total });
  return merged;
}

export interface TallyPreviewSku {
  row: number;
  path: string;
  name: string;
  barcode?: string;
  size?: string;
  productType: "FINISHED" | "RAW";
  reviewBucket: "import" | "askGaia";
  reviewReason?: string;
}

export interface TallyStockGroupPreview {
  preview: true;
  skuCount: number;
  wouldCreate: number;
  wouldUpdate: number;
  categories: Array<{ name: string; parent?: string }>;
  skipped?: ImportRowIssue[];
  warnings?: ImportRowIssue[];
  missingBarcode?: TallyMissingBarcodeRow[];
  askGaia?: TallyPreviewSku[];
  previewSkus?: TallyPreviewSku[];
}

export interface TallyStockGroupImportResult {
  imported: number;
  created: number;
  updated: number;
  skipped?: ImportRowIssue[];
  warnings?: ImportRowIssue[];
  missingBarcode?: TallyMissingBarcodeRow[];
  categoriesUpserted?: number;
  categoriesCreated?: string[];
}

export async function previewTallyStockGroupApi(file: File): Promise<TallyStockGroupPreview> {
  requireLiveApi("Tally stock group preview");
  const formData = new FormData();
  formData.append("file", file);
  return uploadFormData<TallyStockGroupPreview>("/api/import/products/tally-stock-group?preview=1", formData);
}

export async function importTallyStockGroupApi(
  file: File,
  opts?: { excludeRows?: number[] }
): Promise<TallyStockGroupImportResult> {
  requireLiveApi("Tally stock group import");
  const formData = new FormData();
  formData.append("file", file);
  if (opts?.excludeRows?.length) {
    formData.append("excludeRows", JSON.stringify(opts.excludeRows));
  }
  return uploadFormData<TallyStockGroupImportResult>("/api/import/products/tally-stock-group", formData);
}

export interface ImportPriceListsResult {
  tagsCreated: number;
  tagsUpdated: number;
  pricesUpserted: number;
  skipped?: Array<{ row: number; reason: string }>;
}

export interface ImportOpeningStockResult {
  imported: number;
  /** Rows whose counted qty already matched the system (opening stock sheet only). */
  unchanged?: number;
  adjustmentId?: string;
  adjustmentNumber?: string;
  skipped?: Array<{ row: number; reason: string }>;
}

export interface ImportArOpeningBalancesResult {
  imported: number;
  skipped?: Array<{ row: number; reason: string }>;
}

export type ImportApOpeningBalancesResult = ImportArOpeningBalancesResult;

async function priceTagSheetToCsvFile(file: File): Promise<File> {
  if (!isExcelFile(file)) return file;
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const firstSheetName = wb.SheetNames.find((name) => !/^how to edit$/i.test(name)) ?? wb.SheetNames[0];
  if (!firstSheetName) throw new Error("The Excel file has no sheets.");
  const sheet = wb.Sheets[firstSheetName];
  const aoa = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
    header: 1,
    raw: true,
    defval: "",
  });
  if (aoa.length < 2) throw new Error("The Excel file needs a header row and at least one data row.");
  const header = (aoa[0] ?? []).map((h) => String(h ?? "").trim());
  const finalIdx = header.findIndex((h) => /final/i.test(h) && /price/i.test(h));
  if (finalIdx >= 0) {
    for (let r = 1; r < aoa.length; r++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c: finalIdx })] as { f?: string } | undefined;
      if (cell?.f?.trim()) {
        const row = aoa[r] ?? [];
        row[finalIdx] = "";
        aoa[r] = row;
      }
    }
  }
  const csv = aoa.map((row) => (row ?? []).map((cell) => csvCell(cell)).join(",")).join("\n");
  return new File([csv], file.name.replace(/\.(xlsx|xls)$/i, ".csv"), { type: "text/csv" });
}

/** Bulk create/fill price tags from CSV (priceTag, sku/barcode, price). */
export async function importPriceListsApi(
  file: File,
  opts?: { priceListId?: string }
): Promise<ImportPriceListsResult> {
  requireLiveApi("Price tags import");
  const uploadFile = await priceTagSheetToCsvFile(file);
  const formData = new FormData();
  formData.append("file", uploadFile);
  if (opts?.priceListId) formData.append("priceListId", opts.priceListId);
  return uploadFormData<ImportPriceListsResult>("/api/import/price-lists", formData);
}

function csvCell(value: string | number | null | undefined): string {
  const s = value == null ? "" : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Safe download stem from a price-tag name (e.g. "10%" → "10%"). */
export function priceTagFileStem(tagName: string): string {
  const cleaned = tagName.replace(/[/\\?*:|"<>]/g, "-").replace(/\s+/g, " ").trim();
  return cleaned || "price-tag";
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type PriceTagExportScope = {
  search?: string;
  categoryId?: string;
  size?: string;
  pricedStatus?: "all" | "priced" | "unpriced";
};

/**
 * Download the price-tag sheet as CSV or Excel so manufacturers can bulk-edit
 * and re-import. Columns match the on-screen editor (product name, barcode,
 * size, stock, cost, VAT, sell incl, RRP, discount, final). SKU codes are
 * omitted. Products without a price yet are included and sorted last (unless
 * the open filter is “No price yet”). Import updates only the rows in the file.
 */
export async function exportPriceTagPricesAsFormatApi(
  priceListId: string,
  tagName: string,
  format: PartySheetExportFormat,
  onError: (msg: string) => void,
  scope?: PriceTagExportScope
): Promise<boolean> {
  requireLiveApi("Price tag export");
  try {
    const { fetchPriceListByIdApi } = await import("./pricing");
    const { fetchProductsPageApi } = await import("./products");
    const viewStatus = scope?.pricedStatus ?? "all";
    /** Always include unpriced rows (last), except when the user filtered to unpriced only. */
    const fetchStatus = viewStatus === "unpriced" ? "unpriced" : "all";
    const list = await fetchPriceListByIdApi(priceListId);
    const priceByProduct = new Map(
      (list?.items ?? []).map((item) => [item.productId, item])
    );
    const products: Array<{
      id: string;
      name: string;
      barcode?: string;
      size?: string;
      currentStock?: number;
      availableQuantity?: number;
    }> = [];
    let cursor = "0";
    for (let page = 0; page < 200; page++) {
      const batch = await fetchProductsPageApi({
        sellable: true,
        status: "ACTIVE",
        search: scope?.search?.trim() || undefined,
        categoryId: scope?.categoryId?.trim() || undefined,
        size: scope?.size?.trim() || undefined,
        pricedOnPriceListId: fetchStatus !== "all" ? priceListId : undefined,
        pricedStatus: fetchStatus !== "all" ? fetchStatus : undefined,
        sortBy: "name",
        sortDir: "asc",
        limit: 100,
        cursor,
        includeStock: true,
      });
      products.push(...batch.items);
      if (!batch.hasMore || !batch.nextCursor) break;
      cursor = batch.nextCursor;
    }

    products.sort((a, b) => {
      const aPriced = (priceByProduct.get(a.id)?.price ?? 0) > 0 ? 0 : 1;
      const bPriced = (priceByProduct.get(b.id)?.price ?? 0) > 0 ? 0 : 1;
      if (aPriced !== bPriced) return aPriced - bPriced;
      return (a.name ?? "").localeCompare(b.name ?? "", undefined, { sensitivity: "base" });
    });

    // Matches the screen: product, barcode, size, stock, cost excl, VAT %, sell incl, RRP, discount %, final.
    const header = [
      "product",
      "barcode",
      "size",
      "stock",
      "costExcl",
      "vatRate",
      "price",
      "rrp",
      "discountPercent",
      "finalPrice",
    ];
    const PRICE_COL = 6;
    const DISCOUNT_COL = 8;
    const FINAL_COL = 9;
    const dataRows = products.map((item) => {
      const priced = priceByProduct.get(item.id);
      const price =
        priced?.price != null && Number(priced.price) > 0 ? Number(priced.price) : "";
      const discount =
        priced?.discountPercent != null && priced.discountPercent > 0
          ? priced.discountPercent
          : "";
      const stock =
        item.availableQuantity ?? item.currentStock;
      return [
        item.name ?? "",
        item.barcode ?? "",
        item.size ?? "",
        stock != null && Number.isFinite(stock) ? stock : "",
        priced?.priceExcl != null && priced.priceExcl > 0 ? priced.priceExcl : "",
        priced?.vatRate != null ? priced.vatRate : "",
        price,
        priced?.rrp != null && priced.rrp > 0 ? priced.rrp : "",
        discount,
        "", // finalPrice filled by Excel formula (CSV uses computed values below)
      ];
    });
    const catalog = { priceListName: list?.name ?? tagName };
    const stemBase = priceTagFileStem(tagName || catalog.priceListName);
    const stem =
      viewStatus === "unpriced"
        ? `${stemBase}-no-price-yet`
        : scope?.search?.trim() || scope?.categoryId || scope?.size
          ? `${stemBase}-filtered`
          : stemBase;
    const note =
      "# price = Sell incl (same as on screen). discountPercent: type 20 for 20% off. finalPrice = price after discount (Excel formula). Products with no price yet are at the bottom.";

    if (format === "csv") {
      const { finalFromPriceAndDiscount } = await import("../pricing/price-tag-math");
      const csvRows = dataRows.map((row) => {
        const price = typeof row[PRICE_COL] === "number" ? row[PRICE_COL] : "";
        const discount = typeof row[DISCOUNT_COL] === "number" ? row[DISCOUNT_COL] : 0;
        const final =
          typeof price === "number"
            ? finalFromPriceAndDiscount(price, typeof discount === "number" ? discount : 0)
            : "";
        const next = [...row];
        next[FINAL_COL] = final;
        return next;
      });
      const csv = [note, header, ...csvRows]
        .map((r) => (Array.isArray(r) ? r : [r]).map(csvCell).join(","))
        .join("\n");
      triggerBlobDownload(new Blob([csv], { type: "text/csv;charset=utf-8;" }), `${stem}.csv`);
      return true;
    }

    const XLSX = await import("xlsx");
    const rows: Array<Array<string | number>> = [header, ...dataRows];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const lastRow = rows.length;
    for (let r = 2; r <= lastRow; r++) {
      // Final price from sell incl × (1 − discount%). Empty sell → blank final.
      ws[XLSX.utils.encode_cell({ r: r - 1, c: FINAL_COL })] = {
        t: "n",
        f: `IF(G${r}="","",ROUND(G${r}*(1-IF(I${r}="",0,IF(AND(I${r}<>"",I${r}<=1),I${r},N(I${r})/100))),2))`,
      };
    }
    ws["!cols"] = [
      { wch: 48 },
      { wch: 16 },
      { wch: 8 },
      { wch: 8 },
      { wch: 10 },
      { wch: 8 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
    ];
    const help = XLSX.utils.aoa_to_sheet([
      ["How to edit this sheet"],
      [],
      ["product", "Exact product name (same as on the price tag screen)."],
      ["barcode", "Trade barcode — used to match the product on import (SKU is not needed)."],
      ["size / stock", "For reference only; not imported."],
      ["costExcl", "Cost excluding VAT (optional)."],
      ["vatRate", "VAT percent, e.g. 16 for 16%."],
      ["price", "Sell incl — the same sell price shown on screen. Do not replace with a cost formula."],
      ["rrp", "Recommended retail price per piece."],
      [
        "discountPercent",
        "Type 20 for 20% off (or 0.5 for 50%). Final price updates by formula.",
      ],
      [
        "finalPrice",
        "Excel formula: sell × (1 − discount%). On import, a typed final price can set the discount.",
      ],
      [],
      ["Order", "Products that already have a price are first; products with no price yet are last."],
    ]);
    const wb = XLSX.utils.book_new();
    const sheetName = stem.slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.utils.book_append_sheet(wb, help, "How to edit");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    triggerBlobDownload(
      new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${stem}.xlsx`
    );
    return true;
  } catch (e) {
    onError(e instanceof Error ? e.message : "Could not download prices.");
    return false;
  }
}

/** Opening stock quantities (sku/barcode, warehouse, quantity). */
export async function importOpeningStockApi(file: File): Promise<ImportOpeningStockResult> {
  requireLiveApi("Opening stock import");
  const uploadFile = await toCsvUploadFile(file);
  const formData = new FormData();
  formData.append("file", uploadFile);
  return uploadFormData<ImportOpeningStockResult>("/api/import/opening-stock", formData);
}

/** Excel sheet of every product with its type's default store, a store dropdown and a Counted qty column. */
export async function downloadOpeningStockSheetApi(onError: (msg: string) => void): Promise<boolean> {
  requireLiveApi("Opening stock sheet");
  return downloadFile("/api/import/opening-stock/sheet", "opening-stock.xlsx", onError);
}

/** Customer AR opening balances (transfer balances). */
export async function importArOpeningBalancesApi(file: File): Promise<ImportArOpeningBalancesResult> {
  requireLiveApi("AR opening balances import");
  const uploadFile = await toCsvUploadFile(file);
  const formData = new FormData();
  formData.append("file", uploadFile);
  return uploadFormData<ImportArOpeningBalancesResult>("/api/import/ar-opening-balances", formData);
}

/** Supplier AP opening balances (cutover). */
export async function importApOpeningBalancesApi(file: File): Promise<ImportApOpeningBalancesResult> {
  requireLiveApi("AP opening balances import");
  const uploadFile = await toCsvUploadFile(file);
  const formData = new FormData();
  formData.append("file", uploadFile);
  return uploadFormData<ImportApOpeningBalancesResult>("/api/import/ap-opening-balances", formData);
}

/** Import product packaging from CSV file. */
export async function importProductPackagingApi(file: File): Promise<ImportProductPackagingResult> {
  requireLiveApi("Product packaging import");
  const formData = new FormData();
  formData.append("file", file);
  return uploadFormData<ImportProductPackagingResult>("/api/import/product-packaging", formData);
}

/** Import product variants from CSV file. */
export async function importProductVariantsApi(file: File): Promise<ImportProductVariantsResult> {
  requireLiveApi("Product variants import");
  const formData = new FormData();
  formData.append("file", file);
  return uploadFormData<ImportProductVariantsResult>("/api/import/product-variants", formData);
}

export function isImportExportAvailable(): boolean {
  return isApiConfigured();
}
