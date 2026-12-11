"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import * as Icons from "lucide-react";

interface FilterOption {
  label: string;
  value: string;
}

interface FiltersBarProps {
  searchPlaceholder?: string;
  /** Controlled search: when provided, search input is controlled by parent (e.g. for saved views). */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  /** Optional data attributes for tutorial hints. When set, wraps input in div with data-tutorial-hint. */
  searchInputDataHint?: string;
  /** Optional extra props for search input */
  searchInputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  filters?: Array<{
    id: string;
    label: string;
    options: FilterOption[];
    value?: string;
    onChange?: (value: string) => void;
    triggerClassName?: string;
  }>;
  activeFiltersCount?: number;
  onClearFilters?: () => void;
  className?: string;
  /**
   * When true, drop the bordered card chrome so this bar can sit inside
   * DataTableToolbar. Keep a real flex box — `display: contents` breaks Radix
   * Select/Popper (Maximum update depth via compose-refs).
   */
  inline?: boolean;
}

export function FiltersBar({
  searchPlaceholder = "Search...",
  searchValue: controlledValue,
  onSearchChange,
  filters = [],
  activeFiltersCount = 0,
  onClearFilters,
  searchInputDataHint,
  searchInputProps,
  className,
  inline = false,
}: FiltersBarProps) {
  const [internalValue, setInternalValue] = React.useState("");
  const isControlled = controlledValue !== undefined;
  const searchValue = isControlled ? controlledValue : internalValue;

  const handleSearchChange = (value: string) => {
    if (!isControlled) setInternalValue(value);
    onSearchChange?.(value);
  };

  return (
    <div
      data-guide-filters
      className={cn(
        "flex flex-wrap items-center gap-x-1.5 gap-y-2",
        inline ? "min-w-0 flex-1" : "border-b bg-card p-3",
        className
      )}
    >
      <div
        className="relative w-full min-w-[10rem] max-w-[18rem] shrink-0 sm:w-52 md:w-60"
        {...(searchInputDataHint ? { "data-tutorial-hint": searchInputDataHint } : {})}
      >
        <Icons.Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Search records"
          placeholder={searchPlaceholder}
          value={searchValue}
          onChange={(e) => handleSearchChange(e.target.value)}
          {...searchInputProps}
          className={cn("h-8 pl-8 text-sm", searchInputProps?.className)}
        />
      </div>

      {filters.map((filter) => {
        // Radix Select does not allow SelectItem with an empty-string value.
        // We map any external empty-string option to an internal sentinel ("__ALL__")
        // while keeping the external API (filter.value / onChange) using "".
        const hasEmptyOption = filter.options.some((o) => o.value === "");
        const mapToInternal = (value: string) =>
          value === "" && hasEmptyOption ? "__ALL__" : value;
        const mapToExternal = (value: string) =>
          value === "__ALL__" && hasEmptyOption ? "" : value;

        const rawValue = filter.value ?? "";
        const optionValues = new Set(filter.options.map((o) => mapToInternal(o.value)));
        const mappedValue = mapToInternal(rawValue);
        // Only pass a controlled value that exists in the items list. A stale
        // saved filter (before async options load) otherwise confuses Radix.
        const selectValue = optionValues.has(mappedValue)
          ? mappedValue
          : hasEmptyOption
            ? "__ALL__"
            : undefined;

        return (
          <Select
            key={filter.id}
            value={selectValue}
            onValueChange={(v) => filter.onChange?.(mapToExternal(v))}
          >
            <SelectTrigger
              aria-label={filter.label}
              className={cn(
                "h-8 w-auto min-w-[6.75rem] max-w-[11rem] shrink-0 gap-1 px-2.5 text-xs sm:text-sm",
                filter.triggerClassName
              )}
            >
              <SelectValue placeholder={filter.label} />
            </SelectTrigger>
            <SelectContent>
              {filter.options.map((option) => (
                <SelectItem
                  key={option.value === "" ? "__ALL__" : option.value}
                  value={mapToInternal(option.value)}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      })}

      {activeFiltersCount > 0 && (
        <Badge variant="secondary" className="h-7 shrink-0 gap-1 px-2 text-xs">
          {activeFiltersCount} active
          <button
            type="button"
            onClick={onClearFilters}
            className="ml-0.5 rounded-full p-0.5 hover:bg-destructive/20"
            aria-label="Clear filters"
          >
            <Icons.X className="h-3 w-3" />
          </button>
        </Badge>
      )}
    </div>
  );
}
