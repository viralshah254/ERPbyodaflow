"use client";

import React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { fetchWarehouseOptions } from "@/lib/api/lookups";
import { fetchPartyByIdApi } from "@/lib/api/parties";
import { createPartySiteApi, fetchPartySiteApi, fetchPartySitesApi, type PartySiteRow } from "@/lib/api/party-sites";
import {
  updateJoySalesOrderAssignment,
  type JoyOrderAssignment,
  type JoyOrderAssignmentInput,
} from "@/lib/api/joy-route-orders";
import { customerDeliveryAddressText } from "@/lib/docs/customer-delivery-address";

const DISPATCH_ID = "__dispatch__";
const CUSTOMER_ADDRESS_ID = "__main__";

function useAssignmentSave(documentId: string, onSaved: (patch: JoyOrderAssignment) => void) {
  const [busy, setBusy] = React.useState(false);
  const save = React.useCallback(async (body: JoyOrderAssignmentInput, message: string) => {
    setBusy(true);
    try {
      const saved = await updateJoySalesOrderAssignment(documentId, body);
      onSaved(saved);
      toast.success(message);
      return saved;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this sales order.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [documentId, onSaved]);
  return { busy, save };
}

function StoreSelect({
  id,
  value,
  selected,
  options,
  disabled,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  onChange,
}: {
  id: string;
  value: string;
  selected: AsyncSearchableSelectOption | null;
  options: AsyncSearchableSelectOption[];
  disabled?: boolean;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  onChange: (value: string) => void;
}) {
  const loadOptions = React.useCallback(async (query: string) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      option.label.toLowerCase().includes(needle) || (option.description ?? "").toLowerCase().includes(needle));
  }, [options]);
  return (
    <AsyncSearchableSelect
      id={id}
      value={value}
      selectedOption={selected}
      onValueChange={onChange}
      loadOptions={loadOptions}
      reloadToken={options.map((option) => option.id).join("\n")}
      searchDebounceMs={0}
      disabled={disabled}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyMessage={emptyMessage}
      wrapLabels
      minDropdownWidth={280}
    />
  );
}

function ReadOnlyValue({ value, note }: { value: string; note?: string }) {
  return (
    <span className="block space-y-1 font-normal">
      <span className="block whitespace-pre-line font-semibold">{value}</span>
      {note ? <span className="block text-xs text-muted-foreground">{note}</span> : null}
    </span>
  );
}

export function JoyOrderWarehouseField({
  documentId,
  sourceWarehouseId,
  canEdit,
  lockedNote,
  onSaved,
}: {
  documentId: string;
  sourceWarehouseId?: string | null;
  canEdit: boolean;
  lockedNote?: string;
  onSaved: (patch: JoyOrderAssignment) => void;
}) {
  const { busy, save } = useAssignmentSave(documentId, onSaved);
  const [options, setOptions] = React.useState<AsyncSearchableSelectOption[]>([]);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let live = true;
    void fetchWarehouseOptions()
      .then((rows) => {
        if (!live) return;
        const savedId = sourceWarehouseId?.trim();
        const stores = rows.flatMap((row) => {
          if (/dispatch/i.test(row.label) && row.id !== savedId) return [];
          return [{ id: row.id, label: row.label }];
        });
        setOptions([
          { id: DISPATCH_ID, label: "DISPATCH", description: "Default pick store" },
          ...stores,
        ]);
      })
      .catch((loadError: Error) => {
        if (live) setError(loadError.message || "Warehouses could not load.");
      });
    return () => { live = false; };
  }, [sourceWarehouseId]);

  const value = sourceWarehouseId?.trim() || DISPATCH_ID;
  const selected = options.find((option) => option.id === value)
    ?? (value === DISPATCH_ID ? { id: DISPATCH_ID, label: "DISPATCH" } : { id: value, label: value });
  if (!canEdit) return <ReadOnlyValue value={selected.label} note={lockedNote} />;

  return (
    <div className="space-y-1 font-normal">
      <StoreSelect
        id="joy-order-warehouse"
        value={value}
        selected={selected}
        options={options.length ? options : [selected]}
        disabled={busy}
        placeholder="Select a warehouse"
        searchPlaceholder="Find a warehouse"
        emptyMessage="No warehouse matches."
        onChange={(next) => {
          if (!next || next === value) return;
          void save(
            { sourceWarehouseId: next === DISPATCH_ID ? "" : next },
            next === DISPATCH_ID ? "Warehouse set to DISPATCH." : "Warehouse updated.",
          );
        }}
      />
      <p className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
        {error || "Where this order is picked from."}
      </p>
    </div>
  );
}

export function JoyOrderRouteField({
  documentId,
  routeId,
  routeName,
  canEdit,
  lockedNote,
  onSaved,
}: {
  documentId: string;
  routeId?: string | null;
  routeName?: string | null;
  canEdit: boolean;
  lockedNote?: string;
  onSaved: (patch: JoyOrderAssignment) => void;
}) {
  const { busy, save } = useAssignmentSave(documentId, onSaved);
  const [options, setOptions] = React.useState<AsyncSearchableSelectOption[]>([]);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let live = true;
    void fetchWarehouseOptions()
      .then((rows) => {
        if (!live) return;
        const routes = rows
          .filter((row) => !/dispatch/i.test(row.label))
          .map((row) => ({ id: row.id, label: row.label }));
        const savedId = routeId?.trim();
        if (savedId && !routes.some((row) => row.id === savedId)) {
          routes.unshift({ id: savedId, label: routeName?.trim() || savedId });
        }
        setOptions(routes);
      })
      .catch((loadError: Error) => {
        if (live) setError(loadError.message || "Routes could not load.");
      });
    return () => { live = false; };
  }, [routeId, routeName]);

  const value = routeId?.trim() || "";
  const selected = options.find((option) => option.id === value)
    ?? (value ? { id: value, label: routeName?.trim() || value } : null);
  if (!canEdit) return <ReadOnlyValue value={selected?.label || "Not selected"} note={lockedNote} />;

  return (
    <div className="space-y-1 font-normal">
      <StoreSelect
        id="joy-order-route"
        value={value}
        selected={selected}
        options={options}
        disabled={busy}
        placeholder="Select a route"
        searchPlaceholder="Find a route"
        emptyMessage="No route matches."
        onChange={(next) => {
          if (!next || next === value) return;
          void save({ routeWarehouseId: next }, "Route updated.");
        }}
      />
      <p className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
        {error || "The delivery route this order goes on."}
      </p>
    </div>
  );
}

function siteOption(site: PartySiteRow): AsyncSearchableSelectOption {
  const description = customerDeliveryAddressText(site.address);
  return {
    id: site.id,
    label: site.code ? `${site.name} · ${site.code}` : site.name,
    description: description || undefined,
  };
}

function siteDeliveryText(site: PartySiteRow) {
  const name = site.name.trim();
  const address = customerDeliveryAddressText(site.address);
  if (!address || address.toLowerCase() === name.toLowerCase()) return name || address;
  return [name, address].filter(Boolean).join("\n");
}

export function JoyOrderShipToField({
  documentId,
  partyId,
  shipToSiteId,
  deliveryAddress,
  canEdit,
  onSaved,
}: {
  documentId: string;
  partyId?: string | null;
  shipToSiteId?: string | null;
  deliveryAddress?: string | null;
  canEdit: boolean;
  onSaved: (patch: JoyOrderAssignment) => void;
}) {
  const { busy, save } = useAssignmentSave(documentId, onSaved);
  const [address, setAddress] = React.useState(deliveryAddress ?? "");
  const [mainAddress, setMainAddress] = React.useState("");
  const [picked, setPicked] = React.useState<PartySiteRow | null>(null);
  const [listVersion, setListVersion] = React.useState(0);
  const [error, setError] = React.useState("");
  const cache = React.useRef(new Map<string, PartySiteRow>());

  React.useEffect(() => {
    setAddress(deliveryAddress ?? "");
  }, [deliveryAddress]);

  React.useEffect(() => {
    if (!partyId) return;
    let live = true;
    void fetchPartyByIdApi(partyId)
      .then((party) => {
        if (live) setMainAddress(customerDeliveryAddressText(party?.address));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [partyId]);

  React.useEffect(() => {
    const siteId = shipToSiteId?.trim();
    if (!partyId || !siteId) {
      setPicked(null);
      return;
    }
    const cached = cache.current.get(siteId);
    if (cached?.partyId === partyId) {
      setPicked(cached);
      return;
    }
    let live = true;
    void fetchPartySiteApi(siteId)
      .then((site) => {
        if (!live || site.partyId !== partyId) return;
        cache.current.set(site.id, site);
        setPicked(site);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [partyId, shipToSiteId]);

  const loadOptions = React.useCallback(async (query: string, page?: { cursor: string | null }) => {
    if (!partyId) return { options: [], nextCursor: null };
    const cursor = page?.cursor && page.cursor !== "0" ? page.cursor : undefined;
    try {
      const result = await fetchPartySitesApi({
        partyId,
        status: "ACTIVE",
        search: query.trim() || undefined,
        limit: 20,
        cursor,
      });
      for (const site of result.items) cache.current.set(site.id, site);
      setError("");
      const options = result.items.map(siteOption);
      const needle = query.trim().toLowerCase();
      const mainLabel = "Customer address";
      const mainMatches = !needle || mainLabel.toLowerCase().includes(needle) || mainAddress.toLowerCase().includes(needle);
      if (!cursor && mainMatches) {
        options.unshift({
          id: CUSTOMER_ADDRESS_ID,
          label: mainLabel,
          description: mainAddress || "Address on the customer record",
        });
      }
      return { options, nextCursor: result.nextCursor };
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Branches could not load.");
      return { options: [], nextCursor: null };
    }
  }, [partyId, mainAddress]);

  const saveTyped = async (query: string) => {
    const text = query.trim();
    if (!partyId) return;
    if (!text) {
      toast.error("Type the delivery address, then save it.");
      return;
    }
    try {
      const existing = await fetchPartySitesApi({ partyId, status: "ACTIVE", search: text, limit: 20 });
      const typed = text.toLowerCase();
      const match = existing.items.find((site) => {
        const name = site.name.trim().toLowerCase();
        const line = customerDeliveryAddressText(site.address).toLowerCase();
        return name === typed || line === typed;
      });
      const site: PartySiteRow = match ?? await (async () => {
        const created = await createPartySiteApi({
          partyId,
          siteType: "BRANCH",
          name: text.slice(0, 120),
          address: { line1: text },
          status: "ACTIVE",
        });
        return {
          id: created.id,
          partyId,
          siteType: "BRANCH" as const,
          name: text.slice(0, 120),
          address: { line1: text },
          status: "ACTIVE",
        };
      })();
      cache.current.set(site.id, site);
      setPicked(site);
      setListVersion((version) => version + 1);
      await save(
        { shipToSiteId: site.id, deliveryAddress: siteDeliveryText(site) },
        match ? "That branch is already on this customer." : "Saved on this customer and on this order.",
      );
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "Could not save this address.");
    }
  };

  if (!canEdit) {
    return <ReadOnlyValue value={deliveryAddress?.trim() || "Not selected"} />;
  }

  const value = shipToSiteId?.trim() || "";
  const selected = value
    ? (picked && picked.id === value ? siteOption(picked) : { id: value, label: "Saved branch" })
    : null;
  const addressDirty = address.trim() !== (deliveryAddress ?? "").trim();

  return (
    <div className="space-y-2 font-normal">
      <AsyncSearchableSelect
        id="joy-order-ship-to"
        value={value}
        selectedOption={selected}
        onValueChange={(next) => {
          if (!partyId || next === value) return;
          if (!next || next === CUSTOMER_ADDRESS_ID) {
            setAddress(mainAddress);
            void save(
              { shipToSiteId: null, deliveryAddress: mainAddress },
              "Ship to set to the customer address.",
            );
            return;
          }
          const site = cache.current.get(next);
          if (site) setAddress(siteDeliveryText(site));
          void save(
            site
              ? { shipToSiteId: next, deliveryAddress: siteDeliveryText(site) }
              : { shipToSiteId: next },
            "Ship to updated.",
          );
        }}
        loadOptions={loadOptions}
        reloadToken={`${partyId ?? ""}:${listVersion}:${mainAddress}`}
        disabled={busy || !partyId}
        placeholder={partyId ? "Select a branch" : "Choose a customer first"}
        searchPlaceholder="Search a branch, or type an address"
        emptyMessage="No branch matches. Save what you typed and it stays on this customer."
        onCreateNew={(query) => { void saveTyped(query); }}
        createNewLabel="Save typed address on this customer"
        recentStorageKey={partyId ? `lookup:recent-ship-to:${partyId}` : undefined}
        wrapLabels
        minDropdownWidth={300}
      />
      <div className="space-y-1">
        <Label htmlFor="joy-order-delivery-address">Delivery address</Label>
        <Textarea
          id="joy-order-delivery-address"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          placeholder="Type an address when it is not in the branch list"
          rows={2}
          disabled={busy || !partyId}
          className="min-h-[60px] resize-y"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || !partyId || !addressDirty}
          onClick={() => {
            void save(
              { deliveryAddress: address.trim() },
              address.trim() ? "Delivery address updated." : "Delivery address cleared.",
            );
          }}
        >
          {busy ? "Saving…" : "Save address"}
        </Button>
        <p className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
          {error || "Pick a branch, or type the address for this order."}
        </p>
      </div>
    </div>
  );
}
