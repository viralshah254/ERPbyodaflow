"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import * as Icons from "lucide-react";
import { cn } from "@/lib/utils";

export type ResizableSearchSelectOption = {
  id: string;
  /** Main text, e.g. the customer name. */
  label: string;
  /** Further details shown side by side, e.g. ship to, order number, sales rep. All of them are searched. */
  columns?: Array<string | undefined | null>;
  /** Extra text matched by search without being shown. */
  keywords?: string;
  disabled?: boolean;
};

type Props = {
  id?: string;
  value?: string;
  onValueChange: (value: string) => void;
  options: ResizableSearchSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  allowClear?: boolean;
  className?: string;
  /** Remembers the dropdown width the user dragged it to, per field. */
  storageKey?: string;
  /** Starting width of the dropdown in px; it is never narrower than the trigger. */
  defaultWidth?: number;
};

const MIN_WIDTH = 260;
const EDGE = 16;

function maxWidth() {
  return typeof window === "undefined" ? 1200 : Math.max(MIN_WIDTH, window.innerWidth - EDGE * 2);
}

function clampWidth(width: number) {
  return Math.round(Math.min(maxWidth(), Math.max(MIN_WIDTH, width)));
}

function readWidth(key?: string) {
  if (!key || typeof window === "undefined") return null;
  const stored = Number(window.localStorage.getItem(`rss-width:${key}`));
  return Number.isFinite(stored) && stored > 0 ? stored : null;
}

/** Bold the parts of the text that match the search words. */
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length || !text) return <>{text}</>;
  const pattern = new RegExp(`(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded-sm bg-primary/20 px-0.5 text-foreground">{part}</mark>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

/**
 * A searchable select whose options lay out horizontally (name, then details side by side) and whose dropdown
 * can be dragged wider or narrower from its right edge. Arrow keys move, Enter picks, Escape closes.
 */
export function ResizableSearchSelect({
  id,
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  searchPlaceholder = "Type to search…",
  emptyMessage = "Nothing matches.",
  disabled = false,
  allowClear = false,
  className,
  storageKey,
  defaultWidth = 520,
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const [width, setWidth] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const listId = React.useId();

  const selected = options.find((option) => option.id === value);
  const words = React.useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const filtered = React.useMemo(() => {
    if (!words.length) return options;
    return options.filter((option) => {
      const hay = [option.label, ...(option.columns ?? []), option.keywords ?? ""].join(" ").toLowerCase();
      return words.every((word) => hay.includes(word));
    });
  }, [options, words]);

  function openChange(next: boolean) {
    if (next) {
      const triggerWidth = triggerRef.current?.offsetWidth ?? 0;
      setWidth(clampWidth(Math.max(triggerWidth, readWidth(storageKey) ?? defaultWidth)));
      const index = filtered.findIndex((option) => option.id === value);
      setActive(index >= 0 ? index : 0);
    } else {
      setQuery("");
    }
    setOpen(next);
  }

  React.useEffect(() => {
    setActive((current) => Math.min(current, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  React.useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function pick(option: ResizableSearchSelectOption | undefined) {
    if (!option || option.disabled) return;
    onValueChange(option.id);
    openChange(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => Math.min(filtered.length - 1, current + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(0, current - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(Math.max(0, filtered.length - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(filtered[active]);
    }
  }

  /** Drag the right edge to resize; double-click it to go back to the default width. */
  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width ?? defaultWidth;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    setDragging(true);
    let latest = startWidth;
    const move = (e: PointerEvent) => {
      latest = clampWidth(startWidth + e.clientX - startX);
      setWidth(latest);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      setDragging(false);
      if (storageKey) window.localStorage.setItem(`rss-width:${storageKey}`, String(latest));
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  }

  function resetWidth() {
    const next = clampWidth(Math.max(triggerRef.current?.offsetWidth ?? 0, defaultWidth));
    setWidth(next);
    if (storageKey) window.localStorage.removeItem(`rss-width:${storageKey}`);
  }

  function nudgeWidth(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = clampWidth((width ?? defaultWidth) + (event.key === "ArrowRight" ? 40 : -40));
    setWidth(next);
    if (storageKey) window.localStorage.setItem(`rss-width:${storageKey}`, String(next));
  }

  const details = (selected?.columns ?? []).filter(Boolean) as string[];

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={openChange}>
      <PopoverPrimitive.Trigger asChild disabled={disabled}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          className={cn(
            "flex h-9 w-full min-w-0 items-center gap-2 rounded-md border bg-background px-3 text-left text-sm shadow-sm transition-colors",
            "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            open && "ring-2 ring-ring",
            className,
          )}
        >
          <Icons.Search className="h-3.5 w-3.5 shrink-0 opacity-50" />
          {selected ? (
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{selected.label}</span>
              {details.length ? <span className="text-muted-foreground"> · {details.join(" · ")}</span> : null}
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{placeholder}</span>
          )}
          <Icons.ChevronsUpDown className="h-4 w-4 shrink-0 opacity-60" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={EDGE}
          onOpenAutoFocus={(event) => event.preventDefault()}
          style={{ width: width ?? undefined }}
          className={cn(
            "relative z-50 flex max-w-[calc(100vw-2rem)] flex-col rounded-lg border bg-popover text-popover-foreground shadow-lg outline-none",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
            dragging && "select-none",
          )}
        >
          <div className="flex items-center gap-2 border-b px-3">
            <Icons.Search className="h-4 w-4 shrink-0 opacity-50" />
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
              className="h-10 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <span className="shrink-0 text-xs text-muted-foreground">
              {filtered.length}/{options.length}
            </span>
          </div>
          <div ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1">
            {allowClear && value ? (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted"
                onClick={() => {
                  onValueChange("");
                  openChange(false);
                }}
              >
                <Icons.X className="h-3.5 w-3.5" /> Clear selection
              </button>
            ) : null}
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyMessage}</div>
            ) : (
              filtered.map((option, index) => {
                const columns = (option.columns ?? []).filter(Boolean) as string[];
                return (
                  <div
                    key={option.id}
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={option.id === value}
                    aria-disabled={option.disabled || undefined}
                    onMouseMove={() => setActive(index)}
                    onClick={() => pick(option)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm",
                      index === active && "bg-accent text-accent-foreground",
                      option.disabled && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <Icons.Check className={cn("h-4 w-4 shrink-0", option.id === value ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 shrink-0 basis-2/5 truncate font-medium" title={option.label}>
                      <Highlight text={option.label} words={words} />
                    </span>
                    {columns.length ? (
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {columns.map((column, columnIndex) => (
                          <span key={columnIndex} className="max-w-full truncate" title={column}>
                            <Highlight text={column} words={words} />
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
          <div className="flex items-center justify-between border-t px-3 py-1.5 text-[11px] text-muted-foreground">
            <span>↑↓ move · Enter pick · Esc close</span>
            <span>Drag the edge to resize</span>
          </div>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the list"
            tabIndex={0}
            title="Drag to resize. Double-click to reset."
            onPointerDown={startResize}
            onDoubleClick={resetWidth}
            onKeyDown={nudgeWidth}
            className={cn(
              "group absolute inset-y-0 -right-1.5 flex w-3 cursor-ew-resize touch-none items-center justify-center outline-none",
            )}
          >
            <span
              className={cn(
                "h-10 w-1 rounded-full bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary",
                dragging && "bg-primary",
              )}
            />
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
