"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const MIN_WIDTH = 48;
const MAX_WIDTH = 1200;

function readWidths<K extends string>(storageKey: string, defaults: Record<K, number>): Record<K, number> {
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<Record<K, unknown>>;
    const next = { ...defaults };
    for (const key of Object.keys(defaults) as K[]) {
      const value = saved[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        next[key] = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(value)));
      }
    }
    return next;
  } catch {
    return defaults;
  }
}

/**
 * Excel-style column widths: drag a header edge to resize, double-click it to reset.
 * Widths persist per `storageKey`; the table grows past its container and scrolls sideways.
 */
export function useResizableColumns<K extends string>(storageKey: string, defaults: Record<K, number>) {
  const defaultsRef = React.useRef(defaults);
  const [widths, setWidths] = React.useState<Record<K, number>>(() => readWidths(storageKey, defaults));

  React.useEffect(() => {
    try {
      const changed = (Object.keys(widths) as K[]).some((key) => widths[key] !== defaultsRef.current[key]);
      if (changed) window.localStorage.setItem(storageKey, JSON.stringify(widths));
      else window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore quota / private-mode failures; widths still apply for this visit.
    }
  }, [storageKey, widths]);

  const setWidth = React.useCallback((key: K, width: number) => {
    if (!Number.isFinite(width)) return;
    setWidths((current) => ({ ...current, [key]: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width))) }));
  }, []);
  const resetWidth = React.useCallback((key: K) => {
    setWidths((current) => ({ ...current, [key]: defaultsRef.current[key] }));
  }, []);
  const resetAll = React.useCallback(() => setWidths({ ...defaultsRef.current }), []);

  const totalWidth = (Object.values(widths) as number[]).reduce((sum, width) => sum + width, 0);
  const isCustomized = (Object.keys(widths) as K[]).some((key) => widths[key] !== defaultsRef.current[key]);

  return { widths, setWidth, resetWidth, resetAll, totalWidth, isCustomized };
}

/** Drag handle on the right edge of a header cell (the cell needs `relative`). */
export function ColumnResizeHandle({
  width,
  onResize,
  onReset,
  label,
}: {
  width: number;
  onResize: (width: number) => void;
  onReset: () => void;
  label: string;
}) {
  const [dragging, setDragging] = React.useState(false);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = width;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    setDragging(true);
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const move = (moveEvent: PointerEvent) => onResize(startWidth + moveEvent.clientX - startX);
    const up = () => {
      setDragging(false);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      aria-valuenow={width}
      tabIndex={-1}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      onClick={(event) => event.stopPropagation()}
      className={cn(
        "absolute right-0 top-0 z-10 flex h-full w-2 cursor-col-resize touch-none select-none justify-end",
        "after:h-full after:w-px after:bg-border after:transition-colors hover:after:w-0.5 hover:after:bg-primary",
        dragging && "after:w-0.5 after:bg-primary"
      )}
    />
  );
}
