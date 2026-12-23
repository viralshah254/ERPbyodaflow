"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  LIST_PAGE_BODY_CLASS,
  LIST_PAGE_SHELL_CLASS,
  LIST_TABLE_SURFACE_CLASS,
  PageShell,
} from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { KraSigningBadge } from "@/components/kra/KraSigningBadge";
import {
  fetchIncotexMonitorApi,
  retryIncotexQueueApi,
  type CustomerPinFilter,
  type IncotexMonitorRow,
  type IncotexMonitorStatusFilter,
} from "@/lib/api/incotex";
import { retryEtimsQueueApi, retryKraDocumentApi, retryKraQueueApi } from "@/lib/api/kra-integration";
import { formatMoney } from "@/lib/money";
import {
  docTypeLabel,
  canRetryKraSigning,
  kraRetryButtonLabel,
  type IncotexSignableDocType,
} from "@/lib/kra/kra-signing";
import { TablePagination } from "@/components/ui/table-pagination";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KraPurchaseCuPanel } from "@/components/kra/KraPurchaseCuPanel";
import { downloadCsv } from "@/lib/export/csv";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import { toast } from "sonner";
import * as Icons from "lucide-react";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 400;
const EXPORT_PAGE_SIZE = 500;
const EXPORT_MAX_ROWS = 20_000;

const KRA_STATUS_LABEL: Record<string, string> = {
  pending: "In queue",
  signed: "Signed",
  failed: "Declined",
  skipped: "Skipped",
};

type MonitorTab = "sales" | "purchases";

const STATUS_OPTIONS = [
  { label: "All", value: "all" },
  { label: "Not sent", value: "not_sent" },
  { label: "In queue", value: "pending" },
  { label: "Signed", value: "signed" },
  { label: "Declined", value: "failed" },
  { label: "Skipped", value: "skipped" },
];

const TYPE_OPTIONS = [
  { label: "All types", value: "all" },
  { label: "Invoices", value: "invoice" },
  { label: "Credit notes", value: "credit-note" },
  { label: "Debit notes", value: "debit-note" },
];

const PROVIDER_OPTIONS = [
  { label: "All providers", value: "all" },
  { label: "Incotex", value: "incotex" },
  { label: "eTIMS OSCU", value: "etims_oscu" },
];

export default function KraSigningMonitorPage() {
  const router = useRouter();
  const canSales = useHasPermission("finance.read", "sales.invoices.read");
  const canPurchases = useHasPermission("purchasing.bills.read");
  const [tab, setTab] = React.useState<MonitorTab>("sales");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [exporting, setExporting] = React.useState(false);

  // /finance/kra-signing?tab=purchases (old KRA CU numbers links) opens the purchases tab.
  React.useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab");
    if (wanted === "purchases" && canPurchases) setTab("purchases");
    else if (!canSales && canPurchases) setTab("purchases");
  }, [canSales, canPurchases]);

  const [statusFilter, setStatusFilter] = React.useState("all");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [providerFilter, setProviderFilter] = React.useState("all");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [customerPinEnabled, setCustomerPinEnabled] = React.useState(false);
  const [pinFilter, setPinFilter] = React.useState<CustomerPinFilter>("all");
  const [rows, setRows] = React.useState<IncotexMonitorRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [pageOffset, setPageOffset] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [retryingId, setRetryingId] = React.useState<string | null>(null);
  const [retryingQueue, setRetryingQueue] = React.useState(false);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const monitorQuery = React.useMemo(() => ({
    status: statusFilter as IncotexMonitorStatusFilter,
    typeKey: typeFilter as IncotexSignableDocType | "all",
    provider: providerFilter as "all" | "incotex" | "etims_oscu",
    customerPin: pinFilter,
    search: debouncedSearch || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  }), [statusFilter, typeFilter, providerFilter, pinFilter, debouncedSearch, dateFrom, dateTo]);

  const loadPage = React.useCallback(async (offset: number) => {
    if (!canSales) return;
    setLoading(true);
    try {
      const result = await fetchIncotexMonitorApi({ ...monitorQuery, limit: PAGE_SIZE, offset });
      setCustomerPinEnabled(result.customerPinEnabled === true);
      setRows(result.items);
      setTotal(result.total);
      setPageOffset(offset);
    } catch (e) {
      toast.error((e as Error).message || "Failed to load KRA signing monitor.");
    } finally {
      setLoading(false);
    }
  }, [monitorQuery, canSales]);

  React.useEffect(() => {
    void loadPage(0);
  }, [loadPage]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const all: IncotexMonitorRow[] = [];
      let grandTotal = 0;
      for (let offset = 0; offset < EXPORT_MAX_ROWS; offset += EXPORT_PAGE_SIZE) {
        const page = await fetchIncotexMonitorApi({ ...monitorQuery, limit: EXPORT_PAGE_SIZE, offset });
        grandTotal = page.total;
        all.push(...page.items);
        if (page.items.length < EXPORT_PAGE_SIZE || all.length >= page.total) break;
      }
      if (!all.length) {
        toast.message("Nothing to export for these filters.");
        return;
      }
      downloadCsv(
        `kra-signing-${dateFrom || "start"}-to-${dateTo || new Date().toISOString().slice(0, 10)}.csv`,
        all.map((r) => ({
          type: docTypeLabel(r.typeKey),
          number: r.number,
          cuNumber: r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber || "",
          cuSerialNumber: r.kraSigning?.cuSerialNumber ?? "",
          date: r.date,
          customer: r.party ?? "",
          ...(customerPinEnabled ? { customerPin: r.customerPinOnFile ? "On file" : "Missing" } : {}),
          total: r.total ?? "",
          currency: r.currency ?? "KES",
          erpStatus: r.documentStatus,
          kraStatus: r.kraSigning ? KRA_STATUS_LABEL[r.kraSigning.status] ?? r.kraSigning.status : "Not sent",
          provider: r.kraSigning?.provider === "etims_oscu" ? "eTIMS OSCU" : r.kraSigning ? "Incotex" : "",
          signedAt: r.kraSigning?.signedAt ?? "",
          error: r.kraSigning?.errorMessage ?? "",
          verifyUrl: r.kraSigning?.verifyUrl ?? "",
        }))
      );
      if (grandTotal > all.length) {
        toast.message(`Exported the first ${all.length} of ${grandTotal}. Narrow the dates to export the rest.`);
      } else {
        toast.success(`Exported ${all.length} record(s).`);
      }
    } catch (e) {
      toast.error((e as Error).message || "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleRetryRow = async (row: IncotexMonitorRow) => {
    setRetryingId(row.id);
    try {
      const { kraSigning } = await retryKraDocumentApi(row.typeKey, row.id);
      await loadPage(pageOffset);
      if (kraSigning.status === "signed") {
        toast.success(`${row.number} signed with KRA.`);
      } else if (kraSigning.status === "failed") {
        toast.error(kraSigning.errorMessage || `${row.number} declined again.`);
      } else {
        toast.message(`${row.number} queued for signing.`);
      }
    } catch (e) {
      toast.error((e as Error).message || "Retry failed.");
    } finally {
      setRetryingId(null);
    }
  };

  const handleRetryQueue = async () => {
    setRetryingQueue(true);
    try {
      const { retried } =
        providerFilter === "etims_oscu"
          ? await retryEtimsQueueApi()
          : providerFilter === "incotex"
            ? await retryIncotexQueueApi()
            : await retryKraQueueApi();
      await loadPage(pageOffset);
      toast.success(`Retried ${retried} declined document(s).`);
    } catch (e) {
      toast.error((e as Error).message || "Retry queue failed.");
    } finally {
      setRetryingQueue(false);
    }
  };

  const columns = React.useMemo(
    () => [
      {
        id: "type",
        header: "Type",
        accessor: (r: IncotexMonitorRow) => docTypeLabel(r.typeKey),
      },
      {
        id: "number",
        header: "Number",
        accessor: (r: IncotexMonitorRow) => <span className="font-medium">{r.number}</span>,
        sticky: true,
      },
      {
        id: "cuInvoiceNumber",
        header: "CU number",
        accessor: (r: IncotexMonitorRow) => {
          const cu = r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber;
          return cu ? <span className="font-mono text-xs">{cu}</span> : <span className="text-muted-foreground">—</span>;
        },
      },
      { id: "date", header: "Date", accessor: "date" as keyof IncotexMonitorRow },
      { id: "party", header: "Customer", accessor: "party" as keyof IncotexMonitorRow },
      ...(customerPinEnabled ? [{
        id: "customerPin",
        header: "Customer KRA PIN",
        accessor: (r: IncotexMonitorRow) => (
          <div className="space-y-0.5">
            <div className={r.customerPinOnFile ? "text-muted-foreground" : "font-medium"}>{r.customerPinOnFile ? "On file" : "Missing"}</div>
            {r.customerPinMissingAt && (
              <div className="text-xs text-muted-foreground">Missing PIN recorded {r.customerPinMissingAt.slice(0, 10)}</div>
            )}
          </div>
        ),
      }] : []),
      {
        id: "total",
        header: "Total",
        accessor: (r: IncotexMonitorRow) =>
          r.total != null ? formatMoney(Number(r.total), r.currency ?? "KES") : "—",
      },
      {
        id: "documentStatus",
        header: "ERP status",
        accessor: (r: IncotexMonitorRow) => <StatusBadge status={r.documentStatus} />,
      },
      {
        id: "kraSigning",
        header: "KRA status",
        accessor: (r: IncotexMonitorRow) => (
          <KraSigningBadge
            kraSigning={r.kraSigning}
            documentStatus={r.documentStatus}
          />
        ),
      },
      {
        id: "actions",
        header: "",
        accessor: (r: IncotexMonitorRow) =>
          r.documentStatus === "POSTED" && (r.typeKey !== "invoice" || r.customerPinOnFile !== false) && canRetryKraSigning(r.kraSigning) ? (
            <Button
              size="sm"
              variant="outline"
              disabled={retryingId === r.id}
              onClick={(e) => {
                e.stopPropagation();
                void handleRetryRow(r);
              }}
            >
              {retryingId === r.id ? "Sending…" : kraRetryButtonLabel(r.kraSigning)}
            </Button>
          ) : null,
      },
    ],
    [retryingId, customerPinEnabled]
  );

  const hasMore = pageOffset + rows.length < total;

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="KRA signing monitor"
        description={tab === "purchases"
          ? "Supplier bills with the CU number typed on them, and a check against the KRA purchase file."
          : customerPinEnabled
            ? "Sales sent to KRA with their CU numbers, and invoices held back. Choose All PIN statuses to include every PIN status."
            : "Invoices, credit notes, and debit notes sent to KRA, with their CU numbers."}
        breadcrumbs={[{ label: "Finance", href: "/finance" }, { label: "KRA signing" }]}
        sticky
        actions={tab === "sales" && canSales ? (
          <Button variant="outline" disabled={retryingQueue || loading} onClick={() => void handleRetryQueue()}>
            <Icons.RefreshCw className={`mr-2 h-4 w-4 ${retryingQueue ? "animate-spin" : ""}`} />
            Retry all declined
          </Button>
        ) : undefined}
      />
      <div className={LIST_PAGE_BODY_CLASS}>
        <Tabs value={tab} onValueChange={(value) => setTab(value as MonitorTab)} className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <TabsList>
            {canSales ? <TabsTrigger value="sales">Sales</TabsTrigger> : null}
            {canPurchases ? <TabsTrigger value="purchases">Purchases</TabsTrigger> : null}
          </TabsList>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="kra-from" className="text-xs text-muted-foreground">From</Label>
              <Input id="kra-from" type="date" className="h-8 w-40" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="kra-to" className="text-xs text-muted-foreground">To</Label>
              <Input id="kra-to" type="date" className="h-8 w-40" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            {dateFrom || dateTo ? (
              <Button variant="ghost" size="sm" className="h-8" onClick={() => { setDateFrom(""); setDateTo(""); }}>
                Clear dates
              </Button>
            ) : null}
          </div>
        </div>
        {canSales ? (
        <TabsContent value="sales" className="flex min-h-0 flex-1 flex-col gap-4 data-[state=inactive]:hidden">
        <DataTableToolbar
          className="shrink-0"
          searchPlaceholder="Invoice number, customer, or CU number"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          filters={[
            {
              id: "status",
              label: "KRA status",
              options: STATUS_OPTIONS,
              value: statusFilter,
              onChange: setStatusFilter,
            },
            {
              id: "type",
              label: "Document type",
              options: TYPE_OPTIONS,
              value: typeFilter,
              onChange: setTypeFilter,
            },
            {
              id: "provider",
              label: "Provider",
              options: PROVIDER_OPTIONS,
              value: providerFilter,
              onChange: setProviderFilter,
            },
            ...(customerPinEnabled ? [{
              id: "customer-pin",
              label: "Customer KRA PIN",
              options: [
                { label: "All PIN statuses", value: "all" },
                { label: "PIN on file", value: "present" },
                { label: "Missing PIN now", value: "missing" },
                { label: "Missing PIN recorded", value: "recorded" },
              ],
              value: pinFilter,
              onChange: (value: string) => setPinFilter(value as CustomerPinFilter),
            }] : []),
          ]}
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => void loadPage(pageOffset)}
              >
                <Icons.RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={exporting || loading || total === 0}
                onClick={() => void handleExport()}
              >
                <Icons.Download className={`h-4 w-4 mr-1.5 ${exporting ? "animate-pulse" : ""}`} />
                {exporting ? "Exporting…" : `Export${total ? ` (${total})` : ""}`}
              </Button>
            </div>
          }
        />
        <div className={LIST_TABLE_SURFACE_CLASS}>
          <DataTable<IncotexMonitorRow> dataScope="page"
            data={rows}
            columns={columns}
            scrollMode="fill"
            maxVisibleRows={PAGE_SIZE}
            searchable={false}
            className="min-h-0 flex-1 border-0"
            onRowClick={(row) => router.push(`/docs/${row.typeKey}/${row.id}`)}
            emptyMessage={loading ? "Loading…" : "No KRA signing records match these filters."}
          />
        </div>
        <TablePagination
          className="shrink-0"
          pageOffset={pageOffset}
          pageSize={PAGE_SIZE}
          itemCount={rows.length}
          hasMore={hasMore}
          loading={loading}
          onPrevious={() => {
            if (pageOffset <= 0 || loading) return;
            void loadPage(Math.max(0, pageOffset - PAGE_SIZE));
          }}
          onNext={() => {
            if (!hasMore || loading) return;
            void loadPage(pageOffset + PAGE_SIZE);
          }}
          entityLabel="records"
        />
        <p className="text-xs text-muted-foreground px-1">
          Open a row to view full decline details and fix the underlying document. Share error messages with support when retry keeps failing.
        </p>
        </TabsContent>
        ) : null}
        {canPurchases ? (
        <TabsContent value="purchases" className="data-[state=inactive]:hidden">
          {tab === "purchases" ? <KraPurchaseCuPanel dateFrom={dateFrom} dateTo={dateTo} /> : null}
        </TabsContent>
        ) : null}
        </Tabs>
      </div>
    </PageShell>
  );
}
