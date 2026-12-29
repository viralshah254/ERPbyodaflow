import type { AutoEmailKind, AutoEmailView } from "@/lib/api/automatic-emails";

/** Each kind of automatic email: its tab in the address bar and its words on screen. */
export const KINDS: Record<AutoEmailKind, { tab: string; label: string; one: string; many: string; field: "statements" | "invoices" | "creditNotes" }> = {
  STATEMENT: { tab: "statements", label: "Statements", one: "statement", many: "statements", field: "statements" },
  INVOICE: { tab: "invoices", label: "Signed invoices", one: "invoice", many: "signed invoices", field: "invoices" },
  CREDIT_NOTE: { tab: "credit-notes", label: "Credit notes", one: "credit note email", many: "credit notes", field: "creditNotes" },
};

export const kindForTab = (tab: string | null): AutoEmailKind => (Object.keys(KINDS) as AutoEmailKind[]).find((kind) => KINDS[kind].tab === tab) ?? "STATEMENT";
export const sectionOf = (view: AutoEmailView, kind: AutoEmailKind) => view[KINDS[kind].field];
