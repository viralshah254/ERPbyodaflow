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

type Similar = { erp: PartySiteRow[]; sfa: SfaBranchSuggestion[]; searched: string };

/** A row picked in the "already exists?" list, before the person decides what to do with it. */
type Picked = { kind: "erp"; site: PartySiteRow } | { kind: "sfa"; branch: SfaBranchSuggestion };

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
  const [similar, setSimilar] = React.useState<Similar>({ erp: [], sfa: [], searched: "" });
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [portalHost, setPortalHost] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setCurrent(site);
    setDraft(site ? draftFrom(site) : { ...draftFrom(null), name: initialName?.trim() ?? "" });
    setCustomer(null);
    setAdopt(null);
    setPicked(null);
    setSimilar({ erp: [], sfa: [], searched: "" });
  }, [open, site, initialName]);

  const ownerId = current?.partyId || partyId || customer?.id || "";
  const askCustomer = !site && !partyId;
  const adding = !current;

  // While adding, search as the name is typed (from 3 letters): this customer's branches and
  // SFA's shared master, so an existing branch is picked instead of added twice.
  const typedName = draft.name.replace(/\s+/g, " ").trim();
  React.useEffect(() => {
    if (!open || !adding || adopt || !ownerId || typedName.length < 3) {
      setSimilar({ erp: [], sfa: [], searched: "" });
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      void fetchSimilarPartySitesApi({ partyId: ownerId, name: typedName })
        .then((found) => { if (!cancelled) setSimilar({ erp: found.erp, sfa: found.sfa, searched: typedName }); })
        .catch(() => { if (!cancelled) setSimilar({ erp: [], sfa: [], searched: "" }); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [open, adding, adopt, ownerId, typedName]);

  const editInstead = (existing: PartySiteRow) => {
    setCurrent(existing);
    setDraft(draftFrom(existing));
    setAdopt(null);
    setPicked(null);
    setSimilar({ erp: [], sfa: [], searched: "" });
  };

  const adoptSfaBranch = (branch: SfaBranchSuggestion) => {
    setAdopt(branch);
    setDraft(draftFromSfa(branch));
    setPicked(null);
    setSimilar({ erp: [], sfa: [], searched: "" });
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
          {adding && !adopt && picked ? (
            <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm" aria-label="Chosen existing branch">
              <p className="font-medium">{picked.kind === "erp" ? picked.site.name : picked.branch.name}</p>
              <p className="text-xs text-muted-foreground">
                {picked.kind === "erp"
                  ? `Already a branch of this customer${branchAddressText(picked.site) ? ` · ${branchAddressText(picked.site)}` : ""}`
                  : `In SFA, not in this ERP yet${picked.branch.address ? ` · ${picked.branch.address}` : ""}`}
              </p>
              <div className="flex flex-wrap gap-2">
                {picked.kind === "erp" ? (
                  <Button size="sm" onClick={() => editInstead(picked.site)}>Edit this branch</Button>
                ) : (
                  <Button size="sm" onClick={() => adoptSfaBranch(picked.branch)}>Use this branch</Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setPicked(null)}>Cancel selection</Button>
              </div>
            </div>
          ) : null}
          {adding && !adopt && !picked && typedName.length >= 3 && similar.searched ? (
            similar.erp.length > 0 || similar.sfa.length > 0 ? (
              <div className="space-y-1 rounded-md border border-amber-500/50 bg-amber-500/5 p-2 text-sm" aria-label="Branches with a similar name">
                <p className="px-1 pb-1 text-xs font-medium">Already exists? Choose it instead of adding a duplicate.</p>
                <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                  {similar.erp.map((existing) => (
                    <li key={existing.id}>
                      <button
                        type="button"
                        className="flex w-full items-start justify-between gap-3 rounded px-2 py-1.5 text-left hover:bg-muted"
                        onClick={() => setPicked({ kind: "erp", site: existing })}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">{existing.name}</span>
                          {branchAddressText(existing) ? (
                            <span className="block truncate text-xs text-muted-foreground">{branchAddressText(existing)}</span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">In this ERP</span>
                      </button>
                    </li>
                  ))}
                  {similar.sfa.map((branch) => (
                    <li key={branch.odaflowBranchId}>
                      <button
                        type="button"
                        className="flex w-full items-start justify-between gap-3 rounded px-2 py-1.5 text-left hover:bg-muted"
                        onClick={() => setPicked({ kind: "sfa", branch })}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">{branch.name}</span>
                          {branch.address ? <span className="block truncate text-xs text-muted-foreground">{branch.address}</span> : null}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">In SFA</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground" role="status">
                No branch of this customer, here or in SFA, matches “{similar.searched}”. Saving adds a new branch.
              </p>
            )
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
          <Button disabled={saving || (adding && Boolean(picked))} onClick={() => void save()}>{saving ? "Saving…" : "Save branch"}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
