"use client";

import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createArPaymentApi, fetchArOpenItemsApi, previewArSettlementApi, searchArCustomerOptionsApi, createBatchApPaymentApi, fetchApReceiptItemsApi, previewApSettlementApi, searchApSupplierOptionsApi } from "@/lib/api/payments";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import type { PartyLookupOption } from "@/lib/api/parties";
import {
  applyPreview,
  roundMoney,
  sumAmounts,
} from "@/lib/ar/settlement-edit";
import { formatMoney } from "@/lib/money";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import type { ArOpenItem, CreditNoteApplicationLine } from "@/lib/types/ar";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type ReceiptMethod = "CHEQUE" | "CASH" | "BANK_TRANSFER" | "MPESA";

type ReceiptRow = {
  id: string;
  date: string;
  customerId: string;
  customer: PartyLookupOption | null;
  method: ReceiptMethod;
  reference: string;
  description: string;
  amount: string;
  invoices: ArOpenItem[];
  creditNotes: ArOpenItem[];
  invoiceAmounts: Record<string, number>;
  creditApplications: CreditNoteApplicationLine[];
  matchLabels: string[];
  openLoading: boolean;
  openReady: boolean;
  loadRevision: number;
  matching: boolean;
  matchReady: boolean;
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

const cellInput = "h-7 min-h-7 rounded-sm px-1.5 text-xs";
const cellSelect = "flex h-7 w-full rounded-sm border border-input bg-background px-1.5 text-xs";

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function blankRow(): ReceiptRow {
  return {
    id: newId(),
    date: today(),
    customerId: "",
    customer: null,
    method: "CHEQUE",
    reference: "",
    description: "",
    amount: "",
    invoices: [],
    creditNotes: [],
    invoiceAmounts: {},
    creditApplications: [],
    matchLabels: [],
    openLoading: false,
    openReady: false,
    loadRevision: 0,
    matching: false,
    matchReady: false,
    dirty: false,
  };
}

function blankRows(count: number): ReceiptRow[] {
  const n = Math.max(1, Math.min(50, Math.floor(count) || 1));
  return Array.from({ length: n }, () => blankRow());
}

function freshRows(): ReceiptRow[] {
  return blankRows(8);
}

function rowTouched(row: ReceiptRow): boolean {
  return Boolean(row.customerId || row.amount.trim() || row.reference.trim() || row.description.trim());
}

type ReceiptDraftLine = {
  id: string;
  date: string;
  customerId: string;
  customer: PartyLookupOption | null;
  method: ReceiptMethod;
  reference: string;
  description: string;
  amount: string;
};

type ReceiptDraft = {
  v: 1;
  bankAccountId: string;
  addCount: string;
  rows: ReceiptDraftLine[];
};

function draftStorageKey(payout: boolean): string {
  return payout ? "erp.collect-receipts.draft.ap" : "erp.collect-receipts.draft.ar";
}

function draftLineFromRow(row: ReceiptRow): ReceiptDraftLine {
  return {
    id: row.id,
    date: row.date || today(),
    customerId: row.customerId,
    customer: row.customer,
    method: row.method,
    reference: row.reference,
    description: row.description,
    amount: row.amount,
  };
}

function rowFromDraftLine(line: ReceiptDraftLine): ReceiptRow {
  const base = blankRow();
  const method = METHODS.some((item) => item.id === line.method) ? line.method : base.method;
  return {
    ...base,
    id: line.id || newId(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(line.date) ? line.date : today(),
    customerId: typeof line.customerId === "string" ? line.customerId : "",
    customer: line.customer && typeof line.customer === "object" ? line.customer : null,
    method,
    reference: typeof line.reference === "string" ? line.reference : "",
    description: typeof line.description === "string" ? line.description : "",
    amount: typeof line.amount === "string" ? line.amount : "",
  };
}

function readReceiptDraft(payout: boolean): ReceiptDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(draftStorageKey(payout));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReceiptDraft>;
    if (parsed?.v !== 1 || !Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;
    return {
      v: 1,
      bankAccountId: typeof parsed.bankAccountId === "string" ? parsed.bankAccountId : "",
      addCount: typeof parsed.addCount === "string" && parsed.addCount.trim() ? parsed.addCount : "5",
      rows: parsed.rows.slice(0, 200).map((line) => draftLineFromRow(rowFromDraftLine(line as ReceiptDraftLine))),
    };
  } catch {
    return null;
  }
}

function writeReceiptDraft(
  payout: boolean,
  draft: { bankAccountId: string; addCount: string; rows: ReceiptRow[] }
): void {
  if (typeof window === "undefined") return;
  try {
    const rows = draft.rows.map(draftLineFromRow);
    const meaningful =
      Boolean(draft.bankAccountId) ||
      rows.some((row) => row.customerId || row.amount.trim() || row.reference.trim() || row.description.trim()) ||
      rows.length !== 8;
    if (!meaningful) {
      window.localStorage.removeItem(draftStorageKey(payout));
      return;
    }
    const payload: ReceiptDraft = {
      v: 1,
      bankAccountId: draft.bankAccountId,
      addCount: draft.addCount,
      rows,
    };
    window.localStorage.setItem(draftStorageKey(payout), JSON.stringify(payload));
  } catch {
    // Ignore quota / private-mode failures; posting still works.
  }
}

function clearReceiptDraft(payout: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(draftStorageKey(payout));
  } catch {
    // ignore
  }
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
  if (method === "MPESA") return "M-Pesa code (optional)";
  return "Reference";
}

function rowProblem(row: ReceiptRow, payout: boolean): string | null {
  if (!row.customerId) return payout ? "Select a supplier." : "Select a customer.";
  if (!row.date) return "Enter the date.";
  const amount = Number(row.amount);
  if (!Number.isFinite(amount) || amount <= 0) return payout ? "Enter the amount paid." : "Enter the amount received.";
  if (row.method === "CHEQUE" && !row.reference.trim()) {
    return "Enter the cheque number.";
  }
  return null;
}

function ReceiptLine({
  row,
  index,
  onChange,
  onAmountEnter,
  openCustomer,
  onRemove,
  payout,
}: {
  row: ReceiptRow;
  index: number;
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

  // Silent open-invoice load + settlement preview — balances clear on post without a match UI.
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

  return (
    <TableRow className="[&_td]:py-0.5 [&_td]:px-1.5">
      <TableCell className="w-8 text-muted-foreground">{index + 1}</TableCell>
      <TableCell className="w-[7.5rem]">
        <Input
          aria-label={`Date ${index + 1}`}
          type="date"
          className={cellInput}
          value={row.date}
          onChange={(event) => onChange({ date: event.target.value, error: undefined })}
        />
      </TableCell>
      <TableCell className="w-36 max-w-[9rem]">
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
          triggerClassName="h-7 min-h-7 gap-1 px-1.5 py-0 text-xs"
          openSignal={openCustomer ? row.id : undefined}
        />
      </TableCell>
      <TableCell className="w-28">
        <select
          aria-label={`Method ${index + 1}`}
          className={cellSelect}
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
      <TableCell className="w-32">
        <Input
          aria-label={`Reference ${index + 1}`}
          className={cellInput}
          placeholder={referencePlaceholder(row.method)}
          value={row.reference}
          onChange={(event) => onChange({ reference: event.target.value, dirty: false, matching: Number(row.amount) > 0, error: undefined })}
        />
      </TableCell>
      <TableCell className="w-28 max-w-[7rem]">
        <Input
          aria-label={`Description ${index + 1}`}
          className={cellInput}
          placeholder="Description"
          value={row.description}
          onChange={(event) => onChange({ description: event.target.value, error: undefined })}
        />
      </TableCell>
      <TableCell className="w-28">
        <Input
          aria-label={`Amount ${index + 1}`}
          type="number"
          min="0"
          step="0.01"
          className={cellInput}
          placeholder="Deposit"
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
      <TableCell className="w-14">
        <Button type="button" variant="ghost" size="sm" className="h-7 px-1.5 text-xs" aria-label={`Remove line ${index + 1}`} onClick={onRemove}>
          Remove
        </Button>
        {row.error ? (
          <div className="mt-0.5 text-[11px] leading-tight text-destructive">
            <p>{row.error}</p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-1 text-[11px]"
              onClick={() => onChange({ loadRevision: row.loadRevision + 1, dirty: false, matching: Number(row.amount) > 0, error: undefined })}
            >
              Retry
            </Button>
          </div>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

export function ReceiptCollectionGrid({ payout = false }: { payout?: boolean }) {
  const currency = useBaseCurrency();
  const restored = React.useMemo(() => readReceiptDraft(payout), [payout]);
  const [bankAccounts, setBankAccounts] = React.useState<Array<{ id: string; name: string }>>([]);
  const [bankAccountId, setBankAccountId] = React.useState(() => restored?.bankAccountId ?? "");
  const [rows, setRows] = React.useState<ReceiptRow[]>(() =>
    restored?.rows?.length ? restored.rows.map(rowFromDraftLine) : freshRows()
  );
  const [posting, setPosting] = React.useState(false);
  const [focusRowId, setFocusRowId] = React.useState<string | null>(null);
  const [matchHintOpen, setMatchHintOpen] = React.useState(false);
  const [addCount, setAddCount] = React.useState(() => restored?.addCount ?? "5");
  const skipNextDraftSave = React.useRef(Boolean(restored));

  React.useEffect(() => {
    fetchBankAccountsApi()
      .then((accounts) => setBankAccounts(accounts.map((account) => ({ id: account.id, name: account.name }))))
      .catch(() => setBankAccounts([]));
  }, []);

  React.useEffect(() => {
    if (!focusRowId) return;
    setFocusRowId(null);
  }, [focusRowId]);

  React.useEffect(() => {
    if (skipNextDraftSave.current) {
      skipNextDraftSave.current = false;
      return;
    }
    const handle = window.setTimeout(() => {
      writeReceiptDraft(payout, { bankAccountId, addCount, rows });
    }, 250);
    return () => window.clearTimeout(handle);
  }, [payout, bankAccountId, addCount, rows]);

  const updateRow = (id: string, patch: Partial<ReceiptRow>) => {
    setRows((current) => current.map((row) => {
      if (row.id !== id) return row;
      const changedMatch =
        (patch.customerId !== undefined && patch.customerId !== row.customerId) ||
        (patch.amount !== undefined && patch.amount !== row.amount) ||
        (patch.reference !== undefined && patch.reference !== row.reference);
      return { ...row, ...(changedMatch ? { matchReady: false } : {}), ...patch };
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
    setPosting(true);
    const remaining: ReceiptRow[] = [];
    let posted = 0;
    let failed = false;
    for (const row of rows) {
      if (!rowTouched(row)) {
        remaining.push(row);
        continue;
      }
      const problem = rowProblem(row, payout);
      if (problem) {
        failed = true;
        remaining.push({ ...row, error: problem });
        continue;
      }
      try {
        const reference = row.reference.trim();
        const description = row.description.trim();
        // Prefer silent preview allocations when ready; otherwise post empty and let AR auto-clear open balances.
        const allocations =
          row.matchReady && !row.dirty
            ? Object.entries(row.invoiceAmounts)
                .filter(([, value]) => value > 0)
                .map(([documentId, value]) => ({ documentId, amount: roundMoney(value) }))
            : [];
        const creditNoteApplications =
          row.matchReady && !row.dirty
            ? row.creditApplications
                .filter((line) => line.amount > 0)
                .map((line) => ({
                  creditNoteId: line.creditNoteId,
                  invoiceId: line.invoiceId,
                  amount: roundMoney(line.amount),
                }))
            : [];
        await (payout ? createBatchApPaymentApi : createArPaymentApi)({
          ...(payout ? { payeeName: row.customer?.label ?? "" } : {}),
          clientRequestId: row.id,
          customerId: row.customerId,
          amount: Number(row.amount),
          date: row.date,
          bankAccountId,
          paymentMethod: row.method,
          chequeNumber: row.method === "CHEQUE" ? reference : undefined,
          chequeDate: row.method === "CHEQUE" ? row.date : undefined,
          mpesaTransactionNo: row.method === "MPESA" ? reference || undefined : undefined,
          reference:
            row.method === "BANK_TRANSFER" || row.method === "CASH"
              ? reference || undefined
              : undefined,
          memo: description || undefined,
          allocations,
          creditNoteApplications,
        });
        posted += 1;
      } catch (error) {
        failed = true;
        remaining.push({
          ...row,
          error: (error as Error).message || "Could not confirm this receipt. Retry this same row to recover its result.",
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
    clearReceiptDraft(payout);
    setRows(freshRows());
  };

  const addLines = () => {
    const count = Math.max(1, Math.min(50, Number(addCount) || 1));
    setRows((current) => [...current, ...blankRows(count)]);
  };

  return (
    <fieldset disabled={posting} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-xs text-muted-foreground">
            Batch total <span className="font-medium text-foreground">{formatMoney(batchTotal, currency)}</span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-1.5 text-xs text-muted-foreground"
            onClick={() => setMatchHintOpen(true)}
          >
            <CircleHelp className="h-3.5 w-3.5" />
            Matching
          </Button>
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 text-[11px] text-muted-foreground">Bank</span>
          <SearchableSelect
            value={bankAccountId}
            onValueChange={setBankAccountId}
            options={bankAccounts.map((account) => ({ id: account.id, label: account.name }))}
            placeholder={payout ? "Payment account" : "Deposit account"}
            searchPlaceholder="Type to search bank account"
            className="w-44 sm:w-56"
            triggerClassName="h-8 px-2 text-xs"
          />
        </div>
      </div>
      <div className="rounded-md border">
        <Table searchable={false} sortable={false} className="text-xs">
          <TableHeader>
            <TableRow className="[&_th]:h-7 [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-[11px] [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal">
              <TableHead className="w-8">#</TableHead>
              <TableHead className="w-[7.5rem]">Date</TableHead>
              <TableHead className="w-36">Account</TableHead>
              <TableHead className="w-28">Method</TableHead>
              <TableHead className="w-32">Reference</TableHead>
              <TableHead className="w-28">Description</TableHead>
              <TableHead className="w-28">{payout ? "Payment" : "Deposit"}</TableHead>
              <TableHead className="w-14" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <ReceiptLine
                key={row.id}
                row={row}
                index={index}
                onChange={(patch) => updateRow(row.id, patch)}
                onAmountEnter={() => startNextLine(row)}
                openCustomer={focusRowId === row.id}
                payout={payout}
                onRemove={() => setRows((current) => (current.length === 1 ? [blankRow()] : current.filter((item) => item.id !== row.id)))}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Input
            aria-label="Lines to add"
            type="number"
            min={1}
            max={50}
            className="h-8 w-14 px-1.5 text-xs"
            value={addCount}
            onChange={(event) => setAddCount(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addLines();
            }}
          />
          <Button type="button" variant="outline" size="sm" onClick={addLines}>
            Add lines
          </Button>
        </div>
        <Button type="button" size="sm" onClick={postBatch} disabled={posting}>
          {posting ? "Posting…" : payout ? "Post payouts" : "Post receipts"}
        </Button>
      </div>

      <Dialog.Root open={matchHintOpen} onOpenChange={setMatchHintOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content
            className={cn(
              "fixed left-[50%] top-[50%] z-50 grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-3 border bg-background p-5 shadow-lg duration-200 rounded-lg",
              "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
            )}
          >
            <Dialog.Title className="text-base font-semibold">How invoice matching works</Dialog.Title>
            <Dialog.Description asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  On post, each receipt is applied to that customer&apos;s open invoices automatically in the background. A matching reference is preferred when you enter one; otherwise open invoices are suggested and cleared in order.
                </p>
                <p>
                  You do not need to pick invoices here. If a receipt needs a different split later, open it from AR payments and match manually there.
                </p>
              </div>
            </Dialog.Description>
            <div className="flex justify-end pt-1">
              <Button type="button" size="sm" onClick={() => setMatchHintOpen(false)}>
                Got it
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </fieldset>
  );
}
