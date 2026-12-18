"use client";

import * as React from "react";
import { CustomerLink } from "@/components/customers/CustomerLink";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { fetchPartiesApi, hidePartyInOrgApi, updatePartyApi } from "@/lib/api/parties";
import { fetchPartySitesApi, type PartySiteRow } from "@/lib/api/party-sites";
import type { PartyRow } from "@/lib/types/masters";
import { CustomerHideConfirmDialog, type CustomerHideKind } from "@/components/customers/CustomerHideConfirmDialog";
import { BranchEditorSheet } from "@/components/customers/BranchEditorSheet";

type SupermarketBranchesSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supermarket: PartyRow | null;
  onAddBranch: (supermarketId: string) => void;
  onEditBranch: (branchId: string, supermarket: PartyRow) => void;
  /** Bump when a branch was created outside this sheet so the list reloads. */
  refreshKey?: number;
  /** After a branch is hidden in this organisation. */
  onHidden?: () => void;
  /** After the supermarket HQ (and its branches) are hidden. */
  onHqHidden?: () => void;
};

/**
 * Lists delivery branches of a supermarket. SFA outlets are sites on the supermarket.
 * Invoices stay on the supermarket. A branch is a customer only when one was added that way.
 */
export function SupermarketBranchesSheet({
  open,
  onOpenChange,
  supermarket,
  onAddBranch,
  onEditBranch,
  refreshKey = 0,
  onHidden,
  onHqHidden,
}: SupermarketBranchesSheetProps) {
  const [branches, setBranches] = React.useState<PartyRow[]>([]);
  const [sites, setSites] = React.useState<PartySiteRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [hideTarget, setHideTarget] = React.useState<{
    id: string;
    name: string;
    kind: CustomerHideKind;
  } | null>(null);
  const [editSite, setEditSite] = React.useState<PartySiteRow | null>(null);
  const [chainBillTo, setChainBillTo] = React.useState<"PARENT" | "BRANCH">("PARENT");
  const [savingBillTo, setSavingBillTo] = React.useState(false);

  React.useEffect(() => {
    setChainBillTo(supermarket?.multichainBillTo === "BRANCH" ? "BRANCH" : "PARENT");
  }, [supermarket?.id, supermarket?.multichainBillTo]);

  const saveChainBillTo = async (next: "PARENT" | "BRANCH") => {
    if (!supermarket) return;
    setChainBillTo(next);
    setSavingBillTo(true);
    try {
      await updatePartyApi(supermarket.id, { multichainBillTo: next });
      toast.success(
        next === "PARENT"
          ? "Invoices for every branch go to this chain."
          : "Invoices go to a branch only when that outlet is its own customer."
      );
    } catch (err) {
      setChainBillTo(supermarket.multichainBillTo === "BRANCH" ? "BRANCH" : "PARENT");
      toast.error(err instanceof Error ? err.message : "Could not save invoice setting");
    } finally {
      setSavingBillTo(false);
    }
  };

  const saveBranchBillTo = async (branchId: string, next: "PARENT" | "BRANCH") => {
    try {
      await updatePartyApi(branchId, { multichainBillTo: next });
      await loadBranches();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save branch invoice setting");
    }
  };

  const loadBranches = React.useCallback(async () => {
    if (!supermarket?.id) {
      setBranches([]);
      setSites([]);
      return;
    }
    setLoading(true);
    try {
      const [items, sitePage] = await Promise.all([
        fetchPartiesApi({
          role: "customer",
          parentPartyId: supermarket.id,
          sfaSegment: "MODERN_TRADE_BRANCH",
          status: "ACTIVE",
          limit: 100,
        }),
        fetchPartySitesApi({ partyId: supermarket.id, status: "ACTIVE", limit: 2000 }),
      ]);
      setBranches(items);
      setSites(sitePage.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load branches");
      setBranches([]);
      setSites([]);
    } finally {
      setLoading(false);
    }
  }, [supermarket?.id]);

  React.useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
    void loadBranches();
  }, [open, loadBranches, refreshKey]);

  const filteredSites = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sites;
    return sites.filter((site) => {
      const hay = [site.name, site.code, site.phone, site.address?.line1, site.address?.city]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sites, search]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return branches;
    return branches.filter((b) => {
      const hay = [
        b.name,
        b.tradingName,
        b.code,
        b.phone,
        b.email,
        b.address?.line1,
        b.address?.city,
        b.address?.region,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [branches, search]);

  const confirmHide = async () => {
    if (!hideTarget) return;
    try {
      const result = await hidePartyInOrgApi(hideTarget.id);
      if (hideTarget.kind === "hq") {
        toast.success(
          result.branchCount > 0
            ? `Removed from your organisation, including ${result.branchCount} branch${result.branchCount === 1 ? "" : "es"}.`
            : "Supermarket removed from your organisation."
        );
        setHideTarget(null);
        onHqHidden?.();
        onOpenChange(false);
        return;
      }
      toast.success("Branch removed from your organisation.");
      setHideTarget(null);
      await loadBranches();
      onHidden?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove this customer.");
      throw err;
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full flex flex-col gap-0 p-0">
        <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3 pr-6">
            <div className="min-w-0 space-y-1">
              <SheetTitle className="truncate">
                {supermarket?.name ?? "Branches"}
              </SheetTitle>
              <SheetDescription>
                Delivery outlets of this supermarket
                {supermarket?.code ? ` · ${supermarket.code}` : ""}. Invoices stay on the supermarket.
              </SheetDescription>
            </div>
            {supermarket ? (
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  onClick={() =>
                    setHideTarget({ id: supermarket.id, name: supermarket.name, kind: "hq" })
                  }
                >
                  <Icons.Trash2 className="mr-1.5 h-4 w-4" />
                  Remove
                </Button>
                <Button
                  size="sm"
                  className="shrink-0"
                  onClick={() => onAddBranch(supermarket.id)}
                >
                  <Icons.Plus className="mr-1.5 h-4 w-4" />
                  Add branch
                </Button>
              </div>
            ) : null}
          </div>
          {supermarket ? (
            <div className="space-y-1.5">
              <Label htmlFor="mt-chain-bill-to">Who gets the invoice</Label>
              <select
                id="mt-chain-bill-to"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={chainBillTo}
                disabled={savingBillTo}
                onChange={(e) => void saveChainBillTo(e.target.value as "PARENT" | "BRANCH")}
              >
                <option value="PARENT">Invoice the chain — one customer for every branch</option>
                <option value="BRANCH">Invoice the branch — only when that outlet is its own customer</option>
              </select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="mt-branch-search">Search branches</Label>
            <Input
              id="mt-branch-search"
              placeholder="Name, code, address, phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <p className="p-6 text-sm text-muted-foreground">Loading branches…</p>
          ) : filtered.length === 0 && filteredSites.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon="GitBranch"
                title={branches.length === 0 && sites.length === 0 ? "No branches yet" : "No matching branches"}
                description={
                  branches.length === 0 && sites.length === 0
                    ? "Branches of the linked SFA supermarket show here. Invoices stay on this supermarket."
                    : "Try a different search."
                }
                action={
                  branches.length === 0 && sites.length === 0 && supermarket
                    ? {
                        label: "Add branch",
                        onClick: () => onAddBranch(supermarket.id),
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Branch</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead className="w-[96px] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSites.map((site) => (
                  <TableRow key={site.id}>
                    <TableCell>
                      <div className="min-w-0">
                        <p className="font-medium">{site.name}</p>
                        {site.phone ? (
                          <p className="text-xs text-muted-foreground">{site.phone}</p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {site.code || "—"}
                    </TableCell>
                    <TableCell className="max-w-[180px] text-sm text-muted-foreground">
                      <span className="line-clamp-2">
                        {site.address?.line1 || site.address?.city || "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Rename ${site.name}`}
                        onClick={() => setEditSite(site)}
                      >
                        <Icons.Pencil className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.map((branch) => (
                  <TableRow key={branch.id}>
                    <TableCell>
                      <div className="min-w-0">
                        <CustomerLink id={branch.id} name={branch.name} className="font-medium" />
                        {branch.phone ? (
                          <p className="text-xs text-muted-foreground">{branch.phone}</p>
                        ) : null}
                        <select
                          className="mt-1 h-8 max-w-[11rem] rounded-md border border-input bg-background px-2 text-xs"
                          value={branch.multichainBillTo === "BRANCH" ? "BRANCH" : "PARENT"}
                          aria-label={`Invoice setting for ${branch.name}`}
                          onChange={(e) =>
                            void saveBranchBillTo(branch.id, e.target.value as "PARENT" | "BRANCH")
                          }
                        >
                          <option value="PARENT">Invoice the chain</option>
                          <option value="BRANCH">Invoice this branch</option>
                        </select>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {branch.code || "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-[180px]">
                      <span className="line-clamp-2">
                        {branch.address?.line1 || branch.address?.city || "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end items-center">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Update ${branch.name}`}
                          onClick={() => {
                            if (supermarket) onEditBranch(branch.id, supermarket);
                          }}
                        >
                          <Icons.Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          aria-label={`Remove ${branch.name} from your organisation`}
                          onClick={() =>
                            setHideTarget({ id: branch.id, name: branch.name, kind: "branch" })
                          }
                        >
                          <Icons.Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </SheetContent>
    </Sheet>
      <BranchEditorSheet
        open={editSite !== null}
        onOpenChange={(next) => { if (!next) setEditSite(null); }}
        site={editSite}
        onSaved={() => void loadBranches()}
      />
      <CustomerHideConfirmDialog
        open={!!hideTarget}
        onOpenChange={(next) => {
          if (!next) setHideTarget(null);
        }}
        name={hideTarget?.name ?? ""}
        kind={hideTarget?.kind ?? "branch"}
        onConfirm={confirmHide}
      />
    </>
  );
}
