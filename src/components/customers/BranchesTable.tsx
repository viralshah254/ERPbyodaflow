"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { mergePartySiteApi, syncPartySiteToSfaApi, type BranchTwin, type PartySiteRow } from "@/lib/api/party-sites";
import { announceBranchSync, branchAddressText } from "./BranchEditorSheet";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function branchOrdersHref(site: Pick<PartySiteRow, "id" | "partyId">): string {
  return `/sales/customers/${encodeURIComponent(site.partyId)}?tab=orders&branch=${encodeURIComponent(site.id)}`;
}

const SFA_LABEL: Record<NonNullable<PartySiteRow["sfa"]>, { text: string; variant: "secondary" | "outline" | "destructive" }> = {
  in_sfa: { text: "In SFA", variant: "secondary" },
  not_in_sfa: { text: "Not in SFA", variant: "destructive" },
  erp_only: { text: "ERP only", variant: "outline" },
};

type Props = {
  rows: PartySiteRow[];
  showCustomer?: boolean;
  /** Tighter rows: one line per branch. */
  dense?: boolean;
  canWrite: boolean;
  onEdit: (site: PartySiteRow) => void;
  /** After Send to SFA or a merge, so the list can reload. */
  onChanged: () => void;
};

export function BranchesTable({ rows, showCustomer = false, dense = false, canWrite, onEdit, onChanged }: Props) {
  const th = dense ? "h-8 px-2.5 text-xs" : undefined;
  const td = dense ? "px-2.5 py-1" : undefined;
  const btn = dense ? "h-7 px-2.5 text-xs" : undefined;
  const [sendingId, setSendingId] = React.useState<string | null>(null);
  const [merging, setMerging] = React.useState<{ site: PartySiteRow; into: BranchTwin } | null>(null);

  const send = async (site: PartySiteRow, force = false) => {
    setSendingId(site.id);
    try {
      const { sfaSync } = await syncPartySiteToSfaApi(site.id, { force });
      if (sfaSync.duplicateOf) {
        setMerging({ site, into: sfaSync.duplicateOf });
      } else {
        announceBranchSync(site.name, sfaSync, "sent");
      }
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the branch to SFA.");
    } finally {
      setSendingId(null);
    }
  };

  const merge = async (site: PartySiteRow, into: BranchTwin) => {
    setSendingId(site.id);
    try {
      const result = await mergePartySiteApi(site.id, into.siteId);
      const moved = result.documents === 1 ? "1 document moved" : `${result.documents} documents moved`;
      toast.success(`${site.name} merged into ${result.intoName}. ${moved}.`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not merge the branches.");
    } finally {
      setSendingId(null);
    }
  };

  return (
    <>
      <Table searchable={false}>
        <TableHeader>
          <TableRow>
            <TableHead className={th}>Branch</TableHead>
            {showCustomer ? <TableHead className={th}>Customer</TableHead> : null}
            <TableHead className={th}>Code</TableHead>
            <TableHead className={th}>Address</TableHead>
            <TableHead className={th}>SFA</TableHead>
            <TableHead className={cn("text-right", th)}>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((site) => {
            const sfa = site.sfa ? SFA_LABEL[site.sfa] : null;
            return (
              <TableRow key={site.id}>
                <TableCell className={td}>
                  <p className="font-medium">{site.name}</p>
                  {site.phone ? <p className="text-xs text-muted-foreground">{site.phone}</p> : null}
                </TableCell>
                {showCustomer ? (
                  <TableCell className={td}>
                    <Link href={`/sales/customers/${encodeURIComponent(site.partyId)}?tab=branches`} className="hover:underline">
                      {site.partyName || "Customer"}
                    </Link>
                  </TableCell>
                ) : null}
                <TableCell className={cn("font-mono text-xs text-muted-foreground", td)}>{site.code || "—"}</TableCell>
                <TableCell className={cn("max-w-[260px] text-sm text-muted-foreground", td)}>
                  <span className={dense ? "line-clamp-1" : "line-clamp-2"} title={branchAddressText(site) || undefined}>{branchAddressText(site) || "—"}</span>
                </TableCell>
                <TableCell className={td}>
                  {site.duplicateOf ? (
                    <div className="space-y-1">
                      <Badge variant="outline">{site.duplicateOf.exact ? "Duplicate" : "Possible duplicate"}</Badge>
                      <p className="text-xs text-muted-foreground">Same as {site.duplicateOf.name}</p>
                    </div>
                  ) : sfa ? <Badge variant={sfa.variant}>{sfa.text}</Badge> : "—"}
                </TableCell>
                <TableCell className={cn("text-right", td)}>
                  <div className={cn("flex flex-wrap justify-end", dense ? "gap-1.5" : "gap-2")}>
                    <Button size="sm" variant="outline" className={btn} asChild>
                      <Link href={branchOrdersHref(site)}>View orders</Link>
                    </Button>
                    {canWrite ? (
                      <Button size="sm" variant="outline" className={btn} onClick={() => onEdit(site)}>Edit</Button>
                    ) : null}
                    {canWrite && site.duplicateOf ? (
                      <Button size="sm" className={btn} disabled={sendingId === site.id} onClick={() => setMerging({ site, into: site.duplicateOf! })}>
                        Merge into {site.duplicateOf.name}
                      </Button>
                    ) : null}
                    {canWrite && site.duplicateOf && !site.duplicateOf.exact ? (
                      <Button size="sm" variant="outline" className={btn} disabled={sendingId === site.id} onClick={() => void send(site, true)}>
                        Different branch: send to SFA
                      </Button>
                    ) : null}
                    {canWrite && site.sfa === "not_in_sfa" && !site.duplicateOf ? (
                      <Button size="sm" className={btn} disabled={sendingId === site.id} onClick={() => void send(site)}>
                        {sendingId === site.id ? "Sending…" : "Send to SFA"}
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={merging !== null}
        onOpenChange={(open) => { if (!open) setMerging(null); }}
        title={merging ? `Merge ${merging.site.name} into ${merging.into.name}?` : "Merge branches?"}
        description={merging
          ? `${merging.into.name} is the same branch and is already in SFA. Orders and deliveries on ${merging.site.name} move to ${merging.into.name}, and ${merging.site.name} leaves the list. Invoice amounts and numbers do not change.`
          : undefined}
        confirmLabel="Merge"
        onConfirm={() => { if (merging) void merge(merging.site, merging.into); }}
      />
    </>
  );
}
