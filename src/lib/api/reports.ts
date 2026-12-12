import { type ExportHistoryRow, type ScheduledReportRow, type SavedViewRow } from "@/lib/types/reports";
import { apiRequest, downloadFile, downloadTextFile, isApiConfigured, requireLiveApi } from "./client";

/** Download WHT certificate for tax compliance (Kenya). */
export function downloadWhtCertificateApi(
  params?: { dateFrom?: string; dateTo?: string },
  onError?: (message: string) => void
): void {
  if (!isApiConfigured()) {
    onError?.("API not configured.");
    return;
  }
  const search = new URLSearchParams();
  if (params?.dateFrom) search.set("dateFrom", params.dateFrom);
  if (params?.dateTo) search.set("dateTo", params.dateTo);
  search.set("format", "csv");
  void downloadFile(
    `/api/reports/wht-certificate?${search.toString()}`,
    "wht-certificate.csv",
    onError ?? (() => undefined)
  );
}

type BackendReportLibraryItem = {
  id: string;
  name: string;
  description?: string;
  category?: string;
};

type BackendSavedView = {
  id: string;
  name: string;
};

type BackendScheduledReport = {
  id: string;
  reportId: string;
  name?: string;
  cron?: string;
  recipients?: string[];
  isActive: boolean;
  lastRunAt?: string;
  createdAt?: string;
};

export async function fetchScheduledReportsApi(): Promise<ScheduledReportRow[]> {
  requireLiveApi("Scheduled reports");
  const data = await apiRequest<{ items: BackendScheduledReport[] }>("/api/reports/scheduled");
  return data.items.map((item) => ({
    id: item.id,
    name: item.name ?? item.reportId,
    reportType: item.reportId,
    frequency: item.cron?.includes("day")
      ? "daily"
      : item.cron?.includes("week")
        ? "weekly"
        : "monthly",
    nextRun: item.lastRunAt ?? item.createdAt ?? new Date().toISOString(),
    recipients: (item.recipients ?? []).join(", "),
    enabled: item.isActive,
  }));
}

export async function fetchSavedReportViewsApi(): Promise<SavedViewRow[]> {
  requireLiveApi("Saved report views");
  const data = await apiRequest<{ items: BackendSavedView[] }>("/api/reports/saved");
  return data.items.map((item) => ({
    id: item.id,
    name: item.name,
    reportType: "saved-view",
    filters: "Saved backend view",
    lastRun: "—",
  }));
}

export async function fetchReportLibraryApi(): Promise<Array<{ id: string; name: string; description: string; category: string }>> {
  requireLiveApi("Report library");
  const data = await apiRequest<{ items: BackendReportLibraryItem[] }>("/api/reports");
  return data.items.map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description ?? item.name,
    category: item.category ?? (item.id.includes("commission") ? "sales" : "finance"),
  }));
}

type BackendReportExport = {
  id: string;
  reportId: string;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  createdAt: string;
  completedAt?: string;
};

type BackendReportExportDetail = {
  id: string;
  reportId: string;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  createdAt: string;
  completedAt?: string;
  result?: unknown;
  errorMessage?: string;
};

function mapExportStatus(status: BackendReportExport["status"]): ExportHistoryRow["status"] {
  if (status === "COMPLETED") return "completed";
  if (status === "FAILED") return "failed";
  return "pending";
}

export async function fetchReportExportsApi(): Promise<ExportHistoryRow[]> {
  requireLiveApi("Report exports");
  const data = await apiRequest<{ items: BackendReportExport[] }>("/api/reports/exports");
  return data.items.map((item) => ({
    id: item.id,
    name: item.reportId,
    format: "csv",
    createdAt: item.createdAt,
    status: mapExportStatus(item.status),
    size: item.completedAt ? "Generated" : undefined,
  }));
}

export async function runReportExportApi(reportId = "vat-summary"): Promise<void> {
  requireLiveApi("Run report export");
  await apiRequest("/api/reports/run", {
    method: "POST",
    body: { reportId },
  });
}

export async function scheduleReportApi(payload: {
  reportId: string;
  name?: string;
  cron?: string;
  recipients?: string[];
}): Promise<{ id: string; reportId: string }> {
  requireLiveApi("Schedule report");
  return apiRequest<{ id: string; reportId: string }>("/api/reports/schedule", {
    method: "POST",
    body: payload,
  });
}

export async function fetchVatSummaryApi(input?: { dateFrom?: string; dateTo?: string }): Promise<{
  dateFrom?: string;
  dateTo?: string;
  totalVat: number;
  nonrecoverableVat?: number; unconfirmedInputVat?: number; outputVat: number; inputVat: number; netVat: number; billCount: number; unsignedCount: number; note: string;
  rows: Array<{ id: string; type: string; number: string; date: string; side: string; gross: number; tax: number; cuNumber: string }>;
  /** Every VAT row in the range; `rows` holds the newest of them (up to 1,000). */
  rowCount?: number;
  invoiceCount: number;
}> {
  requireLiveApi("VAT summary");
  const params = new URLSearchParams();
  if (input?.dateFrom) params.set("dateFrom", input.dateFrom);
  if (input?.dateTo) params.set("dateTo", input.dateTo);
  const result = await apiRequest<Awaited<ReturnType<typeof fetchVatSummaryApi>> & { calculationVersion?: string }>("/api/reports/vat-summary", { params });
  if (result.calculationVersion !== "source-tax-events-v2" || !Array.isArray(result.rows)) throw new Error("The connected server needs the tax reporting update before a verified VAT summary is available.");
  return result;
}

export async function fetchWhtSummaryApi(input?: { dateFrom?: string; dateTo?: string }): Promise<{
  dateFrom?: string;
  dateTo?: string;
  totalWht: number;
  billCount: number;
}> {
  requireLiveApi("WHT summary");
  const params = new URLSearchParams();
  if (input?.dateFrom) params.set("dateFrom", input.dateFrom);
  if (input?.dateTo) params.set("dateTo", input.dateTo);
  const result = await apiRequest<Awaited<ReturnType<typeof fetchWhtSummaryApi>> & { calculationVersion?: string }>("/api/reports/wht-summary", { params });
  if (result.calculationVersion !== "withholding-deductions-v1") throw new Error("The connected server needs the withholding register update before a verified WHT summary is available.");
  return result;
}

export type CommissionReconciliationRow = {
  runId: string;
  runNumber: string;
  periodStart: string;
  periodEnd: string;
  runStatus: string;
  salesBase: number;
  commissionAmount: number;
  topUpAmount: number;
  totalPayout: number;
  commissionJournalId: string | null;
  topUpJournalIds: string[];
  paymentSettlementStatus: string;
};

export async function fetchCommissionReconciliationApi(input?: {
  dateFrom?: string;
  dateTo?: string;
  status?: "DRAFT" | "POSTED" | "ALL";
}): Promise<CommissionReconciliationRow[]> {
  requireLiveApi("Commission reconciliation");
  const params = new URLSearchParams();
  if (input?.dateFrom) params.set("dateFrom", input.dateFrom);
  if (input?.dateTo) params.set("dateTo", input.dateTo);
  if (input?.status && input.status !== "ALL") params.set("status", input.status);
  const payload = await apiRequest<{ items: CommissionReconciliationRow[] }>("/api/reports/cool-catch/commission-reconciliation", {
    params,
  });
  return payload.items ?? [];
}

export function downloadCommissionReconciliationCsvApi(onError: (message: string) => void): void {
  requireLiveApi("Commission reconciliation export");
  downloadFile("/api/reports/cool-catch/commission-reconciliation?format=csv", "commission-reconciliation.csv", onError);
}

export function downloadTaxSummaryCsvApi(
  reportId: "vat-summary" | "wht-summary",
  filename: string,
  onError: (message: string) => void,
  range?: { dateFrom?: string; dateTo?: string }
): void {
  requireLiveApi(`${reportId} export`);
  const params = new URLSearchParams({ format: "csv" });
  if (range?.dateFrom) params.set("dateFrom", range.dateFrom);
  if (range?.dateTo) params.set("dateTo", range.dateTo);
  // The VAT summary page has already loaded this range, so only the WHT export checks the server first.
  void (reportId === "vat-summary" ? Promise.resolve() : fetchWhtSummaryApi(range))
    .then(() => downloadFile(`/api/reports/${reportId}?${params}`, filename, onError))
    .catch((error) => onError(error instanceof Error ? error.message : "Tax report is unavailable."));
}

export type BatchCostingRow = {
  grnId: string;
  grnNumber?: string;
  date?: string;
  poNumber?: string;
  purchaseCurrency: string;
  products: string;
  receivedKg: number;
  poValueKes: number;
  landedCostsKes: number;
  processingCostsKes: number;
  transferCostKes: number;
  totalLandedCostKes: number;
  costPerKgRaw: number | null;
  outputPrimaryKg: number | null;
  costPerKgProcessed: number | null;
  recommendedSellPricePerKg: number | null;
  hasLandedCostAllocation: boolean;
  hasProcessingCostAllocation: boolean;
  hasYieldData: boolean;
};

export async function fetchBatchCostingReportApi(input?: {
  dateFrom?: string;
  dateTo?: string;
  margin?: number;
}): Promise<{ items: BatchCostingRow[]; margin: number; total: number }> {
  requireLiveApi("Batch costing report");
  const params = new URLSearchParams();
  if (input?.dateFrom) params.set("dateFrom", input.dateFrom);
  if (input?.dateTo) params.set("dateTo", input.dateTo);
  if (input?.margin != null) params.set("margin", String(input.margin));
  return apiRequest<{ items: BatchCostingRow[]; margin: number; total: number }>(
    "/api/reports/batch-costing",
    { params }
  );
}

export type BatchCostSummary = {
  grnId: string;
  grnNumber: string;
  poNumber?: string;
  receivedKg: number;
  purchaseCurrency: string;
  fxRate: number;
  totalLandedCostKes: number;
  perKg: number | null;
  hasLandedCostAllocation: boolean;
  hasProcessingCostAllocation: boolean;
  productLines: Array<{
    productId: string;
    name: string;
    weightKg: number;
  }>;
};

export async function fetchBatchCostSummaryApi(grnId: string): Promise<BatchCostSummary> {
  requireLiveApi("Batch cost summary");
  return apiRequest<BatchCostSummary>(
    `/api/inventory/batch-cost-summary?grnId=${encodeURIComponent(grnId)}`
  );
}

export function downloadBatchCostingCsvApi(
  input: { dateFrom?: string; dateTo?: string; margin?: number },
  onError: (message: string) => void
): void {
  requireLiveApi("Batch costing CSV export");
  const params = new URLSearchParams({ format: "csv" });
  if (input.dateFrom) params.set("dateFrom", input.dateFrom);
  if (input.dateTo) params.set("dateTo", input.dateTo);
  if (input.margin != null) params.set("margin", String(input.margin));
  downloadFile(`/api/reports/batch-costing?${params.toString()}`, "batch-costing.csv", onError);
}

export async function downloadReportExportApi(row: ExportHistoryRow): Promise<void> {
  requireLiveApi("Report export detail");
  const detail = await apiRequest<BackendReportExportDetail>(`/api/reports/export/${row.id}`);
  downloadTextFile(
    `${detail.reportId}-${detail.id}.json`,
    JSON.stringify(
      {
        reportId: detail.reportId,
        createdAt: detail.createdAt,
        completedAt: detail.completedAt,
        result: detail.result,
        errorMessage: detail.errorMessage,
      },
      null,
      2
    ),
    "application/json;charset=utf-8"
  );
}
