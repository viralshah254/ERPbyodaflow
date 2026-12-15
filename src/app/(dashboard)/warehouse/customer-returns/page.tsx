"use client";

import * as React from "react";
import Link from "next/link";
import { LIST_PAGE_BODY_PAGINATED_CLASS, LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  CUSTOMER_RETURN_STATUS_LABEL,
  fetchCustomerReturnsApi,
  type CustomerReturnRow,
  type CustomerReturnStatus,
} from "@/lib/api/customer-returns";
import { kes, RETURN_STATUS_VARIANT } from "@/lib/customer-returns-ui";
import { toast } from "sonner";

const PAGE_SIZE = 50;

const TABS: Array<{ key: string; label: string; statuses: CustomerReturnStatus[] }> = [
  { key: "receive", label: "To receive", statuses: ["AWAITING_GOODS"] },
  { key: "credit", label: "Credit in progress", statuses: ["VERIFIED", "CREDIT_PENDING_APPROVAL", "CREDIT_APPROVED", "CREDIT_REJECTED"] },
  { key: "done", label: "Done", statuses: ["CREDITED", "NOTHING_RECEIVED", "CANCELLED"] },
];

const SOURCE_LABEL: Record<CustomerReturnRow["source"], string> = {
  field: "Field return",
  van_sales: "Van sales return",
  order: "Order return",
};

export default function CustomerReturnsPage() {
  const [tab, setTab] = React.useState(TABS[0].key);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [offset, setOffset] = React.useState(0);
  const [rows, setRows] = React.useState<CustomerReturnRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [counts, setCounts] = React.useState<Partial<Record<CustomerReturnStatus, number>>>({});
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const statuses = TABS.find((t) => t.key === tab)!.statuses.join(",");
    fetchCustomerReturnsApi({ status: statuses, search, limit: PAGE_SIZE, offset })
      .then((page) => {
        if (cancelled) return;
        setRows(page.items);
        setTotal(page.total);
        setCounts(page.statusCounts);
      })
      .catch((e) => {
        if (!cancelled) toast.error(e instanceof Error ? e.message : "Could not load customer returns.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, search, offset]);

  const tabCount = (statuses: CustomerReturnStatus[]) => statuses.reduce((s, st) => s + (counts[st] ?? 0), 0);

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Customer returns"
        description="Returns approved in the SFA by a supervisor, head of sales or admin. Count and check the goods when they arrive. Only what the warehouse verifies goes on the credit note, which then goes for approval."
        breadcrumbs={[{ label: "Warehouse", href: "/warehouse/overview" }, { label: "Customer returns" }]}
        sticky
      />
      <div className={`${LIST_PAGE_BODY_PAGINATED_CLASS} gap-4 pb-16`}>
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <Button
              key={t.key}
              size="sm"
              variant={tab === t.key ? "default" : "outline"}
              onClick={() => {
                setTab(t.key);
                setOffset(0);
              }}
            >
              {t.label}
              <span className="ml-2 rounded bg-background/20 px-1.5 text-xs">{tabCount(t.statuses)}</span>
            </Button>
          ))}
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search customer, return, invoice or credit note number"
            aria-label="Search customer returns"
            className="ml-auto sm:max-w-sm"
          />
        </div>
        <Card>
          <CardContent className="p-0">
            <Table searchable={false} dataScope="page">
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>SFA return</TableHead>
                  <TableHead>Approved by</TableHead>
                  <TableHead className="text-right">Lines</TableHead>
                  <TableHead className="text-right">Claimed value</TableHead>
                  <TableHead className="text-right">Verified value</TableHead>
                  <TableHead>Credit note</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">Loading…</TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No returns here.</TableCell>
                  </TableRow>
                ) : (
                  rows.map((r) => (
                    <TableRow key={r.id} className="cursor-pointer">
                      <TableCell className="font-medium">
                        <Link href={`/warehouse/customer-returns/${r.id}`} className="hover:underline">
                          {r.customerName ?? "Unknown customer"}
                        </Link>
                        {!r.partyId ? <span className="ml-2 text-xs text-amber-700">not matched</span> : null}
                      </TableCell>
                      <TableCell>
                        <div>{r.returnNumber ?? r.odaflowReturnId}</div>
                        <div className="text-xs text-muted-foreground">
                          {SOURCE_LABEL[r.source]} · {new Date(r.approvedAt ?? r.createdAt).toLocaleDateString("en-KE")}
                        </div>
                      </TableCell>
                      <TableCell>
                        {r.approvedBy?.name ?? "—"}
                        {r.approvedBy?.role ? <div className="text-xs text-muted-foreground">{r.approvedBy.role}</div> : null}
                      </TableCell>
                      <TableCell className="text-right">{r.lines.length}</TableCell>
                      <TableCell className="text-right tabular-nums">{kes(r.claimedValue)}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.verifiedValue != null ? kes(r.verifiedValue) : "—"}</TableCell>
                      <TableCell>
                        {r.creditNoteId ? (
                          <Link href={`/docs/credit-note/${r.creditNoteId}`} className="hover:underline">
                            {r.creditNoteNumber ?? "Credit note"}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} label={CUSTOMER_RETURN_STATUS_LABEL[r.status]} variant={RETURN_STATUS_VARIANT[r.status]} />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        {total > PAGE_SIZE ? (
          <div className="flex items-center justify-end gap-2 text-sm">
            <span className="text-muted-foreground">
              {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
            </span>
            <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </PageShell>
  );
}
