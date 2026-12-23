"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  fetchKraCuRegisterApi,
  matchKraPurchasesApi,
  type KraCuRegister,
  type KraPurchaseMatchResult,
} from "@/lib/api/kra-cu";
import { downloadCsv } from "@/lib/export/csv";
import { formatMoney } from "@/lib/money";
import { toast } from "sonner";
import * as Icons from "lucide-react";

function CuCell({ value }: { value?: string }) {
  const text = value?.trim();
  if (!text) return <span className="text-muted-foreground">—</span>;
  return <span className="font-mono text-xs">{text}</span>;
}

const CU_FILTER_OPTIONS = [
  { label: "All bills", value: "all" },
  { label: "CU number typed", value: "has" },
  { label: "CU number missing", value: "missing" },
] as const;
type CuFilter = (typeof CU_FILTER_OPTIONS)[number]["value"];

/** Supplier bills with the supplier invoice number and CU number typed on them, plus the KRA purchase-file comparison. */
export function KraPurchaseCuPanel({ dateFrom, dateTo }: { dateFrom: string; dateTo: string }) {
  const [register, setRegister] = React.useState<KraCuRegister | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [cuFilter, setCuFilter] = React.useState<CuFilter>("all");
  const [csvText, setCsvText] = React.useState("");
  const [matching, setMatching] = React.useState(false);
  const [match, setMatch] = React.useState<KraPurchaseMatchResult | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      setRegister(
        await fetchKraCuRegisterApi({
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        })
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load supplier CU numbers.");
      setRegister(null);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const rows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return (register?.purchases ?? []).filter((row) => {
      const hasCu = Boolean(row.supplierCuInvoiceNumber?.trim());
      if (cuFilter === "has" && !hasCu) return false;
      if (cuFilter === "missing" && hasCu) return false;
      if (!q) return true;
      return [row.number, row.supplierInvoiceNumber, row.supplierCuInvoiceNumber, row.party]
        .some((value) => value?.toLowerCase().includes(q));
    });
  }, [register, search, cuFilter]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Supplier bills</CardTitle>
            <CardDescription>
              {register
                ? `${rows.length} shown · ${register.purchases.length} loaded of ${register.purchaseTotal} supplier bills. CU numbers are typed on the bill.`
                : "Supplier invoice number and CU number typed on the bill"}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Bill, supplier invoice, CU or supplier"
              className="h-8 w-64"
            />
            <Select value={cuFilter} onValueChange={(value) => setCuFilter(value as CuFilter)}>
              <SelectTrigger className="h-8 w-44" aria-label="CU number">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CU_FILTER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void load()}>
              <Icons.RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!rows.length}
              onClick={() =>
                downloadCsv(
                  `kra-cu-purchases-${new Date().toISOString().slice(0, 10)}.csv`,
                  rows.map((row) => ({
                    billNumber: row.number,
                    supplierInvoiceNumber: row.supplierInvoiceNumber ?? "",
                    supplierCuInvoiceNumber: row.supplierCuInvoiceNumber ?? "",
                    date: row.date ?? "",
                    supplier: row.party ?? "",
                    total: row.total ?? "",
                    status: row.status ?? "",
                  }))
                )
              }
            >
              <Icons.Download className="mr-1.5 h-4 w-4" />
              Export
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {register?.truncated ? (
            <p className="mb-3 text-xs text-muted-foreground">Only the latest bills were loaded. Narrow the dates to see older ones.</p>
          ) : null}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Bill number</TableHead>
                <TableHead>Supplier invoice no.</TableHead>
                <TableHead>CU number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground">Loading purchases…</TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground">No supplier bills match these filters.</TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link href={`/docs/${row.typeKey}/${row.id}`} className="font-medium hover:underline">
                        {row.number}
                      </Link>
                    </TableCell>
                    <TableCell><CuCell value={row.supplierInvoiceNumber} /></TableCell>
                    <TableCell><CuCell value={row.supplierCuInvoiceNumber} /></TableCell>
                    <TableCell>{row.date ?? "—"}</TableCell>
                    <TableCell>{row.party ?? "—"}</TableCell>
                    <TableCell className="text-right" data-sort-value={row.total != null ? row.total : null}>{row.total != null ? formatMoney(row.total, "KES") : "—"}</TableCell>
                    <TableCell>{row.status ?? "—"}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Compare purchases with KRA</CardTitle>
          <CardDescription>
            Paste the purchase list from KRA, or upload the CSV. The first column, or a column named CU invoice number, is matched to the CU typed on each bill.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="kra-csv">KRA purchase file</Label>
            <Textarea
              id="kra-csv"
              value={csvText}
              onChange={(event) => setCsvText(event.target.value)}
              rows={6}
              className="font-mono text-xs"
              placeholder={"CU invoice number,Supplier invoice number,Supplier,Amount,Date\n0090081320000142820,INV-14,Flour Mill,12000,2026-10-01"}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="file"
              accept=".csv,text/csv,text/plain"
              className="max-w-sm"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setCsvText(await file.text());
              }}
            />
            <Button
              type="button"
              disabled={matching || !csvText.trim()}
              onClick={async () => {
                setMatching(true);
                try {
                  setMatch(await matchKraPurchasesApi(csvText));
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not compare the KRA file.");
                } finally {
                  setMatching(false);
                }
              }}
            >
              {matching ? "Comparing…" : "Compare"}
            </Button>
          </div>
          {match ? <MatchSummary match={match} /> : null}
        </CardContent>
      </Card>
    </div>
  );
}

function MatchSummary({ match }: { match: KraPurchaseMatchResult }) {
  return (
    <div className="space-y-4">
      {match.truncated ? (
        <p className="text-sm text-muted-foreground">
          The comparison used the latest supplier bills. Older bills were left out of this run.
        </p>
      ) : null}
      <p className="text-sm">
        {match.matched.length} matched · {match.erpOnly.length} on bills only · {match.kraOnly.length} in the KRA file only · {match.missingCu.length} bills missing a CU · {match.duplicates.length} duplicate CU
      </p>
      <MatchBlock
        title="Matched"
        rows={match.matched.map((row) => ({
          key: row.bill.id,
          href: `/docs/${row.bill.typeKey ?? "bill"}/${row.bill.id}`,
          left: row.bill.number,
          cu: row.bill.supplierCuInvoiceNumber,
          extra: row.kra.supplierInvoiceNumber || row.bill.supplierName,
        }))}
      />
      <MatchBlock
        title="On a bill, not in this KRA file"
        rows={match.erpOnly.map((bill) => ({
          key: bill.id,
          href: `/docs/${bill.typeKey ?? "bill"}/${bill.id}`,
          left: bill.number,
          cu: bill.supplierCuInvoiceNumber,
          extra: bill.supplierName,
        }))}
      />
      <MatchBlock
        title="In the KRA file, not on a bill"
        rows={match.kraOnly.map((row) => ({
          key: row.cuInvoiceNumber,
          left: row.supplierInvoiceNumber || "—",
          cu: row.cuInvoiceNumber,
          extra: row.supplierName,
        }))}
      />
      <MatchBlock
        title="Bills still missing a CU number"
        rows={match.missingCu.map((bill) => ({
          key: bill.id,
          href: `/docs/${bill.typeKey ?? "bill"}/${bill.id}`,
          left: bill.number,
          cu: "",
          extra: bill.supplierName,
        }))}
      />
    </div>
  );
}

function MatchBlock({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ key: string; href?: string; left: string; cu?: string; extra?: string }>;
}) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice / bill</TableHead>
            <TableHead>CU number</TableHead>
            <TableHead>Supplier</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(0, 100).map((row) => (
            <TableRow key={row.key}>
              <TableCell>
                {row.href ? (
                  <Link href={row.href} className="font-medium hover:underline">{row.left}</Link>
                ) : (
                  row.left
                )}
              </TableCell>
              <TableCell><CuCell value={row.cu} /></TableCell>
              <TableCell>{row.extra ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > 100 ? (
        <p className="mt-2 text-xs text-muted-foreground">Showing the first 100 of {rows.length}.</p>
      ) : null}
    </div>
  );
}
