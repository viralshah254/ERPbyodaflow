"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { Button } from "@/components/ui/button";
import { FormattedDecimalInput } from "@/components/ui/formatted-decimal-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { fetchPartiesApi } from "@/lib/api/parties";
import {
  fetchPaymentDetailApi,
  savePaymentDetailApi,
  type PaymentDetail,
  type PaymentEditInput,
  type PaymentMethod,
  type PaymentSide,
} from "@/lib/api/payment-detail";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import { allocationLabel } from "@/lib/finance/allocation-label";
import { customerAllocationsHref, supplierAllocationsHref } from "@/lib/finance/allocation-links";
import { formatMoney } from "@/lib/money";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import type { BankAccountRow } from "@/lib/types/treasury";

const METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: "BANK_TRANSFER", label: "Bank transfer" },
  { id: "CHEQUE", label: "Cheque" },
  { id: "CASH", label: "Cash" },
  { id: "MPESA", label: "M-Pesa" },
];
const TEXT_KEYS = ["paymentMethod", "date", "partyId", "bankAccountId", "chequeNumber", "chequeDate", "mpesaTransactionNo", "reference", "memo", "releasedBy"] as const;
type Draft = Record<(typeof TEXT_KEYS)[number] | "amount", string>;

const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm disabled:cursor-not-allowed disabled:opacity-60";

function draftFrom(detail: PaymentDetail): Draft {
  return { ...(Object.fromEntries(TEXT_KEYS.map((key) => [key, detail[key] ?? ""])) as Omit<Draft, "amount">), amount: String(detail.amount) };
}

/** Only what the person changed, so an untouched field is never rewritten. */
export function paymentChanges(detail: PaymentDetail, draft: Draft): PaymentEditInput | null {
  const before = draftFrom(detail);
  const changed: Record<string, string | number> = {};
  for (const key of TEXT_KEYS) if (draft[key].trim() !== before[key].trim()) changed[key] = draft[key].trim();
  if (Number(draft.amount) !== detail.amount) changed.amount = Number(draft.amount);
  return Object.keys(changed).length ? ({ ...changed, updatedAt: detail.updatedAt } as PaymentEditInput) : null;
}

/** One receipt or payment: what was keyed, what it settled, and the fields to correct it. */
export function PaymentDetailSheet({ side, paymentId, onClose, onSaved }: {
  side: PaymentSide;
  paymentId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const receipts = useHasPermission("finance.write", "finance.receipts.write");
  const payments = useHasPermission("finance.write");
  const canWrite = side === "AR" ? receipts : payments;
  const [detail, setDetail] = React.useState<PaymentDetail>();
  const [draft, setDraft] = React.useState<Draft>();
  const [party, setParty] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [banks, setBanks] = React.useState<BankAccountRow[]>([]);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [portalHost, setPortalHost] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    let active = true;
    fetchPaymentDetailApi(side, paymentId)
      .then((next) => {
        if (!active) return;
        setDetail(next);
        setDraft(draftFrom(next));
        setParty(next.partyId ? { id: next.partyId, label: next.partyName ?? next.partyId } : null);
      })
      .catch((e: Error) => active && setError(e.message || "Could not open this entry."));
    fetchBankAccountsApi().then((rows) => active && setBanks(rows)).catch(() => undefined);
    return () => { active = false; };
  }, [side, paymentId]);

  const loadParties = React.useCallback(async (query: string) => {
    const rows = await fetchPartiesApi({ role: side === "AR" ? "customer" : "supplier", status: "ACTIVE", search: query, limit: 20 });
    return rows.map((p) => ({ id: p.id, label: p.name, description: p.code ? `Code ${p.code}` : undefined }));
  }, [side]);

  const set = (key: keyof Draft) => (value: string) => setDraft((current) => (current ? { ...current, [key]: value } : current));
  const readOnly = !canWrite || !detail?.editable || saving;
  const booksLocked = readOnly || Boolean(detail?.lockedReason);
  const edit = detail && draft ? paymentChanges(detail, draft) : null;
  const problem = draft && !(Number(draft.amount) > 0)
    ? "Enter an amount above zero."
    : draft && !draft.date
      ? "Enter the date."
      : edit && draft?.paymentMethod === "CHEQUE" && (edit.chequeNumber === "" || (edit.paymentMethod && !draft.chequeNumber.trim()))
        ? "Enter the cheque number."
        : "";
  const partyLabel = side === "AR" ? "Customer" : "Supplier";

  const save = async () => {
    if (!edit || problem) return;
    setSaving(true);
    setError("");
    try {
      await savePaymentDetailApi(side, paymentId, edit);
      toast.success(`${detail?.number} saved.`);
      onSaved();
    } catch (e) {
      setError((e as Error).message || "Could not save.");
      setSaving(false);
    }
  };

  const bankKnown = banks.some((bank) => bank.id === draft?.bankAccountId);
  return (
    <Sheet open onOpenChange={(open) => !open && !saving && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg" ref={setPortalHost}>
        <SheetHeader>
          <SheetTitle>{detail?.number ?? "Loading…"}</SheetTitle>
          <SheetDescription>
            {side === "AR" ? "Customer receipt" : "Supplier payment"}
            {detail ? ` · ${detail.status}${detail.fromTally ? " · from Tally" : ""}` : ""}
          </SheetDescription>
        </SheetHeader>

        {detail && draft ? (
          <form className="mt-4 space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            {detail.lockedReason && canWrite && detail.editable ? (
              <p className="rounded-md border bg-muted/50 p-3 text-sm">
                {detail.lockedReason}{" "}
                {detail.partyId && !detail.fromTally && detail.allocations?.length ? (
                  <Link className="text-primary hover:underline" href={side === "AR" ? customerAllocationsHref(detail.partyId) : supplierAllocationsHref(detail.partyId)}>
                    Open allocations
                  </Link>
                ) : null}
              </p>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="payment-party">{partyLabel}</Label>
              {booksLocked ? (
                <Input id="payment-party" value={detail.partyName ?? detail.payeeName ?? detail.counterAccountName ?? ""} disabled />
              ) : (
                <AsyncSearchableSelect
                  id="payment-party"
                  value={draft.partyId}
                  selectedOption={party}
                  onValueChange={() => {}}
                  onOptionSelect={(option) => {
                    if (!option) return;
                    setParty(option);
                    set("partyId")(option.id);
                  }}
                  loadOptions={loadParties}
                  placeholder={`Select ${partyLabel.toLowerCase()}`}
                  searchPlaceholder={`Search ${partyLabel.toLowerCase()} name or code`}
                  emptyMessage="No match."
                  portalContainer={portalHost}
                />
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="payment-date">Date</Label>
                <Input id="payment-date" type="date" value={draft.date} disabled={booksLocked} onChange={(e) => set("date")(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payment-amount">Amount ({detail.currency})</Label>
                <FormattedDecimalInput id="payment-amount" value={draft.amount} disabled={booksLocked} onValueChange={set("amount")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payment-bank">Bank account</Label>
                <select id="payment-bank" className={selectClass} value={draft.bankAccountId} disabled={booksLocked} onChange={(e) => set("bankAccountId")(e.target.value)}>
                  {!bankKnown ? <option value={draft.bankAccountId}>{detail.bankAccountName ?? "Not set"}</option> : null}
                  {banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payment-method">Method</Label>
                <select id="payment-method" className={selectClass} value={draft.paymentMethod} disabled={readOnly} onChange={(e) => set("paymentMethod")(e.target.value)}>
                  {METHODS.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}
                </select>
              </div>
              {draft.paymentMethod === "CHEQUE" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="payment-cheque">Cheque number</Label>
                    <Input id="payment-cheque" value={draft.chequeNumber} disabled={readOnly} onChange={(e) => set("chequeNumber")(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="payment-cheque-date">Cheque date</Label>
                    <Input id="payment-cheque-date" type="date" value={draft.chequeDate} disabled={readOnly} onChange={(e) => set("chequeDate")(e.target.value)} />
                  </div>
                </>
              ) : null}
              {draft.paymentMethod === "MPESA" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="payment-mpesa">M-Pesa code</Label>
                  <Input id="payment-mpesa" value={draft.mpesaTransactionNo} disabled={readOnly} onChange={(e) => set("mpesaTransactionNo")(e.target.value)} />
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="payment-reference">Reference</Label>
                <Input id="payment-reference" value={draft.reference} disabled={readOnly} onChange={(e) => set("reference")(e.target.value)} />
              </div>
              {side === "AP" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="payment-released">Released by</Label>
                  <Input id="payment-released" value={draft.releasedBy} disabled={readOnly} onChange={(e) => set("releasedBy")(e.target.value)} />
                </div>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment-memo">Notes</Label>
              <Textarea id="payment-memo" rows={3} value={draft.memo} disabled={readOnly} onChange={(e) => set("memo")(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium">{side === "AR" ? "Invoices paid" : "Bills paid"}</p>
              <div className="divide-y rounded border text-sm">
                {detail.allocations?.length ? detail.allocations.map((row, index) => (
                  <div key={`${row.documentId}-${index}`} className="flex justify-between gap-3 p-2.5">
                    <span className="truncate">{allocationLabel(row)}</span>
                    <span className="tabular-nums">{formatMoney(row.amount, detail.currency)}</span>
                  </div>
                )) : <p className="p-2.5 text-muted-foreground">None recorded.</p>}
              </div>
            </div>

            {error || (edit && problem) ? <p role="alert" className="text-sm text-destructive">{error || problem}</p> : null}
            {canWrite && detail.editable ? (
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Close</Button>
                <Button type="submit" disabled={!edit || Boolean(problem) || saving}>{saving ? "Saving…" : "Save changes"}</Button>
              </div>
            ) : null}
          </form>
        ) : (
          <p role={error ? "alert" : undefined} className="mt-6 text-sm text-muted-foreground">{error || "Loading…"}</p>
        )}
      </SheetContent>
    </Sheet>
  );
}
