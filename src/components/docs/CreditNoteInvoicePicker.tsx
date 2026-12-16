"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchEligibleCreditInvoicesApi } from "@/lib/api/documents";
import {
  creditInvoiceCover,
  formatCreditInvoiceDate,
  type CreditInvoiceChoice,
} from "@/lib/docs/credit-note-invoices";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import * as Icons from "lucide-react";

const PAGE_SIZE = 20;
const WINDOW_DAYS = 30;

type SortKey = "newest" | "oldest" | "amount_desc" | "amount_asc";
const SORT_LABELS: Record<SortKey, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  amount_desc: "Highest amount",
  amount_asc: "Lowest amount",
};

function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function CreditNoteInvoicePicker({
  customerId,
  creditDate,
  currency,
  selected,
  onChange,
  excludeCreditNoteId,
}: {
  customerId?: string;
  creditDate?: string;
  currency: string;
  selected: CreditInvoiceChoice[];
  onChange: (next: CreditInvoiceChoice[]) => void;
  excludeCreditNoteId?: string;
}) {
  const [search, setSearch] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("newest");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const listRef = React.useRef<HTMLUListElement>(null);
  const sentinelRef = React.useRef<HTMLLIElement>(null);
  const windowTo = creditDate ? creditDate.slice(0, 10) : "";
  const windowFrom = windowTo ? shiftYmd(windowTo, -WINDOW_DAYS) : "";
  const [items, setItems] = React.useState<CreditInvoiceChoice[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState("");
  const requestRef = React.useRef(0);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = React.useCallback(
    async (nextCursor: string | null, append: boolean) => {
      if (!customerId || !creditDate) {
        setItems([]);
        setCursor(null);
        setHasMore(false);
        setError("");
        return;
      }
      const request = ++requestRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const page = await fetchEligibleCreditInvoicesApi({
          customerId,
          date: creditDate,
          search: query || undefined,
          cursor: nextCursor,
          limit: PAGE_SIZE,
          excludeCreditNoteId,
          sort,
          from: fromDate || undefined,
          to: toDate || undefined,
        });
        if (request !== requestRef.current) return;
        setItems((prev) => {
          const rows = append ? [...prev, ...page.items] : page.items;
          const seen = new Set<string>();
          return rows.filter((row) => {
            if (seen.has(row.id)) return false;
            seen.add(row.id);
            return true;
          });
        });
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      } catch (err) {
        if (request !== requestRef.current) return;
        if (!append) setItems([]);
        setHasMore(false);
        setError(err instanceof Error ? err.message : "Invoices could not load.");
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [creditDate, customerId, excludeCreditNoteId, query, sort, fromDate, toDate]
  );

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
    void load(null, false);
  }, [load]);

  // Load the next page when the user scrolls near the end of the list.
  React.useEffect(() => {
    const root = listRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loading && !loadingMore && cursor) {
          void load(cursor, true);
        }
      },
      { root, rootMargin: "120px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [cursor, hasMore, load, loading, loadingMore, items.length]);

  const filtered = Boolean(fromDate || toDate);

  const selectedIds = React.useMemo(() => new Set(selected.map((row) => row.id)), [selected]);
  const cover = creditInvoiceCover(selected);
  const ready = Boolean(customerId && creditDate);

  const toggle = (row: CreditInvoiceChoice) => {
    if (row.remaining <= 0.009) return;
    if (selectedIds.has(row.id)) onChange(selected.filter((item) => item.id !== row.id));
    else onChange([...selected, row]);
  };

  return (
    <section className="space-y-3 rounded-lg border bg-muted/20 p-4" aria-labelledby="credit-invoice-cover-label">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <Label id="credit-invoice-cover-label">
            Invoices <span className="text-destructive">*</span>
          </Label>
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            Any posted invoice for this customer in the 30 days up to this date. Pick one or several. KRA credits one invoice, so we use the one with enough total and VAT left to cover this credit note.
          </p>
        </div>
        {selected.length > 0 && (
          <p className="text-sm font-medium tabular-nums">
            Largest left {formatMoney(cover, selected[0]?.currency || currency)}
          </p>
        )}
      </div>

      {!customerId ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
          Choose the customer first. Then you can pick their invoices.
        </p>
      ) : !creditDate ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">
          Set the credit note date to see invoices from the 30 days up to that date.
        </p>
      ) : (
        <>
          <div className="relative">
            <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search invoice number"
              aria-label="Search invoices"
              className="pl-9"
              disabled={!ready}
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="credit-invoice-sort" className="text-xs text-muted-foreground">Sort</Label>
              <select
                id="credit-invoice-sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                  <option key={key} value={key}>
                    {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="credit-invoice-from" className="text-xs text-muted-foreground">From</Label>
              <Input
                id="credit-invoice-from"
                type="date"
                value={fromDate}
                min={windowFrom}
                max={toDate || windowTo}
                onChange={(event) => setFromDate(event.target.value)}
                className="h-9 w-40"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="credit-invoice-to" className="text-xs text-muted-foreground">To</Label>
              <Input
                id="credit-invoice-to"
                type="date"
                value={toDate}
                min={fromDate || windowFrom}
                max={windowTo}
                onChange={(event) => setToDate(event.target.value)}
                className="h-9 w-40"
              />
            </div>
            {filtered && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                }}
              >
                Clear dates
              </Button>
            )}
          </div>

          {selected.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selected.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className="inline-flex max-w-full items-center gap-2 rounded-full border bg-background px-2.5 py-1 text-left text-xs hover:bg-muted"
                  onClick={() => onChange(selected.filter((item) => item.id !== row.id))}
                >
                  <span className="font-medium">{row.number}</span>
                  <span className="text-muted-foreground">{formatCreditInvoiceDate(row.date)}</span>
                  <span className="tabular-nums">
                    {row.remaining + 0.009 < row.total
                      ? `${formatMoney(row.remaining, row.currency)} left`
                      : formatMoney(row.total, row.currency)}
                  </span>
                  {typeof row.vatRemaining === "number" ? (
                    <span className="tabular-nums text-muted-foreground">VAT {formatMoney(row.vatRemaining, row.currency)}</span>
                  ) : null}
                  <Icons.X className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="sr-only">Remove {row.number}</span>
                </button>
              ))}
            </div>
          )}

          <div className="overflow-hidden rounded-md border bg-background">
            {loading && items.length === 0 ? (
              <p className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
                <Icons.Loader2 className="h-4 w-4 animate-spin" />
                Loading invoices…
              </p>
            ) : error && items.length === 0 ? (
              <div className="space-y-2 px-3 py-6">
                <p className="text-sm text-destructive">{error}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load(null, false)}>
                  Try again
                </Button>
              </div>
            ) : items.length === 0 ? (
              <p className="px-3 py-6 text-sm text-muted-foreground">
                {query
                  ? `No invoice number matches “${query}” in these dates.`
                  : filtered
                    ? "No posted invoices for this customer in these dates."
                    : "No posted invoices for this customer in the 30 days up to this date."}
              </p>
            ) : (
              <ul ref={listRef} className="max-h-80 divide-y overflow-y-auto" aria-label={`Customer invoices, ${SORT_LABELS[sort].toLowerCase()}`}>
                {items.map((row) => {
                  const on = selectedIds.has(row.id);
                  const blocked = row.remaining <= 0.009;
                  const partial = row.remaining + 0.009 < row.total;
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        disabled={blocked}
                        aria-pressed={on}
                        onClick={() => toggle(row)}
                        className={cn(
                          "grid w-full grid-cols-[1.25rem_minmax(7rem,0.8fr)_minmax(0,1.4fr)_minmax(0,0.9fr)_auto_auto] items-center gap-3 px-3 py-2.5 text-left text-sm",
                          blocked ? "cursor-not-allowed opacity-60" : "hover:bg-muted/60",
                          on && "bg-primary/10"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-5 w-5 items-center justify-center rounded border",
                            on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background"
                          )}
                          aria-hidden
                        >
                          {on ? <Icons.Check className="h-3.5 w-3.5" /> : null}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{row.number}</span>
                          <span className="block text-xs text-muted-foreground">{formatCreditInvoiceDate(row.date)}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs text-muted-foreground">Ship to</span>
                          <span className="block truncate" title={row.shipTo || undefined}>{row.shipTo || "—"}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs text-muted-foreground">Sales rep</span>
                          <span className="block truncate" title={row.salesRep || undefined}>{row.salesRep || "—"}</span>
                        </span>
                        <span className="min-w-[6.5rem] text-right">
                          <span className="block text-xs text-muted-foreground">VAT</span>
                          <span className="block tabular-nums">{typeof row.vat === "number" ? formatMoney(row.vat, row.currency) : "—"}</span>
                          {!blocked && typeof row.vat === "number" && typeof row.vatRemaining === "number" && row.vatRemaining + 0.009 < row.vat ? (
                            <span className="block text-xs tabular-nums text-muted-foreground">
                              {formatMoney(row.vatRemaining, row.currency)} left
                            </span>
                          ) : null}
                        </span>
                        <span className="min-w-[7rem] text-right">
                          <span className="block text-xs text-muted-foreground">Total</span>
                          <span className="block font-medium tabular-nums">{formatMoney(row.total, row.currency)}</span>
                          {blocked ? (
                            <span className="block text-xs text-muted-foreground">Fully credited</span>
                          ) : partial ? (
                            <span className="block text-xs tabular-nums text-muted-foreground">
                              {formatMoney(row.remaining, row.currency)} left
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {hasMore && (
                  <li ref={sentinelRef} className="px-3 py-3 text-center text-xs text-muted-foreground">
                    {loadingMore ? (
                      <span className="inline-flex items-center gap-2">
                        <Icons.Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading more invoices…
                      </span>
                    ) : (
                      <button type="button" className="underline" onClick={() => cursor && void load(cursor, true)}>
                        Load more invoices
                      </button>
                    )}
                  </li>
                )}
                {!hasMore && items.length > 0 && (
                  <li className="px-3 py-2 text-xs text-muted-foreground">
                    {items.length} invoice{items.length === 1 ? "" : "s"} {filtered ? "in these dates" : "in these 30 days"}, {SORT_LABELS[sort].toLowerCase()}.
                  </li>
                )}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
