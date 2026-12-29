"use client";

import * as React from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { NumberedPagination } from "@/components/ui/numbered-pagination";
import { fetchAutoEmailCustomers, pickAutoEmailCustomers, type AutoEmailCustomer, type AutoEmailKind, type AutoEmailView } from "@/lib/api/automatic-emails";
import { cadenceLabel, sendDay } from "@/lib/finance/statement-cadence";
import { cn } from "@/lib/utils";
import { CustomerSheet } from "./CustomerSheet";
import { EmailStatus } from "./EmailStatus";
import { KINDS, sectionOf } from "./kinds";
import { useServerList } from "./use-list";

const TH = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
const n = (value: number) => value.toLocaleString("en-KE");

export function CustomerList({ kind, view, canEdit, onChanged }: { kind: AutoEmailKind; view: AutoEmailView; canEdit: boolean; onChanged: () => void }) {
  const [show, setShow] = React.useState<"all" | "picked">("all");
  const [editing, setEditing] = React.useState<AutoEmailCustomer | null>(null);
  const [confirmAll, setConfirmAll] = React.useState<boolean | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback((query: { search: string; page: number; pageSize: number }) => fetchAutoEmailCustomers({ ...query, kind, view: show }), [kind, show]);
  const list = useServerList(load);
  const { data, query, setData } = list;
  const items = data?.items ?? [];
  const statement = kind === "STATEMENT";
  const notes = kind === "CREDIT_NOTE";
  const { many } = KINDS[kind];
  const settings = sectionOf(view, kind);
  const listed = notes ? view.creditNotes.customers : view.customers;
  const pageable = items.filter((row) => row.emails.length);
  const pagePicked = pageable.filter((row) => row.picked).length;

  const change = async (picked: boolean, who: { partyIds: string[] } | { all: true; search: string }) => {
    setBusy(true);
    if ("partyIds" in who) {
      // Tick at once; the server's answer follows.
      const ids = new Set(who.partyIds);
      setData((old) => old && { ...old, items: old.items.map((row) => (ids.has(row.id) ? { ...row, picked } : row)) });
    }
    try {
      const { changed } = await pickAutoEmailCustomers({ kind, picked, ...who });
      if ("all" in who || who.partyIds.length > 1) toast.success(`${n(changed)} customer${changed === 1 ? "" : "s"} ${picked ? "picked" : "removed"}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      await list.reload();
      onChanged();
      setBusy(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b px-3 py-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input className="pl-8" aria-label="Search customers" placeholder="Search by name, code or email" value={list.typed} onChange={(e) => list.setTyped(e.target.value)} />
        </div>
        <div className="flex rounded-md bg-muted p-0.5 text-xs" role="group" aria-label="Show">
          {([["all", notes ? "With PIN and email" : "With email", listed.withEmail], ["picked", kind === "INVOICE" ? "Picked" : "Turned on", settings.picked]] as const).map(([id, label, count]) => (
            <button key={id} type="button" aria-pressed={show === id} onClick={() => { setShow(id); list.firstPage(); }} className={cn("rounded px-3 py-1.5 font-medium", show === id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {label} <span className="tabular-nums text-muted-foreground">{n(count)}</span>
            </button>
          ))}
        </div>
        {canEdit && data ? (
          data.picked < data.total ? (
            <Button type="button" variant="outline" size="sm" disabled={busy || !data.total} onClick={() => setConfirmAll(true)}>Pick all {n(data.total)}{query.search ? " found" : ""}</Button>
          ) : data.total ? (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirmAll(false)}>Remove all {n(data.total)}{query.search ? " found" : ""}</Button>
          ) : null
        ) : null}
      </div>
      {list.error ? <p role="alert" className="px-4 py-3 text-sm text-destructive">{list.error}</p> : null}
      <div className={cn("overflow-x-auto transition-opacity", list.loading && data && "opacity-60")}>
        <table className="w-full min-w-[46rem] text-sm [&_[role=checkbox]]:align-middle">
          <thead className="border-b bg-muted/40">
            <tr>
              <th className="w-10 px-3 py-2">
                <Checkbox
                  aria-label="Pick every customer on this page"
                  disabled={!canEdit || busy || !pageable.length}
                  checked={pageable.length > 0 && pagePicked === pageable.length}
                  onCheckedChange={(checked) => void change(checked === true, { partyIds: pageable.filter((row) => row.picked !== (checked === true)).map((row) => row.id) })}
                />
              </th>
              <th className={TH}>Customer</th>
              <th className={TH}>Email</th>
              {statement ? <th className={TH}>Schedule</th> : null}
              {statement ? <th className={TH}>Next</th> : null}
              <th className={TH}>Last</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {!data && list.loading
              ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={7} className="px-3 py-2.5"><div className="h-5 animate-pulse rounded bg-muted" /></td></tr>)
              : items.map((row) => (
                  <tr key={row.id} className={cn("hover:bg-muted/40", row.picked && "bg-primary/[0.03]")}>
                    <td className="px-3 py-2">
                      <Checkbox aria-label={`Pick ${row.name}`} disabled={!canEdit || (!row.picked && !row.emails.length)} checked={row.picked} onCheckedChange={(checked) => void change(checked === true, { partyIds: [row.id] })} />
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{row.name}</span>
                      {row.code ? <span className="ml-2 text-xs text-muted-foreground">{row.code}</span> : null}
                    </td>
                    <td className="max-w-[18rem] px-3 py-2">
                      {row.emails.length ? <span className="block truncate text-muted-foreground" title={row.emails.join(", ")}>{row.emails.join(", ")}</span> : <span className="text-destructive">No email address</span>}
                      {row.cc.length ? <span className="block truncate text-xs text-muted-foreground" title={row.cc.join(", ")}>CC {row.cc.join(", ")}</span> : null}
                    </td>
                    {statement ? <td className="whitespace-nowrap px-3 py-2">{row.picked ? (row.cadence ? cadenceLabel(row.cadence) : <span className="text-muted-foreground">Same as everyone</span>) : ""}</td> : null}
                    {statement ? <td className="whitespace-nowrap px-3 py-2 tabular-nums">{row.nextDueAt && settings.enabled ? sendDay(row.nextDueAt) : ""}</td> : null}
                    <td className="whitespace-nowrap px-3 py-2">{row.last ? <span className="flex items-center gap-2"><EmailStatus status={row.last.status} /><span className="text-xs text-muted-foreground">{sendDay(row.last.at)}</span></span> : ""}</td>
                    <td className="px-2 py-1 text-right">
                      {row.picked && canEdit ? (
                        <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={`Settings for ${row.name}`} title={statement ? "Own schedule and CC" : "CC"} onClick={() => setEditing(row)}>
                          <SlidersHorizontal className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {data && !items.length ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">
            {query.search ? "No customer matches your search." : show === "picked" ? kind !== "INVOICE" ? "Nobody is turned on." : "Nobody is picked yet. Tick customers under With email." : notes ? "No customer with a KRA PIN has an email address yet. Add one on the customer's page and they are included by themselves." : "No customer has an email address yet. Add one on the customer's page."}
          </p>
        ) : null}
      </div>
      {data ? <NumberedPagination page={query.page} pageSize={query.pageSize} total={data.total} pageSizeOptions={[25, 50, 100]} loading={list.loading} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} /> : null}
      {listed.withoutEmail ? (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">{n(listed.withoutEmail)} customers {notes ? "with a KRA PIN " : ""}have no email address, so they are not listed.{kind !== "INVOICE" ? ` Once an email is added, they are turned on for ${many} by themselves.` : ""}</p>
      ) : null}
      {editing ? (
        <CustomerSheet kind={kind} customer={editing} companyCadence={view.statements.cadence} onClose={() => setEditing(null)} onSaved={() => { void list.reload(); onChanged(); }} />
      ) : null}
      <ConfirmDialog
        open={confirmAll !== null}
        onOpenChange={(open) => !open && setConfirmAll(null)}
        title={confirmAll ? `Pick ${n(data?.total ?? 0)} customers?` : `Remove ${n(data?.total ?? 0)} customers?`}
        description={confirmAll ? `They will all get ${statement ? "statements" : `their ${many}`} by email${settings.enabled ? "" : " once you turn sending on"}.` : `They will stop getting ${many}. You can pick them again later.`}
        confirmLabel={confirmAll ? "Pick all" : "Remove all"}
        variant={confirmAll ? "default" : "destructive"}
        onConfirm={() => void change(confirmAll === true, { all: true, search: query.search })}
      />
    </div>
  );
}
