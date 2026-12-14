"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";
import * as Icons from "lucide-react";
import { TableLinearProgress } from "@/components/ui/table-linear-progress";

export type AsyncSearchableSelectOption = {
  id: string;
  label: string;
  /** Extra classes for the label. Use `capsOnProduct` so product names draw in capitals when the organisation setting is on. */
  labelClassName?: string;
  description?: string;
  /** Short value between the name and the badges, such as an unpaid balance. */
  aside?: string;
  badges?: Array<{
    label: string;
    variant?: "default" | "secondary" | "destructive" | "outline";
  }>;
};

export type AsyncSearchLoadResult =
  | AsyncSearchableSelectOption[]
  | { options: AsyncSearchableSelectOption[]; nextCursor?: string | null };

function normalizeSearchLoad(result: AsyncSearchLoadResult): {
  options: AsyncSearchableSelectOption[];
  nextCursor: string | null;
} {
  if (Array.isArray(result)) return { options: result, nextCursor: null };
  return { options: result.options ?? [], nextCursor: result.nextCursor ?? null };
}

interface AsyncSearchableSelectProps {
  value?: string;
  onValueChange: (value: string) => void;
  onOptionSelect?: (option: AsyncSearchableSelectOption | null) => void;
  loadOptions: (
    query: string,
    page?: { cursor: string | null }
  ) => Promise<AsyncSearchLoadResult>;
  selectedOption?: AsyncSearchableSelectOption | null;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  allowClear?: boolean;
  minSearchLength?: number;
  /** Debounce before calling loadOptions (ms). Use 0 for instant local filtering. Default 250. */
  searchDebounceMs?: number;
  /** When true, option and trigger labels wrap (full text visible) instead of ellipsis. */
  wrapLabels?: boolean;
  /** When false, the selected label stays on one line and can widen its cell for horizontal scroll. */
  clipLabels?: boolean;
  /** Show the option description under the selected name. */
  showSelectedDescription?: boolean;
  /** Extra classes for the dropdown panel (width, shadow). */
  dropdownClassName?: string;
  /** Minimum panel width in pixels. The panel grows past a narrow field so two-line rows stay readable. */
  minDropdownWidth?: number;
  /** Extra classes for the trigger button (e.g. min-height for multi-line label). */
  triggerClassName?: string;
  /** Max height of the scrollable option list. Default max-h-64. */
  listMaxHeightClassName?: string;
  /**
   * When true (default), the dropdown is portaled to document.body with fixed positioning so it is not
   * clipped by table overflow or scroll parents (e.g. document line editors).
   */
  floating?: boolean;
  /**
   * When floating, portal the panel to this element instead of document.body. Use inside Radix Dialog/Sheet
   * so option clicks are not treated as “outside” the modal (which would swallow the interaction).
   */
  portalContainer?: HTMLElement | null;
  recentStorageKey?: string;
  recentItemsLabel?: string;
  /** Heading for the idle list when there are no recent picks, for example "Unpaid". */
  browseLabel?: string;
  /**
   * When provided, a sticky "＋ [createNewLabel]" button appears at the bottom of the dropdown.
   * Called with the current search query so the caller can pre-fill a creation form.
   * Closes the dropdown before calling the handler.
   */
  onCreateNew?: (searchQuery: string) => void;
  /** Label for the create-new button. Defaults to "Add new". */
  createNewLabel?: string;
  /** Rendered under the search input (e.g. filter chips). Stays inside the search panel. */
  listHeader?: React.ReactNode;
  /** When this value changes while open, reload options (e.g. external filter changed). */
  reloadToken?: string | number;
  /**
   * When this changes to a non-empty value, open the search so the clerk can type immediately.
   * Used by the receipt grid after Enter starts a new line.
   */
  openSignal?: string;
  /**
   * ArrowDown always calls this and never opens or navigates the list
   * (cashbook grids: next line even with no party selected).
   */
  onArrowDownWhenClosed?: () => void;
  /** Associates the trigger with a label via htmlFor. */
  id?: string;
  /** Grip bar to drag the floating panel anywhere on screen (defaults to on when floating). */
  showDragHandle?: boolean;
  /** Drag the floating panel's right edge to make it wider (remembered across visits). Defaults to on when floating. */
  resizable?: boolean;
}

const PANEL_WIDTH_STORAGE_KEY = "lookup:panel-width";

function readStoredPanelWidth(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const value = Number(window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY));
    return Number.isFinite(value) && value >= 240 ? value : null;
  } catch {
    return null;
  }
}

export function AsyncSearchableSelect({
  value,
  onValueChange,
  onOptionSelect,
  loadOptions,
  selectedOption,
  placeholder = "Select option",
  searchPlaceholder = "Type to search...",
  emptyMessage = "No options found.",
  disabled = false,
  allowClear = false,
  minSearchLength = 0,
  searchDebounceMs = 250,
  wrapLabels = false,
  clipLabels = true,
  showSelectedDescription = false,
  dropdownClassName,
  minDropdownWidth = 320,
  triggerClassName,
  listMaxHeightClassName = "max-h-[min(24rem,50vh)]",
  floating = true,
  portalContainer = null,
  recentStorageKey,
  recentItemsLabel = "Recent",
  browseLabel,
  onCreateNew,
  createNewLabel = "Add new",
  listHeader,
  reloadToken,
  openSignal,
  onArrowDownWhenClosed,
  id,
  showDragHandle = floating,
  resizable = floating,
}: AsyncSearchableSelectProps) {
  const orgId = useAuthStore((s) => s.org?.orgId);
  // Scope recent items per org so selections from one org never bleed into another
  const scopedRecentKey = recentStorageKey && orgId
    ? `${recentStorageKey}:${orgId}`
    : recentStorageKey;

  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!openSignal) return;
    setOpen(true);
  }, [openSignal]);
  const [query, setQuery] = React.useState("");
  const [options, setOptions] = React.useState<AsyncSearchableSelectOption[]>([]);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);
  const [recentOptions, setRecentOptions] = React.useState<AsyncSearchableSelectOption[]>([]);
  const [lastSelectedOption, setLastSelectedOption] = React.useState<AsyncSearchableSelectOption | null>(selectedOption ?? null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const [floatingPos, setFloatingPos] = React.useState<{
    top: number;
    left: number;
    width: number;
    maxH: number;
  } | null>(null);
  /** Nearest Radix dialog/sheet around the trigger. Portaling into it keeps wheel and touchpad scroll working. */
  const [dialogHost, setDialogHost] = React.useState<HTMLElement | null>(null);
  const requestIdRef = React.useRef(0);
  /** Viewport position after the user drags the panel. Null until they move it. */
  const [dragOrigin, setDragOrigin] = React.useState<{ left: number; top: number } | null>(null);
  /** Width the user dragged the panel to; null keeps the automatic width. */
  const [panelWidth, setPanelWidth] = React.useState<number | null>(() => (resizable ? readStoredPanelWidth() : null));

  React.useEffect(() => {
    if (!open) {
      setDragOrigin(null);
      dragMovedRef.current = false;
      return;
    }
    dragMovedRef.current = false;
  }, [open]);
  /** Always call latest loader without putting it in effect deps (inline handlers would retrigger searches every parent render). */
  const loadOptionsRef = React.useRef(loadOptions);
  React.useLayoutEffect(() => {
    loadOptionsRef.current = loadOptions;
  }, [loadOptions]);
  const nextCursorRef = React.useRef<string | null>(null);
  const loadingMoreRef = React.useRef(false);
  const queryRef = React.useRef(query);
  queryRef.current = query;
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const dragMovedRef = React.useRef(false);
  const optionPressRef = React.useRef<{
    optionId: string;
    x: number;
    y: number;
  } | null>(null);
  const optionCommittedViaPointerRef = React.useRef(false);

  const updateFloatingPosition = React.useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minPanelW = minDropdownWidth;
    let width = Math.max(rect.width, minPanelW);
    width = Math.min(width, vw - margin * 2);
    let left = rect.left;
    if (left + width > vw - margin) {
      left = Math.max(margin, vw - width - margin);
    }
    const searchBlock = 48;
    const belowTop = rect.bottom + margin;
    const spaceBelow = vh - belowTop - margin;
    const spaceAbove = rect.top - margin;
    let top: number;
    let maxH: number;
    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
      top = belowTop;
      maxH = Math.max(160, Math.min(480, spaceBelow));
    } else {
      maxH = Math.max(160, Math.min(480, spaceAbove - searchBlock - margin));
      top = Math.max(margin, rect.top - maxH - searchBlock - margin * 2);
    }
    setFloatingPos({ top, left, width, maxH });
  }, [minDropdownWidth]);

  React.useEffect(() => {
    if (!scopedRecentKey) {
      setRecentOptions([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(scopedRecentKey);
      if (!raw) {
        setRecentOptions([]);
        return;
      }
      const parsed = JSON.parse(raw) as AsyncSearchableSelectOption[];
      setRecentOptions(Array.isArray(parsed) ? parsed : []);
    } catch {
      setRecentOptions([]);
    }
  }, [scopedRecentKey]);

  const effectiveSelected = React.useMemo(() => {
    if (selectedOption && selectedOption.id === value) return selectedOption;
    if (value && lastSelectedOption?.id === value) return lastSelectedOption;
    return options.find((option) => option.id === value) ?? null;
  }, [lastSelectedOption, options, selectedOption, value]);

  const visibleOptions = React.useMemo(() => {
    if (query.trim()) return options;
    const deduped = [...recentOptions];
    for (const option of options) {
      if (!deduped.some((recent) => recent.id === option.id)) {
        deduped.push(option);
      }
    }
    return deduped;
  }, [options, query, recentOptions]);

  const persistRecentOption = React.useCallback(
    (option: AsyncSearchableSelectOption | null) => {
      if (!scopedRecentKey || !option) return;
      const nextOptions = [option, ...recentOptions.filter((item) => item.id !== option.id)].slice(0, 6);
      setRecentOptions(nextOptions);
      try {
        window.localStorage.setItem(scopedRecentKey, JSON.stringify(nextOptions));
      } catch {
        /* ignore */
      }
    },
    [recentOptions, scopedRecentKey]
  );

  React.useEffect(() => {
    if (!value) {
      setLastSelectedOption(null);
      return;
    }
    if (selectedOption?.id === value) {
      setLastSelectedOption(selectedOption);
    }
  }, [selectedOption, value]);

  React.useLayoutEffect(() => {
    if (!open || !floating) {
      setFloatingPos(null);
      setDialogHost(null);
      return;
    }
    setDialogHost(triggerRef.current?.closest<HTMLElement>("[role='dialog']") ?? null);
    if (!dragOrigin) updateFloatingPosition();
    const onScrollOrResize = () => {
      if (!dragOrigin) updateFloatingPosition();
    };
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, floating, updateFloatingPosition, dragOrigin]);

  // The panel is portaled to document.body so it can be dragged past the sheet.
  // A modal sheet traps focus and pulls it back inside on every focusin, which
  // clears the search box as soon as the card is dragged. Stop those events
  // while focus is in this panel and the panel is not already inside the dialog.
  React.useEffect(() => {
    if (!open) return;
    const inPanelOutsideDialog = (node: EventTarget | null) => {
      if (!(node instanceof Element)) return false;
      if (!panelRef.current?.contains(node)) return false;
      const dialog = node.closest("[role='dialog']");
      return !dialog || !dialog.contains(node);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (inPanelOutsideDialog(event.target)) event.stopPropagation();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (inPanelOutsideDialog(event.relatedTarget)) event.stopPropagation();
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    return () => {
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const t = event.target as Node;
      if (triggerRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      const el = t instanceof Element ? t : t.parentElement;
      if (el?.closest?.("[data-async-searchable-panel]")) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  React.useEffect(() => {
    if (!open) {
      setQuery("");
      setOptions([]);
      nextCursorRef.current = null;
      setLoading(false);
      setLoadingMore(false);
      setHighlightedIndex(-1);
      return;
    }
    if (query.trim().length > 0 && query.trim().length < minSearchLength) {
      setOptions([]);
      nextCursorRef.current = null;
      setLoading(false);
      return;
    }
    const runLoad = () => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setLoadingMore(false);
      loadingMoreRef.current = false;
      void loadOptionsRef.current(query.trim(), { cursor: null })
        .then((result) => {
          if (requestId !== requestIdRef.current) return;
          const page = normalizeSearchLoad(result);
          setOptions(page.options);
          nextCursorRef.current = page.nextCursor;
          setHighlightedIndex(page.options.length > 0 ? 0 : -1);
        })
        .catch(() => {
          if (requestId !== requestIdRef.current) return;
          setOptions([]);
          nextCursorRef.current = null;
          setHighlightedIndex(-1);
        })
        .finally(() => {
          if (requestId === requestIdRef.current) {
            setLoading(false);
          }
        });
    };
    if (searchDebounceMs <= 0) {
      runLoad();
      return;
    }
    const timeoutId = window.setTimeout(runLoad, searchDebounceMs);
    return () => window.clearTimeout(timeoutId);
  }, [minSearchLength, open, query, searchDebounceMs, reloadToken]);

  const hint =
    query.trim().length > 0 && query.trim().length < minSearchLength
      ? `Type at least ${minSearchLength} characters to search.`
      : null;

  React.useEffect(() => {
    if (highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex]);

  React.useEffect(() => {
    if (!open) return;
    if (visibleOptions.length === 0) {
      setHighlightedIndex(-1);
      return;
    }
    setHighlightedIndex((current) =>
      current >= 0 && current < visibleOptions.length ? current : 0
    );
  }, [open, visibleOptions]);

  const loadMore = React.useCallback(() => {
    const cursor = nextCursorRef.current;
    if (!cursor || loadingMoreRef.current) return;
    const requestQuery = queryRef.current.trim();
    const requestId = requestIdRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    void loadOptionsRef.current(requestQuery, { cursor })
      .then((result) => {
        if (requestId !== requestIdRef.current || queryRef.current.trim() !== requestQuery) return;
        const page = normalizeSearchLoad(result);
        setOptions((prev) => {
          const seen = new Set(prev.map((option) => option.id));
          const extra = page.options.filter((option) => !seen.has(option.id));
          return extra.length ? [...prev, ...extra] : prev;
        });
        nextCursorRef.current = page.nextCursor;
      })
      .catch(() => {
        if (requestId !== requestIdRef.current) return;
        nextCursorRef.current = null;
      })
      .finally(() => {
        loadingMoreRef.current = false;
        if (requestId === requestIdRef.current) setLoadingMore(false);
      });
  }, []);

  const commitSelection = React.useCallback(
    (option: AsyncSearchableSelectOption) => {
      setLastSelectedOption(option);
      persistRecentOption(option);
      onValueChange(option.id);
      onOptionSelect?.(option);
      setOpen(false);
    },
    [onOptionSelect, onValueChange, persistRecentOption]
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (onArrowDownWhenClosed) {
        setOpen(false);
        onArrowDownWhenClosed();
        return;
      }
      setHighlightedIndex((current) => {
        const nextIndex = current < visibleOptions.length - 1 ? current + 1 : 0;
        return visibleOptions.length > 0 ? nextIndex : -1;
      });
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((current) => {
        const nextIndex = current > 0 ? current - 1 : visibleOptions.length - 1;
        return visibleOptions.length > 0 ? nextIndex : -1;
      });
      return;
    }
    if (event.key === "Enter" && highlightedIndex >= 0 && visibleOptions[highlightedIndex]) {
      event.preventDefault();
      commitSelection(visibleOptions[highlightedIndex]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  };

  const showRecentHeading = !query.trim() && recentOptions.length > 0;
  const listHeading = !query.trim()
    ? showRecentHeading
      ? recentItemsLabel
      : browseLabel
    : undefined;

  const listMaxPx = dragOrigin
    ? Math.max(220, Math.min(384, window.innerHeight - dragOrigin.top - 96))
    : floating && floatingPos
      ? floatingPos.maxH
      : undefined;
  const listScrollStyle = listMaxPx != null ? { maxHeight: listMaxPx } : undefined;

  const beginPanelDrag = React.useCallback((event: React.PointerEvent) => {
    event.stopPropagation();
    const panel = panelRef.current;
    if (!panel || event.button !== 0) return;
    const rect = panel.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const originLeft = dragOrigin?.left ?? rect.left;
    const originTop = dragOrigin?.top ?? rect.top;
    const width = rect.width;
    dragMovedRef.current = false;
    const margin = 8;
    const move = (pointer: PointerEvent) => {
      const dx = pointer.clientX - startX;
      const dy = pointer.clientY - startY;
      if (!dragMovedRef.current && Math.hypot(dx, dy) < 5) return;
      dragMovedRef.current = true;
      const maxLeft = Math.max(margin, window.innerWidth - width - margin);
      const maxTop = Math.max(margin, window.innerHeight - 72 - margin);
      setDragOrigin({
        left: Math.min(maxLeft, Math.max(margin, originLeft + dx)),
        top: Math.min(maxTop, Math.max(margin, originTop + dy)),
      });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.setTimeout(() => {
        dragMovedRef.current = false;
      }, 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }, [dragOrigin]);

  const onPanelPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, textarea, [data-no-drag], [data-drag-handle]")) return;
    beginPanelDrag(event);
  };

  const beginPanelResize = React.useCallback((event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const panel = panelRef.current;
    if (!panel || event.button !== 0) return;
    const rect = panel.getBoundingClientRect();
    const startX = event.clientX;
    const startWidth = rect.width;
    const margin = 8;
    let latest = startWidth;
    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = "ew-resize";
    const move = (pointer: PointerEvent) => {
      const maxWidth = Math.max(240, window.innerWidth - rect.left - margin);
      latest = Math.round(Math.min(maxWidth, Math.max(240, startWidth + pointer.clientX - startX)));
      setPanelWidth(latest);
    };
    const stop = () => {
      document.body.style.cursor = previousCursor;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      try {
        window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(latest));
      } catch {
        // ignore quota / private mode
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }, []);

  const resetPanelWidth = React.useCallback(() => {
    setPanelWidth(null);
    try {
      window.localStorage.removeItem(PANEL_WIDTH_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const floatingPanelTop = dragOrigin?.top ?? floatingPos?.top ?? 0;
  const floatingPanelLeft = dragOrigin?.left ?? floatingPos?.left ?? 0;
  const floatingPanelWidth =
    floatingPos && typeof window !== "undefined"
      ? panelWidth != null
        ? Math.max(240, Math.min(panelWidth, window.innerWidth - floatingPanelLeft - 8))
        : floatingPos.width
      : undefined;
  const floatingPanelMaxHeight =
    typeof window !== "undefined"
      ? Math.max(180, window.innerHeight - floatingPanelTop - 8)
      : undefined;

  const panelInner = (
    <>
      {floating && showDragHandle ? (
        <button
          type="button"
          data-drag-handle=""
          className="mb-2 flex w-full cursor-grab items-center justify-center gap-1.5 rounded-md border border-dashed border-border/70 bg-muted/30 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted/50 active:cursor-grabbing"
          title="Drag to move this panel"
          aria-label="Drag to move this panel"
          onPointerDown={(event) => {
            event.preventDefault();
            beginPanelDrag(event);
          }}
        >
          <Icons.GripHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Drag to move
        </button>
      ) : null}
      {floating && resizable ? (
        <>
          <div
            data-drag-handle=""
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize panel width"
            title="Drag to widen · double-click to reset"
            className="group absolute -right-1 top-0 z-10 flex h-full w-3 cursor-ew-resize touch-none items-center justify-center"
            onPointerDown={beginPanelResize}
            onDoubleClick={resetPanelWidth}
          >
            <span className="h-10 w-1 rounded-full bg-border transition-colors group-hover:bg-primary" />
          </div>
          <div
            data-drag-handle=""
            aria-hidden
            title="Drag to widen"
            className="absolute bottom-0.5 right-0.5 z-10 h-3 w-3 cursor-nwse-resize touch-none border-b-2 border-r-2 border-muted-foreground/50 rounded-br-sm"
            onPointerDown={beginPanelResize}
            onDoubleClick={resetPanelWidth}
          />
        </>
      ) : null}
      <div className="relative" data-no-drag="">
        <TableLinearProgress active={loading} className="rounded-none" />
        <Input
        ref={searchInputRef}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          event.stopPropagation();
          const el = event.currentTarget;
          el.focus({ preventScroll: true });
          queueMicrotask(() => {
            if (document.activeElement !== el) el.focus({ preventScroll: true });
          });
        }}
        onMouseDown={(event) => event.stopPropagation()}
        placeholder={searchPlaceholder}
        autoFocus
        className="cursor-text bg-background"
      />
      </div>
      {listHeader ? <div className="mt-2">{listHeader}</div> : null}
      <div
        data-no-drag=""
        data-search-scroll=""
        className={cn(
          "mt-2 overflow-y-auto rounded-md border bg-muted/20",
          !(floating && floatingPos) && listMaxHeightClassName
        )}
        style={listScrollStyle}
        onScroll={(event) => {
          const el = event.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight > 80) return;
          loadMore();
        }}
      >
        {allowClear && value ? (
          <button
            type="button"
            className="flex w-full items-center px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
            onClick={() => {
              setLastSelectedOption(null);
              onValueChange("");
              onOptionSelect?.(null);
              setOpen(false);
            }}
          >
            Clear selection
          </button>
        ) : null}
        {hint ? (
          <div className="p-3 text-sm text-muted-foreground">{hint}</div>
        ) : visibleOptions.length === 0 && loading ? (
          <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
            <Icons.Loader2 className="h-4 w-4 animate-spin" />
            Searching…
          </div>
        ) : visibleOptions.length === 0 ? (
          <div className="p-3 text-sm text-muted-foreground">{emptyMessage}</div>
        ) : (
          visibleOptions.map((option, index) => (
            <button
              key={option.id}
              type="button"
              ref={(element) => {
                optionRefs.current[index] = element;
              }}
              className={`flex w-full items-start justify-between gap-3 px-3 py-3 text-left text-sm hover:bg-muted ${
                highlightedIndex === index ? "bg-muted" : ""
              }`}
              onMouseEnter={() => setHighlightedIndex(index)}
              onPointerDown={(event) => {
                event.stopPropagation();
                optionPressRef.current = {
                  optionId: option.id,
                  x: event.clientX,
                  y: event.clientY,
                };
              }}
              onPointerUp={(event) => {
                event.stopPropagation();
                const press = optionPressRef.current;
                optionPressRef.current = null;
                if (event.button !== 0 || !press || press.optionId !== option.id) return;
                if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) return;
                if (dragMovedRef.current) return;
                optionCommittedViaPointerRef.current = true;
                commitSelection(option);
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (optionCommittedViaPointerRef.current) {
                  optionCommittedViaPointerRef.current = false;
                  return;
                }
                if (dragMovedRef.current) {
                  event.preventDefault();
                  return;
                }
                commitSelection(option);
              }}
            >
              <div className="min-w-0 flex-1">
                {listHeading && index === 0 ? (
                  <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {listHeading}
                  </span>
                ) : null}
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block",
                        wrapLabels ? "whitespace-normal break-words" : "truncate",
                        option.labelClassName
                      )}
                    >
                      {option.label}
                    </span>
                    {option.description ? (
                      <span
                        className={cn(
                          "mt-1 block text-[13px] leading-5 text-muted-foreground",
                          option.description.includes("\n") || wrapLabels
                            ? "whitespace-pre-line break-words"
                            : "truncate"
                        )}
                      >
                        {option.description}
                      </span>
                    ) : null}
                  </div>
                  {option.aside ? (
                    <span className="shrink-0 text-right tabular-nums">{option.aside}</span>
                  ) : null}
                  {option.badges?.length ? (
                    <div className="flex shrink-0 flex-wrap justify-end gap-1 max-w-[42%]">
                      {option.badges.map((badge: { label: string; variant?: "default" | "secondary" | "destructive" | "outline" }) => (
                        <Badge key={`${option.id}-${badge.label}`} variant={badge.variant ?? "outline"} className="px-1.5 py-0 text-[10px] font-normal">
                          {badge.label}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
              {option.id === value ? <Icons.Check className="mt-0.5 h-4 w-4 shrink-0" /> : null}
            </button>
          ))
        )}
        {loadingMore ? (
          <div className="px-3 py-2 text-center text-xs text-muted-foreground">Loading more…</div>
        ) : null}
      </div>
      {onCreateNew ? (
        <button
          type="button"
          data-no-drag=""
          className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-primary hover:bg-primary/10 border-t border-border/50"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            onCreateNew(query.trim());
          }}
        >
          <Icons.Plus className="h-4 w-4 shrink-0" />
          {createNewLabel}
        </button>
      ) : null}
    </>
  );

  const panelShell = (opts: { className?: string; style?: React.CSSProperties }) => (
    <div
      ref={panelRef}
      data-async-searchable-panel=""
      className={opts.className}
      style={opts.style}
      role="listbox"
      aria-label={searchPlaceholder}
      onPointerDown={onPanelPointerDown}
      onMouseDown={(event) => {
        event.stopPropagation();
        const target = event.target instanceof Element ? event.target : null;
        // Keep the caret in the search box. A mousedown elsewhere on the card
        // would blur it, and the sheet would take focus back.
        if (target?.closest("input, textarea, [data-no-drag]")) return;
        event.preventDefault();
      }}
    >
      {panelInner}
    </div>
  );

  const floatingReady = floating && open && floatingPos && typeof document !== "undefined";
  // Explicit portalContainer wins. Otherwise portal inside the enclosing dialog so Radix's scroll lock
  // does not cancel wheel/touchpad scrolling of the list. Fall back to document.body.
  const portalTarget =
    portalContainer ?? dialogHost ?? (typeof document !== "undefined" ? document.body : null);

  return (
    <div className={cn(!floating && "relative")}>
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        className={cn(
          "w-full justify-between font-normal gap-2 h-auto min-h-10 py-2",
          wrapLabels ? "items-start" : "items-center",
          triggerClassName
        )}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="listbox"
        onKeyDown={(event) => {
          // Receipt/payout grids: ↓ advances the line whether or not a party is selected.
          if (event.key === "ArrowDown" && onArrowDownWhenClosed) {
            event.preventDefault();
            if (open) setOpen(false);
            onArrowDownWhenClosed();
            return;
          }
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span
          className={cn(
            "text-left relative",
            clipLabels ? "flex-1 min-w-0" : "whitespace-nowrap",
            effectiveSelected?.badges?.length && !effectiveSelected?.aside ? "pr-1" : ""
          )}
        >
          {effectiveSelected?.aside ? (
            <span className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "block min-w-0 flex-1",
                  wrapLabels ? "whitespace-normal break-words line-clamp-2" : clipLabels ? "truncate" : "whitespace-nowrap",
                  effectiveSelected.labelClassName
                )}
              >
                {effectiveSelected.label}
              </span>
              <span className="shrink-0 tabular-nums">{effectiveSelected.aside}</span>
              {effectiveSelected.badges?.length ? (
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {effectiveSelected.badges.map((badge) => (
                    <Badge
                      key={`${effectiveSelected.id}-${badge.label}`}
                      variant={badge.variant ?? "outline"}
                      className="px-1.5 py-0 text-[10px] font-normal"
                    >
                      {badge.label}
                    </Badge>
                  ))}
                </span>
              ) : null}
            </span>
          ) : effectiveSelected?.badges?.length ? (
            <span className="absolute right-0 top-0 flex flex-wrap justify-end gap-1 max-w-[45%]">
              {effectiveSelected.badges.map((badge) => (
                <Badge
                  key={`${effectiveSelected.id}-${badge.label}`}
                  variant={badge.variant ?? "outline"}
                  className="px-1.5 py-0 text-[10px] font-normal"
                >
                  {badge.label}
                </Badge>
              ))}
            </span>
          ) : null}
          {effectiveSelected?.aside ? null : (
          <span
            className={cn(
              "block",
              wrapLabels ? "whitespace-normal break-words line-clamp-2" : clipLabels ? "truncate" : "whitespace-nowrap",
              effectiveSelected?.badges?.length ? "pr-14" : "",
              effectiveSelected?.labelClassName
            )}
            title={wrapLabels ? (effectiveSelected?.label ?? undefined) : undefined}
          >
            {effectiveSelected?.label ?? placeholder}
          </span>
          )}
          {showSelectedDescription && effectiveSelected?.description ? (
            <span className="mt-0.5 block whitespace-pre-line text-xs font-normal text-muted-foreground">
              {effectiveSelected.description}
            </span>
          ) : null}
        </span>
        <Icons.ChevronsUpDown className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
      </Button>
      {open && !floating
        ?             panelShell({
              className: cn(
                "z-50 rounded-lg border bg-popover p-2 text-popover-foreground shadow-xl pointer-events-auto",
                dragOrigin ? "fixed" : "absolute mt-2 left-0 min-w-full w-max max-w-[min(100vw-1.5rem,48rem)]",
                dropdownClassName
              ),
              style: dragOrigin ? { top: dragOrigin.top, left: dragOrigin.left } : undefined,
            })
        : null}
      {floatingReady && portalTarget
        ? createPortal(
            panelShell({
              className: cn(
                "fixed z-[400] rounded-lg border bg-popover p-2 text-popover-foreground shadow-2xl outline-none pointer-events-auto",
                "ring-1 ring-border/60",
                dragOrigin == null && "animate-in fade-in-0 zoom-in-95 duration-100",
                dropdownClassName
              ),
              style: {
                top: floatingPanelTop,
                left: floatingPanelLeft,
                width: floatingPanelWidth,
                maxHeight: floatingPanelMaxHeight,
              },
            }),
            portalTarget
          )
        : null}
    </div>
  );
}
