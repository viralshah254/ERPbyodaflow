import { apiRequest, requireLiveApi } from "@/lib/api/client";
import type { SalesDocRow } from "@/lib/types/sales";

type BackendSalesDoc = {
  id: string;
  number: string;
  date: string;
  createdAt?: string;
  party?: string;
  partyId?: string;
  total?: number;
  currency?: string;
  exchangeRate?: number;
  status?: string;
  cuInvoiceNumber?: string;
  orderChannel?: string;
  reference?: string;
  externalSource?: string;
  odaflowChannel?: string;
  odaflowOrderTitle?: string;
  odaflowSalesRepName?: string;
  odaflowSourcePdfUrl?: string;
  salesRepName?: string;
  salesRepId?: string;
  routeName?: string;
  routeId?: string;
  sourceWarehouse?: string;
  sourceWarehouseId?: string;
  shipTo?: string;
};

export type SalesOrderListFilterOptions = {
  routes: { id: string; name: string }[];
  warehouses: { id: string; name: string }[];
  salesReps: { id: string; name: string }[];
};

type SalesDocType = "quote" | "sales-order" | "delivery-note" | "invoice" | "credit-note";

function mapSalesDoc(item: BackendSalesDoc): SalesDocRow {
  return {
    id: item.id,
    number: item.number,
    date: item.date?.slice(0, 10) ?? "",
    createdAt:
      typeof item.createdAt === "string"
        ? item.createdAt
        : item.createdAt != null
          ? String(item.createdAt)
          : undefined,
    party: item.party ?? item.partyId,
    partyId: item.partyId,
    total: item.total ?? 0,
    currency: item.currency,
    exchangeRate: item.exchangeRate,
    status: item.status ?? "DRAFT",
    cuInvoiceNumber: item.cuInvoiceNumber,
    orderChannel: item.orderChannel,
    reference: item.reference,
    externalSource: item.externalSource,
    odaflowChannel: item.odaflowChannel,
    odaflowOrderTitle: item.odaflowOrderTitle,
    odaflowSalesRepName: item.odaflowSalesRepName,
    odaflowSourcePdfUrl: item.odaflowSourcePdfUrl,
    salesRepName: item.salesRepName,
    salesRepId: item.salesRepId,
    routeName: item.routeName,
    routeId: item.routeId,
    sourceWarehouse: item.sourceWarehouse,
    sourceWarehouseId: item.sourceWarehouseId,
    shipTo: item.shipTo,
  };
}

export function fetchSalesOrderListFiltersApi() {
  requireLiveApi("Sales order filters");
  return apiRequest<SalesOrderListFilterOptions>("/api/sales/orders/filter-options");
}

export type SalesDocumentsPageResult = {
  items: SalesDocRow[];
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
  /** Server-owned row counts for the list pager. */
  pageSizeOptions?: number[];
  /** Matching rows across every page, when the list endpoint counts them. */
  totalCount?: number;
};

const SALES_AGGREGATE_CAP = 2000;

function endpointFor(type: SalesDocType): string {
  if (type === "quote") return "/api/sales/quotes";
  if (type === "sales-order") return "/api/sales/orders";
  if (type === "delivery-note") return "/api/sales/deliveries";
  if (type === "credit-note") return "/api/sales/credit-notes";
  return "/api/sales/invoices";
}

export type FetchSalesDocumentsPageOpts = {
  limit?: number;
  cursor?: string;
  search?: string;
  status?: string;
  /** Comma-separated channel codes, e.g. WHATSAPP,COOLCATCH_WA */
  orderChannels?: string;
  /** FMCG channel. email_lpo, direct, distributor, or van_sales. */
  sfaIntake?: "email_lpo" | "direct" | "distributor" | "van_sales";
  /** Delivery route warehouse. */
  routeId?: string;
  /** Store the order is picked from. */
  warehouseId?: string;
  /** Sales rep id stored on the order. */
  salesRepId?: string;
  /** Sales rep name, matched when the order has no id. */
  salesRep?: string;
  /** Created-at day in Nairobi (YYYY-MM-DD). */
  createdFrom?: string;
  createdTo?: string;
  /** Server list sort column (matches table header ids). */
  sortBy?: string;
  sortDir?: "asc" | "desc";
};

export async function fetchSalesDocumentsPageApi(
  type: SalesDocType,
  opts?: FetchSalesDocumentsPageOpts
): Promise<SalesDocumentsPageResult> {
  requireLiveApi("Sales documents");
  const params = new URLSearchParams();
  const lim = opts?.limit != null ? Math.min(Math.max(opts.limit, 1), 100) : 50;
  params.set("limit", String(lim));
  if (opts?.cursor != null && opts.cursor !== "") params.set("cursor", opts.cursor);
  if (opts?.search?.trim()) params.set("search", opts.search.trim());
  if (opts?.status?.trim()) params.set("status", opts.status.trim());
  if (opts?.orderChannels?.trim()) params.set("orderChannels", opts.orderChannels.trim());
  if (opts?.sfaIntake) params.set("sfaIntake", opts.sfaIntake);
  if (opts?.routeId?.trim()) params.set("routeId", opts.routeId.trim());
  if (opts?.warehouseId?.trim()) params.set("warehouseId", opts.warehouseId.trim());
  if (opts?.salesRepId?.trim()) params.set("salesRepId", opts.salesRepId.trim());
  if (opts?.salesRep?.trim()) params.set("salesRep", opts.salesRep.trim());
  if (opts?.createdFrom?.trim()) params.set("createdFrom", opts.createdFrom.trim());
  if (opts?.createdTo?.trim()) params.set("createdTo", opts.createdTo.trim());
  if (opts?.sortBy?.trim()) params.set("sortBy", opts.sortBy.trim());
  if (opts?.sortDir === "asc" || opts?.sortDir === "desc") params.set("sortDir", opts.sortDir);
  const payload = await apiRequest<{
    items: BackendSalesDoc[];
    limit?: number;
    offset?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
    pageSizeOptions?: number[];
    totalCount?: number;
  }>(endpointFor(type), { params });
  const limit = typeof payload.limit === "number" ? payload.limit : lim;
  const offset =
    typeof payload.offset === "number"
      ? payload.offset
      : opts?.cursor != null && opts.cursor !== ""
        ? Number(opts.cursor) || 0
        : 0;
  const items = (payload.items ?? []).map(mapSalesDoc);
  const hasMore =
    typeof payload.hasMore === "boolean" ? payload.hasMore : items.length === limit && limit > 0;
  let nextCursor: string | null;
  if (payload.nextCursor !== undefined && payload.nextCursor !== null && String(payload.nextCursor) !== "") {
    nextCursor = String(payload.nextCursor);
  } else if (hasMore) {
    nextCursor = String(offset + items.length);
  } else {
    nextCursor = null;
  }
  const pageSizeOptions = Array.isArray(payload.pageSizeOptions)
    ? payload.pageSizeOptions.filter((n) => typeof n === "number" && n > 0)
    : undefined;
  const totalCount =
    typeof payload.totalCount === "number" && Number.isFinite(payload.totalCount) && payload.totalCount >= 0
      ? payload.totalCount
      : undefined;
  return { items, limit, offset, hasMore, nextCursor, pageSizeOptions, totalCount };
}

export async function fetchSalesDocumentsApi(type: SalesDocType): Promise<SalesDocRow[]> {
  const rows: SalesDocRow[] = [];
  let cursor: string | undefined;
  while (rows.length < SALES_AGGREGATE_CAP) {
    const page = await fetchSalesDocumentsPageApi(type, { limit: 100, cursor });
    rows.push(...page.items);
    if (!page.hasMore || !page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return rows;
}
