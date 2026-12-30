"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Link2,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Undo2,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import type { PartyLookupOption } from "@/lib/api/parties";
import {
  commitAllocationsApi,
  searchApSupplierOptionsApi,
  searchArCustomerOptionsApi,
  fetchAllocationLedgerApi,
  fetchBatchPaymentsApi,
  type AllocationLedger,
  type AllocationLedgerItem,
  type BatchPaymentLine,
} from "@/lib/api/payments";
import {
  EPSILON,
  NO_CHANGES,
  addAllocation,
  ageBucket,
  ageSummary,
  documentBalance,
  effectiveOpen,
  hasChanges,
  maxAllocatable,
  paneRows,
  round2,
  toggleUnallocate,
  unallocateAll,
  unallocateItem,
  type BoardChanges,
  type BoardRow,
  type PaneFilters,
} from "@/lib/finance/allocation-board";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { useBaseCurrency } from "@/lib/org/useBaseCurrency";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 20;
const OVERSCAN = 12;
/** How long a ledger loaded ahead may be shown without asking the server again. */
const AHEAD_FRESH_MS = 60_000;
const numberFormat = new Intl.NumberFormat("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (value: number) => numberFormat.format(value);

/** Code | Date | Age | Reference | Reference 2 | Description | Debit | Credit | Outstanding */
const COLUMNS = "4.75rem 5.25rem 3.75rem minmax(6.5rem,1.1fr) minmax(6rem,1fr) minmax(6.5rem,1fr) 6.5rem 6.5rem 6.75rem";
const PANE_MIN_WIDTH = "min-w-[52rem]";

type Pane = "documents" | "payers";
type Focus = { pane: Pane; rowKey: string } | null;
type PromptState = { payerItemId: string; documentItemId: string; max: number; value: string } | null;

/** Fixed-height rows, so only what is on screen is rendered: an account can hold years of Sage history. */
function useWindow(count: number) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = React.useState(0);
  const [height, setHeight] = React.useState(600);
  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHeight(node.clientHeight || 600));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(count, Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN);
  return { ref, start, end, onScroll: (event: React.UIEvent<HTMLDivElement>) => setScrollTop(event.currentTarget.scrollTop) };
}

function HeaderCells({ docWord }: { docWord: string }) {
  return (
    <div
      className="sticky top-0 z-10 grid border-b bg-muted text-[11px] font-medium text-muted-foreground"
      style={{ gridTemplateColumns: COLUMNS, height: ROW_HEIGHT + 2 }}
      role="row"
    >
      {["Code", "Date", "Age", "Reference", "Reference 2", "Description"].map((label) => (
        <span key={label} role="columnheader" className="truncate border-r px-1.5 leading-[22px]">
          {label}
        </span>
      ))}
      {["Debit", "Credit", "Outstanding"].map((label) => (
        <span key={label} role="columnheader" className="truncate border-r px-1.5 text-right leading-[22px]">
          {label}
        </span>
      ))}
      <span className="sr-only">{docWord}</span>
    </div>
  );
}

function LedgerPane({
  pane,
  title,
  subtitle,
  rows,
  today,
  focus,
  selectedItemId,
  activeItemId = null,
  cursorItemId = null,
  pickMode = false,
  batchNumber,
  dragFrom,
  setDragFrom,
  onSelectRow,
  onActivateItem,
  onDropItem,
  docWord,
}: {
  pane: Pane;
  title: string;
  subtitle: string;
  rows: BoardRow[];
  today: string;
  focus: Focus;
  selectedItemId: string | null;
  /** The receipt being allocated (allocating mode), shown in its own colour. */
  activeItemId?: string | null;
  /** The invoice the keyboard points at in allocating mode. */
  cursorItemId?: string | null;
  /** Allocating mode: a click on an open invoice allocates to it. */
  pickMode?: boolean;
  batchNumber: string;
  dragFrom: { pane: Pane; itemId: string } | null;
  setDragFrom: (value: { pane: Pane; itemId: string } | null) => void;
  onSelectRow: (row: BoardRow, clickCount: number) => void;
  onActivateItem: (item: AllocationLedgerItem) => void;
  onDropItem: (fromItemId: string, ontoItemId: string) => void;
  docWord: string;
}) {
  const { ref, start, end, onScroll } = useWindow(rows.length);
  const [overKey, setOverKey] = React.useState<string | null>(null);
  const firstLoad = React.useRef(true);
  // Like Sage, oldest is at the top; open on the newest rows.
  React.useEffect(() => {
    if (!firstLoad.current || !rows.length || !ref.current) return;
    firstLoad.current = false;
    ref.current.scrollTop = ref.current.scrollHeight;
  }, [rows.length, ref]);

  // Keep the keyboard cursor on screen (rows are windowed, so scroll by index, not scrollIntoView).
  React.useEffect(() => {
    const node = ref.current;
    if (!cursorItemId || !node) return;
    const index = rows.findIndex((row) => row.key === `item:${cursorItemId}`);
    if (index < 0) return;
    const top = index * ROW_HEIGHT + ROW_HEIGHT + 2;
    const viewTop = node.scrollTop + ROW_HEIGHT + 2;
    const viewBottom = node.scrollTop + node.clientHeight;
    if (top < viewTop || top + ROW_HEIGHT > viewBottom) {
      node.scrollTop = Math.max(0, top - node.clientHeight / 2);
    }
  }, [cursorItemId, rows, ref]);

  const canDropOn = (row: BoardRow) =>
    row.kind === "item" && dragFrom !== null && dragFrom.pane !== pane && row.item.allocatable && row.open > EPSILON;

  return (
    <section className="flex min-h-0 min-w-0 flex-col rounded border bg-background" aria-label={title}>
      <header className="flex items-center justify-between gap-2 border-b px-2 py-1 text-[11px]">
        <span className="font-semibold">{title}</span>
        <span className="tabular-nums text-muted-foreground">{subtitle}</span>
      </header>
      <div
        ref={ref}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-auto"
        style={{ height: "max(18rem, calc(100vh - 27rem))" }}
        role="grid"
        aria-rowcount={rows.length}
      >
        <div className={cn(PANE_MIN_WIDTH, "relative")} style={{ height: rows.length * ROW_HEIGHT + ROW_HEIGHT + 2 }}>
          <HeaderCells docWord={docWord} />
          {!rows.length ? (
            <p className="p-3 text-[11px] text-muted-foreground">Nothing to show with these filters.</p>
          ) : null}
          {rows.slice(start, end).map((row, offset) => {
            const index = start + offset;
            const top = index * ROW_HEIGHT + ROW_HEIGHT + 2;
            const isFocused = focus?.pane === pane && focus.rowKey === row.key;
            if (row.kind === "item") {
              const { item } = row;
              const active = activeItemId === item.id;
              const cursor = cursorItemId === item.id;
              const selected = !active && selectedItemId === item.id;
              const pickable = pickMode && item.allocatable && row.open > EPSILON;
              const highlighted = selected || isFocused || active || cursor;
              const debit = item.balanceType === "DEBIT";
              const signedOpen = debit ? row.open : -row.open;
              const inBatch = Boolean(batchNumber && item.batchNumber === batchNumber);
              const draggable = item.allocatable && row.open > EPSILON;
              return (
                <div
                  key={row.key}
                  role="row"
                  aria-selected={selected || isFocused || active || cursor}
                  aria-current={active ? "true" : undefined}
                  data-item-id={item.id}
                  data-active={active || undefined}
                  data-cursor={cursor || undefined}
                  draggable={draggable}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "link";
                    event.dataTransfer.setData("text/plain", item.id);
                    setDragFrom({ pane, itemId: item.id });
                  }}
                  onDragEnd={() => {
                    setDragFrom(null);
                    setOverKey(null);
                  }}
                  onDragOver={(event) => {
                    if (!canDropOn(row)) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "link";
                    if (overKey !== row.key) setOverKey(row.key);
                  }}
                  onDragLeave={() => setOverKey((current) => (current === row.key ? null : current))}
                  onDrop={(event) => {
                    event.preventDefault();
                    setOverKey(null);
                    const from = dragFrom?.itemId ?? event.dataTransfer.getData("text/plain");
                    setDragFrom(null);
                    if (from && canDropOn(row)) onDropItem(from, item.id);
                  }}
                  onClick={(event) => onSelectRow(row, event.detail || 1)}
                  onDoubleClick={() => onActivateItem(item)}
                  className={cn(
                    "absolute inset-x-0 grid cursor-default select-none border-b border-border/40 text-[11px] tabular-nums [touch-action:manipulation]",
                    index % 2 ? "bg-muted/20" : "bg-background",
                    draggable && "cursor-grab",
                    pickable && "cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-950/50",
                    item.sage && "text-foreground/80",
                    canDropOn(row) && "outline outline-1 outline-dashed outline-primary/40",
                    overKey === row.key && "bg-primary/15 outline-2 outline-solid outline-primary",
                    (selected || isFocused) && "bg-blue-600 text-white",
                    cursor && "bg-amber-200 text-foreground outline outline-2 -outline-offset-2 outline-amber-500 dark:bg-amber-800/60",
                    active && "bg-emerald-600 text-white outline outline-2 -outline-offset-2 outline-emerald-800"
                  )}
                  style={{ top, height: ROW_HEIGHT, gridTemplateColumns: COLUMNS }}
                >
                  <span className="flex items-center gap-1 truncate px-1.5 font-medium">
                    {inBatch ? <span className="h-2.5 w-1 rounded-sm bg-blue-500" aria-label="In this batch" /> : null}
                    {item.code}
                  </span>
                  <span className="truncate px-1.5">{item.date.split("-").reverse().join("-")}</span>
                  <span className="truncate px-1.5">{ageBucket(item.date, today)}</span>
                  <span className={cn("truncate px-1.5", inBatch && "font-semibold")} title={item.reference}>
                    {item.reference}
                  </span>
                  <span className="truncate px-1.5" title={item.reference2}>
                    {item.reference2}
                  </span>
                  <span className="truncate px-1.5" title={item.description}>
                    {item.description}
                  </span>
                  <span className={cn("truncate px-1.5 text-right", !highlighted && "bg-[#dbe1f6] dark:bg-[#26305a]")}>
                    {debit ? amount(item.originalAmount) : ""}
                  </span>
                  <span className={cn("truncate px-1.5 text-right", !highlighted && "bg-[#ddf3d6] dark:bg-[#1f4a2c]")}>
                    {!debit ? amount(item.originalAmount) : ""}
                  </span>
                  <span
                    className={cn(
                      "truncate px-1.5 text-right font-semibold",
                      !highlighted && "bg-[#f8dedb] dark:bg-[#5a2630]"
                    )}
                  >
                    {Math.abs(row.open) > EPSILON ? amount(signedOpen) : ""}
                  </span>
                </div>
              );
            }
            const other = row.other;
            const otherDebit = other?.balanceType === "DEBIT";
            return (
              <div
                key={row.key}
                role="row"
                aria-selected={isFocused}
                data-link-state={row.state}
                onClick={(event) => onSelectRow(row, event.detail || 1)}
                className={cn(
                  "absolute inset-x-0 grid cursor-default select-none border-b border-border/30 text-[11px] tabular-nums text-muted-foreground",
                  row.state === "pending" && "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
                  row.state === "undo" && "bg-rose-50 text-rose-700 line-through dark:bg-rose-950/40 dark:text-rose-300",
                  isFocused && "bg-blue-600 text-white no-underline"
                )}
                style={{ top, height: ROW_HEIGHT, gridTemplateColumns: COLUMNS }}
              >
                <span className="truncate pl-2 pr-1.5">
                  <span aria-hidden>{row.last ? "└ " : "├ "}</span>
                  {other?.code ?? "?"}
                </span>
                <span className="truncate px-1.5">{other ? other.date.split("-").reverse().join("-") : ""}</span>
                <span className="truncate px-1.5">{other ? ageBucket(other.date, today) : ""}</span>
                <span className="truncate px-1.5">{other?.reference ?? "(older item)"}</span>
                <span className="truncate px-1.5">{other?.reference2 ?? ""}</span>
                <span className="truncate px-1.5">
                  {row.state === "pending"
                    ? "Unsaved allocation"
                    : row.state === "undo"
                      ? "Will unallocate"
                      : !row.reversible
                        ? "Locked (e.g. withholding tax)"
                        : other?.description ?? ""}
                </span>
                <span className="truncate px-1.5 text-right">{otherDebit ? amount(row.amount) : ""}</span>
                <span className="truncate px-1.5 text-right">{!otherDebit ? amount(row.amount) : ""}</span>
                <span />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function AmountPrompt({
  state,
  onChange,
  onCancel,
  onConfirm,
  currency,
}: {
  state: NonNullable<PromptState>;
  onChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
  currency: string;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => inputRef.current?.select(), []);
  const value = Number(state.value);
  const valid = Number.isFinite(value) && value > EPSILON && value <= state.max + EPSILON;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" role="dialog" aria-modal aria-label="Amount to allocate">
      <form
        className="w-full max-w-xs space-y-3 rounded-md border bg-background p-4 shadow-lg"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onConfirm();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
      >
        <p className="text-sm font-semibold">Amount to allocate</p>
        <p className="text-xs text-muted-foreground">
          Up to {currency} {amount(state.max)}
        </p>
        <Input
          ref={inputRef}
          type="number"
          min="0.01"
          step="0.01"
          aria-label="Amount to allocate"
          className="h-8 text-right tabular-nums"
          value={state.value}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!valid}>
            Allocate
          </Button>
        </div>
      </form>
    </div>
  );
}

/**
 * Two ways in: a batch (`batchNumber`, step through the batch's customers) or one account
 * (`partyId`, picked above the grid; opened from AR payments or the customer statement).
 */
export function BatchAllocationBoard({
  payout = false,
  batchNumber,
  partyId: accountPartyId = "",
  onPartyChange,
}: {
  payout?: boolean;
  batchNumber: string;
  partyId?: string;
  onPartyChange?: (partyId: string) => void;
}) {
  const accountMode = !batchNumber;
  const router = useRouter();
  const currency = useBaseCurrency();
  const side = payout ? "AP" : "AR";
  const partyWord = payout ? "supplier" : "customer";
  const PartyWord = payout ? "Supplier" : "Customer";
  const lineWord = payout ? "payment" : "receipt";
  const docWord = payout ? "bill" : "invoice";
  const allocatableType = payout ? "AP_PAYMENT" : "AR_RECEIPT";
  const gridHref = payout ? "/ap/payments/pay" : "/ar/receipts";
  const today = React.useMemo(() => todayNairobiYmd(), []);

  const [batchInput, setBatchInput] = React.useState(batchNumber);
  const [lines, setLines] = React.useState<BatchPaymentLine[]>([]);
  const [loading, setLoading] = React.useState(Boolean(batchNumber));
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [partyIndex, setPartyIndex] = React.useState(0);
  const [ledger, setLedger] = React.useState<AllocationLedger | null>(null);
  const [ledgerLoading, setLedgerLoading] = React.useState(false);
  const [ledgerRevision, setLedgerRevision] = React.useState(0);
  /** The next customer's ledger, loaded while this one is being worked on. Null data means it failed. */
  const aheadRef = React.useRef<{ key: string; at: number; request: Promise<AllocationLedger | null> } | null>(null);
  const [changesByParty, setChangesByParty] = React.useState<Record<string, BoardChanges>>({});
  const [selectedDocument, setSelectedDocument] = React.useState<string | null>(null);
  const [selectedPayer, setSelectedPayer] = React.useState<string | null>(null);
  const [focus, setFocus] = React.useState<Focus>(null);
  /** Allocating mode: one receipt stays active and is spent invoice by invoice until it reaches zero. */
  const [activePayer, setActivePayer] = React.useState<string | null>(null);
  const [cursorDocument, setCursorDocument] = React.useState<string | null>(null);
  const [dragFrom, setDragFrom] = React.useState<{ pane: Pane; itemId: string } | null>(null);
  const [prompt, setPrompt] = React.useState<PromptState>(null);
  const [usePrompt, setUsePrompt] = React.useState(false);
  const [filters, setFilters] = React.useState<PaneFilters>({ showSettled: true, showLinks: true, search: "" });
  const [confirmUnallocateAll, setConfirmUnallocateAll] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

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
  const [pickedOption, setPickedOption] = React.useState<PartyLookupOption | null>(null);
  const parties = React.useMemo(() => {
    if (accountMode) return accountPartyId ? [{ id: accountPartyId, name: pickedOption?.label ?? "" }] : [];
    const seen = new Map<string, { id: string; name: string }>();
    for (const line of allocatable) {
      if (!seen.has(line.partyId)) seen.set(line.partyId, { id: line.partyId, name: line.partyName });
    }
    return [...seen.values()];
  }, [allocatable, accountMode, accountPartyId, pickedOption]);
  const safeIndex = Math.min(partyIndex, Math.max(parties.length - 1, 0));
  const party = parties[safeIndex];
  const partyId = party?.id;

  React.useEffect(() => {
    if (!partyId) {
      setLedger(null);
      return;
    }
    let cancelled = false;
    setLedgerLoading(true);
    const ahead = aheadRef.current;
    aheadRef.current = null;
    const usable = ahead && ahead.key === `${side}:${partyId}` && Date.now() - ahead.at < AHEAD_FRESH_MS;
    (usable
      ? ahead.request.then((data) => data ?? fetchAllocationLedgerApi(side, partyId))
      : fetchAllocationLedgerApi(side, partyId)
    )
      .then((data) => {
        if (!cancelled) setLedger(data);
      })
      .catch((error) => {
        if (!cancelled) {
          setLedger(null);
          toast.error((error as Error).message || `Could not load this ${partyWord}'s ledger.`);
        }
      })
      .finally(() => {
        if (!cancelled) setLedgerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [partyId, side, partyWord, ledgerRevision]);

  React.useEffect(() => {
    setSelectedDocument(null);
    setSelectedPayer(null);
    setFocus(null);
    setActivePayer(null);
    setCursorDocument(null);
  }, [partyId]);

  const changes = (partyId && changesByParty[partyId]) || NO_CHANGES;
  const setChanges = (update: (current: BoardChanges) => BoardChanges) => {
    if (!partyId) return;
    setChangesByParty((all) => ({ ...all, [partyId]: update(all[partyId] ?? NO_CHANGES) }));
  };
  const unsavedParties = Object.entries(changesByParty).filter(([, value]) => hasChanges(value));
  const anyUnsaved = unsavedParties.length > 0;

  React.useEffect(() => {
    if (!anyUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyUnsaved]);

  const ledgerReady = ledger && ledger.party.id === partyId ? ledger : null;

  const nextPartyId = parties.length > 1 ? parties[(safeIndex + 1) % parties.length].id : null;
  React.useEffect(() => {
    if (!ledgerReady || !nextPartyId) return;
    const key = `${side}:${nextPartyId}`;
    if (aheadRef.current?.key === key && Date.now() - aheadRef.current.at < AHEAD_FRESH_MS) return;
    aheadRef.current = { key, at: Date.now(), request: fetchAllocationLedgerApi(side, nextPartyId).catch(() => null) };
  }, [ledgerReady, nextPartyId, side]);
  const open = React.useMemo(() => (ledgerReady ? effectiveOpen(ledgerReady, changes) : new Map<string, number>()), [ledgerReady, changes]);
  const documentRows = React.useMemo(
    () => (ledgerReady ? paneRows(ledgerReady, changes, "documents", filters, open) : []),
    [ledgerReady, changes, filters, open]
  );
  const payerRows = React.useMemo(
    () => (ledgerReady ? paneRows(ledgerReady, changes, "payers", filters, open) : []),
    [ledgerReady, changes, filters, open]
  );
  const itemById = React.useMemo(() => new Map((ledgerReady?.items ?? []).map((item) => [item.id, item])), [ledgerReady]);
  const docBalance = documentBalance(side);

  const requestAllocate = (payerItemId: string, documentItemId: string) => {
    const payer = itemById.get(payerItemId);
    const document = itemById.get(documentItemId);
    if (!payer || !document) return;
    if (!payer.allocatable || !document.allocatable) {
      toast.error(`${payer.allocatable ? document.reference : payer.reference} cannot be allocated here.`);
      return;
    }
    const max = maxAllocatable(open, payerItemId, documentItemId);
    if (max <= EPSILON) {
      toast.error(
        (open.get(payerItemId) ?? 0) <= EPSILON
          ? `${payer.reference} is fully allocated.`
          : `${document.reference} has nothing outstanding.`
      );
      return;
    }
    if (usePrompt) {
      setPrompt({ payerItemId, documentItemId, max, value: String(max) });
      return;
    }
    setChanges((current) => addAllocation(current, payerItemId, documentItemId, max));
  };

  /** Drop either way round: a receipt onto an invoice, or an invoice onto a receipt. */
  const onDropItem = (fromItemId: string, ontoItemId: string) => {
    const from = itemById.get(fromItemId);
    if (!from) return;
    if (from.balanceType === docBalance) requestAllocate(ontoItemId, fromItemId);
    else requestAllocate(fromItemId, ontoItemId);
  };

  /** Invoices the active receipt can still go to, top to bottom (oldest first). */
  const openDocuments = React.useMemo(
    () =>
      documentRows.flatMap((row) => (row.kind === "item" && row.item.allocatable && row.open > EPSILON ? [row.item.id] : [])),
    [documentRows]
  );

  const startAllocating = (item: AllocationLedgerItem) => {
    if (activePayer === item.id) {
      setActivePayer(null);
      setCursorDocument(null);
      return;
    }
    if (!item.allocatable) {
      toast.error(`${item.reference} cannot be allocated here.`);
      return;
    }
    if ((open.get(item.id) ?? 0) <= EPSILON) {
      toast.message(`${item.reference} is fully allocated.`);
      return;
    }
    setActivePayer(item.id);
    setSelectedPayer(null);
    setSelectedDocument(null);
    setFocus(null);
    setCursorDocument(openDocuments[0] ?? null);
  };

  const stopAllocating = () => {
    setActivePayer(null);
    setCursorDocument(null);
  };

  // The active receipt is used up: leave allocating mode. Its row keeps its normal colour again.
  const activeOpen = activePayer ? open.get(activePayer) ?? 0 : 0;
  React.useEffect(() => {
    if (!activePayer || activeOpen > EPSILON) return;
    const item = itemById.get(activePayer);
    setActivePayer(null);
    setCursorDocument(null);
    if (item) toast.success(`${item.reference} is fully allocated.`);
  }, [activePayer, activeOpen, itemById]);

  // The invoice under the cursor is paid: move on to the next open one, so Enter, Enter, Enter works.
  React.useEffect(() => {
    if (!activePayer || !cursorDocument) return;
    if (openDocuments.includes(cursorDocument)) return;
    const index = documentRows.findIndex((row) => row.key === `item:${cursorDocument}`);
    const after = documentRows.slice(index + 1).find((row) => row.kind === "item" && openDocuments.includes(row.item.id));
    const next = after?.kind === "item" ? after.item.id : openDocuments[openDocuments.length - 1] ?? null;
    setCursorDocument(next);
  }, [activePayer, cursorDocument, openDocuments, documentRows]);

  const moveCursor = (delta: number) => {
    if (!openDocuments.length) return;
    const index = cursorDocument ? openDocuments.indexOf(cursorDocument) : -1;
    const next = index < 0 ? (delta > 0 ? 0 : openDocuments.length - 1) : Math.min(openDocuments.length - 1, Math.max(0, index + delta));
    setCursorDocument(openDocuments[next]);
  };

  const onSelectRow = (pane: Pane) => (row: BoardRow, clickCount: number) => {
    if (activePayer && pane === "documents" && row.kind === "item") {
      // One click (or tap) allocates; the second click of a double-click must not allocate again.
      if (clickCount > 1) return;
      setCursorDocument(row.item.id);
      requestAllocate(activePayer, row.item.id);
      return;
    }
    setFocus({ pane, rowKey: row.key });
    if (row.kind === "item") {
      if (pane === "documents") setSelectedDocument((current) => (current === row.item.id ? null : row.item.id));
      else setSelectedPayer((current) => (current === row.item.id ? null : row.item.id));
    }
  };
  const onActivateItem = (pane: Pane) => (item: AllocationLedgerItem) => {
    if (pane === "payers") {
      startAllocating(item);
      return;
    }
    // An invoice double-clicked: allocate the selected receipt to it (allocating mode already did on the click).
    if (activePayer) return;
    if (selectedPayer) requestAllocate(selectedPayer, item.id);
    else toast.message(`Double-click a ${lineWord} to start allocating it, or drag it here.`);
  };

  const focusedRow = React.useMemo(() => {
    if (!focus) return null;
    return (focus.pane === "documents" ? documentRows : payerRows).find((row) => row.key === focus.rowKey) ?? null;
  }, [focus, documentRows, payerRows]);

  const unallocateFocused = () => {
    if (!ledgerReady || !focusedRow) return;
    if (focusedRow.kind === "link") {
      if (!focusedRow.reversible) {
        toast.error("This allocation cannot be undone here (withholding tax is undone from its certificate).");
        return;
      }
      setChanges((current) => toggleUnallocate(current, focusedRow));
      return;
    }
    if (!focusedRow.linkCount) {
      toast.message(
        focusedRow.item.sage && focusedRow.item.openAmount < focusedRow.item.originalAmount - EPSILON
          ? "This item was allocated in Sage. Sage's allocation lines were not imported, so it cannot be unallocated here."
          : "Nothing is allocated to this item."
      );
      return;
    }
    setChanges((current) => unallocateItem(ledgerReady, current, focusedRow.item.id));
  };

  const go = (delta: number) => {
    if (!parties.length) return;
    setPartyIndex((safeIndex + delta + parties.length) % parties.length);
  };

  const save = async () => {
    if (!partyId || !hasChanges(changes)) return;
    setSaving(true);
    try {
      const result = await commitAllocationsApi(side, {
        partyId,
        unallocate: changes.unallocate,
        allocate: changes.allocate.map(({ payerItemId, documentItemId, amount: value }) => ({
          payerItemId,
          documentItemId,
          amount: round2(value),
        })),
      });
      setChangesByParty((all) => ({ ...all, [partyId]: NO_CHANGES }));
      const parts = [
        result.allocated ? `${result.allocated} allocated` : "",
        result.unallocated ? `${result.unallocated} unallocated` : "",
      ].filter(Boolean);
      toast.success(`Saved for ${party?.name}: ${parts.join(", ")}.`);
      setLedgerRevision((value) => value + 1);
      void loadLines();
    } catch (error) {
      toast.error((error as Error).message || "Could not save allocations.");
    } finally {
      setSaving(false);
    }
  };

  // Keyboard, when not typing: ← / → switch party, Delete unallocates the selected line, Ctrl/⌘+S saves.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
        return;
      }
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.altKey || event.ctrlKey || event.metaKey || prompt) return;
      if (activePayer) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          moveCursor(event.key === "ArrowDown" ? 1 : -1);
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          if (cursorDocument) requestAllocate(activePayer, cursorDocument);
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          stopAllocating();
          return;
        }
      }
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
      if (event.key === "Delete") unallocateFocused();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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

  const batchTotal = round2(allocatable.reduce((total, line) => total + line.amount, 0));
  const batchOpen = round2(allocatable.reduce((total, line) => total + line.openAmount, 0));
  const summary = ledgerReady ? ageSummary(ledgerReady, open, today) : [];
  const uaDebits = round2(summary.reduce((total, row) => total + row.unallocatedDebits, 0));
  const uaCredits = round2(summary.reduce((total, row) => total + row.unallocatedCredits, 0));
  const balance = round2(summary.reduce((total, row) => total + row.balance, 0));
  const pendingAllocated = round2(changes.allocate.reduce((total, row) => total + row.amount, 0));
  const linkById = new Map((ledgerReady?.links ?? []).map((link) => [link.id, link]));
  const pendingUnallocated = round2(changes.unallocate.reduce((total, id) => total + (linkById.get(id)?.amount ?? 0), 0));
  const reversibleLinks = (ledgerReady?.links ?? []).filter((link) => link.reversible).length;
  const documentsOpen = round2(documentRows.reduce((total, row) => total + (row.kind === "item" ? Math.max(0, row.open) : 0), 0));
  const payersOpen = round2(payerRows.reduce((total, row) => total + (row.kind === "item" ? Math.max(0, row.open) : 0), 0));
  const busy = saving || ledgerLoading;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5 p-2 sm:p-3">
      {accountMode ? (
        <div className="flex flex-wrap items-center gap-2 rounded border bg-muted/40 px-2 py-1 text-[11px]">
          <span className="font-medium">{PartyWord}</span>
          <div className="w-80 max-w-full">
            <AsyncSearchableSelect
              value={accountPartyId}
              onValueChange={(value) => {
                if (value === accountPartyId) return;
                if (hasChanges(changes) && !window.confirm(`Leave ${party?.name || `this ${partyWord}`} without saving?`)) return;
                if (accountPartyId) setChangesByParty((all) => ({ ...all, [accountPartyId]: NO_CHANGES }));
                onPartyChange?.(value);
              }}
              onOptionSelect={(option) => setPickedOption(option as PartyLookupOption | null)}
              loadOptions={payout ? searchApSupplierOptionsApi : searchArCustomerOptionsApi}
              selectedOption={
                pickedOption ??
                (ledgerReady ? { id: ledgerReady.party.id, label: ledgerReady.party.name, description: ledgerReady.party.code } : null)
              }
              placeholder={`Select ${partyWord} to allocate`}
              searchPlaceholder="Type name, code, phone, or email"
              emptyMessage={`No ${partyWord}s found.`}
              recentStorageKey={payout ? "lookup:recent-suppliers" : "lookup:recent-customers"}
              triggerClassName="h-7 text-xs"
            />
          </div>
          {ledgerReady?.party.code ? <span className="text-muted-foreground">{ledgerReady.party.code}</span> : null}
          <form
            className="ml-auto flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (batchInput.trim()) router.push(`?batch=${encodeURIComponent(batchInput.trim())}`);
            }}
          >
            <Input
              aria-label="Batch number"
              placeholder="Or open a batch no."
              className="h-6 w-44 text-[11px]"
              value={batchInput}
              onChange={(event) => setBatchInput(event.target.value)}
            />
            <Button type="submit" size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={!batchInput.trim()}>
              Open
            </Button>
          </form>
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-2 rounded border bg-muted/40 px-2 py-1 text-[11px]">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 w-6 p-0"
          aria-label={`Previous ${partyWord}`}
          onClick={() => go(-1)}
          disabled={parties.length < 2}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        <select
          aria-label={`Jump to ${partyWord}`}
          className="h-6 max-w-[18rem] rounded border bg-background px-1.5 text-[11px] font-semibold"
          value={party?.id ?? ""}
          onChange={(event) => setPartyIndex(Math.max(0, parties.findIndex((item) => item.id === event.target.value)))}
        >
          {parties.map((item, index) => (
            <option key={item.id} value={item.id}>
              {index + 1}. {item.name}
              {hasChanges(changesByParty[item.id]) ? " •" : ""}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 w-6 p-0"
          aria-label={`Next ${partyWord}`}
          onClick={() => go(1)}
          disabled={parties.length < 2}
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
        <span className="text-muted-foreground">
          {PartyWord} {parties.length ? safeIndex + 1 : 0} of {parties.length}
          {ledgerReady?.party.code ? ` · ${ledgerReady.party.code}` : ""}
        </span>
        <span className="ml-auto tabular-nums text-muted-foreground">
          Batch <span className="font-semibold text-foreground">{batchNumber}</span> · Total{" "}
          <span className="font-semibold text-foreground">{formatAmount(currency, batchTotal)}</span> · On account{" "}
          <span className="font-semibold text-foreground">{formatAmount(currency, batchOpen)}</span>
          {unsavedParties.length ? (
            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              Unsaved on {unsavedParties.length} {partyWord}
              {unsavedParties.length === 1 ? "" : "s"}
            </span>
          ) : null}
        </span>
      </div>
      )}

      {/* Toolbar, like Sage's: Close · Save · Unallocate All · Unallocate Item · Prompt */}
      <div className="flex flex-wrap items-center gap-1 rounded border bg-background px-1.5 py-1 text-[11px]" role="toolbar" aria-label="Allocations">
        <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" asChild>
          <Link
            href={accountMode ? (payout ? "/ap/payments" : "/ar/payments") : gridHref}
            onClick={(event) => {
              if (anyUnsaved && !window.confirm("Leave without saving your allocations?")) event.preventDefault();
            }}
          >
            Close
          </Link>
        </Button>
        <Button
          size="sm"
          className="h-6 gap-1 px-2 text-[11px]"
          disabled={!hasChanges(changes) || busy}
          onClick={() => void save()}
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
          Save
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-2 text-[11px]"
          disabled={!hasChanges(changes) || busy}
          onClick={() => setChanges(() => NO_CHANGES)}
        >
          <RotateCcw className="h-3 w-3" /> Discard
        </Button>
        <span className="mx-1 h-4 w-px bg-border" />
        <Button
          size="sm"
          variant="outline"
          className="h-6 gap-1 px-2 text-[11px]"
          disabled={!selectedDocument || !selectedPayer || busy}
          onClick={() => selectedPayer && selectedDocument && requestAllocate(selectedPayer, selectedDocument)}
          title={`Allocate the selected ${lineWord} to the selected ${docWord}`}
        >
          <Link2 className="h-3 w-3" /> Allocate
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-6 gap-1 px-2 text-[11px]"
          disabled={!focusedRow || busy}
          onClick={unallocateFocused}
          title="Unallocate the selected line, or every line of the selected item (Delete)"
        >
          {focusedRow?.kind === "link" && focusedRow.state === "undo" ? (
            <>
              <Undo2 className="h-3 w-3" /> Keep allocation
            </>
          ) : (
            <>
              <Unlink className="h-3 w-3" /> Unallocate item
            </>
          )}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-6 gap-1 px-2 text-[11px] text-destructive"
          disabled={!ledgerReady || (!reversibleLinks && !changes.allocate.length) || busy}
          onClick={() => setConfirmUnallocateAll(true)}
        >
          <Unlink className="h-3 w-3" /> Unallocate all
        </Button>
        <label className="ml-1 flex items-center gap-1 text-muted-foreground">
          <input type="checkbox" checked={usePrompt} onChange={(event) => setUsePrompt(event.target.checked)} />
          Prompt for amount
        </label>
        <span className="mx-1 h-4 w-px bg-border" />
        <label className="flex items-center gap-1 text-muted-foreground">
          <input
            type="checkbox"
            checked={filters.showSettled}
            onChange={(event) => setFilters((current) => ({ ...current, showSettled: event.target.checked }))}
          />
          Show fully allocated
        </label>
        <label className="flex items-center gap-1 text-muted-foreground">
          <input
            type="checkbox"
            checked={filters.showLinks}
            onChange={(event) => setFilters((current) => ({ ...current, showLinks: event.target.checked }))}
          />
          Show allocations
        </label>
        <div className="relative ml-auto">
          <Search className="pointer-events-none absolute left-1.5 top-1.5 h-3 w-3 text-muted-foreground" />
          <Input
            aria-label="Search references"
            placeholder="Find reference…"
            className="h-6 w-44 pl-6 text-[11px]"
            value={filters.search}
            onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
          />
        </div>
      </div>

      {!parties.length ? (
        <div className="rounded border p-10 text-center text-sm text-muted-foreground">
          {accountMode
            ? `Select a ${partyWord} above to see their account and allocate.`
            : `No ${lineWord}s to allocate in batch ${batchNumber}.`}
        </div>
      ) : !ledgerReady ? (
        <div className="flex flex-1 items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
          {ledgerLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Loading {party?.name}…
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setLedgerRevision((value) => value + 1)}>
              Retry
            </Button>
          )}
        </div>
      ) : (
        <>
          {ledgerReady.truncated ? (
            <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              This account is very long; only its newest 20,000 entries are shown.
            </p>
          ) : null}
          {activePayer && itemById.get(activePayer) ? (
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-emerald-600 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
              role="status"
              aria-label={`Allocating ${lineWord}`}
            >
              <span>
                Allocating <span className="font-semibold">{itemById.get(activePayer)!.reference}</span> ·{" "}
                <span className="font-semibold tabular-nums">{formatAmount(currency, activeOpen)}</span> left
              </span>
              <span className="text-emerald-800/80 dark:text-emerald-200/80">
                Tap an {docWord} to allocate, or use ↑ ↓ and Enter. Esc stops.
              </span>
              <Button size="sm" variant="outline" className="ml-auto h-6 px-2 text-[11px]" onClick={stopAllocating}>
                Done
              </Button>
            </div>
          ) : null}
          <div className={cn("grid min-h-0 flex-1 gap-1.5 xl:grid-cols-2", ledgerLoading && "opacity-70")}>
            <LedgerPane
              pane="documents"
              title={payout ? "Bills and debits" : "Invoices and debits"}
              subtitle={`${formatAmount(currency, documentsOpen)} outstanding`}
              rows={documentRows}
              today={today}
              focus={focus}
              selectedItemId={selectedDocument}
              cursorItemId={activePayer ? cursorDocument : null}
              pickMode={Boolean(activePayer)}
              batchNumber={batchNumber}
              dragFrom={dragFrom}
              setDragFrom={setDragFrom}
              onSelectRow={onSelectRow("documents")}
              onActivateItem={onActivateItem("documents")}
              onDropItem={onDropItem}
              docWord={docWord}
            />
            <LedgerPane
              pane="payers"
              title={payout ? "Payments and credits" : "Receipts and credits"}
              subtitle={`${formatAmount(currency, payersOpen)} unallocated`}
              rows={payerRows}
              today={today}
              focus={focus}
              selectedItemId={selectedPayer}
              activeItemId={activePayer}
              batchNumber={batchNumber}
              dragFrom={dragFrom}
              setDragFrom={setDragFrom}
              onSelectRow={onSelectRow("payers")}
              onActivateItem={onActivateItem("payers")}
              onDropItem={onDropItem}
              docWord={docWord}
            />
          </div>

          {/* Age summary, like Sage's bottom grid */}
          <div className="overflow-auto rounded border text-[11px] tabular-nums">
            <table className="w-full min-w-[40rem]">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="px-1.5 py-0.5 text-left font-medium">Age</th>
                  <th className="px-1.5 py-0.5 text-right font-medium">Balance</th>
                  <th className="px-1.5 py-0.5 text-right font-medium">Debits</th>
                  <th className="px-1.5 py-0.5 text-right font-medium">Credits</th>
                  <th className="px-1.5 py-0.5 text-right font-medium">UA Credits</th>
                  <th className="px-1.5 py-0.5 text-right font-medium">UA Debits</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((row) => (
                  <tr key={row.bucket} className="border-t border-border/40 leading-4">
                    <td className="px-1.5">{row.bucket}</td>
                    <td className="bg-[#f8dedb] px-1.5 text-right font-semibold dark:bg-[#5a2630]">{row.balance ? amount(row.balance) : ""}</td>
                    <td className="bg-[#dbe1f6] px-1.5 text-right dark:bg-[#26305a]">{row.debits ? amount(row.debits) : ""}</td>
                    <td className="bg-[#ddf3d6] px-1.5 text-right dark:bg-[#1f4a2c]">{row.credits ? amount(row.credits) : ""}</td>
                    <td className="px-1.5 text-right">{row.unallocatedCredits ? amount(row.unallocatedCredits) : ""}</td>
                    <td className="px-1.5 text-right">{row.unallocatedDebits ? amount(row.unallocatedDebits) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Status bar */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 rounded border bg-muted/40 px-2 py-0.5 text-[11px] tabular-nums" role="status">
            <span>
              UA Debits: <span className="font-semibold">{amount(uaDebits)}</span>
            </span>
            <span>
              UA Credits: <span className="font-semibold">{amount(uaCredits)}</span>
            </span>
            <span>
              Balance: <span className="font-semibold">{formatAmount(currency, balance)}</span>
            </span>
            {hasChanges(changes) ? (
              <span className="text-amber-700 dark:text-amber-300">
                Unsaved: {changes.allocate.length} to allocate ({amount(pendingAllocated)})
                {changes.unallocate.length ? `, ${changes.unallocate.length} to unallocate (${amount(pendingUnallocated)})` : ""}
              </span>
            ) : null}
            <span className="ml-auto text-muted-foreground">
              Double-click a {lineWord} to allocate it {docWord} by {docWord}. Or drag a {lineWord} onto a {docWord}, or select both and press Allocate.
            </span>
          </div>
        </>
      )}

      {prompt ? (
        <AmountPrompt
          state={prompt}
          currency={currency}
          onChange={(value) => setPrompt((current) => (current ? { ...current, value } : current))}
          onCancel={() => setPrompt(null)}
          onConfirm={() => {
            const value = round2(Number(prompt.value));
            setChanges((current) => addAllocation(current, prompt.payerItemId, prompt.documentItemId, value));
            setPrompt(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmUnallocateAll}
        onOpenChange={setConfirmUnallocateAll}
        title={`Unallocate everything for ${party?.name ?? `this ${partyWord}`}?`}
        description={`Every allocation on this account is marked to undo (${reversibleLinks} saved), and unsaved ones are dropped. Nothing changes until you press Save. Items allocated in Sage keep Sage's balances, because Sage's allocation lines were not imported.`}
        confirmLabel="Unallocate all"
        variant="destructive"
        onConfirm={() => {
          if (ledgerReady) setChanges(() => unallocateAll(ledgerReady));
          setConfirmUnallocateAll(false);
        }}
      />
    </div>
  );
}

function formatAmount(currency: string, value: number): string {
  return `${currency} ${amount(value)}`;
}
