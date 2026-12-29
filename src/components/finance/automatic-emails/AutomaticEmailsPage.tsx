"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, FileCheck2, Loader2, Mail, Pencil, Type, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { LIST_PAGE_BODY_PAGINATED_CLASS, LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Switch } from "@/components/ui/switch";
import { continueAutoEmails, fetchAutoEmails, setAutoEmailEnabled, type AutoEmailKind, type AutoEmailView } from "@/lib/api/automatic-emails";
import { cadenceLabel, nextSendTimes, sendClock, sendMoment } from "@/lib/finance/statement-cadence";
import { useCanWriteFinance } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { CustomerList } from "./CustomerList";
import { HistoryList } from "./HistoryList";
import { SettingsSheet } from "./SettingsSheet";

const TABS: Array<{ kind: AutoEmailKind; label: string; Icon: typeof Mail }> = [
  { kind: "STATEMENT", label: "Statements", Icon: CalendarClock },
  { kind: "INVOICE", label: "Signed invoices", Icon: FileCheck2 },
];
const n = (value: number) => value.toLocaleString("en-KE");
const customers = (count: number) => `${n(count)} customer${count === 1 ? "" : "s"}`;

function Notice({ tone, children, action }: { tone: "warning" | "danger"; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="status" className={cn("flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm", tone === "danger" ? "border-destructive/40 bg-destructive/5" : "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30")}>
      <AlertTriangle className={cn("h-4 w-4 shrink-0", tone === "danger" ? "text-destructive" : "text-amber-600")} aria-hidden />
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}

function Fact({ Icon, label, children }: { Icon: typeof Mail; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-3 px-4 py-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-sm">{children}</p>
      </div>
    </div>
  );
}

export function AutomaticEmailsPage({ kind, onKindChange }: { kind: AutoEmailKind; onKindChange: (kind: AutoEmailKind) => void }) {
  const enabledForOrg = useOrgContextStore((s) => s.featureFlags.automaticEmails === true);
  const canEdit = useCanWriteFinance();
  const [view, setView] = React.useState<AutoEmailView | null>(null);
  const [error, setError] = React.useState("");
  const [pane, setPane] = React.useState<{ name: "customers" | "history"; filter: string }>({ name: "customers", filter: "" });
  const [editing, setEditing] = React.useState(false);
  const [confirmOn, setConfirmOn] = React.useState(false);
  const [switching, setSwitching] = React.useState(false);

  // The kind can also change from search while this page is open.
  React.useEffect(() => {
    setPane({ name: "customers", filter: "" });
    setEditing(false);
    setConfirmOn(false);
  }, [kind]);

  const refresh = React.useCallback(() => {
    fetchAutoEmails().then((next) => { setView(next); setError(""); }).catch((e: Error) => setError(e.message));
  }, []);
  React.useEffect(() => {
    if (!enabledForOrg) return;
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30_000);
    return () => clearInterval(timer);
  }, [enabledForOrg, refresh]);

  const statement = kind === "STATEMENT";
  const section = view && (statement ? view.statements : view.invoices);
  const turn = async (enabled: boolean) => {
    setSwitching(true);
    try {
      setView(await setAutoEmailEnabled(kind, enabled));
      toast.success(enabled ? "Sending is on" : "Sending is off");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSwitching(false);
    }
  };
  const canTurnOn = Boolean(view?.mailbox.ready && section?.picked);
  const first = view ? nextSendTimes(view.statements.cadence, 1)[0] : undefined;

  const summary = () => {
    if (!view || !section) return "";
    if (!section.enabled) return !view.mailbox.ready ? "Connect your company mailbox to start." : section.picked ? `Ready for ${customers(section.picked)}. Turn it on to start.` : "Pick the customers below, then turn it on.";
    if (section.waiting) return `${n(section.waiting)} waiting to go${view.waitingFor === "DAY" ? ". Today's limit is reached; the rest go as it frees up" : ""}.`;
    if (!statement) return `Invoices go to ${customers(section.picked)} as soon as KRA signs them.`;
    return view.statements.next ? `Next: ${sendMoment(view.statements.next.at)}, to ${customers(view.statements.next.count)}.` : "Nobody is picked.";
  };

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Automatic emails"
        description="Statements on a schedule and invoices once KRA has signed them, sent to the customers you pick."
        breadcrumbs={[{ label: "Finance", href: "/finance" }, { label: "Automatic emails" }]}
        sticky
      />
      <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
        {!enabledForOrg ? <p className="text-sm text-muted-foreground">Automatic emails are not switched on for this company.</p> : null}
        {error ? <Notice tone="danger" action={<Button type="button" size="sm" variant="outline" onClick={refresh}>Try again</Button>}>{error}</Notice> : null}
        {enabledForOrg && !view && !error ? <div className="h-40 animate-pulse rounded-xl bg-muted" /> : null}
        {view && section ? (
          <>
            <div role="tablist" aria-label="Kind of email" className="flex shrink-0 gap-1 border-b">
              {TABS.map(({ kind: id, label, Icon }) => {
                const on = (id === "STATEMENT" ? view.statements : view.invoices).enabled;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={kind === id}
                    onClick={() => onKindChange(id)}
                    className={cn("-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium", kind === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                    {label}
                    <span className={cn("rounded-full px-1.5 py-0.5 text-[10px]", on ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300" : "bg-muted text-muted-foreground")}>{on ? "On" : "Off"}</span>
                  </button>
                );
              })}
            </div>

            {!view.mailbox.ready ? (
              <Notice tone="warning" action={<Button asChild size="sm" variant="outline"><Link href="/settings/company-email">{view.mailbox.connected ? "Reconnect" : "Connect mailbox"}</Link></Button>}>
                {view.mailbox.connected ? `${view.mailbox.email} needs to be connected again. Waiting emails go once it is.` : "These emails go from your own company mailbox. Connect it first."}
              </Notice>
            ) : null}
            {view.hold ? (
              <Notice tone="warning" action={canEdit ? <Button type="button" size="sm" variant="outline" onClick={() => continueAutoEmails().then(setView).catch((e: Error) => toast.error(e.message))}>Continue</Button> : null}>
                {view.hold.reason}
                {view.hold.until < "2099" ? ` Sending goes on by itself at ${sendClock(view.hold.until)}.` : ""}
              </Notice>
            ) : null}
            {section.attention ? (
              <Notice tone="danger" action={<Button type="button" size="sm" variant="outline" onClick={() => setPane({ name: "history", filter: "attention" })}>Show them</Button>}>
                {n(section.attention)} email{section.attention === 1 ? " needs" : "s need"} a look.
              </Notice>
            ) : null}

            <section className="shrink-0 overflow-hidden rounded-xl border bg-card shadow-sm">
              <div className="flex flex-wrap items-center gap-4 px-4 py-4">
                <Switch aria-label={statement ? "Send statements" : "Send signed invoices"} checked={section.enabled} disabled={!canEdit || switching || (!section.enabled && !canTurnOn)} onCheckedChange={(on) => (on ? setConfirmOn(true) : void turn(false))} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{section.enabled ? "Sending is on" : "Sending is off"}{switching ? <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" aria-hidden /> : null}</p>
                  <p className="text-sm text-muted-foreground">{summary()}</p>
                </div>
                {canEdit ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
                    <Pencil className="mr-2 h-3.5 w-3.5" aria-hidden />
                    Settings
                  </Button>
                ) : null}
              </div>
              <div className="grid border-t bg-muted/20 sm:grid-cols-2 sm:divide-x lg:grid-cols-4">
                {statement ? (
                  <Fact Icon={CalendarClock} label="When">{cadenceLabel(view.statements.cadence)}, {sendClock(`2027-01-01T${view.statements.cadence.time}:00+03:00`)}</Fact>
                ) : (
                  <Fact Icon={CalendarClock} label="When">Right after signing</Fact>
                )}
                <Fact Icon={Type} label="Subject">{section.text.subject.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => `[${section.placeholders.find((p) => p.key === key)?.label.toLowerCase() ?? key}]`)}</Fact>
                <Fact Icon={Users} label="CC">{section.cc.join(", ") || "Nobody"}</Fact>
                <Fact Icon={Mail} label="From">{view.mailbox.email ? `${view.mailbox.email} · ${n(view.sentToday)} of ${n(view.dailyLimit ?? view.safeDailyLimit)} today` : "Not connected"}</Fact>
              </div>
            </section>

            <div className="flex shrink-0 gap-4 text-sm" role="group" aria-label="List">
              {([["customers", "Customers"], ["history", "Sent emails"]] as const).map(([name, label]) => (
                <button key={name} type="button" aria-pressed={pane.name === name} onClick={() => setPane({ name, filter: "" })} className={cn("font-medium", pane.name === name ? "text-foreground underline decoration-primary decoration-2 underline-offset-8" : "text-muted-foreground hover:text-foreground")}>
                  {label}
                </button>
              ))}
            </div>
            <div className="shrink-0">
              {pane.name === "customers" ? (
                <CustomerList key={kind} kind={kind} view={view} canEdit={canEdit} onChanged={refresh} />
              ) : (
                <HistoryList key={`${kind}${pane.filter}`} kind={kind} canEdit={canEdit} initialFilter={pane.filter} onChanged={refresh} />
              )}
            </div>

            {editing ? <SettingsSheet key={kind} kind={kind} view={view} onSaved={setView} onClose={() => { setEditing(false); }} /> : null}
            <ConfirmDialog
              open={confirmOn}
              onOpenChange={setConfirmOn}
              title={statement ? "Turn on statements?" : "Turn on signed invoices?"}
              description={
                statement
                  ? `${customers(section.picked)} will get statements from ${view.mailbox.email}. The first go out on ${view.statements.next ? sendMoment(view.statements.next.at) : first ? sendMoment(first) : "the next date"}.`
                  : `${customers(section.picked)} will get each invoice from ${view.mailbox.email} as soon as it is signed. Invoices signed before now are not sent.`
              }
              confirmLabel="Turn on"
              onConfirm={() => void turn(true)}
            />
          </>
        ) : null}
      </div>
    </PageShell>
  );
}
