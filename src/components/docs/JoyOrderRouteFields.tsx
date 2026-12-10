"use client";

import React from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import type { CollectionRoute } from "@/lib/api/joy-route-orders";
import { updateSfaSalesRepTill } from "@/lib/api/sfa-sales-reps";
import { SfaSalesRepSelect, pickSalesRep, type PickedSalesRep } from "@/components/sales/SfaSalesRepPicker";

const selectClass = "block min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

function matching<T extends AsyncSearchableSelectOption>(options: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  return needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function JoyOrderRouteFields(props: {
  date: string;
  onDateChange: (value: string) => void;
  routes: CollectionRoute[];
  route?: CollectionRoute;
  savedRoute?: boolean;
  onRouteChange: (value: string) => void;
  salesRep: PickedSalesRep | null;
  onSalesRepChange: (value: PickedSalesRep | null) => void;
  tillNumber: string;
  onTillChange: (value: string) => void;
  /** Set on orders saved before route stock: the store they still pick from. */
  legacyPickStoreLabel?: string | null;
  loading: boolean;
  error?: string;
  hasCustomer: boolean;
  /** Edit hides the standing explanations under the fields. */
  captions?: boolean;
}) {
  const {
    date, onDateChange, routes, route, savedRoute, onRouteChange, salesRep, onSalesRepChange, tillNumber, onTillChange,
    legacyPickStoreLabel, loading, error, hasCustomer, captions = true,
  } = props;
  const collectorTills = [...new Set((route?.collectors.map((row) => row.tillNumber) ?? []).filter(Boolean))];
  const knownTills = [...new Set([
    salesRep?.tillNumber,
    tillNumber,
    ...collectorTills,
  ].filter(Boolean))];
  /** Free-text till only when this rep has none and the route has no collector tills to pick. */
  const needsRepTill = Boolean(salesRep && !salesRep.tillNumber && collectorTills.length === 0);
  const [draftTill, setDraftTill] = React.useState(tillNumber);
  const [savingTill, setSavingTill] = React.useState(false);

  React.useEffect(() => {
    setDraftTill(tillNumber);
  }, [tillNumber, salesRep?.id]);

  const routeOptions = React.useMemo<AsyncSearchableSelectOption[]>(
    () => routes.map((row) => ({
      id: row.id,
      label: row.name,
      description: undefined,
    })),
    [routes],
  );

  const saveRepTill = async (raw: string) => {
    if (!salesRep || savingTill) return;
    const next = raw.trim();
    if (!/^\d{3,20}$/.test(next)) {
      toast.error("Enter a numeric M-Pesa till number (3–20 digits).");
      return;
    }
    if (salesRep.tillNumber === next) {
      onTillChange(next);
      return;
    }
    setSavingTill(true);
    try {
      const updated = await updateSfaSalesRepTill(salesRep.id, next);
      const picked = pickSalesRep(updated);
      onSalesRepChange(picked);
      onTillChange(picked.tillNumber ?? next);
      toast.success(`Till ${next} saved on ${picked.name}.`);
    } catch (err) {
      toast.error(errorText(err, "Could not save the till on the sales rep."));
    } finally {
      setSavingTill(false);
    }
  };

  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="joy-delivery-date">Delivery date</Label>
        <Input id="joy-delivery-date" type="date" value={date} onChange={(e) => onDateChange(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="joy-delivery-route">Route warehouse</Label>
        <AsyncSearchableSelect
          id="joy-delivery-route"
          value={route?.id ?? ""}
          selectedOption={route ? { id: route.id, label: route.name } : null}
          onValueChange={onRouteChange}
          loadOptions={async (query) => matching(routeOptions, query)}
          reloadToken={routeOptions.length}
          searchDebounceMs={0}
          disabled={!hasCustomer || loading || !!error}
          placeholder="Select route warehouse"
          searchPlaceholder="Find a route"
          emptyMessage="No route matches."
          wrapLabels
          minDropdownWidth={300}
        />
        {captions ? (
          <p className="text-xs text-muted-foreground">
            {loading ? "Loading delivery routes…" : error ? error : !hasCustomer ? "Choose a customer first." : !date ? "Choose a delivery date."
              : !routes.length ? "Create a route store to continue."
              : savedRoute ? "The saved weekday route is suggested. Changes here apply to this order."
              : "The first route you save for this outlet and weekday becomes its default."}
          </p>
        ) : error ? <p className="text-xs text-destructive">{error}</p> : null}
        {legacyPickStoreLabel ? (
          <p className="text-xs text-muted-foreground">
            Saved before route stock. Still picked from <span className="font-medium text-foreground">{legacyPickStoreLabel}</span>.
          </p>
        ) : null}
      </div>
      <div className="space-y-1">
        <Label htmlFor="joy-sales-rep">Sales rep</Label>
        <SfaSalesRepSelect id="joy-sales-rep" value={salesRep} onChange={onSalesRepChange} disabled={!route} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="joy-till-number">M-Pesa till</Label>
        {needsRepTill ? (
          <>
            <Input
              id="joy-till-number"
              inputMode="numeric"
              value={draftTill}
              disabled={savingTill}
              placeholder="Enter till for this sales rep"
              onChange={(e) => {
                setDraftTill(e.target.value);
                onTillChange(e.target.value);
              }}
              onBlur={() => {
                if (draftTill.trim()) void saveRepTill(draftTill);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void saveRepTill(draftTill);
                }
              }}
            />
            <p className="text-xs text-muted-foreground">
              {savingTill ? "Saving till on the sales rep…" : "Saved on this sales rep in SFA for the next order."}
            </p>
          </>
        ) : (
          <select
            id="joy-till-number"
            className={selectClass}
            value={knownTills.includes(tillNumber) ? tillNumber : ""}
            disabled={!knownTills.length}
            onChange={(e) => onTillChange(e.target.value)}
          >
            <option value="">
              {knownTills.length ? "Select till" : salesRep ? "No till for this sales rep" : "Select a sales rep first"}
            </option>
            {knownTills.map((till) => <option key={till} value={till}>{till}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}
