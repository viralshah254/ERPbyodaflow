import type { WithholdingInvoice, WithholdingMatch, WithholdingRow } from "@/lib/api/vat-withholding";

/** One certificate on the screen: what KRA says, and the customer and invoice it goes to. */
export type WithholdingLine = WithholdingRow & {
  partyId: string;
  partyName: string;
  invoice: WithholdingInvoice | null;
  /** AMOUNT means no number matched: it is the only invoice whose 2% equals this certificate. */
  matchedBy: "NUMBER" | "CU_ORDER" | "AMOUNT" | "USER" | null;
  /** The matched customer has a similar name but another KRA PIN. */
  otherPin?: boolean;
  posted: boolean;
  error?: string;
};

export type WithholdingSheet = { rows: WithholdingRow[]; skipped: Array<{ line: number; reason: string }> };

const clean = (value: unknown) => String(value ?? "").replace(/[\s\u00a0]+/g, " ").trim();
const PIN = /^[A-Z]\d{9}[A-Z]$/;

/** The iTax report and the shorter Sheet1 made from it name their columns the same way. */
const COLUMNS = {
  withholderPin: /^withholder pin/i,
  withholderName: /^withholder name/i,
  status: /^status$/i,
  invoiceNo: /^invoice (no|number)/i,
  certificateDate: /^certificate date/i,
  amount: /^(vat )?withholding( vat)? amount|^vat withholding amount/i,
  certificateNo: /^(wht )?certificate (no|number)/i,
};
type Column = keyof typeof COLUMNS;
const REQUIRED: Column[] = ["withholderPin", "invoiceNo", "certificateDate", "amount", "certificateNo"];

function dateOf(value: unknown): string {
  // Excel keeps a date as days since 1900. Counting from a UTC day keeps the computer's timezone out of it.
  if (typeof value === "number" && value > 30_000 && value < 80_000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000).toISOString().slice(0, 10);
  }
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(clean(value));
  if (!match) return "";
  const ymd = `${match[3]}-${match[2]!.padStart(2, "0")}-${match[1]!.padStart(2, "0")}`;
  const parsed = new Date(`${ymd}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === ymd ? ymd : "";
}

/** Read one sheet. Null when it is not a list of certificates (a summary sheet, for example). */
export function readWithholdingSheet(rows: unknown[][]): WithholdingSheet | null {
  let at: Partial<Record<Column, number>> = {};
  const header = rows.slice(0, 40).findIndex((row) => {
    at = {};
    row.forEach((cell, index) => {
      for (const key of Object.keys(COLUMNS) as Column[]) if (at[key] == null && COLUMNS[key].test(clean(cell))) at[key] = index;
    });
    return REQUIRED.every((key) => at[key] != null);
  });
  if (header < 0) return null;
  const out: WithholdingSheet = { rows: [], skipped: [] };
  const seen = new Set<string>();
  rows.slice(header + 1).forEach((row, index) => {
    const cell = (key: Column) => (at[key] == null ? "" : row[at[key]!]);
    const withholderPin = clean(cell("withholderPin")).replace(/ /g, "").toUpperCase();
    const certificateNo = clean(cell("certificateNo")).replace(/ /g, "").toUpperCase();
    // Totals and blank rows have neither.
    if (!withholderPin && !certificateNo) return;
    const skip = (reason: string) => out.skipped.push({ line: header + index + 2, reason });
    if (!PIN.test(withholderPin)) return void skip("KRA PIN is missing or wrong");
    if (!certificateNo) return void skip("no certificate number");
    if (seen.has(certificateNo)) return void skip(`certificate ${certificateNo} is repeated`);
    const status = clean(cell("status"));
    if (status && !/^active$/i.test(status)) return void skip(`certificate is ${status.toLowerCase()}`);
    const certificateDate = dateOf(cell("certificateDate"));
    if (!certificateDate) return void skip("certificate date is not a date");
    const raw = cell("amount");
    const amount = Math.round((typeof raw === "number" ? raw : Number(clean(raw).replace(/,/g, "") || NaN)) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) return void skip("amount is not above zero");
    seen.add(certificateNo);
    out.rows.push({ certificateNo, withholderPin, withholderName: clean(cell("withholderName")) || withholderPin, invoiceNo: clean(cell("invoiceNo")).replace(/^[`']+/, ""), certificateDate, amount });
  });
  return out;
}

/** The first sheet that lists certificates, whatever it is called. */
export async function readWithholdingFile(file: File): Promise<WithholdingSheet | null> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array" });
  for (const name of book.SheetNames) {
    const sheet = readWithholdingSheet(XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name]!, { header: 1, raw: true, defval: "" }));
    if (sheet?.rows.length) return sheet;
  }
  return null;
}

export function applyMatch(row: WithholdingRow, match: WithholdingMatch | undefined, nameOf: (id: string) => string): WithholdingLine {
  return {
    ...row,
    partyId: match?.partyId ?? "",
    partyName: match?.partyId ? nameOf(match.partyId) : "",
    invoice: match?.invoice ?? null,
    matchedBy: match?.matchedBy ?? null,
    otherPin: match?.otherPin ?? false,
    posted: match?.posted ?? false,
  };
}

export type LineState = "posted" | "customer" | "amount" | "account" | "ready";

/** What the line needs from the user, most urgent first. */
export function lineState(line: WithholdingLine): LineState {
  if (line.posted) return "posted";
  if (!line.partyId) return "customer";
  if (!line.invoice) return "account";
  if (line.matchedBy === "AMOUNT" || line.otherPin) return "amount";
  return "ready";
}

export function lineNote(line: WithholdingLine): string {
  if (line.error) return line.error;
  const state = lineState(line);
  if (state === "posted") return "Already posted";
  if (state === "customer") return "Choose customer";
  if (state === "account") return "On account";
  if (line.otherPin) return "Other PIN, check";
  const open = line.invoice!.open;
  if (open <= 0.005) return "Paid, on account";
  if (open + 0.005 < line.amount) return "Part on account";
  return state === "amount" ? "Same amount, check" : "Ready";
}

/** Lines that can post, one group per customer. */
export function groupsToPost(lines: WithholdingLine[]): Array<{ partyId: string; partyName: string; lines: WithholdingLine[]; amount: number }> {
  const groups = new Map<string, WithholdingLine[]>();
  for (const line of lines) {
    if (line.posted || !line.partyId) continue;
    const list = groups.get(line.partyId);
    if (list) list.push(line);
    else groups.set(line.partyId, [line]);
  }
  return [...groups].map(([partyId, own]) => ({ partyId, partyName: own[0]!.partyName, lines: own, amount: sumAmount(own) }));
}

export function sumAmount(lines: Array<{ amount: number }>): number {
  return Math.round(lines.reduce((sum, line) => sum + line.amount * 100, 0)) / 100;
}
