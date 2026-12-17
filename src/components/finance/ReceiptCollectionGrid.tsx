"use client";

import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  PAYMENT_BATCH_CHUNK,
  postPaymentBatchApi,
  searchArCustomerOptionsApi,
  searchApSupplierOptionsApi,
  type PaymentBatchResult,
} from "@/lib/api/payments";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import type { PartyLookupOption } from "@/lib/api/parties";
import { roundMoney, sumAmounts } from "@/lib/ar/settlement-edit";
import { formatMoney } from "@/lib/money";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ColumnResizeHandle, useResizableColumns } from "@/components/ui/resizable-columns";

type ReceiptMethod = "CHEQUE" | "CASH" | "BANK_TRANSFER" | "MPESA";

type ReceiptRow = {
  id: string;
  date: string;
  customerId: string;
  customer: PartyLookupOption | null;
  method: ReceiptMethod;
  reference: string;
  description: string;
  /** Bank in (normal receipt). Mutually exclusive with payment on a line. */
  deposit: string;
  /** Bank out (cancel a mistaken deposit for the same customer). */
  payment: string;
  error?: string;
};

/** Grid columns that keep keyboard focus when ↑ / ↓ / Enter moves between lines. */
type GridColumn = "date" | "party" | "method" | "reference" | "description" | "deposit" | "payment";

const METHODS: Array<{ id: ReceiptMethod; label: string }> = [
  { id: "CHEQUE", label: "Cheque" },
  { id: "CASH", label: "Cash" },
  { id: "BANK_TRANSFER", label: "Bank" },
  { id: "MPESA", label: "M-Pesa" },
];

const today = () => todayNairobiYmd();

/** Default column widths (px). Users can drag header edges to change them, Excel-style. */
const DEFAULT_COLUMN_WIDTHS = {
  index: 32,
  date: 136,
  party: 280,
  method: 104,
  reference: 140,
  description: 180,
  deposit: 120,
  payment: 120,
  actions: 72,
};
type ColumnKey = keyof typeof DEFAULT_COLUMN_WIDTHS;

const cellInput = "h-7 min-h-7 rounded-sm px-1.5 text-xs";
const cellSelect = "flex h-7 w-full rounded-sm border border-input bg-background px-1.5 text-xs";

/** Where the allocation board for a posted batch lives. */
export function batchAllocationHref(payout: boolean, batchNumber: string): string {
  const base = payout ? "/ap/payments/pay/allocate" : "/ar/receipts/allocate";
  return `${base}?batch=${encodeURIComponent(batchNumber)}`;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** RB-20261214-K7Q2 (receipts) / PB-… (payouts) when the cashier leaves Batch no. blank. */
export function generateBatchNumber(payout: boolean): string {
  const day = today().replace(/-/g, "");
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "0");
  return `${payout ? "PB" : "RB"}-${day}-${suffix}`;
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
    deposit: "",
    payment: "",
  };
}

function freshRows(): ReceiptRow[] {
  return [blankRow()];
}

function rowTouched(row: ReceiptRow): boolean {
  return Boolean(
    row.customerId || row.deposit.trim() || row.payment.trim() || row.reference.trim() || row.description.trim()
  );
}

function rowEntry(row: ReceiptRow): { side: "deposit" | "payment"; amount: number } | null {
  const deposit = Number(row.deposit);
  const payment = Number(row.payment);
  const hasDeposit = Number.isFinite(deposit) && deposit > 0;
  const hasPayment = Number.isFinite(payment) && payment > 0;
  if (hasDeposit && hasPayment) return null;
  if (hasDeposit) return { side: "deposit", amount: deposit };
  if (hasPayment) return { side: "payment", amount: payment };
  return null;
}

type ReceiptDraftLine = Omit<ReceiptRow, "error">;

type ReceiptDraft = {
  v: 3;
  bankAccountId: string;
  batchNumber: string;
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
    deposit: row.deposit,
    payment: row.payment,
  };
}

function rowFromDraftLine(line: ReceiptDraftLine & { amount?: string }): ReceiptRow {
  const base = blankRow();
  const method = METHODS.some((item) => item.id === line.method) ? line.method : base.method;
  const legacyAmount = typeof line.amount === "string" ? line.amount : "";
  return {
    ...base,
    id: line.id || newId(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(line.date) ? line.date : today(),
    customerId: typeof line.customerId === "string" ? line.customerId : "",
    customer: line.customer && typeof line.customer === "object" ? line.customer : null,
    method,
    reference: typeof line.reference === "string" ? line.reference : "",
    description: typeof line.description === "string" ? line.description : "",
    deposit: typeof line.deposit === "string" ? line.deposit : legacyAmount,
    payment: typeof line.payment === "string" ? line.payment : "",
  };
}

function readReceiptDraft(payout: boolean): { bankAccountId: string; batchNumber: string; rows: ReceiptRow[] } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(draftStorageKey(payout));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      v?: number;
      bankAccountId?: string;
      batchNumber?: string;
      rows?: unknown[];
    };
    if (![1, 2, 3].includes(parsed.v ?? 0) || !Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;
    const rows = parsed.rows.slice(0, 200).map((line) => rowFromDraftLine(line as ReceiptDraftLine));
    return {
      bankAccountId: typeof parsed.bankAccountId === "string" ? parsed.bankAccountId : "",
      batchNumber: typeof parsed.batchNumber === "string" ? parsed.batchNumber : "",
      // Old drafts seeded 8 blank lines — collapse empty restores to one starter row.
      rows: rows.some(rowTouched) ? rows : [blankRow()],
    };
  } catch {
    return null;
  }
}

function writeReceiptDraft(
  payout: boolean,
  draft: { bankAccountId: string; batchNumber: string; rows: ReceiptRow[] }
): void {
  if (typeof window === "undefined") return;
  try {
    const meaningful =
      Boolean(draft.bankAccountId) ||
      Boolean(draft.batchNumber.trim()) ||
      draft.rows.length > 1 ||
      draft.rows.some(rowTouched);
    if (!meaningful) {
      window.localStorage.removeItem(draftStorageKey(payout));
      return;
    }
    const payload: ReceiptDraft = {
      v: 3,
      bankAccountId: draft.bankAccountId,
      batchNumber: draft.batchNumber,
      rows: draft.rows.map(draftLineFromRow),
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

/** What M-Pesa lines say in Description unless the user types something else. */
export const MPESA_DESCRIPTION = "TILL - RECEIPT";

/**
 * Description after the method changes: M-Pesa fills an empty description with TILL - RECEIPT, and
 * leaving M-Pesa clears it if it is still that text. Anything the user typed is kept.
 */
export function descriptionForMethod(description: string, from: ReceiptMethod, to: ReceiptMethod): string {
  if (to === "MPESA" && !description.trim()) return MPESA_DESCRIPTION;
  if (from === "MPESA" && to !== "MPESA" && description.trim() === MPESA_DESCRIPTION) return "";
  return description;
}

function referencePlaceholder(method: ReceiptMethod): string {
  if (method === "CHEQUE") return "Cheque no.";
  if (method === "MPESA") return "M-Pesa code (optional)";
  return "Reference";
}

function rowProblem(row: ReceiptRow, payout: boolean): string | null {
  if (!row.customerId) return payout ? "Select a supplier." : "Select a customer.";
  if (!row.date) return "Enter the date.";
  const entry = rowEntry(row);
  if (!entry) {
    if (row.deposit.trim() && row.payment.trim()) return "Enter either Deposit or Payment on a line, not both.";
    return "Enter a Deposit or Payment amount.";
  }
  if (row.method === "CHEQUE" && !row.reference.trim()) {
    return "Enter the cheque number.";
  }
  return null;
}

/** Focus the control inside one grid cell (input, select, or the party picker trigger). */
function focusGridCell(container: HTMLElement | null, rowId: string, column: GridColumn): boolean {
  if (!container) return false;
  const row = Array.from(container.querySelectorAll<HTMLElement>("[data-row-id]")).find(
    (element) => element.dataset.rowId === rowId
  );
  const control = row?.querySelector<HTMLElement>(`[data-col="${column}"] :is(input, select, button)`);
  if (!control) return false;
  control.focus();
  if (control instanceof HTMLInputElement && control.type !== "date") {
    try {
      control.select();
    } catch {
      // number inputs in some browsers refuse select(); focus is enough.
    }
  }
  control.scrollIntoView?.({ block: "nearest" });
  return true;
}

function ReceiptLine({
  row,
  index,
  onChange,
  onMove,
  onRemove,
  payout,
}: {
  row: ReceiptRow;
  index: number;
  onChange: (patch: Partial<ReceiptRow>) => void;
  /** ↓ / Enter → next line (added when this is the last); ↑ → previous line. Focus stays in `column`. */
  onMove: (direction: 1 | -1, column: GridColumn) => void;
  onRemove: () => void;
  payout: boolean;
}) {
  const navKeyDown = (column: GridColumn) => (event: React.KeyboardEvent<HTMLElement>) => {
    const isSelect = event.currentTarget.tagName === "SELECT";
    if (event.key === "Enter") {
      event.preventDefault();
      onMove(1, column);
      return;
    }
    // Native <select> uses the arrows to change its option — only Enter moves lines there.
    if (isSelect) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      onMove(1, column);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      onMove(-1, column);
    }
  };

  const amountCell = (side: "deposit" | "payment") => {
    const label = side === "deposit" ? "Deposit" : "Payment";
    return (
      <TableCell data-col={side}>
        <Input
          aria-label={`${label} ${index + 1}`}
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          className={cn(cellInput, "text-right tabular-nums")}
          placeholder={label}
          value={row[side]}
          onChange={(event) => {
            const next = event.target.value;
            const other = side === "deposit" ? "payment" : "deposit";
            onChange({ [side]: next, [other]: next.trim() ? "" : row[other], error: undefined });
          }}
          onKeyDown={navKeyDown(side)}
        />
      </TableCell>
    );
  };

  return (
    <>
      <TableRow
        data-row-id={row.id}
        className={cn("[&_td]:px-1.5 [&_td]:py-0.5", row.error && "bg-destructive/5 hover:bg-destructive/10")}
      >
        <TableCell className="text-muted-foreground tabular-nums">{index + 1}</TableCell>
        <TableCell data-col="date">
          <Input
            aria-label={`Date ${index + 1}`}
            type="date"
            className={cellInput}
            value={row.date}
            onChange={(event) => onChange({ date: event.target.value, error: undefined })}
            onKeyDown={navKeyDown("date")}
          />
        </TableCell>
        <TableCell className="overflow-hidden" data-col="party" title={row.customer?.label ?? undefined}>
          <AsyncSearchableSelect
            value={row.customerId}
            onValueChange={(customerId) => {
              if (customerId === row.customerId) return;
              onChange({ customerId, customer: customerId ? row.customer : null, error: undefined });
            }}
            onOptionSelect={(option) => {
              onChange({ customer: option, customerId: option?.id ?? row.customerId });
            }}
            loadOptions={payout ? searchApSupplierOptionsApi : searchArCustomerOptionsApi}
            selectedOption={row.customer}
            placeholder={payout ? "Supplier" : "Customer"}
            searchPlaceholder="Type name, code, phone, or email"
            emptyMessage={payout ? "No suppliers found." : "No customers found."}
            recentStorageKey={payout ? "lookup:recent-suppliers" : "lookup:recent-customers"}
            triggerClassName="h-7 min-h-7 gap-1 px-1.5 py-0 text-xs"
            minDropdownWidth={400}
            onArrowDownWhenClosed={() => onMove(1, "party")}
          />
        </TableCell>
        <TableCell data-col="method">
          <select
            aria-label={`Method ${index + 1}`}
            className={cellSelect}
            value={row.method}
            onChange={(event) => {
              const method = event.target.value as ReceiptMethod;
              onChange({ method, description: descriptionForMethod(row.description, row.method, method), error: undefined });
            }}
            onKeyDown={navKeyDown("method")}
          >
            {METHODS.map((method) => (
              <option key={method.id} value={method.id}>
                {method.label}
              </option>
            ))}
          </select>
        </TableCell>
        <TableCell data-col="reference">
          <Input
            aria-label={`Reference ${index + 1}`}
            className={cellInput}
            placeholder={referencePlaceholder(row.method)}
            value={row.reference}
            onChange={(event) => onChange({ reference: event.target.value, error: undefined })}
            onKeyDown={navKeyDown("reference")}
          />
        </TableCell>
        <TableCell data-col="description">
          <Input
            aria-label={`Description ${index + 1}`}
            className={cellInput}
            placeholder="Description"
            value={row.description}
            onChange={(event) => onChange({ description: event.target.value, error: undefined })}
            onKeyDown={navKeyDown("description")}
          />
        </TableCell>
        {payout ? (
          <>
            {amountCell("payment")}
            {amountCell("deposit")}
          </>
        ) : (
          <>
            {amountCell("deposit")}
            {amountCell("payment")}
          </>
        )}
        <TableCell className="text-right">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-1.5 text-xs"
            aria-label={`Remove line ${index + 1}`}
            onClick={onRemove}
          >
            Remove
          </Button>
        </TableCell>
      </TableRow>
      {row.error ? (
        <TableRow className="border-b bg-destructive/5 hover:bg-destructive/5">
          <TableCell />
          <TableCell colSpan={9} className="px-1.5 pb-1 pt-0 text-[11px] leading-tight text-destructive" role="alert">
            {row.error}
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

export type ReceiptCollectionPrefill = {
  partyId: string;
  partyName?: string;
  amount?: number;
  documentNumber?: string;
};

export function ReceiptCollectionGrid({
  payout = false,
  prefill = null,
  totalsSlot,
}: {
  payout?: boolean;
  /** Page header element the running totals render into; omitted → they stay in the toolbar. */
  totalsSlot?: HTMLElement | null;
  /** Seeds the first blank line once (e.g. Pay suppliers from an open bill). */
  prefill?: ReceiptCollectionPrefill | null;
}) {
  const router = useRouter();
  const currency = useBaseCurrency();
  const restored = React.useMemo(() => readReceiptDraft(payout), [payout]);
  const [bankAccounts, setBankAccounts] = React.useState<Array<{ id: string; name: string }>>([]);
  const [bankAccountId, setBankAccountId] = React.useState(() => restored?.bankAccountId ?? "");
  const [batchNumber, setBatchNumber] = React.useState(() => restored?.batchNumber ?? "");
  const [rows, setRows] = React.useState<ReceiptRow[]>(() => {
    if (restored?.rows?.length) return restored.rows;
    const seed = freshRows();
    if (!prefill?.partyId) return seed;
    const amount =
      prefill.amount != null && Number.isFinite(prefill.amount) && prefill.amount > 0
        ? String(prefill.amount)
        : "";
    seed[0] = {
      ...seed[0],
      customerId: prefill.partyId,
      customer: { id: prefill.partyId, label: prefill.partyName?.trim() || prefill.partyId },
      description: prefill.documentNumber?.trim() || "",
      ...(payout ? { payment: amount } : { deposit: amount }),
    };
    return seed;
  });
  const [posting, setPosting] = React.useState(false);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [focusTarget, setFocusTarget] = React.useState<{ rowId: string; column: GridColumn } | null>(null);
  const gridRef = React.useRef<HTMLDivElement | null>(null);
  const columns = useResizableColumns<ColumnKey>(
    payout ? "erp.collect-receipts.columns.ap" : "erp.collect-receipts.columns.ar",
    DEFAULT_COLUMN_WIDTHS
  );
  const skipNextDraftSave = React.useRef(Boolean(restored));

  const partyWord = payout ? "supplier" : "customer";
  const lineWord = payout ? "payout" : "receipt";
  const columnOrder: ColumnKey[] = payout
    ? ["index", "date", "party", "method", "reference", "description", "payment", "deposit", "actions"]
    : ["index", "date", "party", "method", "reference", "description", "deposit", "payment", "actions"];
  const columnLabels: Record<ColumnKey, string> = {
    index: "#",
    date: "Date",
    party: payout ? "Supplier" : "Account",
    method: "Method",
    reference: "Reference",
    description: "Description",
    deposit: "Deposit",
    payment: "Payment",
    actions: "",
  };

  React.useEffect(() => {
    fetchBankAccountsApi()
      .then((accounts) => setBankAccounts(accounts.map((account) => ({ id: account.id, name: account.name }))))
      .catch(() => setBankAccounts([]));
  }, []);

  // Runs after the new line renders, so focus lands in the same column on the next/previous line.
  React.useEffect(() => {
    if (!focusTarget) return;
    const handle = window.requestAnimationFrame(() => {
      focusGridCell(gridRef.current, focusTarget.rowId, focusTarget.column);
      setFocusTarget(null);
    });
    return () => window.cancelAnimationFrame(handle);
  }, [focusTarget]);

  React.useEffect(() => {
    if (skipNextDraftSave.current) {
      skipNextDraftSave.current = false;
      return;
    }
    const handle = window.setTimeout(() => {
      writeReceiptDraft(payout, { bankAccountId, batchNumber, rows });
    }, 250);
    return () => window.clearTimeout(handle);
  }, [payout, bankAccountId, batchNumber, rows]);

  const updateRow = (id: string, patch: Partial<ReceiptRow>) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const moveFrom = (row: ReceiptRow, direction: 1 | -1, column: GridColumn) => {
    const index = rows.findIndex((item) => item.id === row.id);
    if (index < 0) return;
    if (direction === -1) {
      const previous = rows[index - 1];
      if (previous) setFocusTarget({ rowId: previous.id, column });
      return;
    }
    const following = rows[index + 1];
    if (following) {
      setFocusTarget({ rowId: following.id, column });
      return;
    }
    // Last line: ↓ or Enter inserts a new blank line (cashbook-style), carrying the date and method forward.
    const next = {
      ...blankRow(),
      date: row.date || today(),
      method: row.method,
      description: descriptionForMethod("", "CHEQUE", row.method),
    };
    setRows((current) => [...current, next]);
    setFocusTarget({ rowId: next.id, column });
  };

  const depositTotal = sumAmounts(
    rows.map((row) => {
      const amount = Number(row.deposit);
      return Number.isFinite(amount) && amount > 0 ? amount : 0;
    })
  );
  const paymentTotal = sumAmounts(
    rows.map((row) => {
      const amount = Number(row.payment);
      return Number.isFinite(amount) && amount > 0 ? amount : 0;
    })
  );
  const batchTotal = roundMoney(depositTotal - paymentTotal);
  const touchedRows = rows.filter(rowTouched);
  const partyCount = new Set(touchedRows.map((row) => row.customerId).filter(Boolean)).size;
  const bankName = bankAccounts.find((account) => account.id === bankAccountId)?.name;

  /** Validate before asking anything, so problems show on their lines instead of behind a modal. */
  const requestPost = () => {
    if (!touchedRows.length) {
      toast.error(`Add at least one ${lineWord}.`);
      return;
    }
    if (!bankAccountId) {
      toast.error("Select the bank account for this batch.");
      return;
    }
    let invalid = 0;
    const checked = rows.map((row) => {
      if (!rowTouched(row)) return row;
      const problem = rowProblem(row, payout);
      if (problem) invalid += 1;
      return problem ? { ...row, error: problem } : row;
    });
    if (invalid) {
      setRows(checked);
      toast.error(`${invalid} line${invalid === 1 ? "" : "s"} need${invalid === 1 ? "s" : ""} attention.`);
      return;
    }
    if (!batchNumber.trim()) setBatchNumber(generateBatchNumber(payout));
    setConfirmOpen(true);
  };

  const postBatch = async (thenAllocate: boolean) => {
    const batch = batchNumber.trim() || generateBatchNumber(payout);
    setBatchNumber(batch);
    setConfirmOpen(false);
    setPosting(true);
    const errors = new Map<string, string>();
    const ready: Array<{ row: ReceiptRow; body: Parameters<typeof postPaymentBatchApi>[1][number] }> = [];
    let posted = 0;
    let failed = false;
    for (const row of rows) {
      if (!rowTouched(row)) continue;
      const problem = rowProblem(row, payout);
      const entry = rowEntry(row);
      if (problem || !entry) {
        failed = true;
        errors.set(row.id, problem || "Enter a Deposit or Payment amount.");
        continue;
      }
      const reference = row.reference.trim();
      const description = row.description.trim();
      // Lines post on account; invoices / bills are allocated afterwards on the batch allocation board.
      ready.push({
        row,
        body: {
          ...(payout ? { payeeName: row.customer?.label ?? "" } : {}),
          clientRequestId: row.id,
          customerId: row.customerId,
          amount: entry.amount,
          date: row.date,
          bankAccountId,
          batchNumber: batch,
          paymentMethod: row.method,
          entrySide: entry.side,
          chequeNumber: row.method === "CHEQUE" ? reference : undefined,
          chequeDate: row.method === "CHEQUE" ? row.date : undefined,
          mpesaTransactionNo: row.method === "MPESA" ? reference || undefined : undefined,
          reference: row.method === "BANK_TRANSFER" || row.method === "CASH" ? reference || undefined : undefined,
          memo: description || undefined,
          allocations: [],
          creditNoteApplications: [],
        },
      });
    }
    setProgress({ done: 0, total: ready.length });
    // Many lines per request: one round trip per chunk instead of one per line. Each line keeps its
    // clientRequestId, so posting again after a dropped connection never posts a line twice.
    for (let start = 0; start < ready.length; start += PAYMENT_BATCH_CHUNK) {
      const chunk = ready.slice(start, start + PAYMENT_BATCH_CHUNK);
      let results: PaymentBatchResult[];
      try {
        results = await postPaymentBatchApi(payout, chunk.map((item) => item.body));
      } catch (error) {
        const message = (error as Error).message || `Could not confirm this ${lineWord}. Post again to retry this same line.`;
        results = chunk.map(() => ({ ok: false as const, error: message }));
      }
      chunk.forEach((item, index) => {
        const result = results[index];
        if (result.ok) {
          posted += 1;
          return;
        }
        failed = true;
        errors.set(item.row.id, result.error);
      });
      setProgress({ done: Math.min(start + chunk.length, ready.length), total: ready.length });
    }
    setProgress(null);
    // Blank lines and lines that did not post stay where they were; posted lines leave the grid.
    const remaining = rows.flatMap((row) => {
      if (!rowTouched(row)) return [row];
      const error = errors.get(row.id);
      return error ? [{ ...row, error }] : [];
    });
    setPosting(false);
    const allocateHref = batchAllocationHref(payout, batch);
    if (failed) {
      setRows(remaining.some((row) => !rowTouched(row)) ? remaining : [...remaining, blankRow()]);
      if (posted) {
        toast.success(`${posted} ${lineWord}(s) posted in batch ${batch}. Fix the highlighted lines and post again.`, {
          action: { label: "Allocate batch", onClick: () => router.push(allocateHref) },
        });
      }
      return;
    }
    clearReceiptDraft(payout);
    setRows(freshRows());
    setBatchNumber("");
    if (thenAllocate) {
      toast.success(`${posted} ${lineWord}(s) posted in batch ${batch}.`);
      router.push(allocateHref);
      return;
    }
    toast.success(`${posted} ${lineWord}(s) posted in batch ${batch}.`, {
      action: { label: "Allocate", onClick: () => router.push(allocateHref) },
    });
  };

  const totals = (
    <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
      {payout ? (
        <>
          Payments <span className="font-semibold text-foreground">{formatMoney(paymentTotal, currency)}</span>
          <span className="mx-1.5">·</span>
          Deposits <span className="font-semibold text-foreground">{formatMoney(depositTotal, currency)}</span>
        </>
      ) : (
        <>
          Deposits <span className="font-semibold text-foreground">{formatMoney(depositTotal, currency)}</span>
          <span className="mx-1.5">·</span>
          Payments <span className="font-semibold text-foreground">{formatMoney(paymentTotal, currency)}</span>
        </>
      )}
      <span className="mx-1.5">·</span>
      Net <span className="font-semibold text-foreground">{formatMoney(batchTotal, currency)}</span>
      <span className="mx-1.5">·</span>
      {touchedRows.length} line{touchedRows.length === 1 ? "" : "s"}
    </p>
  );

  return (
    <fieldset disabled={posting} className="flex min-h-0 flex-1 flex-col gap-2 p-3 sm:p-4">
      {/* Totals stay pinned above the grid while the lines scroll underneath. */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background/95 px-2 py-1.5 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex min-w-0 items-center gap-1">
          {totalsSlot === undefined ? totals : totalsSlot && createPortal(totals, totalsSlot)}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-1.5 text-xs text-muted-foreground"
            onClick={() => setHelpOpen(true)}
          >
            <CircleHelp className="h-3.5 w-3.5" />
            How it works
          </Button>
          {columns.isCustomized ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-xs text-muted-foreground"
              onClick={columns.resetAll}
            >
              Reset columns
            </Button>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5">
            <span className="shrink-0 text-[11px] text-muted-foreground">Batch no.</span>
            <Input
              aria-label="Batch number"
              className="h-8 w-36 px-2 text-xs"
              placeholder="Auto if blank"
              maxLength={64}
              value={batchNumber}
              onChange={(event) => setBatchNumber(event.target.value)}
            />
          </label>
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
      </div>

      <div ref={gridRef} className="min-h-0 flex-1 overflow-auto rounded-md border">
        <table
          className="table-fixed caption-bottom text-xs"
          style={{ width: columns.totalWidth, minWidth: "100%" }}
        >
          <colgroup>
            {columnOrder.map((key) => (
              <col key={key} style={{ width: columns.widths[key] }} />
            ))}
          </colgroup>
          <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
            <TableRow className="hover:bg-transparent [&_th]:relative [&_th]:h-7 [&_th]:overflow-hidden [&_th]:text-ellipsis [&_th]:whitespace-nowrap [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-[11px] [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal">
              {columnOrder.map((key) => (
                <TableHead
                  key={key}
                  className={cn((key === "deposit" || key === "payment") && "pr-3 text-right")}
                >
                  {columnLabels[key]}
                  {key !== "index" && key !== "actions" ? (
                    <ColumnResizeHandle
                      label={columnLabels[key] || key}
                      width={columns.widths[key]}
                      onResize={(width) => columns.setWidth(key, width)}
                      onReset={() => columns.resetWidth(key)}
                    />
                  ) : null}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <ReceiptLine
                key={row.id}
                row={row}
                index={index}
                onChange={(patch) => updateRow(row.id, patch)}
                onMove={(direction, column) => moveFrom(row, direction, column)}
                payout={payout}
                onRemove={() =>
                  setRows((current) =>
                    current.length === 1 ? [blankRow()] : current.filter((item) => item.id !== row.id)
                  )
                }
              />
            ))}
          </TableBody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="mr-auto text-[11px] text-muted-foreground">
          ↓ or Enter moves to the next line in the same column (adds one at the end) · ↑ goes back.
        </p>
        <Button type="button" size="sm" onClick={requestPost} disabled={posting}>
          {posting
            ? progress && progress.total > PAYMENT_BATCH_CHUNK
              ? `Posting ${progress.done} of ${progress.total}…`
              : "Posting…"
            : payout
              ? "Post payouts"
              : "Post receipts"}
        </Button>
      </div>

      <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content
            className={cn(
              "fixed left-[50%] top-[50%] z-50 grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-5 shadow-lg duration-200",
              "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
            )}
          >
            <div className="space-y-1">
              <Dialog.Title className="text-base font-semibold">
                Post {touchedRows.length} {lineWord}
                {touchedRows.length === 1 ? "" : "s"}?
              </Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                Do you want to allocate this batch to {payout ? "bills" : "invoices"} now?
              </Dialog.Description>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/50 p-3 text-xs">
              <dt className="text-muted-foreground">Batch no.</dt>
              <dd className="font-medium">{batchNumber || "—"}</dd>
              <dt className="text-muted-foreground">Bank</dt>
              <dd className="font-medium">{bankName ?? "—"}</dd>
              <dt className="text-muted-foreground">{payout ? "Suppliers" : "Customers"}</dt>
              <dd className="font-medium tabular-nums">{partyCount}</dd>
              <dt className="text-muted-foreground">Net</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(batchTotal, currency)}</dd>
            </dl>
            <p className="text-xs text-muted-foreground">
              Lines post on account. Allocating opens a board where you drag each {lineWord} onto the{" "}
              {partyWord}&apos;s {payout ? "bill" : "invoice"}, one {partyWord} at a time.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void postBatch(false)}>
                Post only
              </Button>
              <Button type="button" size="sm" onClick={() => void postBatch(true)}>
                Post &amp; allocate
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={helpOpen} onOpenChange={setHelpOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content
            className={cn(
              "fixed left-[50%] top-[50%] z-50 grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-3 rounded-lg border bg-background p-5 shadow-lg duration-200",
              "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
            )}
          >
            <Dialog.Title className="text-base font-semibold">Deposit, Payment, and allocation</Dialog.Title>
            <Dialog.Description asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {payout ? (
                  <>
                    <p>
                      <strong className="font-medium text-foreground">Payment</strong> pays a supplier from the bank.
                    </p>
                    <p>
                      <strong className="font-medium text-foreground">Deposit</strong> puts money back in the bank for the same supplier — use it to cancel a mistaken payment, then enter a Payment for the correct supplier.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong className="font-medium text-foreground">Deposit</strong> puts money in the bank for a customer.
                    </p>
                    <p>
                      <strong className="font-medium text-foreground">Payment</strong> takes money out of the bank for the same customer — use it to cancel a mistaken deposit, then enter a Deposit for the correct customer.
                    </p>
                  </>
                )}
                <p>Put Deposit or Payment on a line, not both. Lines post on account under the batch number.</p>
                <p>
                  After posting, choose <strong className="font-medium text-foreground">Post &amp; allocate</strong> to match each {lineWord} to {payout ? "bills" : "invoices"} on the batch allocation board.
                </p>
              </div>
            </Dialog.Description>
            <div className="flex justify-end pt-1">
              <Button type="button" size="sm" onClick={() => setHelpOpen(false)}>
                Got it
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </fieldset>
  );
}
