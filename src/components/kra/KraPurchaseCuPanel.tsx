"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { StatusBadge } from "@/components/ui/status-badge";
import { TablePagination } from "@/components/ui/table-pagination";
import { Textarea } from "@/components/ui/textarea";
import { LIST_TABLE_SURFACE_CLASS } from "@/components/layout/page-shell";
import { CopyableCode, FilteredEmpty, StatTiles, type StatTileItem } from "@/components/kra/kra-monitor-ui";
import {
  fetchKraCuRegisterApi,
  matchKraPurchasesApi,
  type KraCuRegister,
  type KraCuRegisterRow,
  type KraPurchaseMatchResult,
} from "@/lib/api/kra-cu";
import { downloadCsv } from "@/lib/export/csv";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

type CuFilter = "all" | "has" | "missing";

function fmtDate(value?: string): string {
  if (!value) return "—";
  const d = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const hasCu = (row: KraCuRegisterRow) => Boolean(row.supplierCuInvoiceNumber?.trim());

/** Supplier bills with the supplier invoice number and CU number typed on them, plus the KRA purchase-file check. */
export function KraPurchaseCuPanel({ dateFrom, dateTo }: { dateFrom: string; dateTo: string }) {
  const router = useRouter();
  const [register, setRegister] = React.useState<KraCuRegister | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [cuFilter, setCuFilter] = React.useState<CuFilter>("all");
  const [pageOffset, setPageOffset] = React.useState(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      setRegister(await fetchKraCuRegisterApi({ dateFrom: dateFrom || undefined, dateTo: dateTo || undefined }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load supplier CU numbers.");
      setRegister(null);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  React.useEffect(() => { void load(); }, [load]);
  React.useEffect(() => { setPageOffset(0); }, [search, cuFilter, register]);

  const purchases = React.useMemo(() => register?.purchases ?? [], [register]);
  const withCu = React.useMemo(() => purchases.filter(hasCu).length, [purchases]);

  const rows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((row) => {
      if (cuFilter === "has" && !hasCu(row)) return false;
      if (cuFilter === "missing" && hasCu(row)) return false;
      if (!q) return true;
      return [row.number, row.supplierInvoiceNumber, row.supplierCuInvoiceNumber, row.party].some((v) => v?.toLowerCase().includes(q));
    });
  }, [purchases, search, cuFilter]);

  const pageRows = rows.slice(pageOffset, pageOffset + PAGE_SIZE);
  const coverage = purchases.length ? Math.round((withCu / purchases.length) * 100) : 0;

  const tiles: StatTileItem[] = [
    { id: "all", label: "Supplier bills", count: loading ? null : purchases.length, tone: "neutral", icon: "FileStack", hint: register?.truncated ? "Latest bills only" : undefined },
    { id: "has", label: "CU number typed", count: loading ? null : withCu, tone: "success", icon: "BadgeCheck", hint: purchases.length ? `${coverage}% of bills` : undefined },
    { id: "missing", label: "CU number missing", count: loading ? null : purchases.length - withCu, tone: "warning", icon: "CircleAlert", hint: purchases.length - withCu > 0 ? "Open a bill to add it" : purchases.length ? "All bills covered" : undefined },
  ];

  const columns = React.useMemo(() => [
    {
      id: "number",
      header: "Bill",
      sticky: true,
      sortValue: (r: KraCuRegisterRow) => r.number,
      accessor: (r: KraCuRegisterRow) => <span className="font-medium">{r.number}</span>,
    },
    { id: "date", header: "Date", sortValue: (r: KraCuRegisterRow) => r.date ?? "", accessor: (r: KraCuRegisterRow) => <span className="whitespace-nowrap tabular-nums">{fmtDate(r.date)}</span> },
    {
      id: "party",
      header: "Supplier",
      sortValue: (r: KraCuRegisterRow) => r.party ?? "",
      accessor: (r: KraCuRegisterRow) => <div className="max-w-[16rem] truncate" title={r.party ?? ""}>{r.party || "—"}</div>,
    },
    { id: "supplierInvoiceNumber", header: "Supplier invoice", sortValue: (r: KraCuRegisterRow) => r.supplierInvoiceNumber ?? "", accessor: (r: KraCuRegisterRow) => <CopyableCode value={r.supplierInvoiceNumber} /> },
    {
      id: "supplierCuInvoiceNumber",
      header: "CU number",
      sortValue: (r: KraCuRegisterRow) => r.supplierCuInvoiceNumber ?? "",
      accessor: (r: KraCuRegisterRow) =>
        hasCu(r) ? (
          <CopyableCode value={r.supplierCuInvoiceNumber} />
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
            <Icons.CircleAlert className="h-3 w-3" /> Missing
          </span>
        ),
    },
    {
      id: "total",
      header: "Total",
      className: "text-right",
      sortValue: (r: KraCuRegisterRow) => r.total ?? 0,
      accessor: (r: KraCuRegisterRow) => <span className="whitespace-nowrap font-medium tabular-nums">{r.total != null ? formatMoney(r.total, "KES") : "—"}</span>,
    },
    { id: "status", header: "Status", sortValue: (r: KraCuRegisterRow) => r.status ?? "", accessor: (r: KraCuRegisterRow) => (r.status ? <StatusBadge status={r.status} /> : "—") },
  ], []);

  const exportRows = () =>
    downloadCsv(
      `kra-cu-purchases-${dateFrom || "start"}-to-${dateTo || new Date().toISOString().slice(0, 10)}.csv`,
      rows.map((row) => ({
        billNumber: row.number,
        supplierInvoiceNumber: row.supplierInvoiceNumber ?? "",
        supplierCuInvoiceNumber: row.supplierCuInvoiceNumber ?? "",
        date: row.date ?? "",
        supplier: row.party ?? "",
        total: row.total ?? "",
        status: row.status ?? "",
      }))
    );

  const activeFilters = (cuFilter !== "all" ? 1 : 0) + (search.trim() ? 1 : 0);
  const clearFilters = () => { setCuFilter("all"); setSearch(""); };

  return (
    <div className="space-y-4">
      <StatTiles
        className="sm:grid-cols-3 xl:grid-cols-3"
        items={tiles}
        activeId={cuFilter}
        onSelect={(id) => setCuFilter((current) => (current === id ? "all" : (id as CuFilter)))}
      />

      <DataTableToolbar
        searchPlaceholder="Search bill, supplier, CU"
        searchValue={search}
        onSearchChange={setSearch}
        activeFiltersCount={activeFilters}
        onClearFilters={clearFilters}
        filters={[{
          id: "cu",
          label: "CU number",
          options: [
            { label: "All bills", value: "all" },
            { label: "CU number typed", value: "has" },
            { label: "CU number missing", value: "missing" },
          ],
          value: cuFilter,
          onChange: (v: string) => setCuFilter(v as CuFilter),
        }]}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="h-8" disabled={loading} onClick={() => void load()} aria-label="Refresh">
              <Icons.RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </Button>
            <Button variant="outline" size="sm" className="h-8" disabled={!rows.length} onClick={exportRows}>
              <Icons.Download className="mr-1.5 h-4 w-4" />
              Export{rows.length ? ` ${rows.length.toLocaleString()}` : ""}
            </Button>
          </div>
        }
      />

      <div className={cn(LIST_TABLE_SURFACE_CLASS, "min-h-[24rem]")}>
        {!loading && rows.length === 0 ? (
          <FilteredEmpty
            title={purchases.length ? "No bills match these filters" : "No supplier bills in this period"}
            description={purchases.length ? "Clear a filter or search for something else." : "Try a wider date range."}
            onClear={activeFilters ? clearFilters : undefined}
          />
        ) : (
          <DataTable<KraCuRegisterRow>
            data={pageRows}
            columns={columns}
            scrollMode="fill"
            maxVisibleRows={PAGE_SIZE}
            searchable={false}
            className="min-h-0 flex-1 border-0"
            onRowClick={(row) => router.push(`/docs/${row.typeKey}/${row.id}`)}
            emptyMessage="Loading supplier bills…"
          />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {register?.truncated ? "Only the latest bills were loaded. Narrow the dates to see older ones." : "Click a row to open the bill and type its CU number."}
        </p>
        <TablePagination
          pageOffset={pageOffset}
          pageSize={PAGE_SIZE}
          itemCount={pageRows.length}
          hasMore={pageOffset + PAGE_SIZE < rows.length}
          loading={loading}
          totalCount={rows.length}
          onPrevious={() => setPageOffset((o) => Math.max(0, o - PAGE_SIZE))}
          onNext={() => setPageOffset((o) => o + PAGE_SIZE)}
          entityLabel="bills"
        />
      </div>

      <KraPurchaseFileCompare />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Compare with the KRA purchase file                                  */
/* ------------------------------------------------------------------ */

type MatchGroup = "matched" | "erpOnly" | "kraOnly" | "missingCu" | "duplicates";
type MatchRow = { key: string; href?: string; left: string; cu?: string; extra?: string; amount?: number };

function KraPurchaseFileCompare() {
  const [csvText, setCsvText] = React.useState("");
  const [fileName, setFileName] = React.useState("");
  const [showPaste, setShowPaste] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [matching, setMatching] = React.useState(false);
  const [match, setMatch] = React.useState<KraPurchaseMatchResult | null>(null);
  const [group, setGroup] = React.useState<MatchGroup>("erpOnly");
  const inputRef = React.useRef<HTMLInputElement>(null);

  const readFile = async (file?: File | null) => {
    if (!file) return;
    setCsvText(await file.text());
    setFileName(file.name);
    setMatch(null);
  };

  const compare = async () => {
    setMatching(true);
    try {
      const result = await matchKraPurchasesApi(csvText);
      setMatch(result);
      const first = (["erpOnly", "kraOnly", "missingCu", "duplicates", "matched"] as MatchGroup[]).find((g) => result[g].length > 0);
      setGroup(first ?? "matched");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not compare the KRA file.");
    } finally {
      setMatching(false);
    }
  };

  const groups: Record<MatchGroup, MatchRow[]> = React.useMemo(() => {
    if (!match) return { matched: [], erpOnly: [], kraOnly: [], missingCu: [], duplicates: [] };
    const bill = (b: KraPurchaseMatchResult["erpOnly"][number]) => ({
      key: b.id, href: `/docs/${b.typeKey ?? "bill"}/${b.id}`, left: b.number, cu: b.supplierCuInvoiceNumber, extra: b.supplierName, amount: b.total,
    });
    return {
      matched: match.matched.map((m) => ({ ...bill(m.bill), extra: m.kra.supplierInvoiceNumber || m.bill.supplierName })),
      erpOnly: match.erpOnly.map(bill),
      kraOnly: match.kraOnly.map((k) => ({ key: k.cuInvoiceNumber, left: k.supplierInvoiceNumber || "—", cu: k.cuInvoiceNumber, extra: k.supplierName, amount: k.amount })),
      missingCu: match.missingCu.map((b) => ({ ...bill(b), cu: "" })),
      duplicates: match.duplicates.map((d, i) => ({ ...bill(d.bill), key: `${d.bill.id}-${i}` })),
    };
  }, [match]);

  const tiles: StatTileItem[] = match
    ? [
        { id: "matched", label: "Matched", count: match.matched.length, tone: "success", icon: "CheckCheck" },
        { id: "erpOnly", label: "On a bill, not in KRA", count: match.erpOnly.length, tone: "warning", icon: "FileQuestion" },
        { id: "kraOnly", label: "In KRA, no bill", count: match.kraOnly.length, tone: "danger", icon: "FileX" },
        { id: "missingCu", label: "Bills missing CU", count: match.missingCu.length, tone: "warning", icon: "CircleAlert" },
        { id: "duplicates", label: "Duplicate CU", count: match.duplicates.length, tone: "info", icon: "Copy" },
      ]
    : [];

  const visible = groups[group];
  const groupLabel = tiles.find((t) => t.id === group)?.label ?? "";

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b bg-muted/30 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icons.GitCompareArrows className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-base">Check bills against KRA</CardTitle>
            <CardDescription>
              Download your purchase list from the KRA portal and drop it here. Each row is matched to a bill by its CU number.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-5">
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void readFile(e.dataTransfer.files?.[0]); }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
            dragging ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/40"
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }}
          />
          {fileName ? (
            <>
              <Icons.FileSpreadsheet className="h-8 w-8 text-primary" />
              <div className="text-sm font-medium">{fileName}</div>
              <div className="text-xs text-muted-foreground">
                {Math.max(0, csvText.trim().split(/\r?\n/).length - 1).toLocaleString()} rows · click to choose another file
              </div>
            </>
          ) : (
            <>
              <Icons.UploadCloud className="h-8 w-8 text-muted-foreground" />
              <div className="text-sm font-medium">Drop the KRA purchase CSV here, or click to choose</div>
              <div className="text-xs text-muted-foreground">The first column, or one named “CU invoice number”, is used to match.</div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setShowPaste((v) => !v)}>
            {showPaste ? "Hide pasted text" : "Or paste the list instead"}
          </button>
          <div className="flex items-center gap-2">
            {csvText ? (
              <Button variant="ghost" size="sm" onClick={() => { setCsvText(""); setFileName(""); setMatch(null); }}>
                Clear
              </Button>
            ) : null}
            <Button size="sm" disabled={matching || !csvText.trim()} onClick={() => void compare()}>
              {matching ? <Icons.Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Icons.GitCompareArrows className="mr-1.5 h-4 w-4" />}
              {matching ? "Comparing…" : "Compare"}
            </Button>
          </div>
        </div>

        {showPaste ? (
          <Textarea
            value={csvText}
            onChange={(e) => { setCsvText(e.target.value); setFileName(""); setMatch(null); }}
            rows={6}
            className="font-mono text-xs"
            placeholder={"CU invoice number,Supplier invoice number,Supplier,Amount,Date\n0090081320000142820,INV-14,Flour Mill,12000,2026-10-01"}
          />
        ) : null}

        {match ? (
          <div className="space-y-3 border-t pt-4">
            {match.truncated ? (
              <p className="text-xs text-muted-foreground">The check used the latest supplier bills. Older bills were left out of this run.</p>
            ) : null}
            <StatTiles className="xl:grid-cols-5" items={tiles} activeId={group} onSelect={(id) => setGroup(id as MatchGroup)} />
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">{groupLabel} <span className="text-muted-foreground">· {visible.length.toLocaleString()}</span></h3>
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                disabled={!visible.length}
                onClick={() =>
                  downloadCsv(
                    `kra-purchase-check-${group}-${new Date().toISOString().slice(0, 10)}.csv`,
                    visible.map((r) => ({ invoiceOrBill: r.left, cuNumber: r.cu ?? "", supplier: r.extra ?? "", amount: r.amount ?? "" }))
                  )
                }
              >
                <Icons.Download className="mr-1.5 h-4 w-4" /> Export list
              </Button>
            </div>
            {visible.length === 0 ? (
              <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Nothing in this group.</div>
            ) : (
              <div className="overflow-hidden rounded-lg border">
                <div className="max-h-[26rem] overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted/80 text-left text-xs text-muted-foreground backdrop-blur">
                      <tr>
                        <th className="px-3 py-2 font-medium">Invoice / bill</th>
                        <th className="px-3 py-2 font-medium">CU number</th>
                        <th className="px-3 py-2 font-medium">Supplier</th>
                        <th className="px-3 py-2 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visible.slice(0, 500).map((r) => (
                        <tr key={r.key} className="hover:bg-muted/40">
                          <td className="px-3 py-2">
                            {r.href ? <Link href={r.href} className="font-medium text-primary hover:underline">{r.left}</Link> : r.left}
                          </td>
                          <td className="px-3 py-2"><CopyableCode value={r.cu} /></td>
                          <td className="max-w-[18rem] truncate px-3 py-2">{r.extra ?? "—"}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.amount != null ? formatMoney(r.amount, "KES") : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {visible.length > 500 ? (
                  <div className="border-t bg-muted/30 px-3 py-2 text-xs text-muted-foreground">Showing 500 of {visible.length.toLocaleString()}. Export the list to see them all.</div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
