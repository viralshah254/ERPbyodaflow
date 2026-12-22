"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable, type DataTableSortState } from "@/components/ui/data-table";
import { RowActions } from "@/components/ui/row-actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { TopProgressBar } from "@/components/ui/top-progress-bar";
import { cn } from "@/lib/utils";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { EntityDrawer } from "@/components/masters/EntityDrawer";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from "@/components/ui/sheet";
import { createProductApi, fetchProductSkusApi, fetchProductCodesApi, fetchProductsPageApi, fetchProductFamiliesApi, deleteProductApi } from "@/lib/api/products";
import { saveProductPackagingApi } from "@/lib/api/product-master";
import {
  importProductsApi,
  importTallyStockGroupApi,
  previewTallyStockGroupApi,
  exportProductsCsvApi,
  downloadProductsTemplateAsFormatApi,
} from "@/lib/api/import-export";
import type {
  ImportProductsProgress,
  ImportProductsResult,
  TallyMissingBarcodeRow,
  TallyStockGroupPreview,
} from "@/lib/api/import-export";
import { reviewTallyImportWithGaia } from "@/lib/gaia/gaia-service";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { baseStockLabel, packStockLabel, packUomsOnPage } from "@/lib/products/stock-units";

const STOCK_UNIT_COLUMNS_KEY = "products.stockUnitColumns";
import {
  fetchProductCategoriesApi,
  createProductCategoryApi,
  normalizeCategoryCode,
  suggestCategoryCodeFromName,
  categoryPathLabel,
} from "@/lib/api/product-categories";
import { fetchProductDepartmentsApi } from "@/lib/api/product-departments";
import { fetchProductUomsApi } from "@/lib/api/uom";
import { fetchFinancialTaxesApi } from "@/lib/api/financial-taxes";
import type { TaxRow } from "@/lib/types/taxes";
import { setProductsCache } from "@/lib/data/products.repo";
import type { ProductRow } from "@/lib/types/masters";
import { productTypeLabel, productTypeSortKey } from "@/lib/products/product-type";
import {
  defaultUnitForItemRole,
  isItemRole,
  itemRoleAddLabel,
  itemRoleCreateTitle,
  itemRoleLabel,
  productTypeForItemRole,
  type ItemRole,
} from "@/lib/products/item-role";
import { composeFmcgSize, FMCG_SIZE_UOMS } from "@/lib/products/fmcg-size";
import { nextNumericItemCode } from "@/lib/products/item-code";
import { fetchSalesDocumentFlowApi } from "@/lib/api/sales-document-flow";
import { isApiConfigured } from "@/lib/api/client";
import {
  clearProductCreateDraft,
  loadProductCreateDraft,
  productCreateDraftHasContent,
  saveProductCreateDraft,
  type ProductCreateDraft,
} from "@/lib/products/product-create-draft";
import { ProductTypeBadge } from "@/components/products/ProductTypeBadge";
import { t } from "@/lib/terminology";
import { useOrgContextStore, useTerminology } from "@/stores/orgContextStore";
import { isPlantCatalogueTemplate, isSeafoodOrg } from "@/config/industry";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { useAuthStore } from "@/stores/auth-store";
import { useErpSfaEnrollment } from "@/lib/integrations/use-erp-sfa-enrollment";
import { SfaBulkSyncSheet, SfaBulkSyncLink } from "@/components/integrations/SfaBulkSyncSheet";
import { SfaCatalogSyncAlertBanner } from "@/components/integrations/SfaCatalogSyncAlertBanner";
import { toast } from "sonner";
import * as Icons from "lucide-react";

const productIcon = "Package" as const;
const PRODUCTS_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 15, 20, 50] as const;
const PRODUCT_SERVER_SORT = new Set(["name", "sku", "barcode", "size"]);
type ProductServerSortField = "name" | "sku" | "barcode" | "size";
const PRODUCT_CREATE_DRAFT_DEBOUNCE_MS = 500;

/** Next sequential SKU (SKU-001, SKU-002…). Ignores barcode-style SKUs. */
function suggestNextSku(existing: string[]): string {
  const numbers = existing
    .map((s) => {
      const m = s.trim().match(/^SKU-(\d+)$/i);
      return m ? parseInt(m[1], 10) : 0;
    })
    .filter((n) => n > 0);
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  return `SKU-${String(max + 1).padStart(3, "0")}`;
}

/** Derive next sequential 5-digit product code from existing codes (e.g. 00001, 00002). */
function suggestNextCode(existing: string[]): string {
  const numbers = existing
    .map((s) => {
      const m = s.match(/^(\d+)$/);
      return m ? parseInt(m[1], 10) : 0;
    })
    .filter((n) => n > 0);
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  return String(max + 1).padStart(5, "0");
}

export default function MasterProductsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const terminology = useTerminology();
  const templateId = useOrgContextStore((s) => s.templateId);
  const industryCategory = useOrgContextStore((s) => s.industryCategory);
  const seafoodOrg = isSeafoodOrg(templateId, industryCategory);
  const fmcgOrg = isFmcgOrg(templateId) || industryCategory === "FMCG";
  const plantCatalogue = isPlantCatalogueTemplate(templateId);
  const roleParam = searchParams.get("role");
  const itemRoleFilter: ItemRole | "" = plantCatalogue
    ? roleParam === "all"
      ? ""
      : isItemRole(roleParam)
        ? roleParam
        : "FINISHED"
    : "";
  const permissions = useAuthStore((s) => s.permissions);
  const orgId = useAuthStore((s) => s.org?.orgId ?? "");
  const { enrolled: sfaEnrolled, status: sfaEnrollment } = useErpSfaEnrollment();
  const canDeleteProduct = permissions.includes("admin.settings");
  const canWriteProduct = permissions.includes("catalog.write");
  const productLabel = t("product", terminology);
  const [hasCreateDraft, setHasCreateDraft] = React.useState(false);
  const [prefillFinishedGoods, setPrefillFinishedGoods] = React.useState(false);

  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [productTypeFilter, setProductTypeFilter] = React.useState<"RAW" | "FINISHED" | "BOTH" | "">("");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [departmentFilter, setDepartmentFilter] = React.useState("");
  const [departments, setDepartments] = React.useState<Array<{ id: string; name: string }>>([]);
  const [familyFilter, setFamilyFilter] = React.useState("");
  const [families, setFamilies] = React.useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [allRows, setAllRows] = React.useState<ProductRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = React.useState(false);
  const [pageSize, setPageSize] = React.useState<number>(PRODUCTS_PAGE_SIZE);
  const [saving, setSaving] = React.useState(false);
  const [listCursor, setListCursor] = React.useState("0");
  const [listCursorStack, setListCursorStack] = React.useState<string[]>([]);
  const [listNextCursor, setListNextCursor] = React.useState<string | null>(null);
  const [listHasMore, setListHasMore] = React.useState(false);
  const [tableSort, setTableSort] = React.useState<DataTableSortState>(null);
  const serverSortBy =
    tableSort && PRODUCT_SERVER_SORT.has(tableSort.columnId)
      ? (tableSort.columnId as ProductServerSortField)
      : undefined;
  const serverSortDir = tableSort && serverSortBy ? tableSort.dir : undefined;

  // Step 1 fields
  const [step, setStep] = React.useState<1 | 2>(1);
  const [sku, setSku] = React.useState("");
  const [code, setCode] = React.useState("");
  const [barcode, setBarcode] = React.useState("");
  /** Seafood / legacy free-text size; FMCG uses sizeValue + sizeUom → composed `size`. */
  const [size, setSize] = React.useState("");
  const [sizeValue, setSizeValue] = React.useState("");
  const [sizeUom, setSizeUom] = React.useState<string>("g");
  const [name, setName] = React.useState("");
  const [productType, setProductType] = React.useState<"RAW" | "FINISHED" | "BOTH" | "">("");
  const [createItemRole, setCreateItemRole] = React.useState<ItemRole | "">("");
  const [categoryId, setCategoryId] = React.useState("");
  const [productFamily, setProductFamily] = React.useState("");
  /** Stock / packing unit (PCS, CARTON…). Not size UOM (g, ml…). */
  const [unit, setUnit] = React.useState("");

  const [taxCodes, setTaxCodes] = React.useState<TaxRow[]>([]);
  const [defaultTaxCodeId, setDefaultTaxCodeId] = React.useState("");
  /** FMCG: optional packing rows on create — start empty; user adds packs as needed. */
  const [createPackRows, setCreatePackRows] = React.useState<Array<{ uom: string; unitsPer: string }>>(
    []
  );
  const [categories, setCategories] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [addCategoryOpen, setAddCategoryOpen] = React.useState(false);
  const [deleteConfirmProductId, setDeleteConfirmProductId] = React.useState<string | null>(null);
  const [newCategoryCode, setNewCategoryCode] = React.useState("");
  const [newCategoryName, setNewCategoryName] = React.useState("");
  /** When false, code tracks name automatically; flip true once the user edits code. */
  const [categoryCodeManual, setCategoryCodeManual] = React.useState(false);
  const [addingCategory, setAddingCategory] = React.useState(false);
  const [uomOptions, setUomOptions] = React.useState<string[]>([]);
  const [catalogUoms, setCatalogUoms] = React.useState<Array<{ code: string; name: string }>>([]);

  // Bulk import / export
  const [importOpen, setImportOpen] = React.useState(false);
  const [importMode, setImportMode] = React.useState<"csv" | "tally">(fmcgOrg ? "tally" : "csv");
  const [importFile, setImportFile] = React.useState<File | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [importProgress, setImportProgress] = React.useState<ImportProductsProgress | null>(null);
  const [importResult, setImportResult] = React.useState<ImportProductsResult | null>(null);
  const [tallyPreview, setTallyPreview] = React.useState<TallyStockGroupPreview | null>(null);
  const [tallyExcludeRows, setTallyExcludeRows] = React.useState<number[]>([]);
  const [gaiaReviewing, setGaiaReviewing] = React.useState(false);
  const [gaiaExcludeNotes, setGaiaExcludeNotes] = React.useState<Array<{ row: number; reason: string }>>([]);
  const [dragOver, setDragOver] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [selectedProductIds, setSelectedProductIds] = React.useState<string[]>([]);
  const [bulkSfaSyncOpen, setBulkSfaSyncOpen] = React.useState(false);

  // Deep-link from Pricing empty state: /master/products?import=1
  React.useEffect(() => {
    if (searchParams.get("import") === "1" && canWriteProduct) {
      setImportFile(null);
      setImportResult(null);
      setImportOpen(true);
    }
  }, [searchParams, canWriteProduct]);

  const ACCEPTED_IMPORT = ".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  const pickImportFile = (file: File | null) => {
    if (!file) return;
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
      toast.error("Please choose a .csv, .xlsx or .xls file.");
      return;
    }
    setImportFile(file);
    setImportResult(null);
    setTallyPreview(null);
    setTallyExcludeRows([]);
    setGaiaExcludeNotes([]);
  };

  const downloadMissingBarcodeCsv = (rows: TallyMissingBarcodeRow[]) => {
    const header = "row,name,category,subcategory";
    const body = rows
      .map((r) =>
        [r.row, r.name, r.category, r.subcategory ?? ""]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([`${header}\n${body}\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tally-missing-barcodes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const loadCategories = React.useCallback(async () => {
    try {
      const list = await fetchProductCategoriesApi();
      setCategories(list.filter((c) => c.isActive).map((c) => ({ id: c.id, code: c.code, name: c.name })));
    } catch { setCategories([]); }
  }, []);

  const loadDepartments = React.useCallback(async () => {
    if (!fmcgOrg) {
      setDepartments([]);
      return;
    }
    try {
      const list = await fetchProductDepartmentsApi();
      setDepartments(list.filter((d) => d.isActive).map((d) => ({ id: d.id, name: d.name })));
    } catch {
      setDepartments([]);
    }
  }, [fmcgOrg]);

  const loadUoms = React.useCallback(async () => {
    try {
      const list = await fetchProductUomsApi();
      const codes = list.map((u) => u.code);
      setUomOptions(codes.length > 0 ? codes : ["EA", "KG", "L", "M", "PCS"]);
      setCatalogUoms(
        list
          .map((uom) => ({
            code: uom.code.trim().toUpperCase(),
            name: (uom.name || uom.code).trim(),
          }))
          .filter((uom) => uom.code.length > 0)
          .sort((a, b) => a.code.localeCompare(b.code))
      );
    } catch {
      setUomOptions(["EA", "KG", "L", "M", "PCS"]);
      setCatalogUoms([]);
    }
  }, []);

  const loadFamilies = React.useCallback(async () => {
    try {
      setFamilies(await fetchProductFamiliesApi());
    } catch { setFamilies([]); }
  }, []);

  React.useEffect(() => { void loadCategories(); }, [loadCategories]);
  React.useEffect(() => { void loadDepartments(); }, [loadDepartments]);
  React.useEffect(() => { void loadUoms(); }, [loadUoms]);
  React.useEffect(() => { void loadFamilies(); }, [loadFamilies]);

  React.useEffect(() => {
    setListCursor("0");
    setListCursorStack([]);
    setListNextCursor(null);
  }, [debouncedSearch, statusFilter, productTypeFilter, categoryFilter, departmentFilter, familyFilter, pageSize, tableSort, itemRoleFilter]);

  const refreshProducts = React.useCallback(async () => {
    setLoading(true);
    try {
      const page = await fetchProductsPageApi({
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        productType: productTypeFilter || undefined,
        itemRole: itemRoleFilter || undefined,
        categoryId: categoryFilter || undefined,
        departmentId: departmentFilter || undefined,
        productFamily: familyFilter || undefined,
        limit: pageSize,
        cursor: listCursor,
        includeStock: true,
        sortBy: serverSortBy,
        sortDir: serverSortDir,
      });
      setAllRows(page.items);
      setProductsCache(page.items);
      setListNextCursor(page.nextCursor);
      setListHasMore(page.hasMore);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setLoading(false);
      setHasLoadedOnce(true);
    }
  }, [debouncedSearch, statusFilter, productTypeFilter, itemRoleFilter, categoryFilter, departmentFilter, familyFilter, listCursor, pageSize, serverSortBy, serverSortDir]);

  React.useEffect(() => { void refreshProducts(); }, [refreshProducts]);

  React.useEffect(() => {
    if (!isApiConfigured()) return;
    fetchSalesDocumentFlowApi()
      .then((settings) => setPrefillFinishedGoods(settings.prefillSalesOrderFinishedGoods))
      .catch(() => {});
  }, []);

  const creatingFinishedGood =
    prefillFinishedGoods &&
    (plantCatalogue
      ? (createItemRole || itemRoleFilter) === "FINISHED"
      : productType === "FINISHED");

  React.useEffect(() => {
    if (drawerOpen) {
      if (creatingFinishedGood) {
        Promise.all([fetchProductSkusApi(), fetchProductCodesApi()])
          .then(([skus, codes]) => {
            const next = nextNumericItemCode([...skus, ...codes]);
            setSku(next);
            setCode(next);
          })
          .catch(() => {});
      } else {
        fetchProductSkusApi()
          .then((skus) => setSku(suggestNextSku(skus)))
          .catch(() => {});
        fetchProductCodesApi()
          .then((codes) => setCode(suggestNextCode(codes)))
          .catch(() => setCode("00001"));
      }
      fetchFinancialTaxesApi()
        .then((taxes) => setTaxCodes(taxes))
        .catch(() => setTaxCodes([]));
    }
  }, [drawerOpen, creatingFinishedGood]);

  const categoryNameById = React.useMemo(
    () => new Map(categories.map((c) => [c.id, categoryPathLabel(c, categories)])),
    [categories]
  );

  const existingProductFamilies = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      const f = r.productFamily?.trim();
      if (f) set.add(f);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [allRows]);

  const packUoms = React.useMemo(() => packUomsOnPage(allRows), [allRows]);
  const [stockUnitColumns, setStockUnitColumns] = React.useState<string[]>([]);
  React.useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STOCK_UNIT_COLUMNS_KEY) || "[]");
      if (Array.isArray(saved)) setStockUnitColumns(saved.filter((v): v is string => typeof v === "string"));
    } catch {
      /* ignore a bad saved value */
    }
  }, []);
  const toggleStockUnitColumn = React.useCallback((uom: string, on: boolean) => {
    setStockUnitColumns((prev) => {
      const next = on ? [...prev.filter((u) => u !== uom), uom] : prev.filter((u) => u !== uom);
      try {
        window.localStorage.setItem(STOCK_UNIT_COLUMNS_KEY, JSON.stringify(next));
      } catch {
        /* storage full or blocked */
      }
      return next;
    });
  }, []);

  const columns = React.useMemo(
    () => [
      ...(fmcgOrg
        ? [
            {
              id: "name",
              header: "Product name",
              accessor: "name" as keyof ProductRow,
              sortable: true,
              sortValue: (r: ProductRow) => r.name?.toLowerCase() ?? "",
              sticky: true,
            },
            {
              id: "barcode",
              header: "Barcode",
              sortable: true,
              sortValue: (r: ProductRow) => r.barcode ?? "",
              accessor: (r: ProductRow) =>
                r.barcode ? (
                  <span className="font-mono text-xs font-medium">{r.barcode}</span>
                ) : (
                  "—"
                ),
            },
            {
              id: "category",
              header: "Category",
              sortable: true,
              sortValue: (r: ProductRow) =>
                (
                  r.categoryName ??
                  (r.category ? categoryNameById.get(r.category) : undefined) ??
                  ""
                ).toLowerCase(),
              accessor: (r: ProductRow) =>
                r.categoryName ??
                (r.category ? categoryNameById.get(r.category) : undefined) ??
                "—",
            },
            {
              id: "size",
              header: "Size",
              sortable: true,
              sortValue: (r: ProductRow) => r.size?.trim() || "",
              accessor: (r: ProductRow) => r.size?.trim() || "—",
            },
            {
              id: "sku",
              header: "SKU",
              sortable: true,
              sortValue: (r: ProductRow) => r.sku ?? "",
              accessor: (r: ProductRow) => (
                <span className="font-mono text-muted-foreground">{r.sku}</span>
              ),
            },
          ]
        : [
            {
              id: "sku",
              header: "SKU",
              sortable: true,
              sortValue: (r: ProductRow) => r.sku ?? "",
              accessor: (r: ProductRow) => (
                <div>
                  <span className="font-mono font-medium">{r.sku}</span>
                </div>
              ),
              sticky: true,
            },
            {
              id: "name",
              header: "Name",
              className: CAPS_ON_PRODUCT_CLASS,
              accessor: "name" as keyof ProductRow,
              sortable: true,
              sortValue: (r: ProductRow) => r.name?.toLowerCase() ?? "",
            },
            {
              id: "barcode",
              header: "Barcode",
              sortable: true,
              sortValue: (r: ProductRow) => r.barcode ?? "",
              accessor: (r: ProductRow) =>
                r.barcode ? <span className="font-mono text-xs">{r.barcode}</span> : "—",
            },
            ...(seafoodOrg
              ? [
                  {
                    id: "productFamily",
                    header: "Product family",
                    sortable: true,
                    sortValue: (r: ProductRow) => r.productFamily?.trim().toLowerCase() || "",
                    accessor: (r: ProductRow) => r.productFamily?.trim() || "—",
                  },
                ]
              : [
                  {
                    id: "size",
                    header: "Size",
                    sortable: true,
                    sortValue: (r: ProductRow) => r.size?.trim() || "",
                    accessor: (r: ProductRow) => r.size?.trim() || "—",
                  },
                ]),
            {
              id: "category",
              header: "Category",
              sortable: true,
              sortValue: (r: ProductRow) =>
                (
                  r.categoryName ??
                  (r.category ? categoryNameById.get(r.category) : undefined) ??
                  ""
                ).toLowerCase(),
              accessor: (r: ProductRow) =>
                r.categoryName ??
                (r.category ? categoryNameById.get(r.category) : undefined) ??
                "—",
            },
          ]),
      {
        id: "productType",
        header: "Type",
        sortable: true,
        sortValue: (r: ProductRow) => productTypeSortKey(r.productType),
        accessor: (r: ProductRow) => <ProductTypeBadge type={r.productType} />,
      },
      // FMCG sells finished packs by barcode — packing UOM is not a list concern.
      ...(!fmcgOrg
        ? [
            {
              id: "unit",
              header: !seafoodOrg ? "Packing" : "Unit",
              accessor: "unit" as keyof ProductRow,
              sortable: true,
              sortValue: (r: ProductRow) => r.unit?.toLowerCase() ?? "",
            },
          ]
        : []),
      {
        id: "currentStock",
        header: "Stock",
        sortable: true,
        sortValue: (r: ProductRow) => r.currentStock ?? -1,
        accessor: (r: ProductRow) => baseStockLabel(r.currentStock, r.baseUom || r.unit),
      },
      // Stock in each pack unit the user picked under "Stock units" (e.g. CTN → "4 CTN 10 PCS").
      ...stockUnitColumns.map((uom) => ({
        id: `stock-${uom}`,
        header: `Stock (${uom})`,
        sortable: true,
        sortValue: (r: ProductRow) => {
          const unit = r.stockUnits?.find((u) => u.uom === uom);
          return unit && r.currentStock != null ? r.currentStock / unit.unitsPer : -Infinity;
        },
        accessor: (r: ProductRow) => packStockLabel(r.currentStock, r.baseUom || r.unit, r.stockUnits, uom),
      })),
      {
        id: "status",
        header: "Status",
        sortable: true,
        sortValue: (r: ProductRow) => r.status?.toLowerCase() ?? "",
        accessor: (r: ProductRow) => <StatusBadge status={r.status} />,
      },
      {
        id: "actions",
        header: "",
        sortable: false,
        accessor: (r: ProductRow) => (
          <div onClick={(e) => e.stopPropagation()}>
            <RowActions
              actions={[
                {
                  label: "Edit",
                  icon: "Pencil",
                  onClick: () => router.push(`/master/products/${r.id}`),
                },
                {
                  label: "View",
                  icon: "Eye",
                  onClick: () => router.push(`/master/products/${r.id}`),
                },
                ...(canDeleteProduct
                  ? [
                      {
                        label: "Delete",
                        icon: "Trash2" as const,
                        onClick: () => setDeleteConfirmProductId(r.id),
                        variant: "destructive" as const,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        ),
        className: "w-[50px]",
      },
    ],
    [categoryNameById, router, canDeleteProduct, fmcgOrg, seafoodOrg, stockUnitColumns]
  );

  const applyRoleDefaults = (role: ItemRole | "") => {
    setCreateItemRole(role);
    if (!role) {
      setProductType(fmcgOrg ? "FINISHED" : "");
      setUnit(fmcgOrg ? "PCS" : "");
      return;
    }
    setProductType(productTypeForItemRole(role) ?? "");
    setUnit(defaultUnitForItemRole(role));
  };

  const resetForm = () => {
    setStep(1);
    setSku("");
    setCode("");
    setBarcode("");
    setSize("");
    setSizeValue("");
    setSizeUom("g");
    setName("");
    setCategoryId("");
    setProductFamily("");
    applyRoleDefaults(plantCatalogue ? itemRoleFilter : "");
    if (!plantCatalogue) {
      setProductType(fmcgOrg ? "FINISHED" : "");
      setUnit(fmcgOrg ? "PCS" : "");
    }
    setDefaultTaxCodeId("");
    setCreatePackRows([]);
  };

  const setRoleTab = (next: ItemRole | "all") => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "FINISHED") params.delete("role");
    else params.set("role", next);
    const query = params.toString();
    router.replace(query ? `/master/products?${query}` : "/master/products");
  };

  const applyCreateDraft = React.useCallback((draft: ProductCreateDraft) => {
    setStep(draft.step);
    setSku(draft.sku);
    setCode(draft.code);
    setBarcode(draft.barcode);
    setSize(draft.size);
    setSizeValue(draft.sizeValue);
    setSizeUom(draft.sizeUom || "g");
    setName(draft.name);
    setCategoryId(draft.categoryId);
    setProductFamily(draft.productFamily);
    setProductType(draft.productType || (fmcgOrg ? "FINISHED" : ""));
    setUnit(draft.unit || (fmcgOrg ? "PCS" : ""));
    setDefaultTaxCodeId(draft.defaultTaxCodeId);
    setCreatePackRows(Array.isArray(draft.createPackRows) ? draft.createPackRows : []);
  }, [fmcgOrg]);

  const buildCreateDraftPayload = React.useCallback(
    (): Omit<ProductCreateDraft, "savedAt"> => ({
      step,
      sku,
      code,
      barcode,
      size,
      sizeValue,
      sizeUom,
      name,
      productType,
      categoryId,
      productFamily,
      unit,
      defaultTaxCodeId,
      createPackRows,
    }),
    [
      step,
      sku,
      code,
      barcode,
      size,
      sizeValue,
      sizeUom,
      name,
      productType,
      categoryId,
      productFamily,
      unit,
      defaultTaxCodeId,
      createPackRows,
    ]
  );

  const persistCreateDraft = React.useCallback(() => {
    if (!orgId || !canWriteProduct) return;
    const payload = buildCreateDraftPayload();
    const asDraft = { ...payload, savedAt: new Date().toISOString() };
    if (!productCreateDraftHasContent(asDraft)) {
      clearProductCreateDraft(orgId);
      setHasCreateDraft(false);
      return;
    }
    saveProductCreateDraft(orgId, payload);
    setHasCreateDraft(true);
  }, [orgId, canWriteProduct, buildCreateDraftPayload]);

  const discardCreateDraft = React.useCallback(() => {
    if (orgId) clearProductCreateDraft(orgId);
    setHasCreateDraft(false);
    resetForm();
  }, [orgId, fmcgOrg]);

  // Restore draft presence on mount / org change.
  React.useEffect(() => {
    if (!orgId) {
      setHasCreateDraft(false);
      return;
    }
    const draft = loadProductCreateDraft(orgId);
    setHasCreateDraft(productCreateDraftHasContent(draft));
  }, [orgId]);

  // Autosave create form while editing (and when drawer closes mid-entry).
  React.useEffect(() => {
    if (!orgId || !canWriteProduct || !drawerOpen) return;
    const timer = window.setTimeout(() => {
      persistCreateDraft();
    }, PRODUCT_CREATE_DRAFT_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    orgId,
    canWriteProduct,
    drawerOpen,
    persistCreateDraft,
    step,
    sku,
    code,
    barcode,
    size,
    sizeValue,
    sizeUom,
    name,
    productType,
    categoryId,
    productFamily,
    unit,
    defaultTaxCodeId,
    createPackRows,
  ]);

  const openCreateDrawer = React.useCallback(
    (opts?: { preferDraft?: boolean }) => {
      if (opts?.preferDraft !== false && orgId) {
        const draft = loadProductCreateDraft(orgId);
        if (productCreateDraftHasContent(draft) && draft) {
          applyCreateDraft(draft);
          if (plantCatalogue && itemRoleFilter) applyRoleDefaults(itemRoleFilter);
          setDrawerOpen(true);
          return;
        }
      }
      resetForm();
      setDrawerOpen(true);
    },
    [orgId, applyCreateDraft, fmcgOrg, plantCatalogue, itemRoleFilter]
  );

  const openedFromHub = React.useRef(false);
  React.useEffect(() => {
    if (openedFromHub.current || searchParams.get("new") !== "1" || !canWriteProduct) return;
    openedFromHub.current = true;
    openCreateDrawer({ preferDraft: false });
    const suggested = searchParams.get("name")?.trim();
    if (suggested) setName(suggested);
  }, [searchParams, canWriteProduct, openCreateDrawer]);

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("Product name is required.");
      return;
    }
    const trimmedBarcode = barcode.trim();
    const roleForCreate = plantCatalogue ? createItemRole || itemRoleFilter : "";
    if (plantCatalogue && !roleForCreate) {
      toast.error("Choose a material type.");
      return;
    }
    const barcodeRequired = plantCatalogue ? roleForCreate === "FINISHED" : fmcgOrg;
    if (barcodeRequired && !trimmedBarcode) {
      toast.error("Barcode is required — it is the product code on the pack.");
      return;
    }
    setSaving(true);
    let trimmedSku = sku.trim();
    try {
      const freshSkus = await fetchProductSkusApi();
      const freshCodes = creatingFinishedGood ? await fetchProductCodesApi() : [];
      // Auto-generate if the field was cleared.
      if (!trimmedSku) {
        trimmedSku = creatingFinishedGood
          ? nextNumericItemCode([...freshSkus, ...freshCodes])
          : suggestNextSku(freshSkus);
        setSku(trimmedSku);
      }
      if (freshSkus.some((s) => s.toLowerCase() === trimmedSku.toLowerCase())) {
        toast.error("This SKU is already in use.");
        setSaving(false);
        return;
      }
    } catch {
      setSaving(false);
      return;
    }
    // FMCG stock base is PCS; sell packs (CARTON/BALE/…) are set per product below.
    const selectedUnit =
      plantCatalogue && roleForCreate && roleForCreate !== "FINISHED"
        ? unit.trim() || defaultUnitForItemRole(roleForCreate)
        : fmcgOrg
          ? "PCS"
          : unit.trim() || (uomOptions[0] ?? "EA");
    const composedSize = fmcgOrg
      ? composeFmcgSize(sizeValue, sizeUom)
      : size.trim() || undefined;
    // FMCG: product code = barcode (trade identity). Seafood keeps separate product code.
    const resolvedCode = creatingFinishedGood
      ? trimmedSku
      : fmcgOrg
        ? trimmedBarcode || trimmedSku
        : code.trim() || undefined;

    if (fmcgOrg && (!plantCatalogue || roleForCreate === "FINISHED")) {
      for (const row of createPackRows) {
        const uom = row.uom.trim();
        const pieces = Number(row.unitsPer);
        if (!uom && !row.unitsPer.trim()) continue;
        if (!uom) {
          toast.error("Packing: enter a pack name (e.g. CARTON).");
          setSaving(false);
          return;
        }
        if (!Number.isFinite(pieces) || pieces <= 1) {
          toast.error(`Packing: pieces for ${uom} must be greater than 1.`);
          setSaving(false);
          return;
        }
      }
    }

    const payload = {
      sku: trimmedSku,
      code: resolvedCode,
      barcode: trimmedBarcode || undefined,
      size: composedSize,
      name: name.trim(),
      productFamily: seafoodOrg ? productFamily.trim() || undefined : undefined,
      category: categoryId.trim() || undefined,
      itemRole: roleForCreate || undefined,
      productType: roleForCreate
        ? productTypeForItemRole(roleForCreate)
        : productType || (fmcgOrg ? "FINISHED" : undefined),
      defaultTaxCodeId: defaultTaxCodeId || undefined,
      unit: selectedUnit,
      baseUom: selectedUnit,
      status: "ACTIVE" as const,
    };
    try {
      const created = await createProductApi(payload);
      if (fmcgOrg && (!plantCatalogue || roleForCreate === "FINISHED")) {
        const packItems = createPackRows
          .map((row) => ({
            uom: row.uom.trim().toUpperCase(),
            unitsPer: Number(row.unitsPer),
            baseUom: "PCS" as const,
          }))
          .filter((row) => row.uom && Number.isFinite(row.unitsPer) && row.unitsPer > 1);
        if (packItems.length > 0) {
          await saveProductPackagingApi(created.id, packItems);
        }
      }
      toast.success(`${productTypeLabel(productType || undefined)} created.`);
      if (orgId) clearProductCreateDraft(orgId);
      setHasCreateDraft(false);
      resetForm();
      setDrawerOpen(false);
      await refreshProducts();
      router.push(`/master/products/${created.id}`);
    } catch (error) {
      const msg = (error as Error).message;
      if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
        console.warn("[products] Create failed:", { payload, error: msg });
      }
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTallyPreview = async () => {
    if (!importFile) {
      toast.error("Choose a Tally Stock Group .xls or .xlsx first.");
      return;
    }
    if (!/\.(xls|xlsx)$/i.test(importFile.name)) {
      toast.error("Tally import needs an Excel .xls or .xlsx file.");
      return;
    }
    setImporting(true);
    setTallyPreview(null);
    setImportResult(null);
    try {
      const preview = await previewTallyStockGroupApi(importFile);
      setTallyPreview(preview);
      setTallyExcludeRows([]);
      setGaiaExcludeNotes([]);
      toast.success(
        `Preview: ${preview.skuCount} SKUs · ${preview.wouldCreate} new · ${preview.wouldUpdate} existing barcodes.`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preview failed.");
    } finally {
      setImporting(false);
    }
  };

  const toggleTallyExclude = (row: number, checked: boolean) => {
    setTallyExcludeRows((prev) => {
      const next = new Set(prev);
      if (checked) next.add(row);
      else next.delete(row);
      return [...next];
    });
  };

  const handleGaiaReview = async () => {
    if (!tallyPreview) return;
    const candidates = tallyPreview.askGaia?.length
      ? tallyPreview.askGaia
      : (tallyPreview.previewSkus ?? []).filter((s) => s.reviewBucket === "askGaia");
    if (candidates.length === 0) {
      toast.message("Nothing ambiguous to review — rules already skipped junk groups.");
      return;
    }
    setGaiaReviewing(true);
    try {
      const suggestions = await reviewTallyImportWithGaia(candidates);
      setGaiaExcludeNotes(suggestions);
      if (suggestions.length === 0) {
        toast.message("Gaia did not suggest extra skips.");
        return;
      }
      setTallyExcludeRows((prev) => [...new Set([...prev, ...suggestions.map((s) => s.row)])]);
      toast.success(`Gaia suggested skipping ${suggestions.length} row${suggestions.length === 1 ? "" : "s"}. Confirm below, then Import.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gaia review failed. Rules-only skip still applies.");
    } finally {
      setGaiaReviewing(false);
    }
  };

  const handleImport = async () => {
    if (!importFile) {
      toast.error(importMode === "tally" ? "Choose a Tally file to import first." : "Choose a CSV file to import first.");
      return;
    }
    setImporting(true);
    setImportProgress({ phase: "preparing", done: 0, total: 0 });
    setImportResult(null);
    try {
      if (importMode === "tally") {
        const result = await importTallyStockGroupApi(importFile, { excludeRows: tallyExcludeRows });
        setImportResult(result);
        const skippedCount = result.skipped?.length ?? 0;
        const missingCount = result.missingBarcode?.length ?? 0;
        if (skippedCount > 0 || missingCount > 0) {
          toast.warning(
            `Imported ${result.imported} (${result.created} new, ${result.updated} updated).${
              missingCount ? ` ${missingCount} without barcode.` : ""
            }${skippedCount ? ` ${skippedCount} skipped.` : ""}`
          );
        } else {
          toast.success(
            `Imported ${result.imported} product${result.imported === 1 ? "" : "s"} (${result.created} new, ${result.updated} updated).`
          );
        }
        setImportFile(null);
        setTallyPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        setListCursor("0");
        setListCursorStack([]);
        await refreshProducts();
        void loadCategories();
        void loadFamilies();
        if (
          skippedCount === 0 &&
          (result.warnings?.length ?? 0) === 0 &&
          (result.missingBarcode?.length ?? 0) === 0
        ) {
          setImportOpen(false);
        }
        return;
      }
      const result = await importProductsApi(importFile, setImportProgress);
      setImportResult(result);
      const skippedCount = result.skipped?.length ?? 0;
      const created = result.created ?? result.imported;
      const updated = result.updated ?? 0;
      if (skippedCount > 0) {
        toast.warning(
          `Imported ${result.imported} (${created} new, ${updated} updated). ${skippedCount} row${skippedCount === 1 ? "" : "s"} skipped.`
        );
      } else {
        toast.success(
          `Imported ${result.imported} product${result.imported === 1 ? "" : "s"} (${created} new, ${updated} updated).`
        );
      }
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setListCursor("0");
      setListCursorStack([]);
      await refreshProducts();
      void loadCategories();
      void loadFamilies();
      // Keep the sheet open only if there is a report worth reading.
      if (skippedCount === 0 && (result.warnings?.length ?? 0) === 0) {
        setImportOpen(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const importProgressPercent =
    importProgress && importProgress.total > 0
      ? Math.round((importProgress.done / importProgress.total) * 100)
      : importing
        ? 5
        : 0;
  const importProgressLabel =
    importProgress?.phase === "preparing"
      ? "Preparing file…"
      : importProgress && importProgress.total > 0
        ? `Importing ${importProgress.done} of ${importProgress.total} products…`
        : importing
          ? "Importing…"
          : null;

  // Product type option cards for the create drawer
  const typeOptions: Array<{ value: "RAW" | "FINISHED" | "BOTH"; label: string; description: string; color: string; icon: keyof typeof Icons }> = [
    {
      value: "RAW",
      label: "Purchased product",
      description: "Buy from suppliers. Appears on purchase orders and bills.",
      color: "border-blue-500/40 bg-blue-500/5 data-[active=true]:border-blue-500 data-[active=true]:bg-blue-500/10",
      icon: "ShoppingCart",
    },
    {
      value: "FINISHED",
      label: "Finished product",
      description: "Sell to customers. Appears on sales orders and invoices.",
      color: "border-green-500/40 bg-green-500/5 data-[active=true]:border-green-500 data-[active=true]:bg-green-500/10",
      icon: "TrendingUp",
    },
    {
      value: "BOTH",
      label: "Stock product",
      description: "Buy and sell. Appears on both purchase and sales documents.",
      color: "border-purple-500/40 bg-purple-500/5 data-[active=true]:border-purple-500 data-[active=true]:bg-purple-500/10",
      icon: "Package",
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title={plantCatalogue ? "Products" : productLabel + "s"}
        description={
          plantCatalogue
            ? "One catalogue. Finished goods, raw materials, packaging, and semi-finished goods are types on the item."
            : fmcgOrg
            ? "Product catalogue — name, barcode (product code), size, category. Set piece prices on Price tags."
            : "Manage your product catalogue, pricing and variants"
        }
        breadcrumbs={[
          { label: "Masters", href: "/master" },
          { label: plantCatalogue ? "Products" : productLabel + "s" },
        ]}
        sticky
        showCommandHint
        actions={canWriteProduct ? (
          <div className="flex items-center gap-2">
            {fmcgOrg && sfaEnrolled ? (
              <SfaBulkSyncLink
                count={selectedProductIds.length}
                onClick={() => setBulkSfaSyncOpen(true)}
              />
            ) : null}
            <Button
              variant="outline"
              onClick={() => exportProductsCsvApi((msg) => toast.error(msg))}
            >
              <Icons.Download className="mr-2 h-4 w-4" />
              Export
            </Button>
            <Button
              variant="outline"
              onClick={() => { setImportFile(null); setImportResult(null); setImportOpen(true); }}
            >
              <Icons.Upload className="mr-2 h-4 w-4" />
              Import
            </Button>
            <Button
              onClick={() => openCreateDrawer({ preferDraft: true })}
              data-tour-step="create-button"
            >
              <Icons.Plus className="mr-2 h-4 w-4" />
              {plantCatalogue
                ? itemRoleFilter
                  ? itemRoleAddLabel(itemRoleFilter)
                  : "Add product"
                : `Add ${productLabel}`}
            </Button>
          </div>
        ) : undefined
        }
      />
      <div className="p-6 space-y-4">
        {plantCatalogue ? (
          <Tabs
            value={itemRoleFilter || "all"}
            onValueChange={(value) => setRoleTab(value === "all" ? "all" : (value as ItemRole))}
          >
            <TabsList>
              <TabsTrigger value="FINISHED">Finished goods</TabsTrigger>
              <TabsTrigger value="RAW">Raw materials</TabsTrigger>
              <TabsTrigger value="PACKAGING">Packaging</TabsTrigger>
              <TabsTrigger value="SEMI">Semi-finished</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
        {canWriteProduct && hasCreateDraft && !drawerOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3">
            <div className="text-sm">
              <p className="font-medium text-foreground">Unfinished product draft</p>
              <p className="text-xs text-muted-foreground">
                Your last Add {productLabel.toLowerCase()} form was saved locally. Continue where you left off after refresh or leaving the page.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => discardCreateDraft()}>
                Discard
              </Button>
              <Button type="button" size="sm" onClick={() => openCreateDrawer({ preferDraft: true })}>
                Continue draft
              </Button>
            </div>
          </div>
        ) : null}
        {fmcgOrg && sfaEnrolled ? (
          <SfaCatalogSyncAlertBanner pending={sfaEnrollment?.catalogSyncPending} />
        ) : null}
        <DataTableToolbar
          searchPlaceholder="Name, size, or barcode"
          searchValue={search}
          onSearchChange={setSearch}
          filters={[
            {
              id: "status",
              label: "Status",
              options: [
                { label: "All", value: "" },
                { label: "Active", value: "ACTIVE" },
                { label: "Inactive", value: "INACTIVE" },
              ],
              value: statusFilter,
              onChange: (v) => setStatusFilter(v),
            },
            {
              id: "productType",
              label: "Type",
              options: [
                { label: "All types", value: "" },
                { label: "Purchased product", value: "RAW" },
                { label: "Finished product", value: "FINISHED" },
                { label: "Stock product", value: "BOTH" },
              ],
              value: productTypeFilter,
              onChange: (v) => setProductTypeFilter(v as "RAW" | "FINISHED" | "BOTH" | ""),
            },
            {
              id: "category",
              label: "Category",
              options: [
                { label: "All categories", value: "" },
                ...categories.map((c) => ({ label: categoryPathLabel(c, categories), value: c.id })),
              ],
              value: categoryFilter,
              onChange: (v) => setCategoryFilter(v),
            },
            ...(fmcgOrg
              ? [
                  {
                    id: "department",
                    label: "Department",
                    options: [
                      { label: "All departments", value: "" },
                      ...departments.map((d) => ({ label: d.name, value: d.id })),
                    ],
                    value: departmentFilter,
                    onChange: (v: string) => setDepartmentFilter(v),
                  },
                ]
              : []),
            ...(seafoodOrg
              ? [
                  {
                    id: "family",
                    label: "Product family",
                    options: [
                      { label: "All families", value: "" },
                      ...families.map((f) => ({ label: f, value: f })),
                    ],
                    value: familyFilter,
                    onChange: (v: string) => setFamilyFilter(v),
                  },
                ]
              : []),
          ]}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9">
                  <Icons.Columns3 className="mr-1.5 h-4 w-4" />
                  Stock units{stockUnitColumns.length ? ` (${stockUnitColumns.length})` : ""}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Stock columns by unit</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {[...new Set([...packUoms, ...stockUnitColumns])].length === 0 ? (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">No packs (carton, bale…) set on these products.</p>
                ) : (
                  [...new Set([...packUoms, ...stockUnitColumns])].map((uom) => (
                    <DropdownMenuItem
                      key={uom}
                      onSelect={(e: Event) => {
                        e.preventDefault();
                        toggleStockUnitColumn(uom, !stockUnitColumns.includes(uom));
                      }}
                    >
                      <Checkbox checked={stockUnitColumns.includes(uom)} className="mr-2 pointer-events-none" aria-hidden />
                      Stock in {uom}
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
        {!hasLoadedOnce ? (
          <div className="relative overflow-hidden rounded-lg border">
            <TopProgressBar active />
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-9 animate-pulse rounded bg-muted/60" />
              ))}
            </div>
          </div>
        ) : !loading && allRows.length === 0 ? (
          <EmptyState
            icon={productIcon}
            title={`No ${productLabel.toLowerCase()}s found`}
            description={canWriteProduct ? "Add your first product or adjust filters." : "No products match your filters."}
            action={canWriteProduct ? {
              label: `Add ${productLabel}`,
              onClick: () => setDrawerOpen(true),
            } : undefined}
          />
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <TopProgressBar active={loading} />
              <DataTable<ProductRow>
                data={allRows}
                columns={columns}
                onRowClick={(row) => router.push(`/master/products/${row.id}`)}
                emptyMessage={loading ? "Searching…" : `No ${productLabel.toLowerCase()}s.`}
                selectable={fmcgOrg && sfaEnrolled && canWriteProduct}
                selectedIds={selectedProductIds}
                onSelectionChange={setSelectedProductIds}
                sort={tableSort}
                onSortChange={setTableSort}
                disableClientSort={Boolean(serverSortBy)}
                className={cn(
                  "transition-opacity duration-200",
                  loading && "opacity-60",
                )} searchable={false}
              />
            </div>

            {/* Pagination — below the table */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
              <span>
                Showing {allRows.length} product{allRows.length === 1 ? "" : "s"}
                {debouncedSearch.trim() ? ` matching “${debouncedSearch.trim()}”` : ""}
                {listCursorStack.length > 0 ? ` · page ${listCursorStack.length + 1}` : ""}
              </span>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs">Show</span>
                  <Select
                    value={String(pageSize)}
                    onValueChange={(v) => setPageSize(Number(v))}
                  >
                    <SelectTrigger className="h-8 w-[72px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAGE_SIZE_OPTIONS.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-xs">per page</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading || listCursorStack.length === 0}
                    onClick={() => {
                      const stack = [...listCursorStack];
                      const prev = stack.pop()!;
                      setListCursorStack(stack);
                      setListCursor(prev);
                    }}
                  >
                    <Icons.ChevronLeft className="mr-1 h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading || !listHasMore || !listNextCursor}
                    onClick={() => {
                      if (!listNextCursor) return;
                      setListCursorStack((s) => [...s, listCursor]);
                      setListCursor(listNextCursor);
                    }}
                  >
                    Next
                    <Icons.ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Create drawer ────────────────────────────────────────────────── */}
      <EntityDrawer
        open={drawerOpen}
        onOpenChange={(o) => {
          if (!o) {
            persistCreateDraft();
          }
          setDrawerOpen(o);
        }}
        title={
          plantCatalogue
            ? createItemRole
              ? itemRoleCreateTitle(createItemRole)
              : "New product"
            : `New ${productLabel}`
        }
        description={
          fmcgOrg
            ? "Name, barcode (product code), size. Packing optional — set pieces per carton/bale/outer for this SKU."
            : step === 1
              ? "Step 1 of 2 — Product identity"
              : "Step 2 of 2 — Classification (optional)"
        }
        mode="create"
        footer={
          fmcgOrg ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  persistCreateDraft();
                  setDrawerOpen(false);
                }}
              >
                {hasCreateDraft || productCreateDraftHasContent({ ...buildCreateDraftPayload(), savedAt: "" })
                  ? "Save draft & close"
                  : "Cancel"}
              </Button>
              <Button
                onClick={() => void handleCreate()}
                disabled={
                  saving ||
                  !name.trim() ||
                  (plantCatalogue && !createItemRole) ||
                  ((plantCatalogue ? createItemRole === "FINISHED" : fmcgOrg) && !barcode.trim())
                }
              >
                {saving ? "Creating..." : "Create"}
              </Button>
            </>
          ) : step === 1 ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  persistCreateDraft();
                  setDrawerOpen(false);
                }}
              >
                {hasCreateDraft || productCreateDraftHasContent({ ...buildCreateDraftPayload(), savedAt: "" })
                  ? "Save draft & close"
                  : "Cancel"}
              </Button>
              <Button
                onClick={() => setStep(2)}
                disabled={!sku.trim() || !name.trim()}
              >
                Next
                <Icons.ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setStep(1)}>
                <Icons.ArrowLeft className="mr-2 h-4 w-4" />
                Back
              </Button>
              <Button onClick={() => void handleCreate()} disabled={saving}>
                {saving ? "Creating..." : "Create & configure"}
              </Button>
            </>
          )
        }
      >
        <form
          className="space-y-4 pr-4"
          autoComplete="off"
          onSubmit={(e) => e.preventDefault()}
        >
          {fmcgOrg ? (
              <>
                {plantCatalogue ? (
                  <div className="space-y-2">
                    <Label>Material type</Label>
                    {itemRoleFilter ? (
                      <p className="text-sm font-medium">{itemRoleLabel(itemRoleFilter)}</p>
                    ) : (
                      <div className="grid gap-2">
                        {(["FINISHED", "RAW", "PACKAGING", "SEMI"] as const).map((role) => (
                          <button
                            key={role}
                            type="button"
                            data-active={createItemRole === role}
                            className={`w-full rounded-lg border px-4 py-3 text-left text-sm ${
                              createItemRole === role
                                ? "border-primary bg-primary/10"
                                : "border-border"
                            }`}
                            onClick={() => applyRoleDefaults(role)}
                          >
                            {itemRoleLabel(role)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor="erp-product-name">Product name</Label>
                  <Input
                    id="erp-product-name"
                    name="erp-product-name"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    placeholder="e.g. BEEF MASALA 50GM (POUCH)"
                    className={CAPS_ON_PRODUCT_CLASS}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Full product description shown on lists and documents.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="erp-product-barcode">
                    Barcode{" "}
                    {(plantCatalogue ? createItemRole === "FINISHED" : true) ? (
                      <span className="text-destructive">*</span>
                    ) : null}
                  </Label>
                  <Input
                    id="erp-product-barcode"
                    name="erp-product-barcode"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    inputMode="numeric"
                    placeholder="e.g. 6161105846376"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground">
                    {plantCatalogue && createItemRole && createItemRole !== "FINISHED"
                      ? "Optional. Use it when this item has a trade barcode."
                      : "Required. The product code on the pack (EAN/UPC) — the main trade identifier."}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="erp-product-sku">SKU</Label>
                  <Input
                    id="erp-product-sku"
                    name="erp-product-sku"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    placeholder="e.g. SKU-001"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Auto-generated. Edit if you prefer your own code.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Size</Label>
                  <div className="grid grid-cols-[1fr_7rem] gap-2">
                    <Input
                      inputMode="decimal"
                      placeholder="e.g. 50 or 100"
                      value={sizeValue}
                      onChange={(e) => setSizeValue(e.target.value)}
                    />
                    <Select value={sizeUom} onValueChange={setSizeUom}>
                      <SelectTrigger>
                        <SelectValue placeholder="UOM" />
                      </SelectTrigger>
                      <SelectContent>
                        {FMCG_SIZE_UOMS.map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Preview:{" "}
                    <span className="font-medium text-foreground">
                      {composeFmcgSize(sizeValue, sizeUom) || "—"}
                    </span>
                    {" "}(e.g. 50g, 100g, 2L).
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label>Category (optional)</Label>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        asChild
                      >
                        <Link href="/master/categories">Manage</Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          setNewCategoryCode("");
                          setNewCategoryName("");
                          setCategoryCodeManual(false);
                          setAddCategoryOpen(true);
                        }}
                      >
                        <Icons.Plus className="h-3.5 w-3.5 mr-1" />
                        Add category
                      </Button>
                    </div>
                  </div>
                  <Select
                    value={categoryId || "__none__"}
                    onValueChange={(v) => setCategoryId(v === "__none__" ? "" : v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {categoryPathLabel(c, categories)} ({c.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Optional grouping (e.g. Beverages, Edible Oils). Leave as None if not needed.
                  </p>
                </div>
                {plantCatalogue && createItemRole && createItemRole !== "FINISHED" ? (
                  <div className="space-y-2">
                    <Label>Base unit of measure</Label>
                    <Select value={unit || defaultUnitForItemRole(createItemRole)} onValueChange={setUnit}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select unit" />
                      </SelectTrigger>
                      <SelectContent>
                        {uomOptions.map((code) => (
                          <SelectItem key={code} value={code}>
                            {code}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                {!plantCatalogue || createItemRole === "FINISHED" || !createItemRole ? (
                <div className="space-y-2 rounded-md border border-border/70 bg-muted/20 p-3">
                  <div>
                    <Label>Packing (optional)</Label>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Choose a unit from the UOM catalog and set how many pieces are in that pack. Leave empty if you only sell by piece.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {catalogUoms.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Add this manufacturer’s units on the{" "}
                        <Link href="/settings/uom" className="underline underline-offset-2">
                          UOM catalog
                        </Link>{" "}
                        before setting packs.
                      </p>
                    ) : createPackRows.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No packs added. Add a pack when this SKU also sells in a catalog unit such as carton or bale.
                      </p>
                    ) : (
                      createPackRows.map((row, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_100px_auto] gap-2 items-end">
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Pack name</Label>
                            <Select
                              value={row.uom || undefined}
                              onValueChange={(code) => {
                                const next = [...createPackRows];
                                next[idx] = { ...next[idx], uom: code };
                                setCreatePackRows(next);
                              }}
                            >
                              <SelectTrigger className="h-9 font-mono">
                                <SelectValue placeholder="Select unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {catalogUoms
                                  .filter(
                                    (uom) =>
                                      uom.code === row.uom ||
                                      !createPackRows.some((other, otherIdx) => otherIdx !== idx && other.uom === uom.code)
                                  )
                                  .map((uom) => (
                                    <SelectItem key={uom.code} value={uom.code}>
                                      {uom.name && uom.name.toUpperCase() !== uom.code
                                        ? `${uom.code} · ${uom.name}`
                                        : uom.code}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Pieces</Label>
                            <Input
                              type="number"
                              min={2}
                              step={1}
                              value={row.unitsPer}
                              onChange={(e) => {
                                const next = [...createPackRows];
                                next[idx] = { ...next[idx], unitsPer: e.target.value };
                                setCreatePackRows(next);
                              }}
                              placeholder="24"
                            />
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mb-0.5"
                            onClick={() =>
                              setCreatePackRows((rows) => rows.filter((_, i) => i !== idx))
                            }
                          >
                            Remove
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                  {catalogUoms.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCreatePackRows((rows) => [...rows, { uom: "", unitsPer: "" }])}
                    >
                      Add pack
                    </Button>
                  ) : null}
                </div>
                ) : null}
              </>
          ) : step === 1 ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="erp-product-sku">SKU</Label>
                  <Input
                    id="erp-product-sku"
                    name="erp-product-sku"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    placeholder="e.g. SKU-001"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Auto-suggested. Edit if needed.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="erp-product-code">Product code</Label>
                  <Input
                    id="erp-product-code"
                    name="erp-product-code"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    placeholder="00001"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Auto-suggested. Edit if needed.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="erp-product-barcode">Barcode</Label>
                  <Input
                    id="erp-product-barcode"
                    name="erp-product-barcode"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    placeholder="EAN / UPC (optional)"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="erp-product-name">Product name</Label>
                  <Input
                    id="erp-product-name"
                    name="erp-product-name"
                    autoComplete="off"
                    data-1p-ignore
                    data-lpignore="true"
                    placeholder="Product name"
                    className={CAPS_ON_PRODUCT_CLASS}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Base unit of measure</Label>
                  <Select
                    value={unit || (uomOptions[0] ?? "EA")}
                    onValueChange={(v) => setUnit(v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select unit" />
                    </SelectTrigger>
                    <SelectContent>
                      {uomOptions.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
          ) : (
            <>
              <div className="space-y-2">
                <Label>Product type</Label>
                <div className="space-y-2">
                  {typeOptions.map((opt) => {
                    const Icon = Icons[opt.icon] as React.FC<{ className?: string }>;
                    const isActive = productType === opt.value || (!productType && opt.value === "BOTH");
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        data-active={isActive}
                        className={`w-full text-left rounded-lg border px-4 py-3 transition-all ${opt.color} ${isActive ? "ring-1 ring-offset-0" : ""}`}
                        onClick={() => setProductType(opt.value)}
                      >
                        <div className="flex items-center gap-3">
                          <Icon className="h-5 w-5 shrink-0" />
                          <div>
                            <p className="text-sm font-medium">{opt.label}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                          </div>
                          {isActive && (
                            <Icons.CheckCircle2 className="ml-auto h-4 w-4 shrink-0 opacity-80" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              {seafoodOrg ? (
                <div className="space-y-2">
                  <Label>Product family (optional)</Label>
                  <Input
                    placeholder="e.g. Tilapia, Nile Perch — groups SKUs in pickers"
                    value={productFamily}
                    onChange={(e) => setProductFamily(e.target.value)}
                    list="product-family-suggestions"
                  />
                  <datalist id="product-family-suggestions">
                    {existingProductFamilies.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                  <p className="text-xs text-muted-foreground">
                    CoolCatch species / line grouping. Leave blank if not needed.
                  </p>
                </div>
              ) : null}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>Category (optional)</Label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      asChild
                    >
                      <Link href="/master/categories">Manage</Link>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        setNewCategoryCode("");
                        setNewCategoryName("");
                        setCategoryCodeManual(false);
                        setAddCategoryOpen(true);
                      }}
                    >
                      <Icons.Plus className="h-3.5 w-3.5 mr-1" />
                      Add category
                    </Button>
                  </div>
                </div>
                <Select
                  value={categoryId || "__none__"}
                  onValueChange={(v) => setCategoryId(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {categoryPathLabel(c, categories)} ({c.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Default tax code (optional)</Label>
                <Select
                  value={defaultTaxCodeId || "__none__"}
                  onValueChange={(v) => setDefaultTaxCodeId(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {taxCodes.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.code} — {t.name} ({t.rate}%)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Auto-applied when this product is added to a sales or purchase document.
                </p>
              </div>
            </>
          )}
        </form>
      </EntityDrawer>

      {/* Add category sheet */}
      <Sheet
        open={addCategoryOpen}
        onOpenChange={(o) => {
          if (!o) {
            setNewCategoryCode("");
            setNewCategoryName("");
            setCategoryCodeManual(false);
          }
          setAddCategoryOpen(o);
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Add category</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                placeholder={fmcgOrg ? "e.g. Beverages" : "e.g. Fish & Seafood"}
                value={newCategoryName}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setNewCategoryName(nextName);
                  if (!categoryCodeManual) {
                    setNewCategoryCode(
                      suggestCategoryCodeFromName(
                        nextName,
                        categories.map((c) => c.code)
                      )
                    );
                  }
                }}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Code (optional)</Label>
                {categoryCodeManual ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      setCategoryCodeManual(false);
                      setNewCategoryCode(
                        suggestCategoryCodeFromName(
                          newCategoryName,
                          categories.map((c) => c.code)
                        )
                      );
                    }}
                  >
                    Use auto
                  </Button>
                ) : null}
              </div>
              <Input
                placeholder={fmcgOrg ? "e.g. 0008 or BEV-01" : "e.g. 0008 or FISH-01"}
                value={newCategoryCode}
                onChange={(e) => {
                  // Any edit (including clear) stays manual so auto does not fight the user.
                  setCategoryCodeManual(true);
                  setNewCategoryCode(
                    normalizeCategoryCode(e.target.value, 32, { trimEnds: false })
                  );
                }}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {categoryCodeManual
                  ? "Your code — letters, digits, - and _ (e.g. 0008). Leave blank to auto on Add."
                  : "Auto-filled from the name. Edit anytime to type your own (e.g. 0008)."}
              </p>
            </div>
          </div>
          <SheetFooter>
            <Button
              variant="outline"
              onClick={() => {
                setAddCategoryOpen(false);
                setNewCategoryCode("");
                setNewCategoryName("");
                setCategoryCodeManual(false);
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={!newCategoryName.trim() || addingCategory}
              onClick={async () => {
                const nameTrim = newCategoryName.trim();
                if (!nameTrim) return;
                const codeTrim =
                  normalizeCategoryCode(newCategoryCode, 32, { trimEnds: true }) ||
                  suggestCategoryCodeFromName(
                    nameTrim,
                    categories.map((c) => c.code)
                  );
                setAddingCategory(true);
                try {
                  const { id } = await createProductCategoryApi({
                    code: codeTrim,
                    name: nameTrim,
                  });
                  setCategories((prev) => [...prev, { id, code: codeTrim, name: nameTrim }]);
                  setCategoryId(id);
                  setAddCategoryOpen(false);
                  setNewCategoryCode("");
                  setNewCategoryName("");
                  setCategoryCodeManual(false);
                  toast.success("Category added.");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to add category.");
                } finally {
                  setAddingCategory(false);
                }
              }}
            >
              {addingCategory ? "Adding..." : "Add"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleteConfirmProductId}
        onOpenChange={(open) => { if (!open) setDeleteConfirmProductId(null); }}
        title="Delete product?"
        description="This will remove the product permanently. This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteConfirmProductId) return;
          try {
            await deleteProductApi(deleteConfirmProductId);
            toast.success("Product deleted.");
            setDeleteConfirmProductId(null);
            await refreshProducts();
          } catch (err) {
            const message = err instanceof Error ? err.message : "Delete failed.";
            toast.error(
              message.includes("403") || message.toLowerCase().includes("permission")
                ? "You need admin.settings permission to delete products. Deactivating the product also removes it from price lists."
                : message
            );
          }
        }}
      />

      {/* ── Bulk import sheet ─────────────────────────────────────────────── */}
      <Sheet open={importOpen} onOpenChange={(o) => { if (!o) { setImportFile(null); setImportResult(null); setTallyPreview(null); } setImportOpen(o); }}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Import {productLabel.toLowerCase()}s</SheetTitle>
          </SheetHeader>
          <div className="space-y-5 py-4">
            {fmcgOrg ? (
              <div className="flex rounded-lg border p-1 text-sm">
                <button
                  type="button"
                  className={`flex-1 rounded-md px-2 py-1.5 ${importMode === "csv" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  onClick={() => {
                    setImportMode("csv");
                    setTallyPreview(null);
                    setImportResult(null);
                  }}
                >
                  CSV / Excel
                </button>
                <button
                  type="button"
                  className={`flex-1 rounded-md px-2 py-1.5 ${importMode === "tally" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  onClick={() => {
                    setImportMode("tally");
                    setTallyPreview(null);
                    setImportResult(null);
                  }}
                >
                  Tally stock group
                </button>
              </div>
            ) : null}

            <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground space-y-2">
              {importMode === "tally" && fmcgOrg ? (
                <>
                  <p className="font-medium text-foreground">Tally Stock Group Summary</p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Titles are parents: <span className="font-medium text-foreground">Finished Goods</span>, <span className="font-medium text-foreground">Packaging Material</span>, <span className="font-medium text-foreground">Raw Material</span>.</li>
                    <li>Next allowlisted name is the category — e.g. CANDY KENYA, CARTON. Flavour/chemical Tally groups stay as products, not categories.</li>
                    <li>Barcode and grammage are extracted onto the product — <code>100 GMS</code> → <code>100g</code>, trailing <code>(616…)</code> → barcode.</li>
                    <li>Category rollups (CARTON + 48438) and junk (DEACTIVE, DELIVERY FEE) are not products.</li>
                    <li>Preview first. Ask Gaia to suggest extra skips; you confirm before Import.</li>
                    <li>PCS / CTN closing qty sets carton pieces only — no opening stock.</li>
                  </ul>
                </>
              ) : (
              <>
              <p className="font-medium text-foreground">Columns</p>
              {fmcgOrg ? (
                <ul className="list-disc pl-4 space-y-1">
                  <li><span className="font-medium text-foreground">name</span> <span className="text-red-500">(required)</span> — product name / description.</li>
                  <li><span className="font-medium text-foreground">barcode</span> <span className="text-red-500">(required)</span> — product code on the pack (EAN), e.g. <code>6161105846376</code>.</li>
                  <li><span className="font-medium text-foreground">sku</span> — optional; auto-generated as <code>SKU-001</code> if omitted.</li>
                  <li><span className="font-medium text-foreground">size</span> — e.g. <code>50g</code>, <code>100g</code>, <code>2L</code>.</li>
                  <li><span className="font-medium text-foreground">category</span> — optional; created if new.</li>
                  <li><span className="font-medium text-foreground">carton (optional)</span> — pieces in one carton for this SKU (e.g. <code>24</code>). Varies by product; leave blank if unused.</li>
                  <li><span className="font-medium text-foreground">bale (optional)</span> — pieces in one bale for this SKU.</li>
                  <li><span className="font-medium text-foreground">outer (optional)</span> — pieces in one outer for this SKU.</li>
                </ul>
              ) : (
                <ul className="list-disc pl-4 space-y-1">
                  <li><span className="font-medium text-foreground">code</span> <span className="text-red-500">(required)</span> — unique identity. Numbers (<code>00001</code>) or text (<code>FISH-TIL</code>).</li>
                  <li><span className="font-medium text-foreground">name</span> <span className="text-red-500">(required)</span> — the product name.</li>
                  <li><span className="font-medium text-foreground">baseUom</span> — KG, EA, L… Defaults to EA.</li>
                  <li><span className="font-medium text-foreground">productType</span> — Purchased / Finished / Stock product.</li>
                  <li><span className="font-medium text-foreground">category</span> — optional (e.g. Fish).</li>
                  <li><span className="font-medium text-foreground">productFamily</span> — optional CoolCatch line (e.g. Tilapia).</li>
                </ul>
              )}
              <p className="pt-1">
                {fmcgOrg ? (
                  <>
                    Type is Finished; stock base is PCS. Pack counts are per product (no company default) — set carton/bale/outer when you sell in those packs, or add them later on the product Packs tab.
                    Re-upload the same <span className="font-medium text-foreground">barcode</span> to update.
                    {" "}Set piece prices on Price tags after import. Sales orders in a pack UOM cannot convert to a delivery note until that pack&apos;s piece count is set.
                  </>
                ) : (
                  <>
                    Re-upload the same <span className="font-medium text-foreground">code</span> to update.
                    {" "}No price needed — set prices via price lists.
                  </>
                )}
              </p>
              </>
              )}
            </div>

            {importMode !== "tally" ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed p-3">
              <div className="flex items-center gap-2 text-sm">
                <Icons.FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">Need the format?</span>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm">
                    <Icons.Download className="mr-2 h-3.5 w-3.5" />
                    Template
                    <Icons.ChevronDown className="ml-1.5 h-3.5 w-3.5 opacity-70" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => {
                      void (async () => {
                        const ok = await downloadProductsTemplateAsFormatApi("xlsx", {
                          fmcg: fmcgOrg,
                        });
                        if (ok) {
                          toast.success("Excel template downloaded — open it in Microsoft Excel.");
                        } else {
                          toast.error("Excel download failed.");
                        }
                      })();
                    }}
                  >
                    <Icons.FileSpreadsheet className="mr-2 h-4 w-4" />
                    Microsoft Excel (.xlsx)
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      void (async () => {
                        const ok = await downloadProductsTemplateAsFormatApi("csv", {
                          fmcg: fmcgOrg,
                        });
                        if (ok) {
                          toast.success("CSV template downloaded — open it in Excel or Google Sheets.");
                        } else {
                          toast.error("CSV download failed.");
                        }
                      })();
                    }}
                  >
                    <Icons.FileText className="mr-2 h-4 w-4" />
                    CSV (Google Sheets)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_IMPORT}
              className="hidden"
              onChange={(e) => pickImportFile(e.target.files?.[0] ?? null)}
            />

            {/* Drag & drop zone */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                pickImportFile(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`w-full rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
                dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/30"
              }`}
            >
              {importFile ? (
                <div className="flex flex-col items-center gap-1">
                  <Icons.FileCheck2 className="h-8 w-8 text-primary" />
                  <p className="text-sm font-medium text-foreground">{importFile.name}</p>
                  <p className="text-xs text-muted-foreground">{(importFile.size / 1024).toFixed(1)} KB · click to change</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <Icons.UploadCloud className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium text-foreground">Drag &amp; drop your file here</p>
                  <p className="text-xs text-muted-foreground">
                    {importMode === "tally" ? "or click to browse · Tally .XLS or .XLSX" : "or click to browse · CSV, XLSX or XLS"}
                  </p>
                </div>
              )}
            </button>
            <p className="text-xs text-muted-foreground text-center">
              {importMode === "tally"
                ? "Uses the Stock Group Summary sheet as-is (name + size + pack type, barcode, carton)."
                : "Excel files are converted automatically — no need to save as CSV first."}
            </p>

            {importing && (
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <p className="font-medium text-foreground">
                    {importProgressLabel ?? "Importing…"}
                  </p>
                  {importProgress && importProgress.total > 0 ? (
                    <span className="tabular-nums text-xs text-muted-foreground">
                      {importProgressPercent}%
                    </span>
                  ) : null}
                </div>
                <Progress value={importProgressPercent} className="h-2" />
                <p className="text-xs text-muted-foreground">
                  Keep this sheet open — large files import in batches.
                </p>
              </div>
            )}

            {tallyPreview && (
              <div className="space-y-2 rounded-lg border p-3 text-sm">
                <p className="font-medium text-foreground">
                  Preview: {tallyPreview.skuCount} SKUs · {tallyPreview.wouldCreate} new · {tallyPreview.wouldUpdate} existing
                </p>
                <p className="text-xs text-muted-foreground">
                  {tallyPreview.categories.length} categor{tallyPreview.categories.length === 1 ? "y" : "ies"} / subcategor{tallyPreview.categories.length === 1 ? "y" : "ies"}
                  {tallyPreview.categories.length > 0
                    ? `: ${tallyPreview.categories
                        .slice(0, 12)
                        .map((c) => (c.parent ? `${c.parent} › ${c.name}` : c.name))
                        .join(", ")}${tallyPreview.categories.length > 12 ? "…" : ""}`
                    : ""}
                </p>
                {(tallyPreview.previewSkus?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-foreground">Extracted barcode + size</p>
                    <ul className="max-h-40 overflow-y-auto text-xs text-muted-foreground space-y-1">
                      {tallyPreview.previewSkus!.slice(0, 40).map((s) => (
                        <li key={s.row}>
                          {s.path} · {s.name}
                          {s.barcode ? ` · ${s.barcode}` : " · no barcode"}
                          {s.size ? ` · ${s.size}` : " · no size"}
                        </li>
                      ))}
                      {tallyPreview.previewSkus!.length > 40 ? (
                        <li>…and {tallyPreview.previewSkus!.length - 40} more</li>
                      ) : null}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={gaiaReviewing || importing}
                    onClick={() => void handleGaiaReview()}
                  >
                    {gaiaReviewing ? "Gaia reviewing…" : "Ask Gaia to review"}
                  </Button>
                  {tallyExcludeRows.length > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {tallyExcludeRows.length} row{tallyExcludeRows.length === 1 ? "" : "s"} excluded
                    </span>
                  ) : null}
                </div>
                {(tallyPreview.askGaia?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-amber-600">
                      {tallyPreview.askGaia!.length} ambiguous — tick to skip
                    </p>
                    <ul className="max-h-40 overflow-y-auto space-y-1">
                      {tallyPreview.askGaia!.slice(0, 60).map((s) => {
                        const gaiaNote = gaiaExcludeNotes.find((n) => n.row === s.row);
                        return (
                          <li key={s.row} className="flex items-start gap-2 text-xs">
                            <Checkbox
                              checked={tallyExcludeRows.includes(s.row)}
                              onCheckedChange={(v) => toggleTallyExclude(s.row, v === true)}
                              className="mt-0.5"
                            />
                            <span>
                              Row {s.row}: {s.name}
                              {s.path ? ` · ${s.path}` : ""}
                              {s.reviewReason ? ` — ${s.reviewReason}` : ""}
                              {gaiaNote ? ` — Gaia: ${gaiaNote.reason}` : ""}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {gaiaExcludeNotes.filter((n) => !(tallyPreview.askGaia ?? []).some((s) => s.row === n.row)).length > 0 && (
                  <ul className="max-h-24 overflow-y-auto space-y-1 text-xs text-muted-foreground">
                    {gaiaExcludeNotes
                      .filter((n) => !(tallyPreview.askGaia ?? []).some((s) => s.row === n.row))
                      .map((n) => (
                        <li key={n.row} className="flex items-start gap-2">
                          <Checkbox
                            checked={tallyExcludeRows.includes(n.row)}
                            onCheckedChange={(v) => toggleTallyExclude(n.row, v === true)}
                            className="mt-0.5"
                          />
                          <span>Row {n.row}: Gaia — {n.reason}</span>
                        </li>
                      ))}
                  </ul>
                )}
                {(tallyPreview.missingBarcode?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-amber-600">
                        {tallyPreview.missingBarcode!.length} without barcode (will still import)
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => downloadMissingBarcodeCsv(tallyPreview.missingBarcode!)}
                      >
                        Download list
                      </Button>
                    </div>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground max-h-40 overflow-y-auto">
                      {tallyPreview.missingBarcode!.slice(0, 80).map((s, idx) => (
                        <li key={idx}>
                          Row {s.row}: {s.name}
                          {s.subcategory || s.category ? ` · ${s.subcategory ? `${s.category} › ${s.subcategory}` : s.category}` : ""}
                        </li>
                      ))}
                      {tallyPreview.missingBarcode!.length > 80 ? (
                        <li>…and {tallyPreview.missingBarcode!.length - 80} more in the CSV</li>
                      ) : null}
                    </ul>
                  </div>
                )}
                {(tallyPreview.skipped?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-red-600">{tallyPreview.skipped!.length} will be skipped</p>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground max-h-40 overflow-y-auto">
                      {tallyPreview.skipped!.map((s, idx) => (
                        <li key={idx}>Row {s.row}{s.code ? ` (${s.code})` : ""}: {s.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {importResult && (
              <div className="space-y-2 rounded-lg border p-3 text-sm">
                <p className="font-medium text-foreground">
                  Result: {importResult.imported} imported
                  {typeof importResult.created === "number" ? ` · ${importResult.created} new` : ""}
                  {typeof importResult.updated === "number" ? ` · ${importResult.updated} updated` : ""}
                </p>
                {(importResult.categoriesCreated?.length ?? 0) > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Created {importResult.categoriesCreated!.length} new categor{importResult.categoriesCreated!.length === 1 ? "y" : "ies"}: {importResult.categoriesCreated!.join(", ")}
                  </p>
                )}
                {(importResult.missingBarcode?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-amber-600">
                        {importResult.missingBarcode!.length} imported without barcode
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => downloadMissingBarcodeCsv(importResult.missingBarcode!)}
                      >
                        Download list
                      </Button>
                    </div>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground max-h-40 overflow-y-auto">
                      {importResult.missingBarcode!.slice(0, 80).map((s, idx) => (
                        <li key={idx}>
                          Row {s.row}: {s.name}
                          {s.subcategory || s.category ? ` · ${s.subcategory ? `${s.category} › ${s.subcategory}` : s.category}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {(importResult.skipped?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-red-600">{importResult.skipped!.length} skipped</p>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground max-h-40 overflow-y-auto">
                      {importResult.skipped!.map((s, idx) => (
                        <li key={idx}>Row {s.row}{s.code ? ` (${s.code})` : ""}: {s.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {(importResult.warnings?.length ?? 0) > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium text-amber-600">{importResult.warnings!.length} warning{importResult.warnings!.length === 1 ? "" : "s"}</p>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground max-h-40 overflow-y-auto">
                      {importResult.warnings!.map((w, idx) => (
                        <li key={idx}>Row {w.row}{w.code ? ` (${w.code})` : ""}: {w.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
          <SheetFooter>
            <Button
              variant="outline"
              disabled={importing}
              onClick={() => {
                setImportFile(null);
                setImportResult(null);
                setTallyPreview(null);
                setTallyExcludeRows([]);
                setGaiaExcludeNotes([]);
                setImportProgress(null);
                setImportOpen(false);
              }}
            >
              {importResult ? "Close" : "Cancel"}
            </Button>
            {importMode === "tally" ? (
              <Button
                variant="outline"
                disabled={!importFile || importing}
                onClick={() => void handleTallyPreview()}
              >
                {importing && !tallyPreview ? "Previewing..." : "Preview"}
              </Button>
            ) : null}
            <Button disabled={!importFile || importing} onClick={() => void handleImport()}>
              {importing
                ? importProgress && importProgress.total > 0
                  ? `${importProgress.done}/${importProgress.total}`
                  : "Importing..."
                : importResult
                  ? "Import again"
                  : "Import"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {fmcgOrg && sfaEnrolled ? (
        <SfaBulkSyncSheet
          productIds={selectedProductIds}
          open={bulkSfaSyncOpen}
          onOpenChange={setBulkSfaSyncOpen}
          onSynced={async () => {
            setSelectedProductIds([]);
            await refreshProducts();
          }}
        />
      ) : null}
    </PageShell>
  );
}
