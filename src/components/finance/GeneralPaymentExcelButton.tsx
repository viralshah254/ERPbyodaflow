"use client";

import * as React from "react";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fetchGeneralPaymentsApi, suggestExpenseAccountsApi, type GeneralPaymentMethod, type GeneralPaymentRow } from "@/lib/api/payments";
import { WEEKDAYS, addDays, weekdayOf, type GeneralPaymentLine } from "@/lib/finance/general-payment-batch";
import {
  linesFromSheet,
  linesOn,
  mainSheet,
  readExpenseFile,
  sheetKey,
  suggestAccount,
  suggestRoute,
  weekStart,
  type ExpenseChoices,
  type ExpenseFile,
  type ExpenseSheet,
  type SheetDay,
} from "@/lib/finance/general-payment-excel";
import { formatMoney } from "@/lib/money";

/** `tab` is one the user chose; blank uses the main one. */
type Saved = { file: ExpenseFile | null; tab: string; choices: ExpenseChoices };
const EMPTY: Saved = { file: null, tab: "", choices: { accounts: {}, routes: {} } };
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const selectClass = "flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs";

/** Remembered on this computer, so tomorrow needs no second upload and no repeated choices. */
function readSaved(key: string): Saved {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? "null") as Partial<Saved> | null;
    return {
      file: Array.isArray(value?.file?.sheets) && value.file.sheets.every((item) => typeof item.fullRows === "number") ? value.file : null,
      tab: value?.tab ?? "",
      choices: { accounts: value?.choices?.accounts ?? {}, routes: value?.choices?.routes ?? {} },
    };
  } catch {
    return EMPTY;
  }
}

/** First occurrence of each wording, in sheet order, with how many lines use it. */
function distinct(values: string[]): Array<{ key: string; label: string; count: number }> {
  const found = new Map<string, { key: string; label: string; count: number }>();
  for (const label of values) {
    const key = sheetKey(label);
    if (!key) continue;
    const item = found.get(key);
    if (item) item.count += 1;
    else found.set(key, { key, label, count: 1 });
  }
  return [...found.values()];
}

export function GeneralPaymentExcelButton(props: {
  orgId: string;
  /** Date the payments will carry; its weekday picks the part of the list to use. */
  day: string;
  method: GeneralPaymentMethod;
  currency: string;
  ready: boolean;
  accounts: Array<{ id: string; label: string; suggest: boolean }>;
  searchAccounts: (query: string) => Promise<AsyncSearchableSelectOption[]>;
  routes: Array<{ id: string; label: string; code: string }>;
  searchRoutes: (query: string) => Promise<AsyncSearchableSelectOption[]>;
  past: GeneralPaymentRow[];
  rows: GeneralPaymentLine[];
  onAdd: (lines: GeneralPaymentLine[]) => void;
}) {
  const { accounts, routes, past } = props;
  const storageKey = `erp.gp.excel.${props.orgId || "org"}`;
  const input = React.useRef<HTMLInputElement | null>(null);
  const [portalHost, setPortalHost] = React.useState<HTMLElement | null>(null);
  const [saved, setSaved] = React.useState<Saved>(EMPTY);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [date, setDate] = React.useState(props.day);
  const [day, setDay] = React.useState<SheetDay>(() => weekdayOf(props.day));
  const [books, setBooks] = React.useState<Record<string, string>>({});

  React.useEffect(() => setSaved(readSaved(storageKey)), [storageKey]);

  const save = (next: Saved) => {
    setSaved(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* storage full or blocked: the list still works for this visit */
    }
  };

  /** Accounts from the organisation's own books. Without them, clear wording still matches. */
  const loadBooks = async (file: ExpenseFile): Promise<Record<string, string>> => {
    const wordings = distinct(file.sheets.flatMap((item) => item.lines.map((line) => line.description))).map((item) => item.label);
    const items = await suggestExpenseAccountsApi(wordings.filter((label) => label.length <= 200).slice(0, 500)).catch(() => []);
    const found = Object.fromEntries(items.map((item) => [sheetKey(item.description), item.ledgerAccountId]));
    setBooks(found);
    return found;
  };

  const show = () => {
    setDate(props.day);
    setDay(weekdayOf(props.day));
    setOpen(true);
    if (saved.file && !Object.keys(books).length) void loadBooks(saved.file);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const read = await readExpenseFile(file);
      if (!read.sheets.length) {
        toast.error("No payments found in that file. It needs a heading row with Description and Credit (or Amount). Day, Route and Salesman are optional.");
        return;
      }
      const known = await loadBooks(read);
      save({ ...saved, file: read, tab: "" });
      if (open) return;
      // Fill straight away. Stop to ask only when an expense has no known account or the day has no lines.
      const main = mainSheet(read)!;
      const today = weekdayOf(props.day);
      const todays = linesOn(main, today);
      if (todays.length && todays.every((line) => suggestAccount(line.description, accounts, past, saved.choices, known))) {
        await fill(main, today, props.day, known);
        return;
      }
      setDate(props.day);
      setDay(today);
      setOpen(true);
    } catch {
      toast.error("That file could not be read. Choose an Excel or CSV file.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const sheet = saved.file?.sheets.find((item) => item.name === saved.tab) ?? mainSheet(saved.file);
  const lines = linesOn(sheet, day);
  const byDay = sheet?.lines.some((line) => line.day != null) ?? false;
  const total = lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const accountFor = (description: string) => suggestAccount(description, accounts, past, saved.choices, books);
  /** For the whole week a route is shown for the first day it runs; the other days follow it. */
  const routeFor = (name: string) => {
    const first = lines.find((line) => sheetKey(line.route) === sheetKey(name))?.day;
    return suggestRoute(name, day === "all" ? (first ?? 1) : day, routes, saved.choices);
  };
  const expenses = distinct(lines.map((line) => line.description));
  const sheetRoutes = distinct(lines.map((line) => line.route));
  const missing = expenses.filter((item) => !accountFor(item.label)).length;

  const fill = async (from: ExpenseSheet, on: SheetDay, paidOn: string, known: Record<string, string>) => {
    setBusy(true);
    try {
      const first = on === "all" ? weekStart(paidOn) : paidOn;
      const posted = await fetchGeneralPaymentsApi({ dateFrom: first, dateTo: on === "all" ? addDays(first, 6) : paidOn, limit: 500 });
      const result = linesFromSheet({
        lines: linesOn(from, on),
        date: paidOn,
        day: on,
        method: props.method,
        accountFor: (description) => suggestAccount(description, accounts, past, saved.choices, known),
        // The day in the list names the route, even when it is paid on another date.
        routeFor: (name, weekday) => suggestRoute(name, on === "all" ? weekday : on, routes, saved.choices),
        rows: props.rows,
        posted,
      });
      const leftOut = result.alreadyThere ? `${result.alreadyThere} already entered left out.` : undefined;
      if (!result.lines.length) return void toast.info(leftOut ?? "Nothing to add for that day.");
      props.onAdd(result.lines);
      setOpen(false);
      toast.success(`${result.lines.length} payment${result.lines.length === 1 ? "" : "s"} filled from ${from.name}, ${on === "all" ? "whole week" : WEEKDAYS[on]}. Change what is different, then post.`, leftOut ? { description: leftOut } : undefined);
    } catch (error) {
      toast.error((error as Error).message || "Could not check what is already posted for that day.");
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    if (!date) return void toast.error("Choose the date of these payments.");
    if (sheet) void fill(sheet, day, date, books);
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xls,.xlsx,.csv"
        className="hidden"
        aria-label="Excel expense list"
        onChange={(event) => void choose(event.target.files?.[0])}
      />
      <Button type="button" variant="outline" size="sm" className="h-8" disabled={!props.ready || busy} onClick={() => input.current?.click()}>
        <Icons.Upload className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        {busy ? "Reading…" : "Upload Excel"}
      </Button>
      {saved.file ? (
        <Button type="button" variant="ghost" size="sm" className="h-8 px-2" title={saved.file.fileName} disabled={!props.ready || busy} onClick={show}>
          Use last Excel
        </Button>
      ) : null}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-3 overflow-hidden sm:max-w-[640px]">
          <SheetHeader>
            <SheetTitle>Payments from Excel</SheetTitle>
            <SheetDescription>Pick the day, check where each expense goes, then add the lines. Nothing is posted yet.</SheetDescription>
          </SheetHeader>

          <div className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs">
            <Icons.FileSpreadsheet className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium">{saved.file?.fileName}</span>
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => input.current?.click()}>
              Upload another
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            {(saved.file?.sheets.length ?? 0) > 1 ? (
              <label className="space-y-1 text-xs text-muted-foreground">
                Sheet
                <select className={selectClass} value={sheet?.name} onChange={(event) => save({ ...saved, tab: event.target.value })}>
                  {saved.file!.sheets.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name} ({item.lines.length} lines)
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="space-y-1 text-xs text-muted-foreground">
              Payment date
              <Input
                type="date"
                className="h-8 px-2 text-xs"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  if (event.target.value && day !== "all") setDay(weekdayOf(event.target.value));
                }}
              />
            </label>
            {byDay ? (
              <label className="space-y-1 text-xs text-muted-foreground">
                Day in the list
                <select className={selectClass} value={day} onChange={(event) => setDay(event.target.value === "all" ? "all" : Number(event.target.value))}>
                  <option value="all">Whole week ({sheet?.lines.length} lines)</option>
                  {WEEK.map((item) => (
                    <option key={item} value={item}>
                      {WEEKDAYS[item]} ({linesOn(sheet, item).length} lines)
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          {day === "all" ? <p className="text-[11px] text-muted-foreground">Each line gets the date of its own day in the week of the payment date.</p> : null}

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
            {lines.length ? (
              <>
                <section className="space-y-1.5">
                  <h3 className="font-medium">
                    Paid for
                    <span className={missing ? "ml-2 font-normal text-amber-700 dark:text-amber-400" : "ml-2 font-normal text-muted-foreground"}>
                      {missing ? `${missing} to choose` : "All matched"}
                    </span>
                  </h3>
                  <p className="text-[11px] text-muted-foreground">Choose an account once. It is remembered for next time.</p>
                  {expenses.map((item) => {
                    const id = accountFor(item.label);
                    return (
                      <div key={item.key} className="grid grid-cols-[2fr_3fr] items-center gap-2">
                        <span className="min-w-0 break-words">
                          {item.label} <span className="text-muted-foreground">× {item.count}</span>
                        </span>
                        <AsyncSearchableSelect
                          value={id}
                          onValueChange={(value) => save({ ...saved, choices: { ...saved.choices, accounts: { ...saved.choices.accounts, [item.key]: value } } })}
                          loadOptions={props.searchAccounts}
                          selectedOption={accounts.find((account) => account.id === id) ?? null}
                          placeholder="Choose account"
                          searchPlaceholder="Search accounts, e.g. fuel, repairs"
                          emptyMessage="No matching account."
                          searchDebounceMs={0}
                          triggerClassName={id ? "h-8 min-h-8 px-2 py-0 text-xs" : "h-8 min-h-8 border-amber-500 px-2 py-0 text-xs"}
                          portalContainer={portalHost}
                        />
                      </div>
                    );
                  })}
                </section>
                {sheetRoutes.length ? (
                  <section className="space-y-1.5">
                    <h3 className="font-medium">
                      Routes <span className="ml-1 font-normal text-muted-foreground">optional</span>
                    </h3>
                    {sheetRoutes.map((item) => {
                      const route = routeFor(item.label);
                      return (
                        <div key={item.key} className="grid grid-cols-[2fr_3fr] items-center gap-2">
                          <span className="min-w-0 break-words">{item.label}</span>
                          <AsyncSearchableSelect
                            value={route.id}
                            onValueChange={(value) =>
                              save({
                                ...saved,
                                choices: {
                                  ...saved.choices,
                                  routes: { ...saved.choices.routes, [item.key]: { id: value, name: routes.find((option) => option.id === value)?.label ?? "" } },
                                },
                              })
                            }
                            loadOptions={props.searchRoutes}
                            selectedOption={route.id ? { id: route.id, label: route.name } : null}
                            allowClear
                            placeholder="No route"
                            searchPlaceholder="Search routes"
                            emptyMessage="No matching route."
                            searchDebounceMs={0}
                            triggerClassName="h-8 min-h-8 px-2 py-0 text-xs"
                            portalContainer={portalHost}
                          />
                        </div>
                      );
                    })}
                  </section>
                ) : null}
              </>
            ) : (
              <p className="text-muted-foreground">This sheet has no payments for {day === "all" ? "the week" : WEEKDAYS[day]}. Choose another day or sheet.</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t pr-16 pt-3">{/* pr-16: clear of the floating accessibility button */}
            <p className="text-xs tabular-nums">
              {lines.length} line{lines.length === 1 ? "" : "s"} · <span className="font-semibold">{formatMoney(total, props.currency)}</span>
            </p>
            <Button type="button" size="sm" disabled={!lines.length || busy} onClick={add}>
              {busy ? "Adding…" : `Add ${lines.length} line${lines.length === 1 ? "" : "s"}`}
            </Button>
          </div>
          <div ref={setPortalHost} />
        </SheetContent>
      </Sheet>
    </>
  );
}
