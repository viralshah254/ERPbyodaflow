"use client";
import { useAccountingOnly } from "@/lib/api/invoice-posting";

import * as React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  LIST_PAGE_BODY_CLASS,
  LIST_PAGE_BODY_PAGINATED_CLASS,
  LIST_PAGE_SHELL_CLASS,
  LIST_TABLE_SURFACE_CLASS,
  PageShell,
} from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { getDocTypeConfig, DOC_TYPES } from "@/config/documents";
import type { DocTypeKey } from "@/config/documents/types";
import { t } from "@/lib/terminology";
import { useTerminology } from "@/stores/orgContextStore";
import { type DocListRow } from "@/lib/types/documents";
import { downloadCsv } from "@/lib/export/csv";
import {
  bulkDocumentActionApi,
  exportDocumentListApi,
  fetchDocumentListPageApi,
} from "@/lib/api/documents";
import { isApiConfigured } from "@/lib/api/client";
import { getSavedViews, saveView, deleteSavedView } from "@/lib/saved-views";
import type { SavedView } from "@/components/ui/saved-views-dropdown";
import type { FilterChip } from "@/components/ui/filter-chips";
import { toast } from "sonner";
import * as Icons from "lucide-react";
import {
  DOC_BULK_POST_RULES,
  filterIdsForBulkApprove,
  filterIdsForBulkPost,
  partitionBulkDocResults,
} from "@/lib/documents/bulk-eligibility";
import { isIncotexSignableDocType } from "@/lib/kra/kra-signing";
import { DocumentNumber } from "@/components/docs/document-number";
import { SkeletonDataTable } from "@/components/ui/skeleton";
import { TableLinearProgress } from "@/components/ui/table-linear-progress";
import { TablePagination } from "@/components/ui/table-pagination";
import { formatMoney } from "@/lib/money";
import { useCanWriteDocType } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";
import { KraSigningBadge } from "@/components/kra/KraSigningBadge";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { SalesOrdersListPanel } from "@/components/sales/SalesOrdersListPanel";
import { SalesBillingListPanel } from "@/components/sales/SalesBillingListPanel";
import { CustomerLink } from "@/components/customers/CustomerLink";
import { formatActivityExact, formatDocumentCreatedLabel } from "@/lib/format/nairobi-datetime";
import { useNavCounts } from "@/lib/use-nav-counts";
import { DocumentHubUploadButton } from "@/components/documents/DocumentHubUploadButton";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { ListTotalsBar } from "@/components/ui/list-totals-bar";

const CUSTOMER_DOC_TYPES = new Set([
  "quote",
  "sales-order",
  "delivery-note",
  "invoice",
  "credit-note",
  "debit-note",
]);

const SEARCH_DEBOUNCE_MS = 400;
const PAGE_SIZE = 25;

const TYPE_LABELS: Record<string, string> = {
  quote: "quote",
  "sales-order": "salesOrder",
  "delivery-note": "deliveryNote",
  invoice: "invoice",
  "purchase-request": "purchaseRequest",
  "purchase-order": "purchaseOrder",
  grn: "goodsReceipt",
  bill: "bill",
  journal: "journalEntry",
};

const DEFAULT_STATUS_OPTIONS = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "Pending", value: "PENDING_APPROVAL" },
  { label: "Approved", value: "APPROVED" },
  { label: "Posted", value: "POSTED" },
  { label: "Fulfilled", value: "FULFILLED" },
  { label: "Received", value: "RECEIVED" },
  { label: "Converted", value: "CONVERTED" },
  { label: "In Transit", value: "IN_TRANSIT" },
  { label: "Delivered", value: "DELIVERED" },
];

const STATUS_OPTIONS_BY_TYPE: Partial<
  Record<DocTypeKey, { label: string; value: string }[]>
> = {
  journal: [
    { label: "All", value: "" },
    { label: "Draft", value: "DRAFT" },
    { label: "Posted", value: "POSTED" },
  ],
  "delivery-note": [
    { label: "All", value: "" },
    { label: "Draft", value: "DRAFT" },
    { label: "In transit", value: "IN_TRANSIT" },
    { label: "Delivered", value: "DELIVERED" },
    { label: "Invoiced", value: "CONVERTED" },
  ],
};

/** Document types whose list is a dedicated panel (server filters, sort, ship to). */
const LIST_PANEL_TYPES = new Set<string>(["sales-order", "invoice", "credit-note", "delivery-note"]);

function QueueCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-semibold leading-none text-destructive-foreground">
      {count}
    </span>
  );
}

function readableStatus(status: string, workflow: { id: string; label: string }[]): string {
  const known = workflow.find((step) => step.id === status)?.label;
  if (known) return known;
  return status
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function buildColumns(
  type: string,
  _terminology: ReturnType<typeof useTerminology>,
  showKraColumn: boolean,
): {
  id: string;
  header: string;
  accessor: keyof DocListRow | ((r: DocListRow) => React.ReactNode);
  sticky?: boolean;
  sortValue?: (row: DocListRow) => string | number | Date | null | undefined;
}[] {
  const config = getDocTypeConfig(type);
  if (!config) return [];
  const balanceColumn =
    type === "invoice" || type === "bill"
      ? [
          {
            id: "balance",
            header: "Balance",
            sticky: false,
            accessor: (r: DocListRow): React.ReactNode =>
              r.balance == null ? (
                "—"
              ) : (
                <span className={r.overdue ? "font-medium text-destructive" : r.balance > 0.005 ? "" : "text-muted-foreground"}>
                  {r.balance > 0.005 ? formatMoney(r.balance, r.currency ?? "KES", { decimals: r.balance % 1 === 0 ? 0 : 2 }) : "Settled"}
                  {r.overdue ? " · overdue" : ""}
                </span>
              ),
          },
        ]
      : [];
  const configured = config.listColumns
    .filter((col) => showKraColumn || col.id !== "kraSigning")
    .map((col) => {
    const accessor = col.accessor as keyof DocListRow;
    let acc: keyof DocListRow | ((r: DocListRow) => React.ReactNode) = accessor;
    let sortValue: ((row: DocListRow) => string | number | Date | null | undefined) | undefined;
    if (accessor === "total") {
      acc = (r) =>
        r.total != null
          ? formatMoney(Number(r.total), r.currency ?? "KES", {
              decimals: Number(r.total) % 1 === 0 ? 0 : 2,
            })
          : "—";
      sortValue = (r) => (r.total != null ? Number(r.total) : null);
    } else if (accessor === "date") {
      acc = (r) => {
        const when = formatDocumentCreatedLabel(r.createdAt, r.date) || "—";
        const exact = formatActivityExact(r.createdAt || r.date);
        return (
          <span className="whitespace-nowrap text-muted-foreground" title={exact || undefined}>
            {when}
          </span>
        );
      };
      // Same instant as the When label — not the business date string.
      sortValue = (r) => r.createdAt || r.date || null;
    } else if (accessor === "status") {
      acc = (r) => (
        <div className="flex flex-col gap-1">
          <StatusBadge status={r.status} label={readableStatus(r.status, config.statusWorkflow)} />
          {r.pendingApprovalReason && r.status === "PENDING_APPROVAL" && (
            <span className="inline-flex items-center gap-1 text-xs rounded bg-amber-500/10 text-amber-800 dark:text-amber-200 px-1.5 py-0.5 font-medium">
              <Icons.AlertTriangle className="h-3 w-3 shrink-0" />
              Credit limit exceeded
            </span>
          )}
        </div>
      );
    } else if (accessor === "kraSigning") {
      acc = (r) => (
        <KraSigningBadge
          kraSigning={r.kraSigning}
          documentStatus={r.status}
          compact
        />
      );
    } else if (accessor === "party" && CUSTOMER_DOC_TYPES.has(type)) {
      acc = (r) => <CustomerLink id={r.partyId} name={r.party} />;
    } else if (col.id === "cuInvoiceNumber" || col.id === "supplierInvoiceNumber") {
      acc = (r) => {
        const value =
          col.id === "supplierInvoiceNumber"
            ? r.supplierInvoiceNumber
            : r.supplierCuInvoiceNumber || r.cuInvoiceNumber || r.kraSigning?.cuInvoiceNumber || r.kraSigning?.receiptNumber;
        if (!value?.trim()) return <span className="text-muted-foreground">—</span>;
        return <span className="font-mono text-xs">{value}</span>;
      };
    } else if (accessor === "number") {
      acc = (r) => (
        <DocumentNumber value={r.number ?? "—"} className="font-medium" />
      );
    } else if (accessor === "reference") {
      const ref = (r: DocListRow) => r.reference ?? r.poRef ?? "";
      acc = (r) => {
        const text = ref(r);
        if (!text) return "—";
        return (
          <span
            className="block max-w-[min(320px,40vw)] truncate font-mono text-xs"
            title={text}
          >
            {text}
          </span>
        );
      };
    }
    return {
      id: col.id,
      header: col.id === "date" ? "When" : col.header,
      accessor: acc,
      sticky: col.sticky ?? false,
      ...(sortValue ? { sortValue } : {}),
    };
  });
  return [...configured, ...balanceColumn];
}

export default function DocTypeListPage() {
  const accountingOnly = useAccountingOnly();
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const type = params.type as string;
  const statusFromUrl = searchParams.get("status") ?? "";
  const idsFromUrl = searchParams.get("ids") ?? "";
  const loadDocumentIds = React.useMemo(
    () =>
      idsFromUrl
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^[A-Za-z0-9_.:/-]{1,200}$/.test(id))
        .slice(0, 40),
    [idsFromUrl],
  );
  const terminology = useTerminology();
  const templateId = useOrgContextStore((s) => s.templateId);
  const navCounts = useNavCounts();
  const showKraColumn = isFmcgOrg(templateId);
  const pickPackWaiting = navCounts["warehouse-pick-pack"] ?? 0;
  const dispatchWaiting = navCounts["warehouse-dispatch"] ?? 0;
  const config = getDocTypeConfig(type);
  const canWrite = useCanWriteDocType(type);
  const labelKey = (config?.termKey ?? TYPE_LABELS[type]) as string;
  const label = t(
    labelKey as
      | "salesOrder"
      | "quote"
      | "deliveryNote"
      | "invoice"
      | "journalEntry"
      | "purchaseOrder"
      | "purchaseRequest"
      | "bill"
      | "goodsReceipt",
    terminology,
  );
  const scope = `doc-${type}`;

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState(statusFromUrl);
  const [balanceFilter, setBalanceFilter] = React.useState("");
  const [createdFrom, setCreatedFrom] = React.useState("");
  const [createdTo, setCreatedTo] = React.useState("");
  const [totalsKey, setTotalsKey] = React.useState(0);
  const showBalanceFilter = type === "invoice" || type === "bill";
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [currentViewId, setCurrentViewId] = React.useState<string | null>(null);
  const [savedViews, setSavedViews] = React.useState<SavedView[]>(() =>
    getSavedViews(scope),
  );
  const [rows, setRows] = React.useState<DocListRow[]>([]);
  const [loadError, setLoadError] = React.useState<{ denied: boolean; message: string } | null>(null);
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [fetching, setFetching] = React.useState(false);
  const [pageOffset, setPageOffset] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const hasLoadedOnce = React.useRef(false);

  React.useEffect(() => {
    setStatusFilter(statusFromUrl);
  }, [type, statusFromUrl]);

  React.useEffect(() => {
    hasLoadedOnce.current = false;
    setRows([]);
    setPageOffset(0);
    setInitialLoading(true);
  }, [type]);

  React.useEffect(() => {
    const id = window.setTimeout(
      () => setDebouncedSearch(search),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(id);
  }, [search]);

  const loadPage = React.useCallback(
    async (offset: number) => {
      if (!DOC_TYPES.includes(type as DocTypeKey)) return;
      // These types load inside their own list panel.
      if (LIST_PANEL_TYPES.has(type)) return;
      const isFirstLoad = !hasLoadedOnce.current;
      if (isFirstLoad) {
        setInitialLoading(true);
      } else {
        setFetching(true);
      }
      setLoadError(null);
      try {
        const page = await fetchDocumentListPageApi(type as DocTypeKey, {
          limit: loadDocumentIds.length ? Math.min(100, Math.max(loadDocumentIds.length, PAGE_SIZE)) : PAGE_SIZE,
          cursor: String(offset),
          status: statusFilter || undefined,
          search: debouncedSearch.trim() || undefined,
          ids: loadDocumentIds.length ? loadDocumentIds : undefined,
          balance: showBalanceFilter && balanceFilter ? balanceFilter : undefined,
          createdFrom: createdFrom || undefined,
          createdTo: createdTo || undefined,
        });
        setRows(page.items);
        setPageOffset(page.offset);
        setHasMore(page.hasMore);
        setSelectedIds([]);
        hasLoadedOnce.current = true;
      } catch (error) {
        const failure = error as Error & { status?: number };
        setRows([]);
        setSelectedIds([]);
        setLoadError({
          denied: failure.status === 403,
          message: failure.message || "Could not load documents.",
        });
      } finally {
        setInitialLoading(false);
        setFetching(false);
      }
    },
    [type, statusFilter, debouncedSearch, loadDocumentIds, balanceFilter, showBalanceFilter, createdFrom, createdTo],
  );

  React.useEffect(() => {
    void loadPage(0);
  }, [loadPage]);

  const handleRefresh = React.useCallback(() => {
    setTotalsKey((key) => key + 1);
    void loadPage(pageOffset);
  }, [loadPage, pageOffset]);

  const goToPreviousPage = () => {
    if (pageOffset <= 0 || initialLoading || fetching) return;
    void loadPage(Math.max(0, pageOffset - PAGE_SIZE));
  };

  const goToNextPage = () => {
    if (!hasMore || initialLoading || fetching) return;
    void loadPage(pageOffset + PAGE_SIZE);
  };

  const columns = React.useMemo(
    () => buildColumns(type, terminology, showKraColumn),
    [type, terminology, showKraColumn],
  );

  const statusOptions = React.useMemo(
    () => STATUS_OPTIONS_BY_TYPE[type as DocTypeKey] ?? DEFAULT_STATUS_OPTIONS,
    [type],
  );

  const filterChips: FilterChip[] = React.useMemo(() => {
    const chips: FilterChip[] = [];
    if (statusFilter) {
      const opt = statusOptions.find((o) => o.value === statusFilter);
      chips.push({
        id: "status",
        label: "Status",
        value: opt?.label ?? statusFilter,
      });
    }
    if (search.trim()) {
      chips.push({ id: "q", label: "Search", value: search.trim() });
    }
    if (loadDocumentIds.length) {
      chips.push({
        id: "ids",
        label: "This vehicle",
        value: `${loadDocumentIds.length} invoice${loadDocumentIds.length === 1 ? "" : "s"}`,
      });
    }
    return chips;
  }, [statusFilter, search, statusOptions, loadDocumentIds.length]);

  const handleRemoveFilterChip = (id: string) => {
    if (id === "status") setStatusFilter("");
    if (id === "q") setSearch("");
    if (id === "ids") router.replace(`/docs/${type}`);
  };

  const handleClearFilters = () => {
    setStatusFilter("");
    setBalanceFilter("");
    setSearch("");
    setCreatedFrom("");
    setCreatedTo("");
  };

  const handleSaveCurrentView = () => {
    const name = `View ${savedViews.length + 1}`;
    const v = saveView(scope, {
      name,
      filters: { q: search, status: statusFilter },
    });
    setSavedViews(getSavedViews(scope));
    setCurrentViewId(v.id);
  };

  const handleSelectView = (id: string) => {
    const v = savedViews.find((x) => x.id === id);
    if (!v?.filters) {
      setCurrentViewId(id);
      return;
    }
    setSearch((v.filters.q as string) ?? "");
    setStatusFilter((v.filters.status as string) ?? "");
    setCurrentViewId(id);
  };

  const handleDeleteView = (id: string) => {
    deleteSavedView(scope, id);
    setSavedViews(getSavedViews(scope));
    if (currentViewId === id) setCurrentViewId(null);
  };

  const handleExport = () => {
    const fileName = `${type}-${new Date().toISOString().slice(0, 10)}.csv`;
    if (isApiConfigured()) {
      exportDocumentListApi(
        type as DocTypeKey,
        fileName,
        (message) => toast.error(message),
        {
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          createdFrom: createdFrom || undefined,
          createdTo: createdTo || undefined,
        },
      );
      return;
    }
    if (rows.length === 0) {
      toast.error(`No ${label.toLowerCase()}s to export.`);
      return;
    }
    downloadCsv(
      fileName,
      rows.map((row) => ({
        number: row.number,
        cuInvoiceNumber: row.supplierCuInvoiceNumber || row.cuInvoiceNumber || row.kraSigning?.cuInvoiceNumber || row.kraSigning?.receiptNumber || "",
        supplierInvoiceNumber: row.supplierInvoiceNumber ?? "",
        date: row.date,
        party: row.party ?? "",
        reference: row.reference ?? row.poRef ?? "",
        total: row.total ?? 0,
        status: row.status,
      })),
    );
  };

  const selectedRows = React.useMemo(
    () => rows.filter((r) => selectedIds.includes(r.id)),
    [rows, selectedIds],
  );

  const showBulkApprove =
    canWrite &&
    selectedIds.length > 0 &&
    selectedRows.some((r) => r.status === "PENDING_APPROVAL");
  const showBulkPost =
    canWrite &&
    selectedIds.length > 0 &&
    DOC_BULK_POST_RULES[type as DocTypeKey]?.canPost === true;

  const handleBulkApprove = async () => {
    const approveIds = filterIdsForBulkApprove(selectedRows, selectedIds);
    if (!approveIds.length) {
      if (type === "invoice") {
        toast.info(
          "Approve only applies to items pending approval (e.g. credit policy). For draft invoices, use the posting action.",
        );
      } else {
        toast.info(
          "None of the selected items are pending approval. Submit for approval first where required.",
        );
      }
      return;
    }
    try {
      const { results } = await bulkDocumentActionApi(
        type as DocTypeKey,
        "approve",
        approveIds,
      );
      const { succeeded, failed } = partitionBulkDocResults(results);
      setTotalsKey((key) => key + 1);
      await loadPage(pageOffset);
      if (succeeded.length) {
        toast.success(
          `${succeeded.length} ${label.toLowerCase()} record(s) approved.`,
        );
      }
      if (failed.length) {
        toast.error(
          `${failed.length} failed: ${failed.map((f) => f.error).join("; ")}`,
        );
      }
      setSelectedIds([]);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const handleBulkPost = async () => {
    const postIds = filterIdsForBulkPost(
      type as DocTypeKey,
      selectedRows,
      selectedIds,
    );
    const rule = DOC_BULK_POST_RULES[type as DocTypeKey];
    if (!rule?.canPost) {
      toast.info("This document type cannot be posted from the list.");
      return;
    }
    if (!postIds.length) {
      if (rule.postOnlyWhenApproved) {
        toast.info(
          "Select approved items only. Draft documents must be submitted and approved before posting.",
        );
      } else {
        toast.info(
          "None of the selected items can be posted. Choose drafts or approved documents that are not already posted or cancelled.",
        );
      }
      return;
    }
    try {
      const { results } = await bulkDocumentActionApi(
        type as DocTypeKey,
        "post",
        postIds,
      );
      const { succeeded, failed } = partitionBulkDocResults(results);
      setTotalsKey((key) => key + 1);
      await loadPage(pageOffset);
      if (succeeded.length) {
        toast.success(
          isIncotexSignableDocType(type) && !accountingOnly
            ? `${succeeded.length} ${label.toLowerCase()} record(s) signed and posted.`
            : `${succeeded.length} ${label.toLowerCase()} record(s) posted.`,
        );
      }
      if (failed.length) {
        toast.error(
          `${failed.length} failed: ${failed.map((f) => f.error).join("; ")}`,
        );
      }
      setSelectedIds([]);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const isValidType = DOC_TYPES.includes(type as DocTypeKey);
  const searchPending = search.trim() !== debouncedSearch.trim();
  const tableBusy = fetching || searchPending;
  const skeletonColumnWidths = React.useMemo(() => {
    const widths = columns.map((col) => {
      if (col.id === "number") return "w-24";
      if (col.id === "date") return "w-44";
      if (col.id === "party") return "w-36";
      if (col.id === "total") return "w-28";
      if (col.id === "status") return "w-24";
      return "w-24";
    });
    return widths.length ? widths : ["w-24", "w-20", "w-36", "w-28", "w-24"];
  }, [columns]);

  const searchPlaceholder =
    type === "purchase-order"
      ? "Search PO number (letters O, digits 0) or supplier…"
      : type === "journal"
        ? "Search by number or reference…"
        : type === "delivery-note"
          ? "Number or customer"
          : `Search by number, party…`;

  if (!isValidType) {
    return (
      <PageShell>
        <PageHeader
          title="Documents"
          breadcrumbs={[{ label: "Documents", href: "/docs" }]}
        />
        <div className="p-6">
          <p className="text-muted-foreground">Unknown document type.</p>
        </div>
      </PageShell>
    );
  }

  if (type === "sales-order") {
    return (
      <PageShell>
        <PageHeader
          title={label}
          description="Orders and fulfillment"
          breadcrumbs={[{ label: "Documents", href: "/docs" }, { label }]}
          showCommandHint
          actions={
            canWrite ? (
              <div className="flex items-center gap-2">
                <DocumentHubUploadButton label="Scan document" />
                <Button asChild>
                  <Link href="/docs/sales-order/new" data-tour-step="create-button">
                    <Icons.Plus className="mr-2 h-4 w-4" />
                    Create {label}
                  </Link>
                </Button>
              </div>
            ) : undefined
          }
        />
        <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
          <SalesOrdersListPanel
            savedViewsScope="doc-sales-order"
            initialStatus={statusFromUrl}
          />
        </div>
      </PageShell>
    );
  }

  if (type === "invoice" || type === "credit-note") {
    const billingType = type;
    return (
      <PageShell>
        <PageHeader
          title={label}
          description={
            billingType === "invoice" && loadDocumentIds.length
              ? "Print these for the driver. They were raised when the notes were packed, and they post after delivery is confirmed."
              : `List and manage ${label.toLowerCase()}s`
          }
          breadcrumbs={[{ label: "Documents", href: "/docs" }, { label }]}
          showCommandHint
          actions={
            canWrite ? (
              <div className="flex items-center gap-2">
                <DocumentHubUploadButton label="Scan document" />
                <Button asChild>
                  <Link href={`/docs/${billingType}/new`} data-tour-step="create-button">
                    <Icons.Plus className="mr-2 h-4 w-4" />
                    New {label}
                  </Link>
                </Button>
              </div>
            ) : undefined
          }
        />
        <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
          <SalesBillingListPanel
            type={billingType}
            savedViewsScope={`doc-${billingType}`}
            initialStatus={statusFromUrl}
            documentIds={loadDocumentIds}
          />
        </div>
      </PageShell>
    );
  }

  if (loadError) {
    return (
      <PageShell>
        <PageHeader title={label} breadcrumbs={[{ label: "Documents", href: "/docs" }, { label }]} />
        <div role="alert" className="mx-6 my-5 space-y-2 rounded-md border p-5">
          <h2 className="font-semibold">{loadError.denied ? "You don’t have access to this area" : "Could not load documents"}</h2>
          <p className="text-sm text-muted-foreground">
            {loadError.denied ? "Ask your ERP administrator to review your access in Users & Roles." : loadError.message}
          </p>
          {!loadError.denied && <Button variant="outline" onClick={() => void loadPage(pageOffset)}>Retry</Button>}
        </div>
      </PageShell>
    );
  }

  const deliveryList = type === "delivery-note";

  return (
    <PageShell className={deliveryList ? undefined : LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title={label}
        description={
          type === "invoice" && loadDocumentIds.length
            ? "Print these for the driver. They were raised when the notes were packed, and they post after delivery is confirmed."
            : type === "delivery-note"
              ? "What has left the warehouse. Send a load from Dispatch."
              : `List and manage ${label.toLowerCase()}s`
        }
        breadcrumbs={[{ label: "Documents", href: "/docs" }, { label }]}
        showCommandHint
        actions={
          <div className="flex items-center gap-2">
            {type === "delivery-note" && isFmcgOrg(templateId) ? (
              <>
                <Button variant="outline" asChild>
                  <Link href="/warehouse/pick-pack">
                    <Icons.PackageCheck className="mr-2 h-4 w-4" />
                    Pick & pack
                    <QueueCount count={pickPackWaiting} />
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/warehouse/dispatch">
                    <Icons.Truck className="mr-2 h-4 w-4" />
                    Dispatch
                    <QueueCount count={dispatchWaiting} />
                  </Link>
                </Button>
              </>
            ) : null}
            {canWrite ? (
              <>
                <DocumentHubUploadButton label="Scan document" />
                <Button asChild>
                  <Link href={`/docs/${type}/new`} data-tour-step="create-button">
                    <Icons.Plus className="mr-2 h-4 w-4" />
                    New {label}
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        }
      />
      {deliveryList ? (
        <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
          <SalesBillingListPanel
            type="delivery-note"
            savedViewsScope="doc-delivery-note"
            initialStatus={statusFromUrl}
          />
        </div>
      ) : (
      <div className={LIST_PAGE_BODY_CLASS}>
        <DataTableToolbar
          className="shrink-0 rounded-xl border bg-card/80 shadow-sm backdrop-blur-sm"
          searchPlaceholder={searchPlaceholder}
          searchValue={search}
          onSearchChange={setSearch}
          searchInputProps={{
            spellCheck: false,
            autoComplete: "off",
            className: "font-mono text-sm tracking-tight",
          }}
          filters={[
            {
              id: "status",
              label: "Status",
              options: statusOptions,
              value: statusFilter,
              onChange: (v) => setStatusFilter(v),
            },
            ...(showBalanceFilter
              ? [
                  {
                    id: "balance",
                    label: "Balance",
                    options: [
                      { label: "All", value: "" },
                      { label: "Still owed", value: "open" },
                      { label: "Overdue", value: "overdue" },
                      { label: "Settled", value: "settled" },
                    ],
                    value: balanceFilter,
                    onChange: (v: string) => setBalanceFilter(v),
                  },
                ]
              : []),
          ]}
          activeFiltersCount={filterChips.length}
          onClearFilters={handleClearFilters}
          filterChips={filterChips}
          onRemoveFilterChip={handleRemoveFilterChip}
          savedViews={savedViews}
          currentViewId={currentViewId}
          onSelectView={handleSelectView}
          onSaveCurrentView={handleSaveCurrentView}
          onDeleteView={handleDeleteView}
          onExport={handleExport}
          actions={
            <>
            <DateRangeFilter label="Created" from={createdFrom} to={createdTo} onChange={(range) => { setCreatedFrom(range.from); setCreatedTo(range.to); }} />
            <Button
              variant="outline"
              size="sm"
              disabled={initialLoading || fetching}
              onClick={handleRefresh}
            >
              <Icons.RefreshCw
                className={cn(
                  "h-4 w-4 mr-1.5",
                  (initialLoading || fetching) && "animate-spin",
                )}
              />
              Refresh
            </Button>
            </>
          }
          bulkActions={
            selectedIds.length > 0 ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {selectedIds.length} selected
                </span>
                {showBulkApprove ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleBulkApprove}
                  >
                    Approve
                  </Button>
                ) : null}
                {showBulkPost ? (
                  <Button variant="outline" size="sm" onClick={handleBulkPost}>
                    {isIncotexSignableDocType(type) && !accountingOnly ? "Sign and post" : "Post"}
                  </Button>
                ) : null}
                <Button variant="outline" size="sm" onClick={handleExport}>
                  Export
                </Button>
              </div>
            ) : undefined
          }
        />
        <ListTotalsBar
          path={`/api/documents/${type}`}
          enabled={!LIST_PANEL_TYPES.has(type)}
          refreshKey={totalsKey}
          params={{
            totalsBy: "created",
            search: debouncedSearch,
            status: statusFilter,
            ids: loadDocumentIds.join(","),
            balance: showBalanceFilter ? balanceFilter : "",
            createdFrom,
            createdTo,
          }}
          onPickMonth={(range) => { setCreatedFrom(range.from); setCreatedTo(range.to); }}
        />
        {initialLoading ? (
          <SkeletonDataTable
            rows={PAGE_SIZE}
            columnWidths={skeletonColumnWidths}
          />
        ) : (
          <div className={LIST_TABLE_SURFACE_CLASS}>
            <TableLinearProgress active={tableBusy} />
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col transition-opacity duration-200",
                tableBusy && "pointer-events-none opacity-60",
              )}
            >
              <DataTable<DocListRow> dataScope="page"
                data={rows}
                columns={columns}
                defaultSort={{ columnId: "date", dir: "desc" }}
                scrollMode="fill"
                maxVisibleRows={PAGE_SIZE}
                className="min-h-0 flex-1 border-0"
                onRowClick={(row) => router.push(`/docs/${type}/${row.id}`)}
                emptyMessage={`No ${label.toLowerCase()}s found.`}
                selectable
                selectedIds={selectedIds}
                onSelectionChange={setSelectedIds} searchable={false}
              />
            </div>
          </div>
        )}
        <TablePagination
          className="shrink-0"
          pageOffset={pageOffset}
          pageSize={PAGE_SIZE}
          itemCount={initialLoading ? 0 : rows.length}
          hasMore={hasMore}
          loading={initialLoading || fetching}
          busy={searchPending}
          onPrevious={goToPreviousPage}
          onNext={goToNextPage}
          entityLabel={`${label.toLowerCase()}s`}
        />
      </div>
      )}
    </PageShell>
  );
}
