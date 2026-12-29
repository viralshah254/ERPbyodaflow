"use client";

import * as React from "react";
import { fetchListTotalsApi, type ListTotals, type ListTotalsMoney, type ListTotalsParams } from "@/lib/api/list-totals";
import { monthLabel, monthRange, type YmdRange } from "@/lib/date-ranges";
import { formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const amounts = (rows: ListTotalsMoney[], pick: (row: ListTotalsMoney) => number | undefined) =>
  rows.filter((row) => pick(row)).map((row) => formatMoney(pick(row) ?? 0, row.currency)).join(" + ");

/**
 * Total and month-by-month amounts for everything the list matches, not just the loaded page.
 * Loads on its own so the rows never wait for it. Picking a month sets the list's dates.
 */
export function ListTotalsBar({
  path,
  params,
  onPickMonth,
  label = "Total",
  enabled = true,
  refreshKey = 0,
  className,
}: {
  path: string;
  /** The same filters the list sends, without paging or sorting. */
  params: ListTotalsParams;
  onPickMonth?: (range: YmdRange) => void;
  label?: string;
  enabled?: boolean;
  refreshKey?: number;
  className?: string;
}) {
  const [totals, setTotals] = React.useState<ListTotals | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "slow" | "failed" | "hidden">("loading");
  const key = JSON.stringify(params);

  React.useEffect(() => {
    if (!enabled) return;
    let active = true;
    setState("loading");
    const timer = window.setTimeout(() => {
      fetchListTotalsApi(path, JSON.parse(key) as ListTotalsParams)
        .then((result) => {
          if (!active) return;
          setTotals(result.totals ?? null);
          // A server without totals answers with rows; show nothing rather than a wrong zero.
          setState(result.totals ? "ready" : result.reason ? "slow" : "hidden");
        })
        .catch(() => {
          if (!active) return;
          setTotals(null);
          setState("failed");
        });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [path, key, enabled, refreshKey]);

  if (!enabled || state === "hidden") return null;
  const loading = state === "loading";
  const drafts = totals ? amounts(totals.currencies, (row) => row.draft) : "";
  const owed = totals ? amounts(totals.currencies, (row) => row.outstanding) : "";

  return (
    <section
      aria-label="Totals"
      aria-busy={loading}
      className={cn("shrink-0 rounded-xl border bg-card px-3 py-2 shadow-sm", loading && totals && "opacity-60", className)}
    >
      {state === "slow" || state === "failed" ? (
        <p role="status" className="text-xs text-muted-foreground">
          {state === "slow" ? "Too many records to total. Choose a shorter date range." : "Could not load the totals. The list below is not affected."}
        </p>
      ) : !totals ? (
        <p role="status" className="text-xs text-muted-foreground">Adding up…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <p>
              {label}{" "}
              <span className="text-base font-semibold tabular-nums text-foreground">
                {amounts(totals.currencies, (row) => row.total) || formatMoney(0, totals.currencies[0]?.currency ?? "KES")}
              </span>
            </p>
            <p className="tabular-nums">{totals.count.toLocaleString()} {totals.count === 1 ? "record" : "records"}</p>
            {owed ? <p className="tabular-nums">Still owed {owed}</p> : null}
            {drafts ? <p className="tabular-nums">Includes drafts {drafts}</p> : null}
            {totals.cancelledCount ? <p className="tabular-nums">{totals.cancelledCount.toLocaleString()} cancelled or reversed, not counted</p> : null}
            {totals.since ? <p>Since {formatNairobiDate(totals.since)}. Choose dates to total an older period.</p> : null}
          </div>
          {totals.months.length > 1 ? (
            <ul aria-label="By month" className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {totals.months.map((month) => {
                const content = (
                  <>
                    <span className="block text-[11px] text-muted-foreground">{monthLabel(month.month)}</span>
                    <span className="block whitespace-nowrap text-sm font-medium tabular-nums">
                      {amounts(month.currencies, (row) => row.total) || formatMoney(0, month.currencies[0]?.currency ?? "KES")}
                    </span>
                    <span className="block text-[11px] tabular-nums text-muted-foreground">{month.count.toLocaleString()} {month.count === 1 ? "record" : "records"}</span>
                  </>
                );
                return (
                  <li key={month.month} className="shrink-0">
                    {onPickMonth ? (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => onPickMonth(monthRange(month.month))}
                        className="rounded-lg border px-3 py-1.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="rounded-lg border px-3 py-1.5">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}
