"use client";

import * as React from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { NumberedPagination } from "@/components/ui/numbered-pagination";
import { fetchAutoEmailHistory, resolveAutoEmail, type AutoEmailKind, type AutoEmailRow } from "@/lib/api/automatic-emails";
import { sendDay, sendMoment } from "@/lib/finance/statement-cadence";
import { cn } from "@/lib/utils";
import { EmailStatus } from "./EmailStatus";
import { useServerList } from "./use-list";

const TH = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
const FILTERS = [["", "All"], ["waiting", "Waiting"], ["sent", "Sent"], ["attention", "Need a look"], ["skipped", "Skipped"]] as const;

export function HistoryList({ kind, canEdit, initialFilter, onChanged }: { kind: AutoEmailKind; canEdit: boolean; initialFilter: string; onChanged: () => void }) {
  const [filter, setFilter] = React.useState(initialFilter);
  const [resend, setResend] = React.useState<AutoEmailRow | null>(null);
  const load = React.useCallback((query: { search: string; page: number; pageSize: number }) => fetchAutoEmailHistory({ ...query, kind, filter }), [kind, filter]);
  const list = useServerList(load);
  const { data, query } = list;
  const statement = kind === "STATEMENT";

  const act = async (row: AutoEmailRow, action: "resend" | "arrived") => {
    try {
      await resolveAutoEmail(row.id, action);
      toast.success(action === "resend" ? "It will be sent again in a moment" : "Marked as sent");
    } catch (e) {
      toast.error((e as Error).message);
    }
    await list.reload();
    onChanged();
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b px-3 py-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input className="pl-8" aria-label="Search emails" placeholder={kind === "INVOICE" ? "Search by customer or invoice number" : "Search by customer"} value={list.typed} onChange={(e) => list.setTyped(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); list.firstPage(); }} className={cn("rounded-full border px-3 py-1 text-xs", filter === id ? "border-primary bg-primary/5 font-medium text-primary" : "text-muted-foreground hover:bg-muted/60")}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {list.error ? <p role="alert" className="px-4 py-3 text-sm text-destructive">{list.error}</p> : null}
      <div className={cn("overflow-x-auto transition-opacity", list.loading && data && "opacity-60")}>
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="border-b bg-muted/40">
            <tr>
              <th className={TH}>Customer</th>
              <th className={TH}>{statement ? "Statement" : kind === "INVOICE" ? "Invoice" : "Credit notes"}</th>
              <th className={TH}>Sent to</th>
              <th className={TH}>Status</th>
              <th className={TH}>{kind === "INVOICE" ? "Signed" : "Date"}</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y">
            {(data?.items ?? []).map((row) => (
              <tr key={row.id} className="align-top hover:bg-muted/40">
                <td className="px-3 py-2 font-medium">{row.customer}</td>
                <td className="whitespace-nowrap px-3 py-2">
                  {row.documentId ? <Link className="text-primary hover:underline" href={`/docs/invoice/${encodeURIComponent(row.documentId)}`}>{row.documentNumber}</Link> : row.count ? (
                    <>
                      {row.count.toLocaleString("en-KE")} credit note{row.count === 1 ? "" : "s"}
                      <span className="block text-xs text-muted-foreground">Signed {sendDay(row.from!)} to {sendDay(row.to!)}{(row.parts ?? 1) > 1 ? ` · part ${row.part} of ${row.parts}` : ""}</span>
                    </>
                  ) : `${sendDay(row.from!)} to ${sendDay(row.to!)}`}
                </td>
                <td className="max-w-[16rem] px-3 py-2">
                  <span className="block truncate text-muted-foreground" title={row.toEmails.join(", ")}>{row.toEmails.join(", ")}</span>
                  {row.ccEmails.length ? <span className="block truncate text-xs text-muted-foreground" title={row.ccEmails.join(", ")}>CC {row.ccEmails.join(", ")}</span> : null}
                </td>
                <td className="max-w-[20rem] px-3 py-2">
                  <EmailStatus status={row.status} />
                  {row.reason ? <span className="mt-1 block text-xs text-muted-foreground">{row.reason}</span> : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{sendMoment(row.sentAt ?? row.dueAt)}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-right">
                  {canEdit && row.status === "UNKNOWN" ? <Button type="button" variant="ghost" size="sm" onClick={() => void act(row, "arrived")}>It was sent</Button> : null}
                  {canEdit && (row.status === "UNKNOWN" || row.status === "FAILED") ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => (row.status === "UNKNOWN" ? setResend(row) : void act(row, "resend"))}>Send again</Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.items.length ? <p className="px-4 py-12 text-center text-sm text-muted-foreground">{query.search || filter ? "Nothing found." : "Nothing has been sent yet."}</p> : null}
        {!data && list.loading ? <p className="px-4 py-12 text-center text-sm text-muted-foreground">Loading…</p> : null}
      </div>
      {data ? <NumberedPagination page={query.page} pageSize={query.pageSize} total={data.total} pageSizeOptions={[25, 50, 100]} loading={list.loading} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} /> : null}
      <ConfirmDialog
        open={resend !== null}
        onOpenChange={(open) => !open && setResend(null)}
        title={`Send to ${resend?.customer ?? ""} again?`}
        description="The first email may have arrived. Look in your mailbox's Sent folder first, or the customer could get it twice."
        confirmLabel="Send again"
        onConfirm={() => resend && void act(resend, "resend")}
      />
    </div>
  );
}
