import type { StatementCadence } from "@/lib/finance/statement-cadence";
import { apiRequest } from "./client";

const BASE = "/api/ar/automatic-emails";

export type AutoEmailKind = "STATEMENT" | "INVOICE" | "CREDIT_NOTE";
export type AutoEmailStatus = "QUEUED" | "SENDING" | "SENT" | "FAILED" | "UNKNOWN" | "SKIPPED";
export type StatementCoverage = "PERIOD" | "DAYS_30" | "DAYS_90";
export type AutoEmailText = { subject: string; message: string };

export type AutoEmailSection = {
  enabled: boolean;
  cc: string[];
  text: AutoEmailText;
  standardText: AutoEmailText;
  placeholders: Array<{ key: string; label: string }>;
  picked: number;
  waiting: number;
  /** Failed or uncertain in the last 30 days. */
  attention: number;
};
export type StatementSection = AutoEmailSection & {
  cadence: StatementCadence;
  coverage: StatementCoverage;
  next: { at: string; count: number } | null;
};

/** Once a month, to every customer with a KRA PIN and an email address except those turned off. */
export type CreditNoteSection = AutoEmailSection & {
  /** 1 to 28, or 31 for the last day of the month. */
  day: number;
  time: string;
  nextAt: string;
  /** Of the customers with a KRA PIN. */
  customers: { withEmail: number; withoutEmail: number };
};

export type AutoEmailView = {
  revision: number;
  statements: StatementSection;
  invoices: AutoEmailSection;
  creditNotes: CreditNoteSection;
  dailyLimit: number | null;
  safeDailyLimit: number;
  mailbox: { ready: boolean; connected: boolean; email: string };
  customers: { withEmail: number; withoutEmail: number };
  sentToday: number;
  waitingFor: "DAY" | "HOUR" | null;
  hold: { until: string; reason: string } | null;
};

export type AutoEmailCustomer = {
  id: string;
  name: string;
  code?: string;
  emails: string[];
  picked: boolean;
  cadence: StatementCadence | null;
  cc: string[];
  nextDueAt: string | null;
  last: { status: AutoEmailStatus; at: string } | null;
};

export type AutoEmailRow = {
  id: string;
  partyId: string;
  customer: string;
  dueAt: string;
  from: string | null;
  to: string | null;
  documentId: string | null;
  documentNumber: string | null;
  /** Credit notes in the email. */
  count: number | null;
  part: number | null;
  parts: number | null;
  status: AutoEmailStatus;
  sentAt: string | null;
  toEmails: string[];
  ccEmails: string[];
  reason: string;
};

export type AutoEmailSettingsInput = {
  kind: AutoEmailKind;
  revision: number;
  cc: string;
  text: AutoEmailText;
  dailyLimit: string;
  cadence?: StatementCadence;
  coverage?: StatementCoverage;
  day?: number;
  time?: string;
};

type ListQuery = { kind: AutoEmailKind; search: string; page: number; pageSize: number };
const query = (values: Record<string, string | number>) => new URLSearchParams(Object.entries(values).map(([key, value]) => [key, String(value)])).toString();

export const fetchAutoEmails = () => apiRequest<AutoEmailView>(BASE);
export const saveAutoEmailSettings = (body: AutoEmailSettingsInput) => apiRequest<AutoEmailView>(BASE, { method: "PUT", body });
export const setAutoEmailEnabled = (kind: AutoEmailKind, enabled: boolean) => apiRequest<AutoEmailView>(`${BASE}/enabled`, { method: "POST", body: { kind, enabled } });
export const continueAutoEmails = () => apiRequest<AutoEmailView>(`${BASE}/continue`, { method: "POST", body: {} });
export const fetchAutoEmailCustomers = (q: ListQuery & { view: "all" | "picked" }) =>
  apiRequest<{ total: number; picked: number; items: AutoEmailCustomer[] }>(`${BASE}/customers?${query(q)}`);
export const pickAutoEmailCustomers = (body: { kind: AutoEmailKind; picked: boolean } & ({ partyIds: string[] } | { all: true; search: string })) =>
  apiRequest<{ changed: number }>(`${BASE}/customers`, { method: "POST", body });
export const saveAutoEmailCustomer = (partyId: string, body: { cc: string; cadence?: StatementCadence | null }) =>
  apiRequest<{ ok: true }>(`${BASE}/customers/${encodeURIComponent(partyId)}`, { method: "PUT", body });
export const fetchAutoEmailHistory = (q: ListQuery & { filter: string }) => apiRequest<{ total: number; items: AutoEmailRow[] }>(`${BASE}/history?${query(q)}`);
export const resolveAutoEmail = (id: string, action: "resend" | "arrived") =>
  apiRequest<{ ok: true }>(`${BASE}/history/${encodeURIComponent(id)}`, { method: "POST", body: { action } });
