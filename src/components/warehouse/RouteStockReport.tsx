"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchRouteStockReport,
  type RouteStockLoad,
  type RouteStockProduct,
  type RouteStockReport as Report,
  type RouteStockReportQuery,
} from "@/lib/api/joy-dispatch";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { DateRangePresets } from "@/components/ui/date-range-filter";

const SELECT = "h-9 min-w-[10rem] rounded-md border bg-background px-2 text-sm";
const qty = (n: number) => (Math.abs(n) < 0.00005 ? "" : String(Math.round(n * 10000) / 10000));
const money = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function dayLabel(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
}

function readQuery(params: URLSearchParams): RouteStockReportQuery {
  const today = todayNairobiYmd();
  const noteId = params.get("noteId") ?? "";
  return {
    from: params.get("from") ?? (noteId ? "" : today),
    to: params.get("to") ?? (noteId ? "" : today),
    route: params.get("route") ?? "",
    salesRep: params.get("salesRep") ?? "",
    noteId,
    product: params.get("product") ?? "",
    issuesOnly: params.get("issuesOnly") !== "0",
  };
}

function ProductRows({ product }: { product: RouteStockProduct }) {
  return (
    <>
      {product.movements.map((move, index) => (
        <tr key={index} className="border-t align-top">
          <td className="px-2 py-1">
            {index === 0 ? (
              <span className="font-medium">
                {product.sku ? <span className="mr-1 font-mono text-xs text-muted-foreground">{product.sku}</span> : null}
                {product.name}
              </span>
            ) : null}
          </td>
          <td className="px-2 py-1">{move.label}</td>
          <td className="px-2 py-1">
            {move.customerName ? <span>{move.customerName}</span> : null}
            {move.salesOrderNumber ? <span className="text-muted-foreground"> · {move.salesOrderNumber}</span> : null}
            {move.salesRep ? <span className="block text-xs text-muted-foreground">{move.salesRep}</span> : null}
          </td>
          <td className="px-2 py-1">
            {move.documents.map((doc) => (
              <span key={`${doc.type}-${doc.number}`} className="mr-2 inline-block">
                {doc.id && doc.type !== "transfer"
                  ? <Link className="text-primary hover:underline print:text-foreground" href={`/docs/${doc.type}/${encodeURIComponent(doc.id)}`}>{doc.number}</Link>
                  : doc.number}
              </span>
            ))}
          </td>
          <td className="px-2 py-1 text-right tabular-nums">{qty(move.stockIn)}</td>
          <td className="px-2 py-1 text-right tabular-nums">{qty(move.stockOut)}</td>
          <td className="px-2 py-1 text-xs text-muted-foreground">
            {[move.note, typeof move.amount === "number" ? `KES ${money(move.amount)}` : undefined, move.recordedBy].filter(Boolean).join(" · ")}
          </td>
        </tr>
      ))}
      <tr className="border-t bg-muted/40 font-medium">
        <td className="px-2 py-1" colSpan={4}>
          {product.name}: still to account for
        </td>
        <td className="px-2 py-1 text-right tabular-nums">{qty(product.stockIn) || "0"}</td>
        <td className="px-2 py-1 text-right tabular-nums">{qty(product.stockOut) || "0"}</td>
        <td className={product.balance > 0 ? "px-2 py-1 text-amber-700 dark:text-amber-400" : "px-2 py-1"}>
          {product.balance > 0 ? `${qty(product.balance)} ${product.unit ?? ""} not accounted for` : product.balance < 0 ? `${qty(-product.balance)} more out than in` : "Balanced"}
        </td>
      </tr>
    </>
  );
}

function LoadSection({ load }: { load: RouteStockLoad }) {
  return (
    <section className="space-y-2 break-inside-avoid-page rounded-lg border bg-card p-3 print:border-0 print:p-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">
          <Link className="text-primary hover:underline print:text-foreground" href={`/warehouse/route-pick-lists/${encodeURIComponent(load.id)}`}>{load.number}</Link>
          <span className="ml-2 font-mono text-sm">{load.truck}</span>
          <span className="ml-2 text-sm font-normal text-muted-foreground">{load.routeName} · {dayLabel(load.date)} · {load.stage}</span>
        </h2>
        <p className="text-sm text-muted-foreground">Sales reps: {load.salesReps.join(", ") || "—"}</p>
      </div>
      {!load.ready && load.waitingOrders > 0 ? (
        <p className="text-xs text-muted-foreground">
          {load.waitingOrders} {load.waitingOrders === 1 ? "order is" : "orders are"} still waiting for a signed invoice or delivery note, so the extra cannot be accounted for yet.
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-2 py-1 font-medium">Product</th>
              <th className="px-2 py-1 font-medium">Movement</th>
              <th className="px-2 py-1 font-medium">Customer · order</th>
              <th className="px-2 py-1 font-medium">Documents</th>
              <th className="px-2 py-1 text-right font-medium">Stock in</th>
              <th className="px-2 py-1 text-right font-medium">Stock out</th>
              <th className="px-2 py-1 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {load.products.map((product) => <ProductRows key={product.productId} product={product} />)}
          </tbody>
          <tfoot>
            <tr className="border-t-2 font-semibold">
              <td className="px-2 py-1.5" colSpan={4}>Total for {load.number}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{qty(load.totals.stockIn) || "0"}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{qty(load.totals.stockOut) || "0"}</td>
              <td className="px-2 py-1.5 text-sm font-normal">
                {[
                  load.totals.balance > 0 ? `${qty(load.totals.balance)} not accounted for` : "Balanced",
                  load.totals.accounted > 0 ? `${qty(load.totals.accounted)} accounted for` : undefined,
                  load.totals.repBilled > 0 ? `KES ${money(load.totals.repBilled)} billed to reps` : undefined,
                  load.totals.customerBilled > 0 ? `KES ${money(load.totals.customerBilled)} on second invoices` : undefined,
                ].filter(Boolean).join(" · ")}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/**
 * How stock moved on each truck run, for printing: stock in (loaded, credited back) against stock out
 * (delivered, accounted for), product by product, with delivery note edits and second invoices.
 */
export function RouteStockReport() {
  const params = useSearchParams();
  const router = useRouter();
  const query = React.useMemo(() => readQuery(new URLSearchParams(params.toString())), [params]);
  const [data, setData] = React.useState<Report | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const update = (next: Partial<RouteStockReportQuery>) => {
    const merged = { ...query, ...next };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(merged)) {
      if (key === "issuesOnly") { if (!value) search.set("issuesOnly", "0"); continue; }
      if (value) search.set(key, String(value));
    }
    router.replace(`/warehouse/route-pick-lists/stock-report?${search.toString()}`, { scroll: false });
  };

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchRouteStockReport(query)
      .then((report) => { if (active) setData(report); })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
        toast.error(err.message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query]);

  const loads = data?.loads ?? [];
  const grand = loads.reduce(
    (sum, load) => ({
      stockIn: sum.stockIn + load.totals.stockIn,
      stockOut: sum.stockOut + load.totals.stockOut,
      balance: sum.balance + load.totals.balance,
      repBilled: sum.repBilled + load.totals.repBilled,
      customerBilled: sum.customerBilled + load.totals.customerBilled,
    }),
    { stockIn: 0, stockOut: 0, balance: 0, repBilled: 0, customerBilled: 0 },
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/warehouse/route-pick-lists" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Route loads
        </Link>
        <Button size="sm" variant="outline" onClick={() => window.print()} disabled={!loads.length}>
          <Printer className="mr-1 h-4 w-4" aria-hidden /> Print
        </Button>
      </div>

      <div>
        <h1 className="text-xl font-semibold">Route stock movement</h1>
        <p className="text-sm text-muted-foreground">
          Stock in is what went onto the truck: the load, and goods credited back from customers. Stock out is what left it:
          each customer&apos;s delivery note or invoice, and the extra accounted for. What is left is still to account for.
        </p>
        <p className="hidden text-sm print:block">
          {query.noteId ? `Pick list ${loads[0]?.number ?? ""}` : `${query.from || "…"} to ${query.to || "…"}`}
          {query.route ? ` · ${query.route}` : ""}{query.salesRep ? ` · ${query.salesRep}` : ""}
          {query.issuesOnly ? " · products with changes only" : ""}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 text-sm print:hidden">
        {query.noteId ? (
          <span className="flex items-center gap-2">
            Pick list {loads[0]?.number ?? ""}
            <Button size="sm" variant="ghost" onClick={() => update({ noteId: "", from: todayNairobiYmd(), to: todayNairobiYmd() })}>Show by date</Button>
          </span>
        ) : (
          <>
            <label className="flex items-center gap-1 text-muted-foreground">
              From
              <Input type="date" aria-label="From date" className="h-9 w-[9.5rem]" value={query.from} max={query.to || undefined} onChange={(e) => update({ from: e.target.value })} />
            </label>
            <label className="flex items-center gap-1 text-muted-foreground">
              To
              <Input type="date" aria-label="To date" className="h-9 w-[9.5rem]" value={query.to} min={query.from || undefined} onChange={(e) => update({ to: e.target.value })} />
            </label>
            <DateRangePresets from={query.from ?? ""} to={query.to ?? ""} onChange={(range) => update({ from: range.from, to: range.to })} />
            <select aria-label="Route" className={SELECT} value={query.route} onChange={(e) => update({ route: e.target.value })}>
              <option value="">All routes</option>
              {(data?.facets.routes ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <select aria-label="Sales rep" className={SELECT} value={query.salesRep} onChange={(e) => update({ salesRep: e.target.value })}>
              <option value="">All sales reps</option>
              {(data?.facets.salesReps ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </>
        )}
        <select aria-label="Product" className={SELECT} value={query.product} onChange={(e) => update({ product: e.target.value })}>
          <option value="">All products</option>
          {(data?.facets.products ?? [])
            .filter((row) => !query.issuesOnly || row.hasIssue || row.productId === query.product)
            .map((row) => <option key={row.productId} value={row.productId}>{row.sku ? `${row.sku} · ` : ""}{row.name}</option>)}
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" className="accent-primary" checked={query.issuesOnly} onChange={(e) => update({ issuesOnly: e.target.checked })} />
          Only products with changes (cuts, credits, extra)
        </label>
      </div>

      {loading && !data ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {error && !loading ? <p className="text-sm text-destructive">{error}</p> : null}
      {data && !loads.length && !loading ? (
        <p className="text-sm text-muted-foreground">
          No loaded trucks {query.issuesOnly ? "with changes " : ""}for these filters.
        </p>
      ) : null}
      {data?.truncated ? <p className="text-xs text-muted-foreground">Showing the first 300 pick lists. Narrow the dates to see the rest.</p> : null}

      {loads.map((load) => <LoadSection key={load.id} load={load} />)}

      {loads.length > 1 ? (
        <div className="rounded-lg border bg-card p-3 text-sm font-medium print:border-0">
          All {loads.length} pick lists: {qty(grand.stockIn) || "0"} in, {qty(grand.stockOut) || "0"} out,{" "}
          {grand.balance > 0 ? `${qty(grand.balance)} not accounted for` : "balanced"}
          {grand.repBilled > 0 ? ` · KES ${money(grand.repBilled)} billed to reps` : ""}
          {grand.customerBilled > 0 ? ` · KES ${money(grand.customerBilled)} on second invoices` : ""}
        </div>
      ) : null}
    </div>
  );
}
