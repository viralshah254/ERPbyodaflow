"use client";

import * as React from "react";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Date range: quick presets plus a custom range                       */
/* ------------------------------------------------------------------ */

export type DateRange = { from: string; to: string };

function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type Preset = { id: string; label: string; range: () => DateRange };

const PRESETS: Preset[] = [
  { id: "all", label: "All time", range: () => ({ from: "", to: "" }) },
  { id: "today", label: "Today", range: () => { const t = isoDay(new Date()); return { from: t, to: t }; } },
  { id: "7d", label: "Last 7 days", range: () => { const d = new Date(); d.setDate(d.getDate() - 6); return { from: isoDay(d), to: isoDay(new Date()) }; } },
  { id: "month", label: "This month", range: () => { const d = new Date(); return { from: isoDay(new Date(d.getFullYear(), d.getMonth(), 1)), to: isoDay(d) }; } },
  { id: "last-month", label: "Last month", range: () => { const d = new Date(); return { from: isoDay(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: isoDay(new Date(d.getFullYear(), d.getMonth(), 0)) }; } },
];

function fmtDay(value: string): string {
  if (!value) return "";
  const d = new Date(`${value}T00:00:00`);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function DateRangePills({ value, onChange, className }: { value: DateRange; onChange: (range: DateRange) => void; className?: string }) {
  const active = PRESETS.find((p) => { const r = p.range(); return r.from === value.from && r.to === value.to; })?.id ?? "custom";
  const [draft, setDraft] = React.useState<DateRange>(value);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { if (open) setDraft(value); }, [open, value]);

  return (
    <div className={cn("flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-1", className)} role="group" aria-label="Date range">
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onChange(p.range())}
          className={cn(
            "h-7 rounded-md px-2.5 text-xs font-medium transition-colors",
            active === p.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
          aria-pressed={active === p.id}
        >
          {p.label}
        </button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
              active === "custom" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
            aria-pressed={active === "custom"}
          >
            <Icons.CalendarRange className="h-3.5 w-3.5" />
            {active === "custom" ? `${fmtDay(value.from) || "Start"} – ${fmtDay(value.to) || "Today"}` : "Custom"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              From
              <Input type="date" className="h-8" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              To
              <Input type="date" className="h-8" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => { onChange(draft); setOpen(false); }}>Apply</Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status tiles: counts that double as filters                         */
/* ------------------------------------------------------------------ */

export type StatTone = "neutral" | "success" | "warning" | "danger" | "info" | "muted";

const TONE: Record<StatTone, { dot: string; icon: string; ring: string }> = {
  neutral: { dot: "bg-primary", icon: "text-primary bg-primary/10", ring: "ring-primary/60 border-primary/50" },
  success: { dot: "bg-emerald-500", icon: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400", ring: "ring-emerald-500/50 border-emerald-500/50" },
  warning: { dot: "bg-amber-500", icon: "text-amber-600 bg-amber-500/10 dark:text-amber-400", ring: "ring-amber-500/50 border-amber-500/50" },
  danger: { dot: "bg-rose-500", icon: "text-rose-600 bg-rose-500/10 dark:text-rose-400", ring: "ring-rose-500/50 border-rose-500/50" },
  info: { dot: "bg-sky-500", icon: "text-sky-600 bg-sky-500/10 dark:text-sky-400", ring: "ring-sky-500/50 border-sky-500/50" },
  muted: { dot: "bg-muted-foreground/50", icon: "text-muted-foreground bg-muted", ring: "ring-muted-foreground/40 border-muted-foreground/40" },
};

export type StatTileItem = {
  id: string;
  label: string;
  count: number | null;
  tone: StatTone;
  icon: keyof typeof Icons;
  hint?: string;
};

export function StatTiles({
  items,
  activeId,
  onSelect,
  className,
}: {
  items: StatTileItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6", className)}>
      {items.map((item) => {
        const Icon = (Icons[item.icon] ?? Icons.Circle) as React.ComponentType<{ className?: string }>;
        const tone = TONE[item.tone];
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect?.(item.id)}
            aria-pressed={active}
            className={cn(
              "group flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3 text-left shadow-sm transition-all",
              "hover:-translate-y-px hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active && cn("ring-2", tone.ring)
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)} />
                <span className="truncate">{item.label}</span>
              </span>
              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md", tone.icon)}>
                <Icon className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="text-2xl font-semibold leading-none tabular-nums">
              {item.count == null ? <span className="inline-block h-6 w-12 animate-pulse rounded bg-muted" /> : item.count.toLocaleString()}
            </div>
            <div className="h-4 truncate text-xs text-muted-foreground">{item.hint ?? ""}</div>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CU number with one-click copy                                       */
/* ------------------------------------------------------------------ */

export function CopyableCode({ value, emptyLabel = "—", className }: { value?: string | null; emptyLabel?: string; className?: string }) {
  const text = value?.trim();
  const [copied, setCopied] = React.useState(false);
  if (!text) return <span className="text-muted-foreground">{emptyLabel}</span>;
  return (
    <span className={cn("group/copy inline-flex max-w-full items-center gap-1", className)}>
      <span className="truncate font-mono text-xs" title={text}>{text}</span>
      <button
        type="button"
        aria-label={`Copy ${text}`}
        className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/copy:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            toast.success("Copied");
            window.setTimeout(() => setCopied(false), 1200);
          });
        }}
      >
        {copied ? <Icons.Check className="h-3.5 w-3.5 text-emerald-600" /> : <Icons.Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Empty state for filtered tables                                     */
/* ------------------------------------------------------------------ */

export function FilteredEmpty({ title, description, onClear }: { title: string; description?: string; onClear?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
        <Icons.SearchX className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="text-sm font-medium">{title}</div>
      {description ? <div className="max-w-sm text-xs text-muted-foreground">{description}</div> : null}
      {onClear ? (
        <Button size="sm" variant="outline" className="mt-1" onClick={onClear}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
