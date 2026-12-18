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
  canWrite: boolean;
  onEdit: (site: PartySiteRow) => void;
  /** After Send to SFA or a merge, so the list can reload. */
  onChanged: () => void;
};

export function BranchesTable({ rows, showCustomer = false, canWrite, onEdit, onChanged }: Props) {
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
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Branch</TableHead>
            {showCustomer ? <TableHead>Customer</TableHead> : null}
            <TableHead>Code</TableHead>
            <TableHead>Address</TableHead>
            <TableHead>SFA</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((site) => {
            const sfa = site.sfa ? SFA_LABEL[site.sfa] : null;
            return (
              <TableRow key={site.id}>
                <TableCell>
                  <p className="font-medium">{site.name}</p>
                  {site.phone ? <p className="text-xs text-muted-foreground">{site.phone}</p> : null}
                </TableCell>
                {showCustomer ? (
                  <TableCell>
                    <Link href={`/sales/customers/${encodeURIComponent(site.partyId)}?tab=branches`} className="hover:underline">
                      {site.partyName || "Customer"}
                    </Link>
                  </TableCell>
                ) : null}
                <TableCell className="font-mono text-xs text-muted-foreground">{site.code || "—"}</TableCell>
                <TableCell className="max-w-[260px] text-sm text-muted-foreground">
                  <span className="line-clamp-2">{branchAddressText(site) || "—"}</span>
                </TableCell>
                <TableCell>
                  {site.duplicateOf ? (
                    <div className="space-y-1">
                      <Badge variant="outline">{site.duplicateOf.exact ? "Duplicate" : "Possible duplicate"}</Badge>
                      <p className="text-xs text-muted-foreground">Same as {site.duplicateOf.name}</p>
                    </div>
                  ) : sfa ? <Badge variant={sfa.variant}>{sfa.text}</Badge> : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link href={branchOrdersHref(site)}>View orders</Link>
                    </Button>
                    {canWrite ? (
                      <Button size="sm" variant="outline" onClick={() => onEdit(site)}>Edit</Button>
                    ) : null}
                    {canWrite && site.duplicateOf ? (
                      <Button size="sm" disabled={sendingId === site.id} onClick={() => setMerging({ site, into: site.duplicateOf! })}>
                        Merge into {site.duplicateOf.name}
                      </Button>
                    ) : null}
                    {canWrite && site.duplicateOf && !site.duplicateOf.exact ? (
                      <Button size="sm" variant="outline" disabled={sendingId === site.id} onClick={() => void send(site, true)}>
                        Different branch: send to SFA
                      </Button>
                    ) : null}
                    {canWrite && site.sfa === "not_in_sfa" && !site.duplicateOf ? (
                      <Button size="sm" disabled={sendingId === site.id} onClick={() => void send(site)}>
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
