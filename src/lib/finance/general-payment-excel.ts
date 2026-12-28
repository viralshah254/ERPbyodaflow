import type { GeneralPaymentMethod, GeneralPaymentRow } from "@/lib/api/payments";
import { DAY_WORD, WEEKDAYS, addDays, blankLine, enteredFor, purposeKey, weekdayOf, type GeneralPaymentLine } from "./general-payment-batch";

/** One payment read from the user's own expense list (Day, Route, Salesman, Description, Credit). */
export type ExpenseSheetLine = { day: number | null; route: string; payee: string; description: string; amount: string };
/** `fullRows` counts lines that state their own day, route and name instead of leaving them blank. */
export type ExpenseSheet = { name: string; lines: ExpenseSheetLine[]; fullRows: number };
/** One weekday (0 is Sunday) or the whole list. */
export type SheetDay = number | "all";
export type ExpenseFile = { fileName: string; sheets: ExpenseSheet[] };
export type RouteChoice = { id: string; name: string };
/** What the user chose before, so the same wording needs no second choice. */
export type ExpenseChoices = { accounts: Record<string, string>; routes: Record<string, RouteChoice> };
type RouteOption = { id: string; label: string; code: string };

const clean = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
/** One spelling for matching: "MSA ROAD" and "msa rd" are the same. */
export const sheetKey = (value: string) => clean(value).toLowerCase().replace(/\broad\b/g, "rd");

const COLUMNS = {
  day: /^(day|date)$/i,
  route: /^route$/i,
  payee: /^(sales ?(man|person|rep)|paid to|payee|name|driver)$/i,
  description: /^(description|expense|details|particulars)$/i,
  amount: /^(credit|amount|paid)$/i,
};
type Column = keyof typeof COLUMNS;

function dayOf(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getDay();
  const word = clean(value).slice(0, 3).toLowerCase();
  const index = /^[a-z]+$/i.test(clean(value)) ? WEEKDAYS.findIndex((day) => day.slice(0, 3).toLowerCase() === word) : -1;
  return index < 0 ? null : index;
}

function amountOf(value: unknown): string {
  const number = typeof value === "number" ? value : Number(clean(value).replace(/,/g, "") || NaN);
  return Number.isFinite(number) && number > 0 ? String(Math.round(number * 100) / 100) : "";
}

/**
 * Read one sheet. Day, route and salesman are often written only on the first line of a group, so blanks take the
 * value above. Subtotals have no description and are skipped. Null when the sheet has no such columns.
 */
export function readExpenseSheet(rows: unknown[][]): { lines: ExpenseSheetLine[]; fullRows: number } | null {
  let at: Partial<Record<Column, number>> = {};
  const header = rows.slice(0, 20).findIndex((row) => {
    at = {};
    row.forEach((cell, index) => {
      for (const key of Object.keys(COLUMNS) as Column[]) if (at[key] == null && COLUMNS[key].test(clean(cell))) at[key] = index;
    });
    return at.description != null && at.amount != null;
  });
  if (header < 0) return null;
  const cell = (row: unknown[], key: Column) => (at[key] == null ? "" : row[at[key]!]);

  const lines: ExpenseSheetLine[] = [];
  let fullRows = 0;
  let day: number | null = null;
  let route = "";
  let payee = "";
  for (const row of rows.slice(header + 1)) {
    const newDay = dayOf(cell(row, "day"));
    if (newDay != null && newDay !== day) {
      day = newDay;
      route = "";
      payee = "";
    }
    const newRoute = clean(cell(row, "route"));
    const newPayee = clean(cell(row, "payee"));
    if (newRoute && newRoute !== route) {
      route = newRoute;
      payee = "";
    }
    if (newPayee) payee = newPayee;
    const description = clean(cell(row, "description"));
    // A description that is only a number is a total typed in the wrong column.
    if (!description || !/[a-z]/i.test(description) || /^(sub ?|grand )?total\b/i.test(description)) continue;
    if (newDay != null && newRoute && newPayee) fullRows += 1;
    lines.push({ day, route, payee, description, amount: amountOf(cell(row, "amount")) });
  }
  return { lines, fullRows };
}

export async function readExpenseFile(file: File): Promise<ExpenseFile> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: true });
  const sheets = book.SheetNames.flatMap((name) => {
    const read = readExpenseSheet(XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name]!, { header: 1, raw: true, defval: "" }));
    return read?.lines.length ? [{ name, ...read }] : [];
  });
  return { fileName: file.name, sheets };
}

/** The finished list in a file with several tabs: the one with day, route and name written on the most lines. */
export function mainSheet(file: ExpenseFile | null): ExpenseSheet | undefined {
  return file?.sheets.length ? file.sheets.reduce((best, sheet) => (sheet.fullRows > best.fullRows ? sheet : best)) : undefined;
}

/** Lines for a weekday; a list with no Day column applies to any day. */
export function linesOn(sheet: Pick<ExpenseSheet, "lines"> | undefined, day: SheetDay): ExpenseSheetLine[] {
  return sheet?.lines.filter((line) => day === "all" || line.day == null || line.day === day) ?? [];
}

/** Monday of the week this date is in. */
export function weekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** The date a line is paid on: the chosen date, or its own weekday in that week when the whole list is used. */
function lineDate(line: ExpenseSheetLine, day: SheetDay, date: string): string {
  return day === "all" && line.day != null ? addDays(weekStart(date), (line.day + 6) % 7) : date;
}

/** Only wording with one clear meaning. Anything else is left for the user to choose. */
const EXPENSE_WORDS: Array<[RegExp, RegExp]> = [
  [/^parking\b/i, /parking/i],
  [/^fuel\b/i, /fuel/i],
  [/^(br\w*fast|lunch|supper|dinner|meals?|acc?omm?odation)\b/i, /acc?omm?odation|meals/i],
  [/^water$/i, /\bwater\b/i],
  [/^(printing|stationery)\b/i, /print/i],
  [/^(watchman|security)\b/i, /security/i],
  [/^(transport|motor ?bike)\b/i, /^\S+ transport\b/i],
];

export function suggestAccount(
  description: string,
  accounts: Array<{ id: string; label: string; suggest: boolean }>,
  past: Array<Pick<GeneralPaymentRow, "memo" | "ledgerAccountId" | "status">>,
  choices: ExpenseChoices,
  /** From the books, by description. */
  books: Record<string, string> = {},
): string {
  const key = sheetKey(description);
  const known = (id?: string) => (id && accounts.some((account) => account.id === id) ? id : "");
  const before = known(choices.accounts[key]) || known(past.find((row) => row.status !== "CANCELLED" && sheetKey(row.memo) === key)?.ledgerAccountId) || known(books[key]);
  if (before) return before;
  const rule = EXPENSE_WORDS.find(([words]) => words.test(clean(description)));
  if (!rule) return "";
  const matches = accounts.filter((account) => account.suggest && rule[1].test(account.label));
  // "PARKING KDS" goes to that vehicle's account, but only when one vehicle fits.
  const plate = description.toUpperCase().match(/\bK[A-Z]{2}\b(?:\s*\d{3}[A-Z])?/)?.[0].replace(/\s/g, "");
  if (plate) {
    const vehicle = matches.filter((account) => account.label.toUpperCase().replace(/\s/g, "").includes(plate));
    if (vehicle.length === 1) return vehicle[0]!.id;
  }
  // The general account, not one vehicle's.
  return matches.find((account) => !account.label.split(" ")[0]!.includes(">"))?.id ?? "";
}

/** Short names some route warehouses use; expense lists write them in full. */
const SHORT_ROUTES: Record<string, string> = { carrefour: "c4", tangatanga: "t", "thika rd": "tr" };

function findRoute(name: string, day: number, routes: RouteOption[], plainToo: boolean): RouteChoice | null {
  const base = sheetKey(name);
  const full = WEEKDAYS[day]!.toLowerCase();
  const names = [full, full.slice(0, 4), full.slice(0, 3)].map((word) => `${base} ${word}`);
  if (plainToo) names.push(base);
  for (const wanted of names) {
    const match = routes.find((route) => sheetKey(route.label) === wanted || sheetKey(route.code) === wanted);
    if (match) return { id: match.id, name: match.label };
  }
  return null;
}

/** TOWN on a Monday is "TOWN MONDAY" when there is one, otherwise "TOWN". A choice made for one weekday carries to the others. */
export function suggestRoute(name: string, day: number, routes: RouteOption[], choices: ExpenseChoices): RouteChoice {
  const none = { id: "", name: "" };
  if (!name) return none;
  const chosen = choices.routes[sheetKey(name)];
  if (chosen) {
    if (!chosen.id) return none;
    if (DAY_WORD.test(chosen.name)) return findRoute(clean(chosen.name.replace(DAY_WORD, "")), day, routes, false) ?? none;
    const current = routes.find((route) => route.id === chosen.id);
    return current ? { id: current.id, name: current.label } : none;
  }
  const direct = findRoute(name, day, routes, true);
  if (direct) return direct;
  const key = sheetKey(name);
  const short = SHORT_ROUTES[key];
  // "ELDORET 1" and "MERU JOY" are that town's route for the day.
  const town = key.replace(/ (?:\d+|joy)$/, "");
  return (short && findRoute(short, day, routes, false)) || (town !== key && findRoute(town, day, routes, false)) || none;
}

/** Sheet lines as unposted grid lines. Payments already in the grid or posted for that date are left out. */
export function linesFromSheet(input: {
  lines: ExpenseSheetLine[];
  date: string;
  day: SheetDay;
  method: GeneralPaymentMethod;
  accountFor: (description: string) => string;
  routeFor: (route: string, weekday: number) => RouteChoice;
  rows: GeneralPaymentLine[];
  posted: GeneralPaymentRow[];
}): { lines: GeneralPaymentLine[]; alreadyThere: number } {
  const entered = new Map<string, Set<string>>();
  const lines: GeneralPaymentLine[] = [];
  let alreadyThere = 0;
  for (const line of input.lines) {
    const ledgerAccountId = input.accountFor(line.description);
    const date = lineDate(line, input.day, input.date);
    const route = input.routeFor(line.route, weekdayOf(date));
    const have = entered.get(date) ?? enteredFor(date, input.rows, input.posted);
    entered.set(date, have);
    if (have.has(purposeKey(line.payee, ledgerAccountId, route.id, line.description))) {
      alreadyThere += 1;
      continue;
    }
    lines.push(
      blankLine({ date, payeeName: line.payee, ledgerAccountId, routeId: route.id, routeName: route.name, method: input.method, description: line.description, amount: line.amount }),
    );
  }
  return { lines, alreadyThere };
}

