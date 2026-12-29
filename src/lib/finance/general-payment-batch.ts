import type { GeneralPaymentMethod, GeneralPaymentRow } from "@/lib/api/payments";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";

/** One line of the General Payments grid. */
export type GeneralPaymentLine = {
  /** Also the request key, so posting the same line again after a dropped connection never pays twice. */
  id: string;
  date: string;
  payeeName: string;
  ledgerAccountId: string;
  /** Optional delivery route. The name is kept so the cell reads right before the route list loads. */
  routeId: string;
  routeName: string;
  method: GeneralPaymentMethod;
  /** Cheque number, M-Pesa code or free reference, depending on the method. */
  reference: string;
  description: string;
  amount: string;
  /** Came from an uploaded list, so a newer upload replaces it. */
  fromExcel?: boolean;
  error?: string;
  errorTitle?: string;
  /** Where the failure can be fixed, when a screen exists for it. */
  errorHref?: string;
  errorLabel?: string;
};

export type GeneralPaymentDraft = { bankAccountId: string; rows: GeneralPaymentLine[] };

const METHODS: GeneralPaymentMethod[] = ["CHEQUE", "CASH", "BANK_TRANSFER", "MPESA"];
const norm = (value: string) => value.trim().toLowerCase();
const text = (value: unknown) => (typeof value === "string" ? value : "");

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function blankLine(patch: Partial<GeneralPaymentLine> = {}): GeneralPaymentLine {
  return { id: newId(), date: todayNairobiYmd(), payeeName: "", ledgerAccountId: "", routeId: "", routeName: "", method: "CASH", reference: "", description: "", amount: "", ...patch };
}

export function lineTouched(line: GeneralPaymentLine): boolean {
  return Boolean(line.payeeName.trim() || line.ledgerAccountId || line.routeId || line.reference.trim() || line.description.trim() || line.amount.trim());
}

export function lineAmount(line: GeneralPaymentLine): number {
  const value = Number(line.amount);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function lineProblem(line: GeneralPaymentLine): string | null {
  if (!line.date) return "Enter the date.";
  if (!line.payeeName.trim()) return "Enter who was paid.";
  if (!line.ledgerAccountId) return "Choose what the payment is for.";
  if (line.method === "CHEQUE" && !line.reference.trim()) return "Enter the cheque number.";
  if (!lineAmount(line)) return "Enter the amount.";
  return null;
}

/** The usual way money leaves this account, so most lines need no method change. */
export function methodForAccount(accountName: string): GeneralPaymentMethod {
  if (/m-?\s?pesa/i.test(accountName)) return "MPESA";
  if (/cash|float/i.test(accountName)) return "CASH";
  return "BANK_TRANSFER";
}

function sameLine(a: GeneralPaymentLine, b: GeneralPaymentLine): boolean {
  const code = norm(a.reference);
  if (code && a.method === b.method && (a.method === "CHEQUE" || a.method === "MPESA") && norm(b.reference) === code) return true;
  return (
    norm(a.payeeName) === norm(b.payeeName) &&
    lineAmount(a) === lineAmount(b) &&
    a.date === b.date &&
    a.ledgerAccountId === b.ledgerAccountId &&
    a.routeId === b.routeId &&
    norm(a.description) === norm(b.description) &&
    code === norm(b.reference)
  );
}

/** Line numbers (as shown in the grid) that look like an earlier line entered twice. */
export function repeatedLines(rows: GeneralPaymentLine[]): Array<{ line: number; sameAs: number }> {
  const out: Array<{ line: number; sameAs: number }> = [];
  rows.forEach((row, index) => {
    if (!lineTouched(row)) return;
    const first = rows.findIndex((other, at) => at < index && lineTouched(other) && sameLine(other, row));
    if (first >= 0) out.push({ line: index + 1, sameAs: first + 1 });
  });
  return out;
}

/** The account this payee was last paid for, so a regular payee needs no account hunting. */
export function rememberedLedgerAccount(
  payeeName: string,
  lines: Array<Pick<GeneralPaymentLine, "payeeName" | "ledgerAccountId">>,
  rows: Array<Pick<GeneralPaymentRow, "payeeName" | "ledgerAccountId">>,
): string {
  const name = norm(payeeName);
  if (!name) return "";
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]!;
    if (norm(line.payeeName) === name && line.ledgerAccountId) return line.ledgerAccountId;
  }
  return rows.find((row) => norm(row.payeeName ?? "") === name && row.ledgerAccountId)?.ledgerAccountId ?? "";
}

export function linesTotal(lines: GeneralPaymentLine[]): number {
  return lines.reduce((sum, line) => sum + Math.round(lineAmount(line) * 100), 0) / 100;
}

/** A saved grid, or null when there is nothing usable in it. */
export function parseDraft(value: unknown): GeneralPaymentDraft | null {
  const draft = value as Partial<GeneralPaymentDraft> | null;
  if (!draft || !Array.isArray(draft.rows) || !draft.rows.length) return null;
  const rows = draft.rows.slice(0, 500).map((row) =>
    blankLine({
      id: text(row?.id) || newId(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(text(row?.date)) ? row.date : todayNairobiYmd(),
      payeeName: text(row?.payeeName),
      ledgerAccountId: text(row?.ledgerAccountId),
      routeId: text(row?.routeId),
      routeName: text(row?.routeName),
      method: METHODS.includes(row?.method) ? row.method : "CASH",
      reference: text(row?.reference),
      description: text(row?.description),
      amount: text(row?.amount),
      ...(row?.fromExcel === true ? { fromExcel: true } : {}),
    }),
  );
  return { bankAccountId: text(draft.bankAccountId), rows };
}

/**
 * Unposted lines left in the earlier entry screen. Its lines each carried their own paid-from account and the
 * grid has one, so lines for the first account come back now and the others stay saved for next time.
 */
export function draftFromOldBatch(value: unknown): { draft: GeneralPaymentDraft; left: unknown[] } | null {
  if (!Array.isArray(value)) return null;
  const waiting = value.filter((line) => line && typeof line.payeeName === "string" && line.status !== "posted");
  if (!waiting.length) return null;
  const bankAccountId = text(waiting[0].bankAccountId);
  const mine = waiting.filter((line) => text(line.bankAccountId) === bankAccountId);
  const draft = parseDraft({
    bankAccountId,
    rows: mine.map((line) => ({
      id: line.clientRequestId,
      date: line.date,
      payeeName: line.payeeName,
      ledgerAccountId: line.ledgerAccountId,
      method: line.method,
      reference: line.chequeNumber || line.mpesaTransactionNo || line.reference,
      description: line.memo,
      amount: String(line.amount ?? ""),
    })) as GeneralPaymentLine[],
  });
  return draft ? { draft, left: waiting.filter((line) => !mine.includes(line)) } : null;
}

/** Move a YYYY-MM-DD date by whole days. */
export function addDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 0 is Sunday, as in the date itself. */
export const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`).getUTCDay();
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * The day to repeat: the same weekday last week, because routes run by weekday,
 * otherwise the latest earlier day that has payments. Blank when there is none.
 */
export function dayToRepeat(past: Array<Pick<GeneralPaymentRow, "date" | "status">>, day: string): string {
  if (!day) return "";
  const days = new Set(past.filter((row) => row.status !== "CANCELLED" && row.date < day).map((row) => row.date));
  const lastWeek = addDays(day, -7);
  return days.has(lastWeek) ? lastWeek : ([...days].sort().pop() ?? "");
}

export const DAY_WORD = /\b(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:u|urday)?|sun(?:day)?)\b/i;

/** "TOWN MONDAY" repeated on a Tuesday is "TOWN TUESDAY" when that route exists, otherwise left for the user to choose. */
function routeForDay(route: { id: string; name: string }, from: string, to: string, routes: Array<{ id: string; label: string }>) {
  if (!route.id || weekdayOf(from) === weekdayOf(to) || !DAY_WORD.test(route.name)) return route;
  const wanted = norm(route.name.replace(DAY_WORD, WEEKDAYS[weekdayOf(to)]!));
  const match = routes.find((option) => norm(option.label) === wanted);
  return match ? { id: match.id, name: match.label } : { id: "", name: "" };
}

/** Same person, cost, route and description. The amount is left out because it may have been adjusted. */
export const purposeKey = (payee: string, account: string, route: string, description: string) => [norm(payee), account, route, norm(description)].join("|");

/** What is already in the grid or posted for this day. */
export function enteredFor(day: string, rows: GeneralPaymentLine[], posted: GeneralPaymentRow[]): Set<string> {
  return new Set([
    ...rows.filter((row) => row.date === day).map((row) => purposeKey(row.payeeName, row.ledgerAccountId, row.routeId, row.description)),
    ...posted
      .filter((row) => row.status !== "CANCELLED" && row.date === day)
      .map((row) => purposeKey(row.payeeName, row.ledgerAccountId ?? "", row.routeWarehouseId ?? "", row.memo)),
  ]);
}

/**
 * An earlier day's payments as new, unposted lines for `day`. Cheque numbers, M-Pesa codes and references belong
 * to the old payment, so they are cleared. Payments already in the grid or already posted for `day` are left out.
 */
export function linesFromDay(input: {
  payments: GeneralPaymentRow[];
  day: string;
  bankAccountId: string;
  rows: GeneralPaymentLine[];
  posted: GeneralPaymentRow[];
  routes: Array<{ id: string; label: string }>;
  accountExists: (id: string) => boolean;
}): { lines: GeneralPaymentLine[]; alreadyThere: number } {
  const have = enteredFor(input.day, input.rows, input.posted);
  const lines: GeneralPaymentLine[] = [];
  let alreadyThere = 0;
  // The list is newest first; the grid reads in the order the payments were entered.
  for (const row of [...input.payments].reverse()) {
    if (row.status === "CANCELLED" || row.bankAccountId !== input.bankAccountId) continue;
    const route = routeForDay({ id: row.routeWarehouseId ?? "", name: row.routeName ?? "" }, row.date, input.day, input.routes);
    const account = row.ledgerAccountId && input.accountExists(row.ledgerAccountId) ? row.ledgerAccountId : "";
    if (have.has(purposeKey(row.payeeName, row.ledgerAccountId ?? "", route.id, row.memo))) {
      alreadyThere += 1;
      continue;
    }
    lines.push(
      blankLine({
        date: input.day,
        payeeName: row.payeeName,
        ledgerAccountId: account,
        routeId: route.id,
        routeName: route.name,
        method: row.paymentMethod ?? "CASH",
        description: row.memo,
        amount: String(row.amount),
      }),
    );
  }
  return { lines, alreadyThere };
}

/** The account most of these payments were paid from. */
export function mainPaidFrom(payments: Array<Pick<GeneralPaymentRow, "bankAccountId" | "status">>): string {
  const counts = new Map<string, number>();
  for (const row of payments) if (row.bankAccountId && row.status !== "CANCELLED") counts.set(row.bankAccountId, (counts.get(row.bankAccountId) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** How many of these lines match a payment already posted for the same day. The amount may differ. */
export function alreadyPosted(lines: GeneralPaymentLine[], posted: GeneralPaymentRow[]): number {
  const byDay = new Map<string, Set<string>>();
  return lines.filter((line) => {
    const have = byDay.get(line.date) ?? enteredFor(line.date, [], posted);
    byDay.set(line.date, have);
    return have.has(purposeKey(line.payeeName, line.ledgerAccountId, line.routeId, line.description));
  }).length;
}
