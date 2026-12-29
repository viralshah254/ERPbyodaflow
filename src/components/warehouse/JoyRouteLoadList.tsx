"use client";

import { quickRanges } from "@/lib/date-ranges";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  searchJoyLoadNotes,
  type JoyLoadListPage,
  type JoyLoadListQuery,
  type JoyLoadListView,
  type JoyLoadNoteRow,
  type JoyLoadOrderRow,
  type JoyLoadSection,
} from "@/lib/api/joy-dispatch";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { cn } from "@/lib/utils";

const SECTIONS: Array<{ key: JoyLoadSection; label: string }> = [
  { key: "all", label: "All" },
  { key: "finance", label: "Finance review" },
  { key: "extra", label: "Extra to account for" },
  { key: "trucks", label: "Not cancelled" },
];
const PAGE_SIZES = [25, 50, 100];
/** Rows per page the user last chose, kept in this browser across refreshes. */
const PAGE_SIZE_KEY = "route-loads.page-size";

function savedPageSize(): number | null {
  try {
    const size = Number(window.localStorage.getItem(PAGE_SIZE_KEY));
    return PAGE_SIZES.includes(size) ? size : null;
  } catch {
    return null;
  }
}
const SELECT = "h-9 rounded-md border bg-background px-2 text-sm";

/** Filter choices from the list's facets, keeping the chosen one even when this page no longer has it. */
function facetOptions(names: string[], chosen: string | undefined, label: (name: string) => string) {
  const all = chosen && !names.includes(chosen) ? [...names, chosen] : names;
  return all.map((name) => ({ id: name, label: label(name), keywords: name }));
}

function shiftYmd(ymd: string, days: number) {
  const date = new Date(`${ymd}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function datePresets(today: string) {
  return [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: shiftYmd(today, -1), to: shiftYmd(today, -1) },
    { label: "Last 7 days", from: shiftYmd(today, -6), to: today },
    { label: "Last 30 days", from: shiftYmd(today, -29), to: today },
    ...quickRanges(),
    { label: "Any date", from: "", to: "" },
  ];
}

function dayLabel(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function createdLabel(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.toLocaleString(undefined, { day: "numeric", month: "short" })} · ${date.toLocaleString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

function placeLabel(label: string) {
  const [code, name] = label.split(" - ");
  return name && code && name.trim().toUpperCase() === code.trim().toUpperCase() ? code.trim() : label;
}

type Column<T> = { key: string; label: string; sortable?: boolean; className?: string; cell: (row: T) => React.ReactNode };

function noteColumns(): Array<Column<JoyLoadNoteRow>> {
  return [
    {
      key: "date", label: "Date", sortable: true,
      cell: (row) => (
        <span className="tabular-nums">
          {dayLabel(row.date ?? row.createdAt)}
          {row.createdAt ? <span className="block text-xs text-muted-foreground">{createdLabel(row.createdAt)}</span> : null}
        </span>
      ),
    },
    {
      key: "number", label: "Pick list", sortable: true,
      cell: (row) => <Link className="font-medium text-primary hover:underline" href={`/warehouse/route-pick-lists/${encodeURIComponent(row.id)}`}>{row.number}</Link>,
    },
    { key: "truck", label: "Truck", sortable: true, cell: (row) => <span className="font-mono tracking-wide">{row.truck}</span> },
    { key: "route", label: "Route", sortable: true, cell: (row) => placeLabel(row.routeName) },
    { key: "salesRep", label: "Sales rep", sortable: true, cell: (row) => row.salesReps.join(", ") || <span className="text-muted-foreground">—</span> },
    {
      key: "orders", label: "Orders", sortable: true, className: "text-right",
      cell: (row) => (
        <span className="tabular-nums" title={`${row.invoiceCount} invoiced, ${row.deliveryNoteCount} with a delivery note`}>
          {row.orderCount}
          <span className="text-xs text-muted-foreground"> · {row.invoiceCount} inv</span>
        </span>
      ),
    },
    {
      key: "stage", label: "Stage", sortable: true,
      cell: (row) => (
        <span className="text-muted-foreground">
          {row.stage}
          {row.routeCloseStatus === "CLOSED" ? " · closed" : row.routeCloseStatus === "VARIANCE_PENDING" ? " · close pending" : ""}
        </span>
      ),
    },
    {
      key: "extra", label: "Extra", sortable: true, className: "text-right",
      cell: (row) => row.extraQty > 0
        ? <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">{row.extraQty} to account for</Badge>
        : (row.extraPendingQty ?? 0) > 0
          ? (
            <span
              className="text-xs text-muted-foreground"
              title="Accounting starts when every invoice is signed. Customers who take the delivery note first need only their delivery note."
            >
              {row.extraPendingQty} extra · {row.waitingOrders} {row.waitingOrders === 1 ? "invoice" : "invoices"} to sign
            </span>
          )
          : null,
    },
    {
      key: "open", label: "", className: "text-right",
      cell: (row) => <Link className="font-medium text-primary hover:underline" href={`/warehouse/route-pick-lists/${encodeURIComponent(row.id)}`}>Open pick list</Link>,
    },
  ];
}

function orderColumns(): Array<Column<JoyLoadOrderRow>> {
  const doc = (type: string, id?: string, number?: string) =>
    id ? <Link className="text-primary hover:underline" href={`/docs/${type}/${encodeURIComponent(id)}`}>{number ?? "Open"}</Link> : <span className="text-muted-foreground">—</span>;
  return [
    { key: "date", label: "Date", sortable: true, cell: (row) => <span className="tabular-nums">{dayLabel(row.date)}</span> },
    {
      key: "number", label: "Pick list", sortable: true,
      cell: (row) => <Link className="font-medium text-primary hover:underline" href={`/warehouse/route-pick-lists/${encodeURIComponent(row.noteId)}`}>{row.noteNumber}</Link>,
    },
    { key: "truck", label: "Truck", sortable: true, cell: (row) => <span className="font-mono tracking-wide">{row.truck}</span> },
    { key: "customer", label: "Customer", sortable: true, cell: (row) => <span className="font-medium">{row.customerName}</span> },
    { key: "shipTo", label: "Ship to", sortable: true, className: "max-w-[14rem]", cell: (row) => <span className="line-clamp-2">{row.shipTo || "—"}</span> },
    { key: "salesRep", label: "Sales rep", sortable: true, cell: (row) => row.salesRep || <span className="text-muted-foreground">—</span> },
    { key: "salesOrder", label: "Order", sortable: true, cell: (row) => doc("sales-order", row.salesOrderId, row.salesOrderNumber) },
    {
      key: "invoice", label: "Invoice", sortable: true,
      cell: (row) => (
        <span className="space-y-0.5">
          {doc("invoice", row.invoiceId, row.invoiceNumber)}
          {(row.extraInvoices ?? []).map((inv) => (
            <span key={inv.id} className="block text-xs">
              <Link className="text-primary hover:underline" href={`/docs/invoice/${encodeURIComponent(inv.id)}`}>{inv.number}</Link>
              <span className="text-muted-foreground"> · second invoice</span>
            </span>
          ))}
        </span>
      ),
    },
    { key: "deliveryNote", label: "Delivery note", sortable: true, cell: (row) => doc("delivery-note", row.deliveryNoteId, row.deliveryNoteNumber) },
    {
      key: "extra", label: "Extra", sortable: true, className: "text-right",
      cell: (row) => row.extraQty > 0 ? <span className="font-medium text-amber-700 dark:text-amber-400">{row.extraQty}</span> : null,
    },
  ];
}

function readQuery(params: URLSearchParams, defaults: { section: JoyLoadSection; from: string; to: string }): JoyLoadListQuery {
  const section = params.get("ls") as JoyLoadSection | null;
  return {
    view: params.get("lv") === "orders" ? "orders" : "notes",
    section: section && SECTIONS.some((row) => row.key === section) ? section : defaults.section,
    from: params.has("from") ? params.get("from") ?? "" : defaults.from,
    to: params.has("to") ? params.get("to") ?? "" : defaults.to,
    q: params.get("q") ?? "",
    salesRep: params.get("rep") ?? "",
    route: params.get("route") ?? "",
    sort: params.get("sort") ?? "date",
    dir: params.get("dir") === "asc" ? "asc" : "desc",
    page: Math.max(1, Number(params.get("page")) || 1),
    pageSize: PAGE_SIZES.includes(Number(params.get("size"))) ? Number(params.get("size")) : 25,
  };
}

/** Keep the filters in the address, so back, refresh and shared links show the same list. */
function writeQuery(query: JoyLoadListQuery) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const set = (key: string, value: string | number | undefined, fallback?: string | number) => {
    if (value === undefined || value === "" || value === fallback) url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  };
  set("lv", query.view, "notes");
  set("ls", query.section);
  url.searchParams.set("from", query.from ?? "");
  url.searchParams.set("to", query.to ?? "");
  set("q", query.q);
  set("rep", query.salesRep);
  set("route", query.route);
  set("sort", query.sort, "date");
  set("dir", query.dir, "desc");
  set("page", query.page, 1);
  set("size", query.pageSize, 25);
  window.history.replaceState(window.history.state, "", url.toString());
}

/**
 * Every route load by date: pick lists or the orders on them, with search, filters, sorting and pages.
 * The server does the work, so only one page is sent.
 */
export function JoyRouteLoadList({ defaultSection = "all", title }: { defaultSection?: JoyLoadSection; title: string }) {
  const params = useSearchParams();
  const today = React.useMemo(() => todayNairobiYmd(), []);
  const [query, setQuery] = React.useState<JoyLoadListQuery>(() =>
    // Finance works its queue whatever the date; dispatch starts on the last 7 days.
    readQuery(new URLSearchParams(params.toString()), defaultSection === "finance"
      ? { section: defaultSection, from: "", to: "" }
      : { section: defaultSection, from: shiftYmd(today, -6), to: today }),
  );
  const [search, setSearch] = React.useState(query.q ?? "");
  const [data, setData] = React.useState<JoyLoadListPage<JoyLoadNoteRow> | JoyLoadListPage<JoyLoadOrderRow> | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  // Before the first load, take the rows per page saved in this browser (unless the address sets one).
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const saved = params.has("size") ? null : savedPageSize();
    if (saved && saved !== query.pageSize) setQuery((current) => ({ ...current, pageSize: saved }));
    setReady(true);
    // Only once, on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = React.useCallback((patch: Partial<JoyLoadListQuery>, keepPage = false) => {
    setQuery((current) => ({ ...current, ...patch, ...(keepPage ? {} : { page: 1 }) }));
  }, []);

  // Search waits for a pause in typing.
  React.useEffect(() => {
    if (search === (query.q ?? "")) return;
    const timer = window.setTimeout(() => update({ q: search.trim() }), 300);
    return () => window.clearTimeout(timer);
  }, [search, query.q, update]);

  React.useEffect(() => {
    if (!ready) return;
    writeQuery(query);
    let live = true;
    setLoading(true);
    searchJoyLoadNotes(query)
      .then((page) => {
        if (!live) return;
        setData(page);
        setError(null);
        if (page.page !== query.page) setQuery((current) => ({ ...current, page: page.page }));
      })
      .catch((reason) => {
        if (!live) return;
        const message = reason instanceof Error ? reason.message : "Could not load the route loads";
        setError(message);
        toast.error(message);
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [query, ready]);

  const view: JoyLoadListView = query.view;
  const columns = (view === "orders" ? orderColumns() : noteColumns()) as Array<Column<JoyLoadNoteRow | JoyLoadOrderRow>>;
  const rows = (data?.view === view ? data.items : []) as Array<JoyLoadNoteRow | JoyLoadOrderRow>;
  const presets = datePresets(today);
  const activePreset = presets.find((preset) => preset.from === (query.from ?? "") && preset.to === (query.to ?? ""));
  const filtersOn = Boolean(query.q || query.salesRep || query.route);
  const first = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  const sortBy = (key: string) => {
    if (query.sort === key) update({ dir: query.dir === "asc" ? "desc" : "asc" }, true);
    else update({ sort: key, dir: key === "date" || key === "extra" || key === "orders" ? "desc" : "asc" }, true);
  };

  return (
    <section id="route-loads" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" asChild>
          <Link
            href={`/warehouse/route-pick-lists/stock-report?${new URLSearchParams({
              ...(query.from ? { from: query.from } : {}),
              ...(query.to ? { to: query.to } : {}),
              ...(query.route ? { route: query.route } : {}),
              ...(query.salesRep ? { salesRep: query.salesRep } : {}),
            }).toString()}`}
          >
            Stock movement report
          </Link>
        </Button>
        <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Show">
          {(["notes", "orders"] as const).map((key) => (
            <Button
              key={key}
              size="sm"
              variant={view === key ? "secondary" : "ghost"}
              aria-pressed={view === key}
              onClick={() => update({ view: key, sort: "date", dir: "desc" })}
            >
              {key === "notes" ? "By pick list" : "By order"}
            </Button>
          ))}
        </div>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              aria-label="Search route loads"
              className="pl-8"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Invoice, delivery note, customer, order, ship to, truck or pick list"
            />
          </div>
          <div className="w-full sm:w-[15rem]" aria-label="Sales rep" role="group">
            <SearchableSelect
              value={query.salesRep}
              onValueChange={(value) => update({ salesRep: value })}
              options={facetOptions(data?.facets.salesReps ?? [], query.salesRep, (name) => name)}
              placeholder="All sales reps"
              searchPlaceholder="Type a sales rep…"
              emptyMessage="No sales rep matches."
              allowClear
            />
          </div>
          <div className="w-full sm:w-[15rem]" aria-label="Route" role="group">
            <SearchableSelect
              value={query.route}
              onValueChange={(value) => update({ route: value })}
              options={facetOptions(data?.facets.routes ?? [], query.route, placeLabel)}
              placeholder="All routes"
              searchPlaceholder="Type a route…"
              emptyMessage="No route matches."
              allowClear
            />
          </div>
          {filtersOn ? (
            <Button size="sm" variant="ghost" onClick={() => { setSearch(""); update({ q: "", salesRep: "", route: "" }); }}>
              <X className="mr-1 h-4 w-4" aria-hidden />
              Clear
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {presets.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant={activePreset?.label === preset.label ? "secondary" : "ghost"}
              aria-pressed={activePreset?.label === preset.label}
              onClick={() => update({ from: preset.from, to: preset.to })}
            >
              {preset.label}
            </Button>
          ))}
          <label className="flex items-center gap-1 text-muted-foreground">
            From
            <Input type="date" aria-label="From date" className="h-9 w-[9.5rem]" value={query.from} max={query.to || undefined} onChange={(event) => update({ from: event.target.value })} />
          </label>
          <label className="flex items-center gap-1 text-muted-foreground">
            To
            <Input type="date" aria-label="To date" className="h-9 w-[9.5rem]" value={query.to} min={query.from || undefined} onChange={(event) => update({ to: event.target.value })} />
          </label>
        </div>
      </div>

      <nav aria-label="Load stage" className="flex flex-wrap gap-1 border-b">
        {SECTIONS.map((row) => {
          const count = data?.counts[row.key];
          const active = query.section === row.key;
          return (
            <button
              key={row.key}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => update({ section: row.key })}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm",
                active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {row.label}
              {typeof count === "number" ? (
                <span className={cn("ml-1.5 tabular-nums", row.key === "extra" && count > 0 ? "font-medium text-amber-700 dark:text-amber-400" : "")}>{count}</span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className={cn("overflow-x-auto rounded-lg border transition-opacity", loading && data ? "opacity-60" : "")} aria-busy={loading}>
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              {columns.map((column) => {
                const sorted = query.sort === column.key;
                return (
                  <th key={column.key} scope="col" className={cn("px-3 py-2 font-medium", column.className)} aria-sort={sorted ? (query.dir === "asc" ? "ascending" : "descending") : undefined}>
                    {column.sortable ? (
                      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => sortBy(column.key)}>
                        {column.label}
                        {sorted ? (query.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />) : null}
                      </button>
                    ) : column.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={"salesOrderId" in row ? `${row.noteId}-${row.salesOrderId}` : row.id} className="border-t align-top hover:bg-muted/30">
                {columns.map((column) => (
                  <td key={column.key} className={cn("px-3 py-2.5", column.className)}>{column.cell(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {loading ? "Loading route loads…" : error ? error : filtersOn || query.from || query.to
              ? "Nothing matches these filters. Try another date or clear the search."
              : "No route loads here."}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span aria-live="polite">
          {data?.total ? `${first}–${last} of ${data.total} ${view === "orders" ? "orders" : "pick lists"}` : ""}
          {data?.truncated ? " · showing the newest 2000 loads, narrow the dates to see older ones" : ""}
        </span>
        <div className="flex items-center gap-2">
          <select aria-label="Rows per page" className={cn(SELECT, "h-8")} value={query.pageSize} onChange={(event) => {
            const size = Number(event.target.value);
            try {
              window.localStorage.setItem(PAGE_SIZE_KEY, String(size));
            } catch {
              // Private mode: the choice lasts for this visit only.
            }
            update({ pageSize: size });
          }}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!data || data.page <= 1 || loading} onClick={() => update({ page: (data?.page ?? 1) - 1 }, true)}>
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Previous
          </Button>
          <span className="tabular-nums">{data ? `Page ${data.page} of ${data.pages}` : ""}</span>
          <Button size="sm" variant="outline" disabled={!data || data.page >= data.pages || loading} onClick={() => update({ page: (data?.page ?? 1) + 1 }, true)}>
            Next
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    </section>
  );
}

