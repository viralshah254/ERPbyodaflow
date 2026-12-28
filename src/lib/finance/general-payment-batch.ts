import type { GeneralPaymentMethod, GeneralPaymentRow } from "@/lib/api/payments";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";

/** One line of the General Payments grid. */
export type GeneralPaymentLine = {
  /** Also the request key, so posting the same line again after a dropped connection never pays twice. */
  id: string;
  date: string;
  payeeName: string;
  ledgerAccountId: string;
  method: GeneralPaymentMethod;
  /** Cheque number, M-Pesa code or free reference, depending on the method. */
  reference: string;
  description: string;
  amount: string;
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
  return { id: newId(), date: todayNairobiYmd(), payeeName: "", ledgerAccountId: "", method: "CASH", reference: "", description: "", amount: "", ...patch };
}

export function lineTouched(line: GeneralPaymentLine): boolean {
  return Boolean(line.payeeName.trim() || line.ledgerAccountId || line.reference.trim() || line.description.trim() || line.amount.trim());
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
  const rows = draft.rows.slice(0, 200).map((row) =>
    blankLine({
      id: text(row?.id) || newId(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(text(row?.date)) ? row.date : todayNairobiYmd(),
      payeeName: text(row?.payeeName),
      ledgerAccountId: text(row?.ledgerAccountId),
      method: METHODS.includes(row?.method) ? row.method : "CASH",
      reference: text(row?.reference),
      description: text(row?.description),
      amount: text(row?.amount),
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
