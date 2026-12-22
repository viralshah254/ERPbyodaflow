"use client";

import * as React from "react";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { fetchPartyByIdApi } from "@/lib/api/parties";
import { fetchPartySitesApi, newBranchHref, type PartySiteRow } from "@/lib/api/party-sites";
import { customerDeliveryAddressText } from "@/lib/docs/customer-delivery-address";

/** Option id for "deliver to the customer's own address" (no branch). */
export const QUEUE_SHIP_TO_CUSTOMER_ADDRESS = "__customer__";

function siteOption(site: PartySiteRow): AsyncSearchableSelectOption {
  const description = customerDeliveryAddressText(site.address);
  return {
    id: site.id,
    label: site.code ? `${site.name} · ${site.code}` : site.name,
    description: description || undefined,
  };
}

/** Delivery text for a branch: its name, then its street when the record has one. */
function siteDeliveryText(site: PartySiteRow): string {
  const name = site.name.trim();
  const street = customerDeliveryAddressText(site.address);
  if (!street || street.toLowerCase().includes(name.toLowerCase())) return street || name;
  return `${name}, ${street}`;
}

/**
 * Ship-to branch for an Odaflow order under review: one of the ERP customer's branches,
 * or the customer address. `onPick` also gives the delivery text to fill in.
 */
export function OdaflowQueueShipToSelect({
  partyId,
  value,
  disabled,
  onPick,
}: {
  partyId?: string;
  value: AsyncSearchableSelectOption | null;
  disabled?: boolean;
  onPick: (option: AsyncSearchableSelectOption | null, deliveryText: string | null) => void;
}) {
  const [mainAddress, setMainAddress] = React.useState("");
  const [listVersion, setListVersion] = React.useState(0);
  const [error, setError] = React.useState("");
  const cache = React.useRef(new Map<string, PartySiteRow>());

  React.useEffect(() => {
    setMainAddress("");
    if (!partyId) return;
    let live = true;
    void fetchPartyByIdApi(partyId)
      .then((party) => {
        if (live) setMainAddress(customerDeliveryAddressText(party?.address));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [partyId]);

  React.useEffect(() => {
    if (!partyId) return;
    // Back from the Branches tab: reload so a branch saved there is in the list.
    const reload = () => setListVersion((version) => version + 1);
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [partyId]);

  const loadOptions = React.useCallback(
    async (query: string, page?: { cursor: string | null }) => {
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
        const mainLabel = "Customer address (no branch)";
        if (!cursor && (!needle || mainLabel.toLowerCase().includes(needle) || mainAddress.toLowerCase().includes(needle))) {
          options.unshift({
            id: QUEUE_SHIP_TO_CUSTOMER_ADDRESS,
            label: mainLabel,
            description: mainAddress || "Address on the customer record",
          });
        }
        return { options, nextCursor: result.nextCursor };
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Branches could not load.");
        return { options: [], nextCursor: null };
      }
    },
    [partyId, mainAddress]
  );

  return (
    <div className="space-y-1">
      <AsyncSearchableSelect
        id="odaflow-ship-to"
        value={value?.id}
        selectedOption={value}
        onValueChange={(next) => {
          if (!next) onPick(null, null);
        }}
        onOptionSelect={(option) => {
          if (!option) return;
          if (option.id === QUEUE_SHIP_TO_CUSTOMER_ADDRESS) {
            onPick(option, mainAddress || null);
            return;
          }
          const site = cache.current.get(option.id);
          onPick(option, site ? siteDeliveryText(site) : null);
        }}
        loadOptions={loadOptions}
        reloadToken={`${partyId ?? ""}:${listVersion}:${mainAddress}`}
        minSearchLength={0}
        searchDebounceMs={200}
        disabled={disabled || !partyId}
        placeholder={partyId ? "Select branch / shipping address" : "Choose the ERP customer first"}
        searchPlaceholder="Search this customer's branches"
        emptyMessage="No branch matches. Use Save new branch to add it."
        allowClear
        onCreateNew={(query) => {
          if (partyId) window.open(newBranchHref(partyId, query), "_blank", "noopener");
        }}
        createNewLabel="Save new branch"
        recentStorageKey={partyId ? `lookup:recent-ship-to:${partyId}` : undefined}
        wrapLabels
        minDropdownWidth={300}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
