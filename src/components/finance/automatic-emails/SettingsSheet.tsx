"use client";

import * as React from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { saveAutoEmailSettings, type AutoEmailKind, type AutoEmailText, type AutoEmailView, type StatementCoverage } from "@/lib/api/automatic-emails";
import { cn } from "@/lib/utils";
import { dayOfMonthLabel, LAST_DAY, monthlyCadence, nextSendTimes, sendMoment } from "@/lib/finance/statement-cadence";
import { CadenceFields } from "./CadenceFields";
import { KINDS, sectionOf } from "./kinds";

const COVERAGE: Array<{ id: StatementCoverage; label: string }> = [
  { id: "PERIOD", label: "Since the last statement" },
  { id: "DAYS_30", label: "Last 30 days" },
  { id: "DAYS_90", label: "Last 90 days" },
];

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b px-6 py-5 last:border-b-0">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function SheetFrame({ title, description, saving, onSave, onClose, children }: { title: string; description: string; saving: boolean; onSave: () => void; onClose: () => void; children: React.ReactNode }) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:w-[34rem]">
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
          <header className="border-b px-6 py-4 pr-12">
            <SheetTitle className="text-base font-semibold">{title}</SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">{description}</SheetDescription>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          <footer className="flex justify-end gap-2 border-t bg-background py-3 pl-6 pr-24">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function SettingsSheet({ kind, view, onSaved, onClose }: { kind: AutoEmailKind; view: AutoEmailView; onSaved: (view: AutoEmailView) => void; onClose: () => void }) {
  const statement = kind === "STATEMENT";
  const notes = kind === "CREDIT_NOTE";
  const section = sectionOf(view, kind);
  const [day, setDay] = React.useState(view.creditNotes.day);
  const [time, setTime] = React.useState(view.creditNotes.time);
  const [nextNotes] = nextSendTimes(monthlyCadence(day, time), 1);
  const [cadence, setCadence] = React.useState(view.statements.cadence);
  const [coverage, setCoverage] = React.useState(view.statements.coverage);
  const [cc, setCc] = React.useState(section.cc.join(", "));
  const [text, setText] = React.useState<AutoEmailText>(section.text);
  const [dailyLimit, setDailyLimit] = React.useState(view.dailyLimit ? String(view.dailyLimit) : "");
  const [saving, setSaving] = React.useState(false);
  const focused = React.useRef<{ field: keyof AutoEmailText; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  const standard = text.subject === section.standardText.subject && text.message === section.standardText.message;

  const insert = (key: string) => {
    const token = `{{${key}}}`;
    const target = focused.current;
    if (!target) return setText((old) => ({ ...old, message: `${old.message}${token}` }));
    const { field, el } = target;
    const start = el.selectionStart ?? text[field].length;
    const end = el.selectionEnd ?? start;
    setText((old) => ({ ...old, [field]: old[field].slice(0, start) + token + old[field].slice(end) }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      onSaved(await saveAutoEmailSettings({ kind, revision: view.revision, cc, text, dailyLimit, ...(statement ? { cadence, coverage } : notes ? { day, time } : {}) }));
      toast.success("Settings saved");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <SheetFrame
      title={statement ? "Statement settings" : notes ? "Credit note settings" : "Signed invoice settings"}
      description={statement ? "Used for every picked customer without a schedule of their own." : notes ? "Used for every customer with a KRA PIN who is ticked." : "Used for every picked customer."}
      saving={saving}
      onSave={() => void save()}
      onClose={onClose}
    >
      {statement ? (
        <>
          <Section title="When to send"><CadenceFields value={cadence} onChange={setCadence} idPrefix="company" /></Section>
          <Section title="What the statement lists" hint="It ends the day before it is sent. Older amounts show as the opening balance.">
            <div role="radiogroup" aria-label="What the statement lists" className="flex flex-wrap gap-2">
              {COVERAGE.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={coverage === option.id}
                  onClick={() => setCoverage(option.id)}
                  className={cn("rounded-full border px-3 py-1.5 text-xs", coverage === option.id ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted/60")}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </Section>
        </>
      ) : null}
      {notes ? (
        <Section title="When to send" hint="Each email has the credit notes signed since the one before. Any signed after the sending time go next month.">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="notes-day">Day</Label>
              <select id="notes-day" className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={day} onChange={(e) => setDay(Number(e.target.value))}>
                {[LAST_DAY, ...Array.from({ length: 28 }, (_, i) => i + 1)].map((value) => <option key={value} value={value}>{dayOfMonthLabel(value)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="notes-time">Time</Label>
              <Input id="notes-time" type="time" required value={time} onChange={(e) => setTime(e.target.value.slice(0, 5))} />
            </div>
          </div>
          {nextNotes ? <p className="text-xs text-muted-foreground">Next: <span className="text-foreground">{sendMoment(nextNotes)}</span></p> : null}
        </Section>
      ) : null}
      <Section title="CC" hint={`Copied on every ${KINDS[kind].one}. Separate addresses with commas.`}>
        <Input aria-label="CC" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="accounts@yourcompany.com" />
      </Section>
      <Section title="Email text" hint="The PDF is attached. Click a detail to add it where your cursor is.">
        <div className="flex flex-wrap gap-1.5">
          {section.placeholders.map((placeholder) => (
            <button key={placeholder.key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(placeholder.key)} title={`{{${placeholder.key}}}`} className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">
              {placeholder.label}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="auto-subject">Subject</Label>
          <Input id="auto-subject" maxLength={200} value={text.subject} onFocus={(e) => { focused.current = { field: "subject", el: e.currentTarget }; }} onChange={(e) => setText({ ...text, subject: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="auto-message">Message</Label>
          <Textarea id="auto-message" rows={11} maxLength={5000} value={text.message} onFocus={(e) => { focused.current = { field: "message", el: e.currentTarget }; }} onChange={(e) => setText({ ...text, message: e.target.value })} />
        </div>
        {standard ? null : (
          <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => setText(section.standardText)}>
            <RotateCcw className="mr-2 h-3.5 w-3.5" aria-hidden />
            Use the standard text
          </Button>
        )}
      </Section>
      <Section title="Daily limit" hint="Addresses emailed in any 24 hours, all automatic emails together. The rest wait and go on by themselves.">
        <Input aria-label="Daily limit" type="number" min={10} max={2000} className="w-32 tabular-nums" value={dailyLimit} placeholder={String(view.safeDailyLimit)} onChange={(e) => setDailyLimit(e.target.value)} />
      </Section>
    </SheetFrame>
  );
}
