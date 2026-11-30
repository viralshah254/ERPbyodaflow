"use client";

import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createArPaymentApi, fetchArOpenItemsApi, previewArSettlementApi, searchArCustomerOptionsApi, createBatchApPaymentApi, fetchApReceiptItemsApi, previewApSettlementApi, searchApSupplierOptionsApi } from "@/lib/api/payments";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import type { PartyLookupOption } from "@/lib/api/parties";
import {
  applyPreview,
  creditUsed,
  creditsOnInvoice,
  roundMoney,
  scaleCreditNote,
  settlementProblem,
  sumAmounts,
} from "@/lib/ar/settlement-edit";
import { formatMoney } from "@/lib/money";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import type { ArOpenItem, CreditNoteApplicationLine } from "@/lib/types/ar";
import { toast } from "sonner";

type ReceiptMethod = "CHEQUE" | "CASH" | "BANK_TRANSFER" | "MPESA";

type ReceiptRow = {
  id: string;
  customerId: string;
  customer: PartyLookupOption | null;
  method: ReceiptMethod;
  reference: string;
  amount: string;
  invoices: ArOpenItem[];
  creditNotes: ArOpenItem[];
  invoiceAmounts: Record<string, number>;
  creditApplications: CreditNoteApplicationLine[];
  matchLabels: string[];
  openLoading: boolean;
  openReady: boolean;
  loadRevision: number;
  onAccount: boolean;
  matching: boolean;
  matchReady: boolean;
  expanded: boolean;
  dirty: boolean;
  error?: string;
};

const METHODS: Array<{ id: ReceiptMethod; label: string }> = [
  { id: "CHEQUE", label: "Cheque" },
  { id: "CASH", label: "Cash" },
  { id: "BANK_TRANSFER", label: "Bank" },
  { id: "MPESA", label: "M-Pesa" },
];

const today = () => todayNairobiYmd();

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function blankRow(): ReceiptRow {
  return {
    id: newId(),
    customerId: "",
    customer: null,
    method: "CHEQUE",
    reference: "",
    amount: "",
    invoices: [],
    creditNotes: [],
    invoiceAmounts: {},
    creditApplications: [],
    matchLabels: [],
    openLoading: false,
    openReady: false,
    loadRevision: 0,
    onAccount: false,
    matching: false,
    matchReady: false,
    expanded: false,
    dirty: false,
  };
}

function freshRows(): ReceiptRow[] {
  return [blankRow(), blankRow(), blankRow(), blankRow()];
}

function rowTouched(row: ReceiptRow): boolean {
  return Boolean(row.customerId || row.amount.trim() || row.reference.trim());
}

function referenceTokens(reference: string): string[] {
  return [
    ...new Set(
      reference
        .split(/[\s,;]+/)
        .map((part) => part.trim())
        .filter((part) => part.length >= 3)
    ),
  ];
}

function referencePlaceholder(method: ReceiptMethod): string {
  if (method === "CHEQUE") return "Cheque no.";
  if (method === "MPESA") return "M-Pesa code";
  return "Reference";
}

function matchText(row: ReceiptRow, currency: string, payout: boolean): string {
  if (!row.customerId) return payout ? "Choose a supplier" : "Choose a customer";
  if (row.openLoading && row.invoices.length === 0) return "Loading invoices…";
  const openTotal = sumAmounts(row.invoices.map((invoice) => invoice.outstanding));
  const amount = Number(row.amount);
  const hasAmount = Number.isFinite(amount) && amount > 0;
  if (!hasAmount) {
    if (row.invoices.length === 0) return "No open invoices";
    const count = row.invoices.length === 1 ? "1 open invoice" : `${row.invoices.length} open invoices`;
    return `${count} · ${formatMoney(openTotal, currency)}`;
  }
  if (row.matching && row.matchLabels.length === 0 && !row.dirty) return "Matching invoices…";
  const fromAmounts = row.invoices
    .filter((invoice) => (row.invoiceAmounts[invoice.id] ?? 0) > 0)
    .map((invoice) => invoice.number);
  const labels = row.dirty || fromAmounts.length > 0 ? fromAmounts : row.matchLabels;
  const cash = sumAmounts(Object.values(row.invoiceAmounts));
  const unapplied = roundMoney(amount - cash);
  const applied = labels.length ? labels.join(" · ") : "Nothing matched";
  return unapplied > 0.009 ? `${applied} · unapplied ${formatMoney(unapplied, currency)}` : applied;
}

/** Live "Split X of Y" under the match, so an over-allocation shows before Post is pressed. */
function splitText(row: ReceiptRow, currency: string): { text: string; over: boolean } | null {
  const amount = Number(row.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const applied = sumAmounts(Object.values(row.invoiceAmounts));
  if (applied <= 0) return null;
  return {
    text: `Split ${formatMoney(applied, currency)} of ${formatMoney(amount, currency)}`,
    over: applied > amount + 0.009,
  };
}

function rowProblem(row: ReceiptRow, payout: boolean): string | null {
  if (!row.customerId) return payout ? "Select a supplier." : "Select a customer.";
  const amount = Number(row.amount);
  if (!Number.isFinite(amount) || amount <= 0) return payout ? "Enter the amount paid." : "Enter the amount received.";
  if ((row.method === "CHEQUE" || row.method === "MPESA") && !row.reference.trim()) {
    return row.method === "CHEQUE" ? "Enter the cheque number." : "Enter the M-Pesa code.";
  }
  return settlementProblem({
    amount,
    invoices: row.invoices,
    creditNotes: row.creditNotes,
    invoiceAmounts: row.invoiceAmounts,
    creditApplications: row.creditApplications,
  });
}

function ReceiptLine({
  row,
  index,
  currency,
  onChange,
  onAmountEnter,
  openCustomer,
  onRemove,
  payout,
}: {
  row: ReceiptRow;
  index: number;
  currency: string;
  onChange: (patch: Partial<ReceiptRow>) => void;
  onAmountEnter: () => void;
  openCustomer: boolean;
  onRemove: () => void;
  payout: boolean;
}) {
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const dirtyRef = React.useRef(row.dirty);
  dirtyRef.current = row.dirty;

  React.useEffect(() => {
    if (!row.customerId) return;
    let cancelled = false;
    onChangeRef.current({ openLoading: true, openReady: false, error: undefined });
    (payout ? fetchApReceiptItemsApi : fetchArOpenItemsApi)(row.customerId)
      .then((items) => {
        if (cancelled) return;
        onChangeRef.current({
          openReady: true,
          invoices: items.invoices,
          creditNotes: items.creditNotes,
          openLoading: false,
        });
      })
      .catch((error) => {
        if (!cancelled) {
          onChangeRef.current({
            openLoading: false,
            openReady: false,
            error: (error as Error).message || "Could not load open invoices.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [row.customerId, row.id, row.loadRevision, payout]);

  React.useEffect(() => {
    const amount = Number(row.amount);
    if (!row.customerId || row.dirty || !Number.isFinite(amount) || amount <= 0) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const references = referenceTokens(row.reference);
      onChangeRef.current({ matching: true, matchReady: false });
      (payout ? previewApSettlementApi : previewArSettlementApi)({
        partyId: row.customerId,
        amount,
        ...(references.length ? { reference: row.reference.trim(), references } : {}),
      })
        .then((preview) => {
          if (cancelled || dirtyRef.current) {
            if (!cancelled) onChangeRef.current({ matching: false });
            return;
          }
          const applied = applyPreview(preview);
          onChangeRef.current({
            invoiceAmounts: applied.invoiceAmounts,
            creditApplications: applied.creditApplications,
            matchLabels: [...new Set(preview.invoiceLines.map((line) => line.invoiceNumber).filter(Boolean))],
            matching: false,
            matchReady: true,
            error: undefined,
          });
        })
        .catch((error) => {
          if (!cancelled) {
            onChangeRef.current({
              matching: false,
              matchReady: false,
              error: (error as Error).message || "Could not match this receipt.",
            });
          }
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [row.customerId, row.amount, row.reference, row.dirty, row.id, row.loadRevision, payout]);

  const clearCustomerMatch = (customerId: string) => {
    if (customerId === row.customerId) return;
    onChange({
      customerId,
      customer: customerId ? row.customer : null,
      dirty: false,
      invoiceAmounts: {},
      creditApplications: [],
      invoices: [],
      creditNotes: [],
      matchLabels: [],
      matching: false,
      openLoading: Boolean(customerId),
      error: undefined,
    });
  };

  const split = splitText(row, currency);

  return (
    <>
      <TableRow>
        <TableCell className="w-10 text-muted-foreground">{index + 1}</TableCell>
        <TableCell className="min-w-[220px]">
          <AsyncSearchableSelect
            value={row.customerId}
            onValueChange={clearCustomerMatch}
            onOptionSelect={(option) => onChange({ customer: option, customerId: option?.id ?? row.customerId })}
            loadOptions={payout ? searchApSupplierOptionsApi : searchArCustomerOptionsApi}
            selectedOption={row.customer}
            placeholder={payout ? "Supplier" : "Customer"}
            searchPlaceholder="Type name, code, phone, or email"
            emptyMessage={payout ? "No suppliers found." : "No customers found."}
            recentStorageKey={payout ? "lookup:recent-suppliers" : "lookup:recent-customers"}
            triggerClassName="h-9 min-h-9 py-1"
            openSignal={openCustomer ? row.id : undefined}
          />
        </TableCell>
        <TableCell className="w-36">
          <select
            aria-label={`Method ${index + 1}`}
            className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={row.method}
            onChange={(event) => onChange({ method: event.target.value as ReceiptMethod, error: undefined })}
          >
            {METHODS.map((method) => (
              <option key={method.id} value={method.id}>
                {method.label}
              </option>
            ))}
          </select>
        </TableCell>
        <TableCell className="w-40">
          <Input
            aria-label={`Reference ${index + 1}`}
            className="h-9"
            placeholder={referencePlaceholder(row.method)}
            value={row.reference}
            onChange={(event) => onChange({ reference: event.target.value, dirty: false, matching: Number(row.amount) > 0, error: undefined })}
          />
        </TableCell>
        <TableCell className="w-36">
          <Input
            aria-label={`Amount ${index + 1}`}
            type="number"
            min="0"
            step="0.01"
            className="h-9"
            placeholder="Amount"
            value={row.amount}
            onChange={(event) => {
              const next = event.target.value;
              const amount = Number(next);
              const cleared = !Number.isFinite(amount) || amount <= 0;
              onChange({
                amount: next,
                dirty: false,
                error: undefined,
                matching: !cleared,
                ...(cleared ? { invoiceAmounts: {}, creditApplications: [], matchLabels: [], matching: false } : {}),
              });
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              onAmountEnter();
            }}
          />
        </TableCell>
        <TableCell className="min-w-[220px]">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs leading-5 text-muted-foreground">{matchText(row, currency, payout)}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 px-2"
              disabled={!row.customerId}
              onClick={() => onChange({ expanded: !row.expanded })}
            >
              {row.expanded ? "Hide split" : "Edit split"}
            </Button>
          </div>
          {split ? (
            <p className={`mt-1 text-xs ${split.over ? "text-destructive" : "text-muted-foreground"}`}>
              {split.over ? `${split.text}. More than the amount ${payout ? "paid" : "received"}.` : split.text}
            </p>
          ) : null}
          {row.openReady && !row.matching && (row.matchReady || row.dirty) && Number(row.amount) > 0 && sumAmounts(Object.values(row.invoiceAmounts)) <= 0 ? <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" aria-label={`Record line ${index + 1} on account`} checked={row.onAccount} onChange={(event) => onChange({ onAccount: event.target.checked, error: undefined })} />Record on account (unapplied)</label> : null}
          {row.error ? <div className="mt-1 text-xs text-destructive"><p>{row.error}</p><Button type="button" size="sm" variant="ghost" onClick={() => onChange({ loadRevision: row.loadRevision + 1, dirty: false, matching: Number(row.amount) > 0, error: undefined })}>Retry matching</Button></div> : null}
        </TableCell>
        <TableCell><Button type="button" variant="ghost" size="sm" aria-label={`Remove line ${index + 1}`} onClick={onRemove}>Remove</Button></TableCell>
      </TableRow>
      {row.expanded ? (
        <TableRow>
          <TableCell colSpan={7} className="bg-muted/30">
            <div className="grid gap-2 md:grid-cols-2">
              <div className="max-h-48 divide-y overflow-auto rounded border bg-background" data-arrow-nav="">
                {row.invoices.length === 0 ? (
                  <p className="p-2 text-xs text-muted-foreground">
                    {row.openLoading ? "Loading invoices…" : "No open invoices"}
                  </p>
                ) : (
                  row.invoices.map((invoice) => (
                    <div key={invoice.id} className="flex items-center justify-between gap-2 p-2 text-xs">
                      <span className="truncate">
                        {invoice.number} · {formatMoney(invoice.outstanding, currency)}
                        {creditsOnInvoice(row.creditApplications, invoice.id) > 0
                          ? ` · credit ${formatMoney(creditsOnInvoice(row.creditApplications, invoice.id), currency)}`
                          : ""}
                      </span>
                      <Input
                        data-arrow-field="apply-invoice"
                        type="number"
                        aria-label={`Apply to ${invoice.number}`}
                        className="h-7 w-24"
                        value={row.invoiceAmounts[invoice.id] ?? ""}
                        onChange={(event) =>
                          onChange({
                            dirty: true,
                            matching: false,
                            error: undefined,
                            invoiceAmounts: {
                              ...row.invoiceAmounts,
                              [invoice.id]: Number(event.target.value) || 0,
                            },
                          })
                        }
                      />
                    </div>
                  ))
                )}
              </div>
              <div className="max-h-48 divide-y overflow-auto rounded border bg-background" data-arrow-nav="">
                {row.creditNotes.length === 0 ? (
                  <p className="p-2 text-xs text-muted-foreground">No open credit notes</p>
                ) : (
                  row.creditNotes.map((credit) => (
                    <div key={credit.id} className="flex items-center justify-between gap-2 p-2 text-xs">
                      <span className="truncate">
                        {credit.number} · {formatMoney(credit.outstanding, currency)}
                      </span>
                      <Input
                        data-arrow-field="apply-credit"
                        type="number"
                        aria-label={`Apply ${credit.number}`}
                        className="h-7 w-24"
                        value={creditUsed(row.creditApplications, credit.id) || ""}
                        onChange={(event) =>
                          onChange({
                            dirty: true,
                            matching: false,
                            error: undefined,
                            creditApplications: scaleCreditNote(
                              row.creditApplications,
                              credit.id,
                              Number(event.target.value) || 0
                            ),
                          })
                        }
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

export function ReceiptCollectionGrid({ payout = false }: { payout?: boolean }) {
  const currency = useBaseCurrency();
  const [bankAccounts, setBankAccounts] = React.useState<Array<{ id: string; name: string }>>([]);
  const [bankAccountId, setBankAccountId] = React.useState("");
  const [depositDate, setDepositDate] = React.useState(today());
  const [rows, setRows] = React.useState<ReceiptRow[]>(() => freshRows());
  const [posting, setPosting] = React.useState(false);
  const [focusRowId, setFocusRowId] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetchBankAccountsApi()
      .then((accounts) => setBankAccounts(accounts.map((account) => ({ id: account.id, name: account.name }))))
      .catch(() => setBankAccounts([]));
  }, []);

  React.useEffect(() => {
    if (!focusRowId) return;
    setFocusRowId(null);
  }, [focusRowId]);

  const updateRow = (id: string, patch: Partial<ReceiptRow>) => {
    setRows((current) => current.map((row) => {
      if (row.id !== id) return row;
      const changedMatch = (patch.customerId !== undefined && patch.customerId !== row.customerId) || (patch.amount !== undefined && patch.amount !== row.amount) || (patch.reference !== undefined && patch.reference !== row.reference);
      const changedMethod = patch.method !== undefined && patch.method !== row.method;
      return { ...row, ...(changedMatch || changedMethod ? { onAccount: false } : {}), ...(changedMatch ? { matchReady: false } : {}), ...patch };
    }));
  };

  const startNextLine = (row: ReceiptRow) => {
    if (!rowTouched(row)) return;
    const index = rows.findIndex((item) => item.id === row.id);
    const following = index >= 0 ? rows[index + 1] : undefined;
    if (following && !rowTouched(following)) {
      setFocusRowId(following.id);
      return;
    }
    const next = blankRow();
    setRows((current) => {
      const at = current.findIndex((item) => item.id === row.id);
      if (at < 0) return [...current, next];
      const copy = [...current];
      copy.splice(at + 1, 0, next);
      return copy;
    });
    setFocusRowId(next.id);
  };

  const batchTotal = sumAmounts(
    rows.filter(rowTouched).map((row) => {
      const amount = Number(row.amount);
      return Number.isFinite(amount) ? amount : 0;
    })
  );

  const postBatch = async () => {
    const ready = rows.filter(rowTouched);
    if (!ready.length) {
      toast.error("Add at least one payment.");
      return;
    }
    if (!bankAccountId) {
      toast.error("Select the bank account for this batch.");
      return;
    }
    if (!depositDate) {
      toast.error("Enter the deposit date.");
      return;
    }
    setPosting(true);
    const remaining: ReceiptRow[] = [];
    let posted = 0;
    let failed = false;
    for (const row of rows) {
      if (!rowTouched(row)) {
        remaining.push(row);
        continue;
      }
      const problem = row.openLoading || row.matching || !row.openReady || (!row.dirty && !row.matchReady) ? "Load open invoices successfully before posting. Use Retry matching if loading failed." : rowProblem(row, payout) || (sumAmounts(Object.values(row.invoiceAmounts)) <= 0 && !row.onAccount ? "Choose invoices or select Record on account for an unapplied amount." : null);
      if (problem) {
        failed = true;
        remaining.push({ ...row, error: problem, expanded: true });
        continue;
      }
      try {
        const reference = row.reference.trim();
        await (payout ? createBatchApPaymentApi : createArPaymentApi)({
          ...(payout ? { payeeName: row.customer?.label ?? "" } : {}),
          clientRequestId: row.id,
          customerId: row.customerId,
          amount: Number(row.amount),
          date: depositDate,
          bankAccountId,
          paymentMethod: row.method,
          chequeNumber: row.method === "CHEQUE" ? reference : undefined,
          chequeDate: row.method === "CHEQUE" ? depositDate : undefined,
          mpesaTransactionNo: row.method === "MPESA" ? reference : undefined,
          reference: row.method === "BANK_TRANSFER" || row.method === "CASH" ? reference || undefined : undefined,
          allocations: Object.entries(row.invoiceAmounts)
            .filter(([, value]) => value > 0)
            .map(([documentId, value]) => ({ documentId, amount: roundMoney(value) })),
          creditNoteApplications: row.creditApplications
            .filter((line) => line.amount > 0)
            .map((line) => ({
              creditNoteId: line.creditNoteId,
              invoiceId: line.invoiceId,
              amount: roundMoney(line.amount),
            })),
        });
        posted += 1;
      } catch (error) {
        failed = true;
        remaining.push({
          ...row,
          error: (error as Error).message || "Could not confirm this receipt. Retry this same row to recover its result.",
          expanded: true,
        });
      }
    }
    setPosting(false);
    if (posted) {
      toast.success(`${posted} ${payout ? "payout(s)" : "receipt(s)"} posted.`);
    }
    if (failed) {
      const blanks = remaining.some((row) => !rowTouched(row)) ? remaining : [...remaining, blankRow()];
      setRows(blanks);
      return;
    }
    setRows(freshRows());
  };

  return (
    <fieldset disabled={posting} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
        <div className="space-y-2">
          <Label>Bank account</Label>
          <SearchableSelect
            value={bankAccountId}
            onValueChange={setBankAccountId}
            options={bankAccounts.map((account) => ({ id: account.id, label: account.name }))}
            placeholder={payout ? "Payment account" : "Deposit account"}
            searchPlaceholder="Type to search bank account"
          />
        </div>
        <div className="space-y-2">
          <Label>{payout ? "Payment date" : "Deposit date"}</Label>
          <Input type="date" value={depositDate} onChange={(event) => setDepositDate(event.target.value)} />
        </div>
        <p className="pb-2 text-sm text-muted-foreground">
          Batch total <span className="font-medium text-foreground">{formatMoney(batchTotal, currency)}</span>
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Enter on the amount starts the next line. Choosing a {payout ? "supplier" : "customer"} loads open invoices. A matching reference is preferred; otherwise open invoices are suggested. Reference matching is optional. Review or edit the split before posting. If no invoice should be settled, select Record on account to keep the amount unapplied.
      </p>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>{payout ? "Supplier" : "Customer"}</TableHead>
              <TableHead className="w-36">Method</TableHead>
              <TableHead className="w-40">Reference</TableHead>
              <TableHead className="w-36">Amount</TableHead>
              <TableHead>Matched invoices</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <ReceiptLine
                key={row.id}
                row={row}
                index={index}
                currency={currency}
                onChange={(patch) => updateRow(row.id, patch)}
                onAmountEnter={() => startNextLine(row)}
                openCustomer={focusRowId === row.id}
                payout={payout}
                onRemove={() => setRows(current => current.length === 1 ? [blankRow()] : current.filter(item => item.id !== row.id))}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, blankRow()])}>
          Add line
        </Button>
        <Button type="button" onClick={postBatch} disabled={posting}>
          {posting ? "Posting…" : payout ? "Post payouts" : "Post receipts"}
        </Button>
      </div>
    </fieldset>
  );
}
