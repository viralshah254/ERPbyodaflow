"use client";

import Link from "next/link";
import { DocumentNumber } from "@/components/docs/document-number";
import { DualCurrencyAmount } from "@/components/ui/dual-currency-amount";
import { cn } from "@/lib/utils";

export type DocumentDetailHeaderField = {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  href?: string;
  /** Draws attention to an optional field that is still empty. */
  tone?: "warning";
  /** Use two columns so a control such as the sales rep picker fits. */
  span?: number;
};

/** Label words that mark the money figure: it gets the emphasis at the end of the strip. */
const TOTAL_LABEL = /^(total|amount|grand total|balance|outstanding)\b/i;

/**
 * Key facts as one slim strip: cells share hairline dividers (gap-px over a border-coloured
 * background), wrap on narrow screens, and the total reads as the headline figure.
 */
export function DocumentDetailHeader({
  fields,
  className,
}: {
  fields: DocumentDetailHeaderField[];
  className?: string;
  /** Kept for callers; the strip is always compact. */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-px overflow-hidden rounded-lg border bg-border shadow-sm",
        className
      )}
    >
      {fields.map((field) => {
        const isTotal = TOTAL_LABEL.test(field.label);
        const inner = (
          <div
            className={cn(
              "h-full min-w-0 bg-card px-3 py-1.5 transition-colors",
              field.href && "hover:bg-muted/40",
              isTotal && "bg-gradient-to-br from-primary/[0.07] to-card",
              field.tone === "warning" && "bg-amber-50 dark:bg-amber-950/40"
            )}
          >
            <div
              className={cn(
                "truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground",
                field.tone === "warning" && "text-amber-700 dark:text-amber-300"
              )}
            >
              {field.label}
            </div>
            <div
              className={cn(
                "min-w-0 break-words text-sm font-semibold leading-snug text-foreground",
                field.mono && "font-mono",
                isTotal && "tabular-nums text-[15px]"
              )}
            >
              {field.value}
            </div>
          </div>
        );
        const cellClass = cn("min-w-0", field.span === 2 && "col-span-2");
        if (field.href) {
          return (
            <Link
              key={field.label}
              href={field.href}
              className={cn(cellClass, "block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
            >
              {inner}
            </Link>
          );
        }
        return <div key={field.label} className={cellClass}>{inner}</div>;
      })}
    </div>
  );
}

export function DocumentDetailHeaderSkeleton({ columns = 4 }: { columns?: number }) {
  return (
    <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-px overflow-hidden rounded-lg border bg-border">
      {Array.from({ length: columns }).map((_, i) => (
        <div key={i} className="animate-pulse space-y-1.5 bg-card px-3 py-2">
          <div className="h-2.5 w-14 rounded bg-muted" />
          <div className="h-4 w-24 max-w-full rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

/** Number field with O/0-safe display */
export function DocumentNumberField({ number }: { number: string }) {
  return <DocumentNumber value={number} className="text-base" />;
}
