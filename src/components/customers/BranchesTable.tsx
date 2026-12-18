"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { syncPartySiteToSfaApi, type PartySiteRow } from "@/lib/api/party-sites";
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
  /** After Send to SFA, so the list can reload the state. */
  onChanged: () => void;
};

export function BranchesTable({ rows, showCustomer = false, canWrite, onEdit, onChanged }: Props) {
  const [sendingId, setSendingId] = React.useState<string | null>(null);

  const send = async (site: PartySiteRow) => {
    setSendingId(site.id);
    try {
      const { sfaSync } = await syncPartySiteToSfaApi(site.id);
      announceBranchSync(site.name, sfaSync, "sent");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the branch to SFA.");
    } finally {
      setSendingId(null);
    }
  };

  return (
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
              <TableCell>{sfa ? <Badge variant={sfa.variant}>{sfa.text}</Badge> : "—"}</TableCell>
              <TableCell className="text-right">
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link href={branchOrdersHref(site)}>View orders</Link>
                  </Button>
                  {canWrite ? (
                    <Button size="sm" variant="outline" onClick={() => onEdit(site)}>Edit</Button>
                  ) : null}
                  {canWrite && site.sfa === "not_in_sfa" ? (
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
  );
}
