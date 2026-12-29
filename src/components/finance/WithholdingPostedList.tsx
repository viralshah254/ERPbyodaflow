"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CustomerLink } from "@/components/customers/CustomerLink";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePagination } from "@/components/ui/table-pagination";
import { fetchWithholdingCreditsApi, reverseWithholdingApi, type WithholdingCredit } from "@/lib/api/vat-withholding";
import { formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

/** Withholding already on customer accounts, one line per customer per posting. */
export function WithholdingPostedList() {
  const canUndo = useHasPermission("finance.write", "admin.settings");
  const [search, setSearch] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [offset, setOffset] = React.useState(0);
  const [page, setPage] = React.useState<{ items: WithholdingCredit[]; hasMore: boolean }>({ items: [], hasMore: false });
  const [loading, setLoading] = React.useState(true);
  const [undoing, setUndoing] = React.useState<WithholdingCredit | null>(null);
  const [busyId, setBusyId] = React.useState("");
  const request = React.useRef(0);

  React.useEffect(() => {
    const handle = window.setTimeout(() => {
      setQuery(search.trim());
      setOffset(0);
    }, 350);
    return () => window.clearTimeout(handle);
  }, [search]);

  const load = React.useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      const next = await fetchWithholdingCreditsApi({ limit: PAGE_SIZE, offset, search: query || undefined });
      if (id === request.current) setPage(next);
    } catch (error) {
      if (id === request.current) toast.error((error as Error).message || "Could not load posted withholding.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [offset, query]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const undo = async (credit: WithholdingCredit) => {
    setBusyId(credit.id);
    try {
      await reverseWithholdingApi(credit.id);
      toast.success(`${credit.customerName} withholding undone. Its certificates can be posted again.`);
      await load();
    } catch (error) {
      toast.error((error as Error).message || "Could not undo it.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-3 sm:p-4">
      <Input aria-label="Search posted withholding" className="h-8 w-72 px-2 text-xs" placeholder="Search customer, invoice or certificate" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full caption-bottom text-xs">
          <TableHeader className="bg-muted/80">
            <TableRow className="hover:bg-transparent [&_th]:h-7 [&_th]:whitespace-nowrap [&_th]:px-2 [&_th]:py-1 [&_th]:text-[11px] [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal">
              <TableHead>Date</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="text-right">Certificates</TableHead>
              <TableHead className="text-right">Withheld</TableHead>
              <TableHead className="text-right">Not on an invoice</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody className={cn(loading && "opacity-60")}>
            {page.items.map((credit) => (
              <TableRow key={credit.id} className="[&_td]:whitespace-nowrap [&_td]:px-2 [&_td]:py-1">
                <TableCell className="tabular-nums">{formatNairobiDate(credit.date)}</TableCell>
                <TableCell className="font-medium" title={credit.fileName}>{credit.number}</TableCell>
                <TableCell><CustomerLink id={credit.customerId} name={credit.customerName} /></TableCell>
                <TableCell className="text-right tabular-nums">{credit.certificates}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(credit.amount, "KES")}</TableCell>
                <TableCell className="text-right tabular-nums">{credit.onAccount > 0 ? formatMoney(credit.onAccount, "KES") : "—"}</TableCell>
                <TableCell className={cn(credit.status === "REVERSED" && "text-muted-foreground")}>{credit.status === "REVERSED" ? "Undone" : "Posted"}</TableCell>
                <TableCell className="text-right">
                  {credit.status === "POSTED" ? (
                    <>
                      <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" asChild>
                        <Link href={`/ar/receipts/allocate?customer=${encodeURIComponent(credit.customerId)}`}>Allocate</Link>
                      </Button>
                      {canUndo ? (
                        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" disabled={Boolean(busyId)} onClick={() => setUndoing(credit)}>
                          {busyId === credit.id ? "Undoing…" : "Undo"}
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
            {!page.items.length ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  {loading ? "Loading…" : query ? "Nothing matches." : "No withholding posted yet."}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </table>
      </div>
      {offset || page.hasMore ? (
        <TablePagination
          pageOffset={offset}
          pageSize={PAGE_SIZE}
          itemCount={page.items.length}
          hasMore={page.hasMore}
          loading={loading}
          onPrevious={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
          onNext={() => setOffset((value) => value + PAGE_SIZE)}
          entityLabel="postings"
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(undoing)}
        onOpenChange={(open) => !open && setUndoing(null)}
        title={`Undo ${undoing?.number ?? ""} for ${undoing?.customerName ?? ""}?`}
        description={undoing ? `Invoices this paid go back up, ${formatMoney(undoing.amount, "KES")} in total. The reversal is dated today. The certificates can then be posted again.` : undefined}
        confirmLabel="Undo"
        cancelLabel="Keep"
        variant="destructive"
        onConfirm={() => undoing && void undo(undoing)}
      />
    </div>
  );
}
