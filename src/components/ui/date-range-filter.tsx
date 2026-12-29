"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { quickRanges, type YmdRange } from "@/lib/date-ranges";
import { cn } from "@/lib/utils";

type RangeProps = {
  from: string;
  to: string;
  onChange: (range: YmdRange) => void;
  className?: string;
};

/** This month / Last month / 90 days. Use beside any From and To dates. */
export function DateRangePresets({
  from,
  to,
  onChange,
  className,
  allowAll = false,
  disabled = false,
}: RangeProps & {
  /** Adds "All dates", for lists that work without a range. */
  allowAll?: boolean;
  disabled?: boolean;
}) {
  const options: Array<YmdRange & { id: string; label: string }> = [
    ...quickRanges(),
    ...(allowAll ? [{ id: "all", label: "All dates", from: "", to: "" }] : []),
  ];
  return (
    <div role="group" aria-label="Quick dates" className={cn("flex flex-wrap items-center gap-1 print:hidden", className)}>
      {options.map((option) => {
        const active = option.from === from && option.to === to;
        return (
          <Button
            key={option.id}
            type="button"
            size="sm"
            variant={active ? "secondary" : "ghost"}
            aria-pressed={active}
            disabled={disabled}
            className="h-8 whitespace-nowrap px-2 text-xs"
            onClick={() => onChange({ from: option.from, to: option.to })}
          >
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}

/** From and To dates with the quick buttons, sized for list toolbars. */
export function DateRangeFilter({
  from,
  to,
  onChange,
  className,
  label = "Date",
}: RangeProps & {
  /** What the dates are, for screen readers: "Bill date", "Created". */
  label?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <DateRangePresets from={from} to={to} onChange={onChange} allowAll />
      <label className="flex h-8 items-center gap-1 text-xs text-muted-foreground">
        <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">From</span>
        <Input
          type="date"
          aria-label={`${label} from`}
          value={from}
          max={to || undefined}
          onChange={(event) => onChange({ from: event.target.value, to })}
          className="h-8 w-[8.5rem] px-2 text-xs"
        />
      </label>
      <label className="flex h-8 items-center gap-1 text-xs text-muted-foreground">
        <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">to</span>
        <Input
          type="date"
          aria-label={`${label} to`}
          value={to}
          min={from || undefined}
          onChange={(event) => onChange({ from, to: event.target.value })}
          className="h-8 w-[8.5rem] px-2 text-xs"
        />
      </label>
    </div>
  );
}
