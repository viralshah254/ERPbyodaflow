"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CheckCircle2, ChevronLeft, ChevronRight, GripVertical, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allocateApPaymentApi,
  allocateArPaymentApi,
  fetchApReceiptItemsApi,
  fetchArOpenItemsApi,
  fetchBatchPaymentsApi,
  type BatchPaymentLine,
} from "@/lib/api/payments";
import { roundMoney } from "@/lib/ar/settlement-edit";
import { formatMoney } from "@/lib/money";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import type { ArOpenItem } from "@/lib/types/ar";
import { cn } from "@/lib/utils";

type PendingAllocation = { paymentId: string; documentId: string; amount: number };

const EPSILON = 0.005;

function methodLabel(line: BatchPaymentLine): string {
  const method = (line.paymentMethod ?? "").toUpperCase();
  if (method === "CHEQUE") return line.chequeNumber ? `Cheque ${line.chequeNumber}` : "Cheque";
  if (method === "MPESA") return line.mpesaTransactionNo ? `M-Pesa ${line.mpesaTransactionNo}` : "M-Pesa";
  if (method === "CASH") return line.reference ? `Cash · ${line.reference}` : "Cash";
  return line.reference ? `Bank · ${line.reference}` : "Bank transfer";
}

function sumPending(pending: PendingAllocation[], match: (row: PendingAllocation) => boolean): number {
  return roundMoney(pending.filter(match).reduce((total, row) => total + row.amount, 0));
}

function ReceiptCard({
  line,
  remaining,
  selected,
  currency,
  onSelect,
  lineWord,
}: {
  line: BatchPaymentLine;
  remaining: number;
  selected: boolean;
  currency: string;
  onSelect: () => void;
  lineWord: string;
}) {
  const exhausted = remaining <= EPSILON;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `payment:${line.id}`,
    data: { paymentId: line.id },
    disabled: exhausted,
  });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group flex items-stretch gap-2 rounded-md border bg-card p-2 text-xs shadow-sm transition",
        exhausted ? "opacity-60" : "hover:border-primary/60",
        selected && "border-primary ring-2 ring-primary/30",
        isDragging && "opacity-40"
      )}
    >
      <button
        type="button"
        className={cn(
          "flex w-5 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground active:cursor-grabbing",
          exhausted && "cursor-not-allowed"
        )}
        aria-label={`Drag ${lineWord} ${line.number} onto an invoice`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        disabled={exhausted}
        aria-pressed={selected}
        className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left"
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="font-medium">{line.number}</span>
          <span className="tabular-nums text-muted-foreground">{line.date}</span>
        </span>
        <span className="truncate text-muted-foreground">{methodLabel(line)}</span>
        <span className="flex w-full items-center justify-between gap-2">
          <span className="text-muted-foreground tabular-nums">of {formatMoney(line.amount, currency)}</span>
          {exhausted ? (
            <span className="flex items-center gap-1 font-medium text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" /> Allocated
            </span>
          ) : (
            <span className="font-semibold tabular-nums">{formatMoney(remaining, currency)} left</span>
          )}
        </span>
      </button>
    </div>
  );
}

function InvoiceDropRow({
  invoice,
  remaining,
  pending,
  lines,
  currency,
  selectedPaymentId,
  onApplySelected,
  onEditPending,
  onRemovePending,
  maxFor,
  documentWord,
}: {
  invoice: ArOpenItem;
  remaining: number;
  pending: PendingAllocation[];
  lines: BatchPaymentLine[];
  currency: string;
  selectedPaymentId: string | null;
  onApplySelected: () => void;
  onEditPending: (paymentId: string, amount: number) => void;
  onRemovePending: (paymentId: string) => void;
  maxFor: (paymentId: string) => number;
  documentWord: string;
}) {
  const settled = remaining <= EPSILON;
  const { setNodeRef, isOver, active } = useDroppable({
    id: `invoice:${invoice.id}`,
    data: { documentId: invoice.id },
    disabled: settled,
  });
  const lineById = React.useMemo(() => new Map(lines.map((line) => [line.id, line])), [lines]);
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-md border bg-card p-2 text-xs transition",
        active && !settled && "border-dashed border-primary/50",
        isOver && !settled && "border-solid border-primary bg-primary/5 ring-2 ring-primary/30",
        settled && "bg-emerald-50/60 dark:bg-emerald-950/20"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{invoice.number}</p>
          <p className="text-muted-foreground tabular-nums">
            {invoice.date}
            {invoice.dueDate ? ` · due ${invoice.dueDate}` : ""}
          </p>
        </div>
        <div className="text-right tabular-nums">
          <p className="text-muted-foreground">Open {formatMoney(invoice.outstanding, currency)}</p>
          {settled ? (
            <p className="flex items-center justify-end gap-1 font-medium text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" /> Cleared
            </p>
          ) : (
            <p className="font-semibold">{formatMoney(remaining, currency)} to clear</p>
          )}
        </div>
      </div>
      {pending.length ? (
        <ul className="mt-2 space-y-1 border-t pt-2">
          {pending.map((row) => (
            <li key={row.paymentId} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                ← {lineById.get(row.paymentId)?.number ?? row.paymentId}
              </span>
              <Input
                type="number"
                min="0"
                step="0.01"
                aria-label={`Amount from ${lineById.get(row.paymentId)?.number ?? "receipt"} to ${invoice.number}`}
                className="h-7 w-28 px-1.5 text-right text-xs tabular-nums"
                value={row.amount}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  const limit = maxFor(row.paymentId) + row.amount;
                  onEditPending(row.paymentId, Number.isFinite(value) ? Math.max(0, Math.min(value, limit)) : 0);
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0"
                aria-label="Remove this allocation"
                onClick={() => onRemovePending(row.paymentId)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {selectedPaymentId && !settled ? (
        <div className="mt-2 flex justify-end">
          <Button type="button" size="sm" variant="secondary" className="h-7 text-xs" onClick={onApplySelected}>
            Apply selected here
          </Button>
        </div>
      ) : !pending.length && !settled ? (
        <p className="mt-1.5 text-[11px] text-muted-foreground">Drop a receipt here to clear this {documentWord}.</p>
      ) : null}
    </div>
  );
}

export function BatchAllocationBoard({ payout = false, batchNumber }: { payout?: boolean; batchNumber: string }) {
  const router = useRouter();
  const currency = useBaseCurrency();
  const side = payout ? "AP" : "AR";
  const partyWord = payout ? "supplier" : "customer";
  const PartyWord = payout ? "Supplier" : "Customer";
  const lineWord = payout ? "payment" : "receipt";
  const documentWord = payout ? "bill" : "invoice";
  const allocatableType = payout ? "AP_PAYMENT" : "AR_RECEIPT";
  const gridHref = payout ? "/ap/payments/pay" : "/ar/receipts";

  const [batchInput, setBatchInput] = React.useState(batchNumber);
  const [lines, setLines] = React.useState<BatchPaymentLine[]>([]);
  const [loading, setLoading] = React.useState(Boolean(batchNumber));
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [partyIndex, setPartyIndex] = React.useState(0);
  const [invoices, setInvoices] = React.useState<ArOpenItem[]>([]);
  const [invoicesLoading, setInvoicesLoading] = React.useState(false);
  const [invoicesRevision, setInvoicesRevision] = React.useState(0);
  const [pendingByParty, setPendingByParty] = React.useState<Record<string, PendingAllocation[]>>({});
  const [selectedPaymentId, setSelectedPaymentId] = React.useState<string | null>(null);
  const [activePaymentId, setActivePaymentId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor)
  );

  const loadLines = React.useCallback(async () => {
    if (!batchNumber) return;
    setLoading(true);
    setLoadError(null);
    try {
      setLines(await fetchBatchPaymentsApi(side, batchNumber));
    } catch (error) {
      setLoadError((error as Error).message || "Could not load this batch.");
    } finally {
      setLoading(false);
    }
  }, [batchNumber, side]);

  React.useEffect(() => {
    void loadLines();
  }, [loadLines]);

  const allocatable = React.useMemo(() => lines.filter((line) => line.type === allocatableType), [lines, allocatableType]);

  /** Parties in the order they were first keyed in the batch. */
  const parties = React.useMemo(() => {
    const seen = new Map<string, { id: string; name: string }>();
    for (const line of allocatable) {
      if (!seen.has(line.partyId)) seen.set(line.partyId, { id: line.partyId, name: line.partyName });
    }
    return [...seen.values()];
  }, [allocatable]);

  const safeIndex = Math.min(partyIndex, Math.max(parties.length - 1, 0));
  const party = parties[safeIndex];
  const partyLines = React.useMemo(
    () => (party ? allocatable.filter((line) => line.partyId === party.id) : []),
    [allocatable, party]
  );
  const pending = React.useMemo(() => (party ? pendingByParty[party.id] ?? [] : []), [pendingByParty, party]);

  const partyId = party?.id;
  React.useEffect(() => {
    if (!partyId) {
      setInvoices([]);
      return;
    }
    let cancelled = false;
    setInvoicesLoading(true);
    (payout ? fetchApReceiptItemsApi : fetchArOpenItemsApi)(partyId)
      .then((items) => {
        if (cancelled) return;
        setInvoices(
          [...items.invoices]
            .filter((item) => item.outstanding > EPSILON)
            .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date))
        );
      })
      .catch((error) => {
        if (!cancelled) {
          setInvoices([]);
          toast.error((error as Error).message || `Could not load open ${documentWord}s.`);
        }
      })
      .finally(() => {
        if (!cancelled) setInvoicesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [partyId, payout, documentWord, invoicesRevision]);

  React.useEffect(() => setSelectedPaymentId(null), [partyId]);

  const receiptRemaining = (paymentId: string) => {
    const line = partyLines.find((item) => item.id === paymentId);
    if (!line) return 0;
    return roundMoney(line.openAmount - sumPending(pending, (row) => row.paymentId === paymentId));
  };
  const invoiceRemaining = (documentId: string) => {
    const invoice = invoices.find((item) => item.id === documentId);
    if (!invoice) return 0;
    return roundMoney(invoice.outstanding - sumPending(pending, (row) => row.documentId === documentId));
  };

  const setPartyPending = (updater: (rows: PendingAllocation[]) => PendingAllocation[]) => {
    if (!party) return;
    setPendingByParty((current) => ({ ...current, [party.id]: updater(current[party.id] ?? []) }));
  };

  const allocate = (paymentId: string, documentId: string) => {
    const amount = roundMoney(Math.min(receiptRemaining(paymentId), invoiceRemaining(documentId)));
    if (amount <= EPSILON) {
      toast.error(`Nothing left to allocate there.`);
      return;
    }
    setPartyPending((rows) => {
      const existing = rows.find((row) => row.paymentId === paymentId && row.documentId === documentId);
      if (existing) {
        return rows.map((row) => (row === existing ? { ...row, amount: roundMoney(row.amount + amount) } : row));
      }
      return [...rows, { paymentId, documentId, amount }];
    });
    if (receiptRemaining(paymentId) - amount <= EPSILON) setSelectedPaymentId(null);
  };

  const onDragStart = (event: DragStartEvent) => {
    setActivePaymentId((event.active.data.current?.paymentId as string | undefined) ?? null);
  };
  const onDragEnd = (event: DragEndEvent) => {
    setActivePaymentId(null);
    const paymentId = event.active.data.current?.paymentId as string | undefined;
    const documentId = event.over?.data.current?.documentId as string | undefined;
    if (paymentId && documentId) allocate(paymentId, documentId);
  };

  const unsavedParties = Object.entries(pendingByParty).filter(([, rows]) => rows.some((row) => row.amount > EPSILON));

  const save = async () => {
    if (!party) return;
    const rows = pending.filter((row) => row.amount > EPSILON);
    if (!rows.length) return;
    const byPayment = new Map<string, Array<{ documentId: string; amount: number }>>();
    for (const row of rows) {
      const list = byPayment.get(row.paymentId) ?? [];
      list.push({ documentId: row.documentId, amount: roundMoney(row.amount) });
      byPayment.set(row.paymentId, list);
    }
    setSaving(true);
    const failed: PendingAllocation[] = [];
    let saved = 0;
    for (const [paymentId, allocations] of byPayment) {
      try {
        await (payout ? allocateApPaymentApi : allocateArPaymentApi)(paymentId, allocations);
        saved += 1;
      } catch (error) {
        failed.push(...rows.filter((row) => row.paymentId === paymentId));
        const number = partyLines.find((line) => line.id === paymentId)?.number ?? paymentId;
        toast.error(`${number}: ${(error as Error).message || "Could not allocate."}`);
      }
    }
    setPendingByParty((current) => ({ ...current, [party.id]: failed }));
    setSaving(false);
    if (saved) toast.success(`Allocated ${saved} ${lineWord}${saved === 1 ? "" : "s"} for ${party.name}.`);
    await loadLines();
    setInvoicesRevision((value) => value + 1);
  };

  const go = (delta: number) => {
    if (!parties.length) return;
    setPartyIndex((safeIndex + delta + parties.length) % parties.length);
  };

  // ← / → switch party when focus is not in a text field.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!batchNumber) {
    return (
      <form
        className="mx-auto mt-10 flex w-full max-w-sm flex-col gap-3 rounded-lg border p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (batchInput.trim()) router.push(`?batch=${encodeURIComponent(batchInput.trim())}`);
        }}
      >
        <h2 className="text-sm font-semibold">Open a batch to allocate</h2>
        <Input
          aria-label="Batch number"
          placeholder="Batch no., e.g. RB-20261214-K7Q2"
          value={batchInput}
          onChange={(event) => setBatchInput(event.target.value)}
        />
        <Button type="submit" size="sm" disabled={!batchInput.trim()}>
          Open batch
        </Button>
      </form>
    );
  }

  if (loading && !lines.length) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading batch {batchNumber}…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-sm">
        <p className="text-destructive">{loadError}</p>
        <Button size="sm" variant="outline" onClick={() => void loadLines()}>
          Retry
        </Button>
      </div>
    );
  }

  const batchTotal = roundMoney(allocatable.reduce((total, line) => total + line.amount, 0));
  const batchOpen = roundMoney(allocatable.reduce((total, line) => total + line.openAmount, 0));
  const partyOpen = roundMoney(partyLines.reduce((total, line) => total + receiptRemaining(line.id), 0));
  const partyPendingTotal = sumPending(pending, () => true);
  const partyDone = (partyId: string) =>
    allocatable.filter((line) => line.partyId === partyId).every((line) => line.openAmount <= EPSILON);
  const activeLine = activePaymentId ? partyLines.find((line) => line.id === activePaymentId) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-xs">
        <p className="text-muted-foreground tabular-nums">
          Batch <span className="font-semibold text-foreground">{batchNumber}</span>
          <span className="mx-1.5">·</span>
          {parties.length} {partyWord}
          {parties.length === 1 ? "" : "s"}
          <span className="mx-1.5">·</span>
          Total <span className="font-semibold text-foreground">{formatMoney(batchTotal, currency)}</span>
          <span className="mx-1.5">·</span>
          Unallocated <span className="font-semibold text-foreground">{formatMoney(batchOpen, currency)}</span>
          {unsavedParties.length ? (
            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              Unsaved on {unsavedParties.length} {partyWord}
              {unsavedParties.length === 1 ? "" : "s"}
            </span>
          ) : null}
        </p>
        <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
          <Link href={gridHref}>Back to entry</Link>
        </Button>
      </div>

      {!parties.length ? (
        <div className="rounded-md border p-10 text-center text-sm text-muted-foreground">
          No {lineWord}s to allocate in batch {batchNumber}.
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 w-8 p-0"
              aria-label={`Previous ${partyWord}`}
              onClick={() => go(-1)}
              disabled={parties.length < 2}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-sm font-semibold" title={party?.name}>
                {party?.name}
                {party && partyDone(party.id) ? (
                  <CheckCircle2 className="ml-1.5 inline h-4 w-4 text-emerald-600" aria-label="Fully allocated" />
                ) : null}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {PartyWord} {safeIndex + 1} of {parties.length} · ← / → to switch
              </p>
            </div>
            <select
              aria-label={`Jump to ${partyWord}`}
              className="h-8 max-w-[14rem] rounded-md border bg-background px-2 text-xs"
              value={party?.id ?? ""}
              onChange={(event) => setPartyIndex(Math.max(0, parties.findIndex((item) => item.id === event.target.value)))}
            >
              {parties.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {index + 1}. {item.name}
                  {partyDone(item.id) ? " ✓" : ""}
                  {(pendingByParty[item.id] ?? []).length ? " •" : ""}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 w-8 p-0"
              aria-label={`Next ${partyWord}`}
              onClick={() => go(1)}
              disabled={parties.length < 2}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActivePaymentId(null)}>
            <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="flex min-h-0 flex-col rounded-md border" aria-label={`Open ${documentWord}s`}>
                <header className="flex items-center justify-between border-b px-3 py-2 text-xs">
                  <span className="font-semibold">
                    Open {documentWord}s · {party?.name}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatMoney(roundMoney(invoices.reduce((total, item) => total + item.outstanding, 0)), currency)} open
                  </span>
                </header>
                <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
                  {invoicesLoading ? (
                    <p className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading {documentWord}s…
                    </p>
                  ) : invoices.length ? (
                    invoices.map((invoice) => (
                      <InvoiceDropRow
                        key={invoice.id}
                        invoice={invoice}
                        remaining={invoiceRemaining(invoice.id)}
                        pending={pending.filter((row) => row.documentId === invoice.id)}
                        lines={partyLines}
                        currency={currency}
                        selectedPaymentId={selectedPaymentId}
                        onApplySelected={() => selectedPaymentId && allocate(selectedPaymentId, invoice.id)}
                        maxFor={(paymentId) =>
                          Math.max(0, Math.min(receiptRemaining(paymentId), invoiceRemaining(invoice.id)))
                        }
                        onEditPending={(paymentId, amount) =>
                          setPartyPending((rows) =>
                            rows.map((row) =>
                              row.paymentId === paymentId && row.documentId === invoice.id
                                ? { ...row, amount: roundMoney(amount) }
                                : row
                            )
                          )
                        }
                        onRemovePending={(paymentId) =>
                          setPartyPending((rows) =>
                            rows.filter((row) => !(row.paymentId === paymentId && row.documentId === invoice.id))
                          )
                        }
                        documentWord={documentWord}
                      />
                    ))
                  ) : (
                    <p className="p-4 text-xs text-muted-foreground">
                      This {partyWord} has no open {documentWord}s. Their {lineWord}s stay on account.
                    </p>
                  )}
                </div>
              </section>

              <section className="flex min-h-0 flex-col rounded-md border" aria-label={`${lineWord}s in this batch`}>
                <header className="flex items-center justify-between border-b px-3 py-2 text-xs">
                  <span className="font-semibold capitalize">{lineWord}s in batch</span>
                  <span className="text-muted-foreground tabular-nums">{formatMoney(partyOpen, currency)} left</span>
                </header>
                <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
                  <p className="px-1 text-[11px] text-muted-foreground">
                    Drag a {lineWord} onto a {documentWord}, or click it and choose “Apply selected here”.
                  </p>
                  {partyLines.map((line) => (
                    <ReceiptCard
                      key={line.id}
                      line={line}
                      remaining={receiptRemaining(line.id)}
                      selected={selectedPaymentId === line.id}
                      currency={currency}
                      lineWord={lineWord}
                      onSelect={() => setSelectedPaymentId((current) => (current === line.id ? null : line.id))}
                    />
                  ))}
                </div>
                <footer className="flex items-center justify-between gap-2 border-t px-3 py-2">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    To save <span className="font-semibold text-foreground">{formatMoney(partyPendingTotal, currency)}</span>
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={!pending.length || saving}
                      onClick={() => setPartyPending(() => [])}
                    >
                      Clear
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={partyPendingTotal <= EPSILON || saving}
                      onClick={() => void save()}
                    >
                      {saving ? "Saving…" : "Save allocations"}
                    </Button>
                  </div>
                </footer>
              </section>
            </div>
            <DragOverlay dropAnimation={null}>
              {activeLine ? (
                <div className="rounded-md border border-primary bg-card px-3 py-2 text-xs shadow-lg">
                  <p className="font-medium">{activeLine.number}</p>
                  <p className="tabular-nums">{formatMoney(receiptRemaining(activeLine.id), currency)}</p>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </>
      )}
    </div>
  );
}
