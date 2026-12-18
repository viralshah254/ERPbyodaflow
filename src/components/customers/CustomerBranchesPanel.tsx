"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LocationPickerField } from "@/components/location/LocationPickerField";
import type { ResolvedLocation } from "@/lib/api/places";
import {
  createPartySiteApi,
  fetchPartySitesApi,
  updatePartySiteApi,
  type PartySiteRow,
  type PartySiteSfaSync,
} from "@/lib/api/party-sites";
import { normalizeKenyaPhoneOptional } from "@/lib/phone";
import { toast } from "sonner";
import * as Icons from "lucide-react";

type Props = {
  partyId: string;
  canWrite: boolean;
  /** Open the Orders tab filtered to this branch. */
  onViewOrders: (siteId: string) => void;
};

type Draft = { id?: string; name: string; code: string; phone: string; location: ResolvedLocation | null };

const EMPTY: Draft = { name: "", code: "", phone: "", location: null };

function addressText(site: PartySiteRow): string {
  const a = site.address;
  return [a?.line1, a?.city, a?.region].filter(Boolean).join(", ");
}

function draftFromSite(site: PartySiteRow): Draft {
  const line = addressText(site);
  return {
    id: site.id,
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

/** Tell the user whether SFA reps now see this branch as saved here. */
function announce(name: string, sync: PartySiteSfaSync | undefined, verb: string) {
  if (sync?.synced) {
    toast.success(`${name} ${verb}. SFA now shows it under this name.`);
  } else if (sync?.applies) {
    toast.warning(`${name} ${verb} in the ERP, but SFA was not updated: ${sync.message} Save it again to retry.`);
  } else {
    toast.success(`${name} ${verb}.`);
  }
}

/**
 * Delivery branches of one customer. The ERP owns their names: adding, renaming or
 * deactivating one here updates the supermarket's branch in SFA.
 */
export function CustomerBranchesPanel({ partyId, canWrite, onViewOrders }: Props) {
  const [sites, setSites] = React.useState<PartySiteRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const page = await fetchPartySitesApi({ partyId, limit: 2000 });
      setSites(page.items);
    } catch (err) {
      setSites([]);
      setError(err instanceof Error ? err.message : "Could not load branches.");
    }
  }, [partyId]);

  React.useEffect(() => {
    setSites(null);
    void load();
  }, [load]);

  const visible = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = [...(sites ?? [])].sort((a, b) =>
      a.status === b.status ? a.name.localeCompare(b.name) : a.status === "ACTIVE" ? -1 : 1
    );
    if (!q) return rows;
    return rows.filter((s) => [s.name, s.code, s.phone, addressText(s)].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [sites, search]);

  const save = async () => {
    if (!draft) return;
    const name = draft.name.replace(/\s+/g, " ").trim();
    if (!name) {
      toast.error("Branch name is required.");
      return;
    }
    const clash = (sites ?? []).find((s) => s.id !== draft.id && s.name.trim().toLowerCase() === name.toLowerCase());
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
    setSaving(true);
    try {
      if (draft.id) {
        const updated = await updatePartySiteApi(draft.id, payload);
        announce(name, updated.sfaSync, "saved");
      } else {
        const created = await createPartySiteApi({ ...payload, partyId, siteType: "BRANCH", status: "ACTIVE" });
        announce(name, created.sfaSync, "added");
      }
      setDraft(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the branch.");
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (site: PartySiteRow, active: boolean) => {
    setBusyId(site.id);
    try {
      const updated = await updatePartySiteApi(site.id, { status: active ? "ACTIVE" : "INACTIVE" });
      announce(site.name, updated.sfaSync, active ? "reactivated" : "deactivated");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the branch.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="Branches">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Branches</h2>
          <p className="text-sm text-muted-foreground">
            Delivery branches of this customer. Names saved here are the names SFA reps see. Invoices stay on this customer.
          </p>
        </div>
        {canWrite ? (
          <Button onClick={() => setDraft({ ...EMPTY })}>
            <Icons.Plus className="mr-1.5 h-4 w-4" />
            Add branch
          </Button>
        ) : null}
      </div>

      <Input
        aria-label="Search branches"
        placeholder="Search name, code, address, phone…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-md"
      />

      {error ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load()}>Retry branches</Button>
        </div>
      ) : sites === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading branches…</p>
      ) : visible.length === 0 ? (
        <EmptyState
          icon="GitBranch"
          title={sites.length === 0 ? "No branches yet" : "No matching branches"}
          description={sites.length === 0 ? "Add the places this customer takes deliveries." : "Try a different search."}
          action={sites.length === 0 && canWrite ? { label: "Add branch", onClick: () => setDraft({ ...EMPTY }) } : undefined}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Branch</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Address</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((site) => {
              const active = site.status !== "INACTIVE";
              return (
                <TableRow key={site.id}>
                  <TableCell>
                    <p className="font-medium">{site.name}</p>
                    {site.phone ? <p className="text-xs text-muted-foreground">{site.phone}</p> : null}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{site.code || "—"}</TableCell>
                  <TableCell className="max-w-[260px] text-sm text-muted-foreground">
                    <span className="line-clamp-2">{addressText(site) || "—"}</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={active ? "secondary" : "outline"}>{active ? "Active" : "Inactive"}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => onViewOrders(site.id)}>View orders</Button>
                      {canWrite ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setDraft(draftFromSite(site))}>Edit</Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === site.id}
                            onClick={() => void setActive(site, !active)}
                          >
                            {active ? "Deactivate" : "Reactivate"}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Sheet open={draft !== null} onOpenChange={(open) => { if (!open && !saving) setDraft(null); }}>
        <SheetContent className="flex w-full flex-col gap-0 p-0">
          <SheetHeader className="border-b px-6 pb-4 pt-6">
            <SheetTitle>{draft?.id ? "Edit branch" : "Add branch"}</SheetTitle>
            <SheetDescription>
              Use the branch&apos;s real name. Saving updates SFA so reps see the same name.
            </SheetDescription>
          </SheetHeader>
          {draft ? (
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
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
          ) : null}
          <SheetFooter className="border-t px-6 py-4">
            <Button variant="outline" disabled={saving} onClick={() => setDraft(null)}>Cancel</Button>
            <Button disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save branch"}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}
