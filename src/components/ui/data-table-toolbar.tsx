"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { FiltersBar } from "@/components/ui/filters-bar";
import { FilterChips, type FilterChip } from "@/components/ui/filter-chips";
import { SavedViewsDropdown, type SavedView } from "@/components/ui/saved-views-dropdown";
import { cn } from "@/lib/utils";
import * as Icons from "lucide-react";

export interface DataTableToolbarFilter {
  id: string;
  label: string;
  options: { label: string; value: string }[];
  value?: string;
  onChange?: (value: string) => void;
  triggerClassName?: string;
}

interface DataTableToolbarProps {
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  filters?: DataTableToolbarFilter[];
  activeFiltersCount?: number;
  onClearFilters?: () => void;
  /** Chips built from current filter state (e.g. status: Approved) */
  filterChips?: FilterChip[];
  onRemoveFilterChip?: (id: string) => void;
  savedViews?: SavedView[];
  currentViewId?: string | null;
  onSelectView?: (id: string) => void;
  onSaveCurrentView?: () => void;
  onDeleteView?: (id: string) => void;
  onExport?: () => void;
  bulkActions?: React.ReactNode;
  /** Extra actions (e.g. Add, Import) */
  actions?: React.ReactNode;
  /** Optional data-tutorial-hint value for search input wrapper */
  searchInputDataHint?: string;
  /** Optional extra props for the search input */
  searchInputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  /** Optional data-tutorial-hint value for export button */
  exportButtonDataHint?: string;
  className?: string;
  children?: React.ReactNode;
}

export function DataTableToolbar({
  searchPlaceholder = "Search...",
  searchValue,
  onSearchChange,
  filters = [],
  activeFiltersCount = 0,
  onClearFilters,
  filterChips = [],
  onRemoveFilterChip,
  savedViews = [],
  currentViewId,
  onSelectView,
  onSaveCurrentView,
  onDeleteView,
  onExport,
  bulkActions,
  actions,
  searchInputDataHint,
  searchInputProps,
  exportButtonDataHint,
  className,
  children,
}: DataTableToolbarProps) {
  return (
    <div className={cn("space-y-2 rounded-xl border bg-card p-2.5 shadow-sm", className)}>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <FiltersBar
          inline
          className="min-w-0"
          searchPlaceholder={searchPlaceholder}
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          searchInputDataHint={searchInputDataHint}
          searchInputProps={searchInputProps}
          filters={filters.map((f) => ({
            id: f.id,
            label: f.label,
            options: f.options,
            value: f.value,
            onChange: f.onChange,
            triggerClassName: f.triggerClassName,
          }))}
          // Chips below own the active-filter UI; skip the inline badge here.
          activeFiltersCount={filterChips.length > 0 ? 0 : activeFiltersCount}
          onClearFilters={onClearFilters}
        />
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          <SavedViewsDropdown
            views={savedViews}
            currentViewId={currentViewId}
            onSelectView={onSelectView}
            onSaveCurrent={onSaveCurrentView}
            onDeleteView={onDeleteView}
          />
          {onExport && (
            <span {...(exportButtonDataHint ? { "data-tutorial-hint": exportButtonDataHint } : {})}>
              <Button variant="outline" size="sm" className="h-8" onClick={onExport}>
                <Icons.Download className="mr-1.5 h-3.5 w-3.5" />
                Export
              </Button>
            </span>
          )}
          {actions}
        </div>
      </div>
      {(filterChips.length > 0 || bulkActions) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FilterChips
            chips={filterChips}
            onRemove={onRemoveFilterChip ?? (() => {})}
            onClearAll={onClearFilters}
          />
          {bulkActions}
        </div>
      )}
      {children}
    </div>
  );
}
