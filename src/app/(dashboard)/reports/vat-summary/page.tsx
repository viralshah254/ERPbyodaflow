"use client";

import * as React from "react";
import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { downloadTaxSummaryCsvApi, fetchVatSummaryApi } from "@/lib/api/reports";
import { formatMoney } from "@/lib/money";
import { ExplainThis } from "@/components/copilot/ExplainThis";
import { toast } from "sonner";
import * as Icons from "lucide-react";

/** Today's date in Kenya, as yyyy-mm-dd. */
function nairobiToday() {
  return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
}

export default function VatSummaryReportPage() {
  const [summary, setSummary] = React.useState<Awaited<ReturnType<typeof fetchVatSummaryApi>> | null>(null);
  // A VAT return covers one month, and reading all time at once is more than the server can hold.
  const [range, setRange] = React.useState(() => ({ dateFrom: `${nairobiToday().slice(0, 8)}01`, dateTo: nairobiToday() }));
  const [loadError, setLoadError] = React.useState("");

  React.useEffect(() => {
    let current = true;
    setLoadError("");
    fetchVatSummaryApi(range)
      .then((result) => { if (current) setSummary(result); })
      .catch((error) => { if (current) setLoadError((error as Error).message || "Failed to load VAT summary."); });
    return () => { current = false; };
  }, [range]);

  return (
    <PageShell>
      <PageHeader
        title="VAT summary"
        description="Sales and purchase VAT with source-document drilldown."
        breadcrumbs={[
          { label: "Reports", href: "/reports" },
          { label: "VAT summary" },
        ]}
        sticky
        showCommandHint
        actions={
          <div className="flex gap-2">
            <ExplainThis prompt="Why is VAT higher this month? Explain VAT output vs input." label="Explain" />
            <Button
              variant="outline"
              size="sm"
              disabled={!summary}
              onClick={() =>
                downloadTaxSummaryCsvApi("vat-summary", `vat-summary-${range.dateFrom}-to-${range.dateTo}.csv`, (message) =>
                  toast.error(message || "Export failed.")
                , range)
              }
            >
              <Icons.Download className="mr-2 h-4 w-4" />
              Export
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/reports">Reports</Link>
            </Button>
          </div>
        }
      />
      <div className="p-6">
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label htmlFor="vat-from">From</Label><Input id="vat-from" type="date" value={range.dateFrom} max={range.dateTo} onChange={(e) => e.target.value && setRange((r) => ({ ...r, dateFrom: e.target.value }))} /></div>
          <div className="space-y-1"><Label htmlFor="vat-to">To</Label><Input id="vat-to" type="date" value={range.dateTo} min={range.dateFrom} onChange={(e) => e.target.value && setRange((r) => ({ ...r, dateTo: e.target.value }))} /></div>
          <p className="pb-2 text-xs text-muted-foreground">Up to a year at a time.</p>
        </div>
        {loadError && <p role="alert" className="mb-4 rounded-md border border-destructive p-4 text-destructive">{loadError}</p>}
        {summary && <div className="mb-5 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border bg-muted/20 p-4"><p className="text-xs text-muted-foreground">Non-recoverable VAT retained in costs</p><p className="mt-1 font-semibold">{formatMoney(summary.nonrecoverableVat ?? 0, "KES")}</p></div><div className={`rounded-xl border p-4 ${(summary.unconfirmedInputVat ?? 0) !== 0 ? "border-amber-500/40 bg-amber-500/5" : "bg-muted/20"}`}><p className="text-xs text-muted-foreground">Unconfirmed input VAT · excluded from the claim</p><p className="mt-1 font-semibold">{formatMoney(summary.unconfirmedInputVat ?? 0, "KES")}</p><Link className="mt-2 inline-block text-xs text-primary underline" href="/finance/input-vat">Review input VAT evidence</Link></div></div>}
        <Card>
          <CardHeader>
            <CardTitle>VAT summary</CardTitle>
            <CardDescription>VAT counted once from canonical posted documents.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead className="text-right">Output VAT</TableHead><TableHead className="text-right">Recoverable input VAT</TableHead><TableHead className="text-right">Output less confirmed input</TableHead>
                  <TableHead className="text-right">Posted invoices</TableHead>
                  <TableHead>Currency</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">{range.dateFrom}</TableCell>
                  <TableCell>{range.dateTo}</TableCell>
                  <TableCell className="text-right" data-sort-value={(summary) ? (summary.outputVat) : null}>{summary ? formatMoney(summary.outputVat, "KES") : "—"}</TableCell><TableCell className="text-right" data-sort-value={(summary) ? (summary.inputVat) : null}>{summary ? formatMoney(summary.inputVat, "KES") : "—"}</TableCell><TableCell className="text-right" data-sort-value={(summary) ? (summary.netVat) : null}>{summary ? formatMoney(summary.netVat, "KES") : "—"}</TableCell>
                  <TableCell className="text-right">{summary?.invoiceCount ?? "—"}</TableCell>
                  <TableCell>KES</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <p className="py-3 text-sm text-muted-foreground">{summary?.note}</p>
        {summary?.rowCount != null && summary.rowCount > summary.rows.length && (
          <p className="pb-3 text-sm text-muted-foreground">Showing the newest {summary.rows.length.toLocaleString()} of {summary.rowCount.toLocaleString()} documents. The totals above include all of them; narrow the dates to see the rest.</p>
        )}
        <Table><TableHeader><TableRow><TableHead>Document</TableHead><TableHead>Side</TableHead><TableHead>CU reference</TableHead><TableHead>Gross KES</TableHead><TableHead>VAT KES</TableHead></TableRow></TableHeader>
          <TableBody>{summary?.rows.map((row) => <TableRow key={`${row.id}:${row.date}:${row.number}`}><TableCell><Link href={`/docs/${row.type}/${encodeURIComponent(row.id)}`} className="underline">{row.number}</Link></TableCell><TableCell>{row.side}</TableCell><TableCell>{row.cuNumber || "Missing CU reference"}</TableCell><TableCell data-sort-value={row.gross}>{formatMoney(row.gross, "KES")}</TableCell><TableCell data-sort-value={row.tax}>{formatMoney(row.tax, "KES")}</TableCell></TableRow>)}</TableBody></Table>
      </div>
    </PageShell>
  );
}
