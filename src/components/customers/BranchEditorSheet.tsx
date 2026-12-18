"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { LocationPickerField } from "@/components/location/LocationPickerField";
import type { ResolvedLocation } from "@/lib/api/places";
import {
  createPartySiteApi,
  fetchPartySitesApi,
  updatePartySiteApi,
  type PartySiteRow,
  type PartySiteSfaSync,
} from "@/lib/api/party-sites";
import { fetchPartiesApi } from "@/lib/api/parties";
import { normalizeKenyaPhoneOptional } from "@/lib/phone";
import { toast } from "sonner";

export function branchAddressText(site: Pick<PartySiteRow, "address">): string {
  const a = site.address;
  return [a?.line1, a?.city, a?.region].filter(Boolean).join(", ");
}

/** Tell the user whether SFA reps now see this branch as saved here. */
export function announceBranchSync(name: string, sync: PartySiteSfaSync | undefined, verb: string) {
  if (sync?.synced) {
    toast.success(`${name} ${verb}. SFA now shows it under this name.`);
  } else if (sync?.applies) {
    toast.warning(`${name} ${verb} in the ERP, but SFA was not updated: ${sync.message} Use Send to SFA to retry.`);
  } else {
    toast.success(`${name} ${verb}.`);
  }
}

type Draft = { name: string; code: string; phone: string; location: ResolvedLocation | null };

function draftFrom(site: PartySiteRow | null): Draft {
  if (!site) return { name: "", code: "", phone: "", location: null };
  const line = branchAddressText(site);
  return {
    name: site.name,
    code: site.code ?? "",
    phone: site.phone ?? "",
    location: line || site.latitude != null
      ? {
          formattedAddress: line,
          line1: site.address?.line1,
          city: site.address?.city,
          region: site.address?.region,
          country: site.address?.country,
          postalCode: site.address?.postalCode,
          latitude: site.latitude,
          longitude: site.longitude,
          placeId: site.googlePlaceId,
        }
      : null,
  };
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Branch to edit; null adds a new one. */
  site: PartySiteRow | null;
  /** Customer of a new branch. Without it the sheet asks for the customer. */
  partyId?: string;
  onSaved: () => void;
};

/**
 * Add or rename a customer's delivery branch. A supermarket's branches are one shared
 * SFA master, so the name saved here is the one every rep sees. There is no deactivate.
 */
export function BranchEditorSheet({ open, onOpenChange, site, partyId, onSaved }: Props) {
  const [draft, setDraft] = React.useState<Draft>(() => draftFrom(site));
  const [customer, setCustomer] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [portalHost, setPortalHost] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setDraft(draftFrom(site));
    setCustomer(null);
  }, [open, site]);

  const ownerId = site?.partyId || partyId || customer?.id || "";
  const askCustomer = !site && !partyId;

  const loadCustomers = React.useCallback(async (query: string) => {
    const rows = await fetchPartiesApi({ role: "customer", status: "ACTIVE", search: query, limit: 20 });
    return rows.map((p) => ({ id: p.id, label: p.name, description: p.code ? `Code ${p.code}` : undefined }));
  }, []);

  const save = async () => {
    const name = draft.name.replace(/\s+/g, " ").trim();
    if (!ownerId) {
      toast.error("Choose the customer this branch belongs to.");
      return;
    }
    if (!name) {
      toast.error("Branch name is required.");
      return;
    }
    setSaving(true);
    try {
      const siblings = await fetchPartySitesApi({ partyId: ownerId, limit: 2000 });
      const clash = siblings.items.find((s) => s.id !== site?.id && s.name.trim().toLowerCase() === name.toLowerCase());
      if (clash) {
        toast.error(`This customer already has a branch called ${clash.name}.`);
        return;
      }
      const loc = draft.location;
      const line1 = loc?.formattedAddress?.trim() || loc?.line1?.trim();
      const payload = {
        name,
        code: draft.code.trim() || undefined,
        phone: normalizeKenyaPhoneOptional(draft.phone),
        address: line1
          ? { line1, city: loc?.city, region: loc?.region, country: loc?.country, postalCode: loc?.postalCode }
          : undefined,
        latitude: loc?.latitude,
        longitude: loc?.longitude,
        googlePlaceId: loc?.placeId,
      };
      if (site) {
        const updated = await updatePartySiteApi(site.id, payload);
        announceBranchSync(name, updated.sfaSync, "saved");
      } else {
        const created = await createPartySiteApi({ ...payload, partyId: ownerId, siteType: "BRANCH", status: "ACTIVE" });
        announceBranchSync(name, created.sfaSync, "added");
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the branch.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <SheetContent ref={setPortalHost} className="flex w-full flex-col gap-0 p-0">
        <SheetHeader className="border-b px-6 pb-4 pt-6">
          <SheetTitle>{site ? "Edit branch" : "Add branch"}</SheetTitle>
          <SheetDescription>
            Use the branch&apos;s real name. Supermarket branches are shared in SFA, so every rep sees the name saved here.
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {askCustomer ? (
            <div className="space-y-1.5">
              <Label htmlFor="branch-customer">Customer</Label>
              <AsyncSearchableSelect
                id="branch-customer"
                value={customer?.id ?? ""}
                selectedOption={customer}
                onValueChange={() => {}}
                onOptionSelect={(option) => setCustomer(option)}
                loadOptions={loadCustomers}
                placeholder="Select customer"
                searchPlaceholder="Search customer name or code"
                emptyMessage="No customers match."
                portalContainer={portalHost}
              />
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="branch-name">Branch name</Label>
            <Input id="branch-name" autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="branch-code">Branch code (optional)</Label>
            <Input id="branch-code" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="branch-phone">Phone (optional)</Label>
            <Input id="branch-phone" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          </div>
          <LocationPickerField optional value={draft.location} onChange={(location) => setDraft({ ...draft, location })} />
        </div>
        <SheetFooter className="border-t px-6 py-4">
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save branch"}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
