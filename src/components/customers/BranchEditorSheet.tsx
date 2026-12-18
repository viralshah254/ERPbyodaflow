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
  fetchPartySiteApi,
  fetchSimilarPartySitesApi,
  updatePartySiteApi,
  type PartySiteRow,
  type PartySiteSfaSync,
  type SfaBranchSuggestion,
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
  /** Name to start a new branch with (what was typed in an order's Ship to). */
  initialName?: string;
  onSaved: () => void;
};

/**
 * Add or rename a customer's delivery branch. A supermarket's branches are one shared
 * SFA master, so the name saved here is the one every rep sees. There is no deactivate.
 */
function draftFromSfa(branch: SfaBranchSuggestion): Draft {
  return {
    name: branch.name,
    code: branch.code ?? "",
    phone: branch.phone ?? "",
    location: branch.address || branch.latitude != null
      ? {
          formattedAddress: branch.address ?? "",
          line1: branch.address,
          latitude: branch.latitude,
          longitude: branch.longitude,
          placeId: branch.googlePlaceId,
        }
      : null,
  };
}

type Similar = { erp: PartySiteRow[]; sfa: SfaBranchSuggestion[] };

function conflictSiteId(err: unknown): string | undefined {
  const e = err as { status?: number; body?: { details?: { siteId?: string } } };
  return e.status === 409 ? e.body?.details?.siteId : undefined;
}

export function BranchEditorSheet({ open, onOpenChange, site, partyId, initialName, onSaved }: Props) {
  /** Branch being edited. Starts as `site`, or becomes an existing branch picked instead of adding a duplicate. */
  const [current, setCurrent] = React.useState<PartySiteRow | null>(site);
  const [draft, setDraft] = React.useState<Draft>(() => draftFrom(site));
  const [customer, setCustomer] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [adopt, setAdopt] = React.useState<SfaBranchSuggestion | null>(null);
  const [similar, setSimilar] = React.useState<Similar>({ erp: [], sfa: [] });
  const [saving, setSaving] = React.useState(false);
  const [portalHost, setPortalHost] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setCurrent(site);
    setDraft(site ? draftFrom(site) : { ...draftFrom(null), name: initialName?.trim() ?? "" });
    setCustomer(null);
    setAdopt(null);
    setSimilar({ erp: [], sfa: [] });
  }, [open, site, initialName]);

  const ownerId = current?.partyId || partyId || customer?.id || "";
  const askCustomer = !site && !partyId;
  const adding = !current;

  // While adding, look for the same branch already in this ERP or in SFA's shared master.
  const typedName = draft.name.replace(/\s+/g, " ").trim();
  React.useEffect(() => {
    if (!open || !adding || adopt || !ownerId || typedName.length < 3) {
      setSimilar({ erp: [], sfa: [] });
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      void fetchSimilarPartySitesApi({ partyId: ownerId, name: typedName })
        .then((found) => { if (!cancelled) setSimilar({ erp: found.erp, sfa: found.sfa }); })
        .catch(() => { if (!cancelled) setSimilar({ erp: [], sfa: [] }); });
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [open, adding, adopt, ownerId, typedName]);

  const editInstead = (existing: PartySiteRow) => {
    setCurrent(existing);
    setDraft(draftFrom(existing));
    setAdopt(null);
    setSimilar({ erp: [], sfa: [] });
  };

  const adoptSfaBranch = (branch: SfaBranchSuggestion) => {
    setAdopt(branch);
    setDraft(draftFromSfa(branch));
    setSimilar({ erp: [], sfa: [] });
  };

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
      if (current) {
        const updated = await updatePartySiteApi(current.id, payload);
        announceBranchSync(name, updated.sfaSync, "saved");
      } else {
        const created = await createPartySiteApi({
          ...payload,
          partyId: ownerId,
          siteType: "BRANCH",
          status: "ACTIVE",
          ...(adopt ? { odaflowBranchId: adopt.odaflowBranchId } : {}),
        });
        announceBranchSync(name, created.sfaSync, "added");
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      const existingId = conflictSiteId(err);
      if (existingId && existingId !== current?.id) {
        try {
          const existing = await fetchPartySiteApi(existingId);
          editInstead(existing);
          toast.error(`${existing.name} already exists. It is open here to edit instead.`);
          return;
        } catch {
          /* fall through to the server's message */
        }
      }
      toast.error(err instanceof Error ? err.message : "Could not save the branch.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <SheetContent ref={setPortalHost} className="flex w-full flex-col gap-0 p-0">
        <SheetHeader className="border-b px-6 pb-4 pt-6">
          <SheetTitle>{current ? "Edit branch" : "Add branch"}</SheetTitle>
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
            <Input
              id="branch-name"
              autoFocus
              value={draft.name}
              disabled={Boolean(adopt)}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          {adopt ? (
            <div className="rounded-md border p-3 text-sm" role="status">
              <p>
                Adds <span className="font-medium">{adopt.name}</span>, the branch already in SFA, to this customer. SFA gets no second copy.
              </p>
              <Button size="sm" variant="ghost" className="mt-2 px-0" onClick={() => { setAdopt(null); setDraft(draftFrom(null)); }}>
                No, this is a different branch
              </Button>
            </div>
          ) : null}
          {adding && (similar.erp.length > 0 || similar.sfa.length > 0) ? (
            <div className="space-y-3 rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm" aria-label="Branches with a similar name">
              <p className="font-medium">Is it one of these? Use it instead of adding a duplicate.</p>
              {similar.erp.map((existing) => (
                <div key={existing.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{existing.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      Already a branch of this customer{branchAddressText(existing) ? ` · ${branchAddressText(existing)}` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => editInstead(existing)}>Edit this branch</Button>
                </div>
              ))}
              {similar.sfa.map((branch) => (
                <div key={branch.odaflowBranchId} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{branch.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      In SFA, not in this ERP yet{branch.address ? ` · ${branch.address}` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => adoptSfaBranch(branch)}>Use this branch</Button>
                </div>
              ))}
            </div>
          ) : null}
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
