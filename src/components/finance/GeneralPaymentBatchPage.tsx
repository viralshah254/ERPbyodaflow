"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ExceptionBanner } from "@/components/operational/ExceptionBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ColumnResizeHandle, useResizableColumns } from "@/components/ui/resizable-columns";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchFinanceAccountsApi, type FinanceAccount } from "@/lib/api/finance";
import { createGeneralPaymentApi, fetchGeneralPaymentsApi, type GeneralPaymentMethod, type GeneralPaymentRow } from "@/lib/api/payments";
import { fetchRouteOptions } from "@/lib/api/lookups";
import { GeneralPaymentExcelButton } from "./GeneralPaymentExcelButton";
import { fetchBankAccountsApi } from "@/lib/api/treasury-ops";
import {
  alreadyPosted,
  blankLine,
  dayToRepeat,
  draftFromOldBatch,
  lineAmount,
  lineProblem,
  lineTouched,
  linesFromDay,
  linesTotal,
  mainPaidFrom,
  methodForAccount,
  parseDraft,
  rememberedLedgerAccount,
  repeatedLines,
  type GeneralPaymentLine,
} from "@/lib/finance/general-payment-batch";
import { cashBookSetupIssues, isLinkedCashBook, paidFromNotLinkedNotice, postFailure, withReturnTo } from "@/lib/finance/general-payment-notice";
import { formatNairobiDate, todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { useCanWriteFinance } from "@/lib/rbac/use-write-guard";
import type { BankAccountRow } from "@/lib/types/treasury";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

const LIST_HREF = "/ap/general-payments";
const NEW_HREF = "/ap/general-payments/new";

const METHODS: Array<{ id: GeneralPaymentMethod; label: string }> = [
  { id: "CHEQUE", label: "Cheque" },
  { id: "CASH", label: "Cash" },
  { id: "BANK_TRANSFER", label: "Bank" },
  { id: "MPESA", label: "M-Pesa" },
];

/** Same grid as Pay suppliers and Collect receipts. Users can drag header edges to resize. */
const DEFAULT_COLUMN_WIDTHS = {
  index: 32,
  date: 136,
  payee: 220,
  account: 260,
  route: 150,
  method: 104,
  reference: 150,
  description: 200,
  amount: 120,
  actions: 72,
};
type ColumnKey = keyof typeof DEFAULT_COLUMN_WIDTHS;
type GridColumn = Exclude<ColumnKey, "index" | "actions">;
const COLUMN_ORDER = Object.keys(DEFAULT_COLUMN_WIDTHS) as ColumnKey[];
const COLUMN_LABELS: Record<ColumnKey, string> = {
  index: "#",
  date: "Date",
  payee: "Paid to",
  account: "Paid for",
  route: "Route",
  method: "Method",
  reference: "Reference",
  description: "Description",
  amount: "Amount",
  actions: "",
};

const cellInput = "h-7 min-h-7 rounded-sm px-1.5 text-xs";
const PAST_LIMIT = 500;
const PAYEE_LIST_ID = "general-payment-payees";
const NO_ERROR = { error: undefined, errorTitle: undefined, errorHref: undefined, errorLabel: undefined };

function referencePlaceholder(method: GeneralPaymentMethod): string {
  if (method === "CHEQUE") return "Cheque no.";
  if (method === "MPESA") return "M-Pesa code (optional)";
  return "Reference (optional)";
}

/** Cost accounts first, then everything else that takes postings. */
function accountRank(account: FinanceAccount): number {
  const order = ["EXPENSE", "ASSET", "LIABILITY"].indexOf(account.type);
  return order < 0 ? 3 : order;
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the grid still works for this visit */
  }
}

function focusCell(container: HTMLElement | null, rowId: string, column: GridColumn) {
  const row = Array.from(container?.querySelectorAll<HTMLElement>("[data-row-id]") ?? []).find((element) => element.dataset.rowId === rowId);
  const control = row?.querySelector<HTMLElement>(`[data-col="${column}"] :is(input, select, button)`);
  control?.focus();
  control?.scrollIntoView?.({ block: "nearest" });
}

type RowActions = {
  updateRow: (id: string, patch: Partial<GeneralPaymentLine>) => void;
  rememberAccount: (row: GeneralPaymentLine) => void;
  moveFrom: (row: GeneralPaymentLine, direction: 1 | -1, column: GridColumn) => void;
  removeRow: (row: GeneralPaymentLine) => void;
};

const PaymentRow = React.memo(function PaymentRow({
  row,
  n,
  account,
  routes,
  routesFailed,
  searchLedger,
  searchRoutes,
  actions,
}: {
  row: GeneralPaymentLine;
  n: number;
  account: AsyncSearchableSelectOption | null;
  routes: Array<{ id: string; label: string; code: string }>;
  routesFailed: boolean;
  searchLedger: (query: string) => Promise<AsyncSearchableSelectOption[]>;
  searchRoutes: (query: string) => Promise<AsyncSearchableSelectOption[]>;
  actions: RowActions;
}) {
  const navKeys = (column: GridColumn, arrows = true) => (event: React.KeyboardEvent<HTMLElement>) => {
    const down = event.key === "Enter" || (arrows && event.key === "ArrowDown");
    if (!down && !(arrows && event.key === "ArrowUp")) return;
    event.preventDefault();
    actions.moveFrom(row, down ? 1 : -1, column);
  };

  return (
    <React.Fragment>
      <TableRow data-row-id={row.id} className={cn("[&_td]:px-1.5 [&_td]:py-0.5", row.error && "bg-destructive/5 hover:bg-destructive/10")}>
        <TableCell className="tabular-nums text-muted-foreground">{n}</TableCell>
        <TableCell data-col="date">
          <Input
            aria-label={`Date ${n}`}
            type="date"
            className={cellInput}
            value={row.date}
            onChange={(event) => actions.updateRow(row.id, { date: event.target.value })}
            onKeyDown={navKeys("date")}
          />
        </TableCell>
        <TableCell data-col="payee">
          {/* ↑ / ↓ stay with the suggestions here; Enter moves lines. */}
          <Input
            aria-label={`Paid to ${n}`}
            list={PAYEE_LIST_ID}
            autoComplete="off"
            maxLength={160}
            className={cellInput}
            placeholder="Person or business"
            value={row.payeeName}
            onChange={(event) => actions.updateRow(row.id, { payeeName: event.target.value })}
            onBlur={() => actions.rememberAccount(row)}
            onKeyDown={navKeys("payee", false)}
          />
        </TableCell>
        <TableCell className="overflow-hidden" data-col="account" title={account?.label}>
          <AsyncSearchableSelect
            value={row.ledgerAccountId}
            onValueChange={(ledgerAccountId) => actions.updateRow(row.id, { ledgerAccountId })}
            loadOptions={searchLedger}
            selectedOption={account}
            placeholder="Fuel, repairs, service…"
            searchPlaceholder="Search accounts, e.g. fuel, repairs"
            emptyMessage="No matching account."
            searchDebounceMs={0}
            triggerClassName="h-7 min-h-7 gap-1 px-1.5 py-0 text-xs"
            minDropdownWidth={400}
            onArrowDownWhenClosed={() => actions.moveFrom(row, 1, "account")}
          />
        </TableCell>
        <TableCell className="overflow-hidden" data-col="route" title={row.routeName || undefined}>
          <AsyncSearchableSelect
            value={row.routeId}
            onValueChange={(routeId) => actions.updateRow(row.id, { routeId, routeName: routes.find((route) => route.id === routeId)?.label ?? "" })}
            loadOptions={searchRoutes}
            selectedOption={row.routeId ? { id: row.routeId, label: row.routeName || "Route" } : null}
            reloadToken={routes.length}
            allowClear
            placeholder="Optional"
            searchPlaceholder="Search routes"
            emptyMessage={routesFailed ? "Routes could not be loaded. You can post without one." : "No matching route."}
            searchDebounceMs={0}
            triggerClassName="h-7 min-h-7 gap-1 px-1.5 py-0 text-xs"
            minDropdownWidth={260}
            onArrowDownWhenClosed={() => actions.moveFrom(row, 1, "route")}
          />
        </TableCell>
        <TableCell data-col="method">
          <select
            aria-label={`Method ${n}`}
            className="flex h-7 w-full rounded-sm border border-input bg-background px-1.5 text-xs"
            value={row.method}
            onChange={(event) => actions.updateRow(row.id, { method: event.target.value as GeneralPaymentMethod })}
            onKeyDown={navKeys("method", false)}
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
            aria-label={`Reference ${n}`}
            className={cellInput}
            placeholder={referencePlaceholder(row.method)}
            value={row.reference}
            onChange={(event) => actions.updateRow(row.id, { reference: event.target.value })}
            onKeyDown={navKeys("reference")}
          />
        </TableCell>
        <TableCell data-col="description">
          <Input
            aria-label={`Description ${n}`}
            className={cellInput}
            placeholder="Description (optional)"
            value={row.description}
            onChange={(event) => actions.updateRow(row.id, { description: event.target.value })}
            onKeyDown={navKeys("description")}
          />
        </TableCell>
        <TableCell data-col="amount">
          <Input
            aria-label={`Amount ${n}`}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            className={cn(cellInput, "text-right tabular-nums")}
            placeholder="Amount"
            value={row.amount}
            onChange={(event) => actions.updateRow(row.id, { amount: event.target.value })}
            onKeyDown={navKeys("amount")}
          />
        </TableCell>
        <TableCell className="text-right">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-1.5 text-xs"
            aria-label={`Remove line ${n}`}
            onClick={() => actions.removeRow(row)}
          >
            Remove
          </Button>
        </TableCell>
      </TableRow>
      {row.error ? (
        <TableRow className="border-b bg-destructive/5 hover:bg-destructive/5">
          <TableCell />
          <TableCell colSpan={9} className="px-1.5 pb-1 pt-0 text-[11px] leading-tight text-destructive" role="alert">
            {row.errorTitle ? <span className="font-medium">{row.errorTitle}. </span> : null}
            {row.error}
            {row.errorHref && row.errorLabel ? (
              <a href={row.errorHref} target="_blank" rel="noopener noreferrer" className="ml-1.5 font-medium text-primary underline underline-offset-2">
                {row.errorLabel}
              </a>
            ) : null}
          </TableCell>
        </TableRow>
      ) : null}
    </React.Fragment>
  );
});

export function GeneralPaymentBatchPage() {
  const router = useRouter();
  const canWrite = useCanWriteFinance();
  const orgId = useAuthStore((s) => s.org?.orgId ?? "");
  const draftKey = `erp.gp.grid.${orgId || "org"}`;
  const oldBatchKey = `erp.gp.batch.${orgId || "org"}`;

  const [accounts, setAccounts] = React.useState<FinanceAccount[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<BankAccountRow[]>([]);
  const [past, setPast] = React.useState<GeneralPaymentRow[]>([]);
  const [routes, setRoutes] = React.useState<Array<{ id: string; label: string; code: string }>>([]);
  const [routesFailed, setRoutesFailed] = React.useState(false);
  const [repeatFor, setRepeatFor] = React.useState(todayNairobiYmd);
  /** Blank until the user picks a day themselves; the suggested day is used meanwhile. */
  const [repeatPicked, setRepeatPicked] = React.useState("");
  const [repeating, setRepeating] = React.useState(false);
  const [setupLoaded, setSetupLoaded] = React.useState(false);
  const [bankAccountId, setBankAccountId] = React.useState("");
  const [rows, setRows] = React.useState<GeneralPaymentLine[]>(() => [blankLine()]);
  const [loadedKey, setLoadedKey] = React.useState("");
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [focusTarget, setFocusTarget] = React.useState<{ rowId: string; column: GridColumn } | null>(null);
  const gridRef = React.useRef<HTMLDivElement | null>(null);
  const columns = useResizableColumns<ColumnKey>("erp.collect-receipts.columns.general", DEFAULT_COLUMN_WIDTHS);
  const posting = progress != null;

  const loadPast = React.useCallback(() => {
    fetchGeneralPaymentsApi({ limit: PAST_LIMIT })
      .then(setPast)
      .catch(() => undefined);
  }, []);

  const loadSetup = React.useCallback(async () => {
    const [ledger, banks] = await Promise.all([fetchFinanceAccountsApi(), fetchBankAccountsApi()]);
    setAccounts(ledger);
    setBankAccounts(banks);
  }, []);

  React.useEffect(() => {
    loadSetup()
      .catch((e) => toast.error((e as Error).message || "Failed to load accounts."))
      .finally(() => setSetupLoaded(true));
    // Past payments make suggestions and the day to repeat; entry works without them.
    loadPast();
    fetchRouteOptions()
      .then(setRoutes)
      .catch(() => setRoutesFailed(true));
    // The user fixes accounts in another tab; pick the change up when they come back.
    const onFocus = () => void loadSetup().catch(() => undefined);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadPast, loadSetup]);

  React.useEffect(() => {
    let draft = parseDraft(readJson(draftKey));
    if (!draft?.rows.some(lineTouched)) {
      const old = draftFromOldBatch(readJson(oldBatchKey));
      if (old) {
        draft = old.draft;
        writeJson(draftKey, draft);
        writeJson(oldBatchKey, old.left.length ? old.left : null);
      }
    }
    setBankAccountId(draft?.bankAccountId ?? "");
    setRows(draft?.rows ?? [blankLine()]);
    setLoadedKey(draftKey);
  }, [draftKey, oldBatchKey]);

  React.useEffect(() => {
    if (loadedKey !== draftKey) return;
    writeJson(draftKey, bankAccountId || rows.some(lineTouched) ? { bankAccountId, rows } : null);
  }, [bankAccountId, draftKey, loadedKey, rows]);

  // Runs after a new line renders, so focus lands in the same column on the next or previous line.
  React.useEffect(() => {
    if (!focusTarget) return;
    const handle = window.requestAnimationFrame(() => {
      focusCell(gridRef.current, focusTarget.rowId, focusTarget.column);
      setFocusTarget(null);
    });
    return () => window.cancelAnimationFrame(handle);
  }, [focusTarget]);

  const activeBanks = React.useMemo(() => bankAccounts.filter((bank) => bank.active), [bankAccounts]);
  const bank = activeBanks.find((row) => row.id === bankAccountId);
  const currency = bank?.currency || "KES";
  const setupIssues = React.useMemo(() => cashBookSetupIssues({ bankAccounts, accounts }), [bankAccounts, accounts]);

  const chooseBank = React.useCallback(
    (id: string) => {
      setBankAccountId(id);
      const chosen = activeBanks.find((row) => row.id === id);
      if (!chosen) return;
      const method = methodForAccount(chosen.name);
      setRows((current) => current.map((row) => (lineTouched(row) ? row : { ...row, method })));
    },
    [activeBanks],
  );

  // One paid-from account is almost always the one to use: no need to ask.
  React.useEffect(() => {
    if (loadedKey === draftKey && !bankAccountId && activeBanks.length === 1) chooseBank(activeBanks[0]!.id);
  }, [activeBanks, bankAccountId, chooseBank, draftKey, loadedKey]);

  const ledgerOptions = React.useMemo(
    () =>
      accounts
        .filter((account) => account.posts !== false)
        .sort((a, b) => accountRank(a) - accountRank(b) || a.code.localeCompare(b.code, undefined, { numeric: true }))
        .map((account) => ({
          id: account.id,
          label: `${account.code} ${account.name}`,
          search: `${account.code} ${account.name} ${account.type} ${account.description ?? ""}`.toLowerCase(),
        })),
    [accounts],
  );
  /** Only cost accounts are suggested for an Excel list; any account can still be searched. */
  const expenseAccounts = React.useMemo(() => {
    const expense = new Set(accounts.filter((account) => account.type === "EXPENSE").map((account) => account.id));
    return ledgerOptions.map((option) => ({ id: option.id, label: option.label, suggest: expense.has(option.id) }));
  }, [accounts, ledgerOptions]);
  const ledgerById = React.useMemo(() => new Map(ledgerOptions.map((option) => [option.id, option])), [ledgerOptions]);
  const searchLedger = React.useCallback(
    async (query: string): Promise<AsyncSearchableSelectOption[]> => {
      const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      return ledgerOptions
        .filter((option) => words.every((word) => option.search.includes(word)))
        .slice(0, 200)
        .map(({ id, label }) => ({ id, label }));
    },
    [ledgerOptions],
  );

  const searchRoutes = React.useCallback(
    async (query: string): Promise<AsyncSearchableSelectOption[]> => {
      const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      return routes
        .filter((route) => words.every((word) => `${route.label} ${route.code}`.toLowerCase().includes(word)))
        .map(({ id, label }) => ({ id, label }));
    },
    [routes],
  );

  const payees = React.useMemo(() => {
    const names = new Map<string, string>();
    for (const row of past) if (row.payeeName) names.set(row.payeeName.toLowerCase(), row.payeeName);
    return [...names.values()].sort((a, b) => a.localeCompare(b)).slice(0, 300);
  }, [past]);

  const updateRow = (id: string, patch: Partial<GeneralPaymentLine>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...NO_ERROR, ...patch } : row)));

  const rememberAccount = (row: GeneralPaymentLine) => {
    if (row.ledgerAccountId || !row.payeeName.trim()) return;
    const remembered = rememberedLedgerAccount(row.payeeName, rows.filter((other) => other.id !== row.id), past);
    if (remembered && ledgerById.has(remembered)) updateRow(row.id, { ledgerAccountId: remembered });
  };

  const moveFrom = (row: GeneralPaymentLine, direction: 1 | -1, column: GridColumn) => {
    const target = rows[rows.findIndex((item) => item.id === row.id) + direction];
    if (target) {
      setFocusTarget({ rowId: target.id, column });
      return;
    }
    if (direction === -1) return;
    // Last line: ↓ or Enter adds a blank one, carrying the date and method forward.
    const next = blankLine({ date: row.date || undefined, method: row.method });
    setRows((current) => [...current, next]);
    setFocusTarget({ rowId: next.id, column });
  };

  const removeRow = (row: GeneralPaymentLine) =>
    setRows((current) => (current.length === 1 ? [blankLine({ method: row.method })] : current.filter((item) => item.id !== row.id)));

  // Rows get handlers that never change, so typing in one line does not redraw a few hundred others.
  const latest = React.useRef<RowActions>({ updateRow, rememberAccount, moveFrom, removeRow });
  React.useLayoutEffect(() => {
    latest.current = { updateRow, rememberAccount, moveFrom, removeRow };
  });
  const actions = React.useMemo<RowActions>(
    () => ({
      updateRow: (...args) => latest.current.updateRow(...args),
      rememberAccount: (...args) => latest.current.rememberAccount(...args),
      moveFrom: (...args) => latest.current.moveFrom(...args),
      removeRow: (...args) => latest.current.removeRow(...args),
    }),
    [],
  );

  const addLine = () => {
    const last = rows[rows.length - 1];
    const next = blankLine({ date: last?.date || undefined, method: last?.method });
    setRows((current) => [...current, next]);
    setFocusTarget({ rowId: next.id, column: "payee" });
  };

  const repeatFrom = repeatPicked || dayToRepeat(past, repeatFor);

  /** Bring an earlier day's payments back as unposted lines, ready to adjust. */
  const repeatDay = async () => {
    if (!repeatFrom || !repeatFor || repeating) return;
    setRepeating(true);
    try {
      const [payments, posted] = await Promise.all([
        fetchGeneralPaymentsApi({ dateFrom: repeatFrom, dateTo: repeatFrom, limit: PAST_LIMIT }),
        fetchGeneralPaymentsApi({ dateFrom: repeatFor, dateTo: repeatFor, limit: PAST_LIMIT }),
      ]);
      const live = payments.filter((row) => row.status !== "CANCELLED");
      if (!live.length) return void toast.error(`No general payments on ${formatNairobiDate(repeatFrom)}. Choose another day.`);
      const current = rows.filter(lineTouched);
      // One paid-from account per grid. Only an empty grid may change it, so entered lines never move accounts.
      const usable = live.filter((row) => activeBanks.some((item) => item.id === row.bankAccountId));
      const chosenHasAny = live.some((row) => row.bankAccountId === bankAccountId);
      const from = chosenHasAny || (current.length && bankAccountId) ? bankAccountId : mainPaidFrom(usable);
      const { lines, alreadyThere } = linesFromDay({
        payments: live,
        day: repeatFor,
        bankAccountId: from,
        rows: current,
        posted,
        routes,
        accountExists: (id) => ledgerById.has(id),
      });
      const otherAccounts = [...new Set(live.filter((row) => row.bankAccountId !== from).map((row) => row.bankAccountName || "another account"))];
      const notes = [
        alreadyThere ? `${alreadyThere} already entered for ${formatNairobiDate(repeatFor)} left out.` : "",
        otherAccounts.length ? `Payments from ${otherAccounts.join(", ")} are not included. Choose that account under Paid from to bring them back.` : "",
      ].filter(Boolean);
      if (!lines.length) return void toast.info(notes.join(" ") || "Nothing to bring back.");
      if (from !== bankAccountId) setBankAccountId(from);
      setRows([...current, ...lines]);
      toast.success(`${lines.length} payment${lines.length === 1 ? "" : "s"} brought back. Change what is different, then post.`, notes.length ? { description: notes.join(" ") } : undefined);
    } catch (error) {
      toast.error((error as Error).message || "Could not load that day's payments.");
    } finally {
      setRepeating(false);
    }
  };

  const touched = rows.filter(lineTouched);
  const total = linesTotal(touched);
  const repeats = confirmOpen ? repeatedLines(rows) : [];
  const postedBefore = confirmOpen ? alreadyPosted(touched, past) : 0;
  /** An uploaded week includes days still to come. Those can wait in the grid until their day. */
  const today = todayNairobiYmd();
  const due = touched.filter((row) => row.date <= today);
  const later = touched.length - due.length;
  const laterGaps = due.length ? touched.filter((row) => row.date > today && lineProblem(row)).length : 0;

  React.useEffect(() => {
    if (!posting) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [posting]);

  /** Validate before asking anything, so problems show on their lines instead of behind the dialog. */
  const requestPost = () => {
    if (!touched.length) return void toast.error("Add at least one payment.");
    if (!bank) return void toast.error("Choose the account the money was paid from.");
    if (!isLinkedCashBook(bank)) return void toast.error(paidFromNotLinkedNotice(bank.name).message);
    const problems = new Map(touched.map((row) => [row.id, lineProblem(row)]));
    // A gap on a later day must not stop today's payments.
    const invalid = (due.length ? due : touched).filter((row) => problems.get(row.id)).length;
    if (invalid) {
      setRows((current) => current.map((row) => ({ ...row, ...NO_ERROR, error: problems.get(row.id) ?? undefined })));
      toast.error(`${invalid} line${invalid === 1 ? " needs" : "s need"} attention.`);
      return;
    }
    setConfirmOpen(true);
  };

  const postLines = async (lines: GeneralPaymentLine[]) => {
    if (!bank || posting) return;
    setConfirmOpen(false);
    setProgress({ done: 0, total: lines.length });
    let ok = 0;
    // Clearing a line renumbers the rest, so posted lines leave the grid ten at a time.
    const posted = new Set<string>();
    const clearPosted = () => {
      if (!posted.size) return;
      const done = new Set(posted);
      posted.clear();
      setRows((current) => current.filter((item) => !done.has(item.id)));
    };
    // One at a time: payment numbers are allocated by the server in order.
    for (const [index, row] of lines.entries()) {
      const reference = row.reference.trim();
      try {
        await createGeneralPaymentApi({
          clientRequestId: row.id,
          date: row.date,
          payeeName: row.payeeName.trim(),
          amount: lineAmount(row),
          bankAccountId: bank.id,
          ledgerAccountId: row.ledgerAccountId,
          paymentMethod: row.method,
          memo: row.description.trim() || undefined,
          routeWarehouseId: row.routeId || undefined,
          reference: row.method === "CASH" || row.method === "BANK_TRANSFER" ? reference || undefined : undefined,
          chequeNumber: row.method === "CHEQUE" ? reference : undefined,
          chequeDate: row.method === "CHEQUE" ? row.date : undefined,
          mpesaTransactionNo: row.method === "MPESA" ? reference.toUpperCase() || undefined : undefined,
        });
        ok += 1;
        posted.add(row.id);
        if (posted.size >= 10) clearPosted();
      } catch (error) {
        const failure = postFailure(error);
        updateRow(row.id, { error: failure.message, errorTitle: failure.title, errorHref: failure.href, errorLabel: failure.label });
      }
      setProgress({ done: index + 1, total: lines.length });
    }
    clearPosted();
    setProgress(null);
    // So lines brought in again are recognised as already posted.
    if (ok) loadPast();
    const failed = lines.length - ok;
    if (failed) {
      toast.error(`${ok} posted, ${failed} did not post. Fix the highlighted lines and post again.`);
      return;
    }
    const waiting = touched.filter((row) => !lines.includes(row));
    if (waiting.length) {
      toast.success(`${ok} payment${ok === 1 ? "" : "s"} posted. ${waiting.length} for later days stay here until you post them.`);
      return;
    }
    // Keep the paid-from account for next time; the lines are done.
    const fresh = [blankLine({ method: methodForAccount(bank.name) })];
    setRows(fresh);
    writeJson(draftKey, { bankAccountId: bank.id, rows: fresh });
    toast.success(`${ok} payment${ok === 1 ? "" : "s"} posted.`);
    router.push(LIST_HREF);
  };

  const header = (
    <PageHeader
      title="Record general payments"
      dense
      titleClassName="text-base sm:text-lg"
      breadcrumbs={[{ label: "Finance", href: "/finance" }, { label: "General Payments", href: LIST_HREF }, { label: "Record payments" }]}
      sticky
      showCommandHint
      titleAddon={
        canWrite ? (
          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            Total <span className="font-semibold text-foreground">{formatMoney(total, currency)}</span>
            <span className="mx-1.5">·</span>
            {touched.length} line{touched.length === 1 ? "" : "s"}
          </p>
        ) : null
      }
      actions={
        <Button variant="outline" size="sm" className="h-8" asChild>
          <Link href={LIST_HREF}>General Payments</Link>
        </Button>
      }
    />
  );

  if (!canWrite) {
    return (
      <PageShell>
        {header}
        <p className="p-4 text-sm text-muted-foreground">You do not have permission to record general payments.</p>
      </PageShell>
    );
  }

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      {header}
      <fieldset disabled={posting} className="flex min-h-0 flex-1 flex-col gap-2 p-3 sm:p-4">
        {setupLoaded
          ? setupIssues.map((issue) => (
              <ExceptionBanner
                key={issue.key}
                type={issue.severity}
                title={issue.title}
                description={issue.message}
                actions={[{ label: issue.label, variant: "default", onClick: () => router.push(withReturnTo(issue.href, NEW_HREF)) }]}
              />
            ))
          : null}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-2 py-1.5 shadow-sm" data-tutorial-hint="general-payment-settings">
          <p className="text-xs text-muted-foreground">Petty cash, services, fuel, repairs and taxes. Not for supplier bills.</p>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 text-[11px] text-muted-foreground">Paid from</span>
            <SearchableSelect
              value={bankAccountId}
              onValueChange={chooseBank}
              options={activeBanks.map((row) => ({
                id: row.id,
                label: isLinkedCashBook(row) ? row.name : `${row.name} — not linked to a ledger account`,
                keywords: `${row.bank} ${row.accountNumber}`,
              }))}
              placeholder="Petty cash, bank or M-Pesa"
              searchPlaceholder="Type to search account"
              className="w-52 sm:w-64"
              triggerClassName="h-8 px-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-md border bg-background px-2 py-1.5 text-xs shadow-sm">
          <span className="text-muted-foreground">Repeat payments from</span>
          <Input
            aria-label="Repeat payments from"
            type="date"
            className="h-8 w-[8.5rem] px-2 text-xs"
            value={repeatFrom}
            onChange={(event) => setRepeatPicked(event.target.value)}
          />
          <span className="text-muted-foreground">for</span>
          <Input
            aria-label="Date for the repeated payments"
            type="date"
            className="h-8 w-[8.5rem] px-2 text-xs"
            value={repeatFor}
            onChange={(event) => setRepeatFor(event.target.value)}
          />
          <Button type="button" variant="secondary" size="sm" className="h-8" disabled={!setupLoaded || !repeatFrom || !repeatFor || repeating} onClick={() => void repeatDay()}>
            {repeating ? "Loading…" : "Bring back payments"}
          </Button>
          <span className="text-muted-foreground">or</span>
          <GeneralPaymentExcelButton
            orgId={orgId}
            day={repeatFor || todayNairobiYmd()}
            method={bank ? methodForAccount(bank.name) : "CASH"}
            currency={currency}
            ready={setupLoaded}
            accounts={expenseAccounts}
            searchAccounts={searchLedger}
            routes={routes}
            searchRoutes={searchRoutes}
            past={past}
            // A new upload replaces the last one; lines typed by hand stay.
            onAdd={(lines) => setRows((current) => [...current.filter((row) => lineTouched(row) && !row.fromExcel), ...lines])}
          />
          <span className="text-[11px] text-muted-foreground">
            {repeatFrom ? "Fills the lines below. Nothing posts until you press Post payments." : "First time? Upload your Excel list and the lines fill in. After that, bring back an earlier day."}
          </span>
        </div>

        <datalist id={PAYEE_LIST_ID}>
          {payees.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        <div ref={gridRef} className="min-h-0 flex-1 overflow-auto rounded-md border" data-tutorial-hint="general-payment-batch">
          <table className="table-fixed caption-bottom text-xs" style={{ width: columns.totalWidth, minWidth: "100%" }}>
            <colgroup>
              {COLUMN_ORDER.map((key) => (
                <col key={key} style={{ width: columns.widths[key] }} />
              ))}
            </colgroup>
            <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
              <TableRow className="hover:bg-transparent [&_th]:relative [&_th]:h-7 [&_th]:overflow-hidden [&_th]:text-ellipsis [&_th]:whitespace-nowrap [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-[11px] [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal">
                {COLUMN_ORDER.map((key) => (
                  <TableHead
                    key={key}
                    className={cn(key === "amount" && "pr-3 text-right")}
                    {...(key === "account" ? { "data-tutorial-hint": "general-payment-account" } : {})}
                  >
                    {COLUMN_LABELS[key]}
                    {key !== "index" && key !== "actions" ? (
                      <ColumnResizeHandle
                        label={COLUMN_LABELS[key]}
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
                <PaymentRow
                  key={row.id}
                  row={row}
                  n={index + 1}
                  account={ledgerById.get(row.ledgerAccountId) ?? null}
                  routes={routes}
                  routesFailed={routesFailed}
                  searchLedger={searchLedger}
                  searchRoutes={searchRoutes}
                  actions={actions}
                />
              ))}
            </TableBody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pr-16">
          <p className="mr-auto text-[11px] text-muted-foreground">
            ↓ or Enter moves to the next line in the same column (adds one at the end) · Tab moves across · Unposted lines are kept on this computer.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={addLine}>
            Add line
          </Button>
          <Button type="button" size="sm" onClick={requestPost} data-tutorial-hint="general-payment-post">
            {progress ? `Posting ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : "Post payments"}
          </Button>
        </div>
      </fieldset>

      <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-[50%] top-[50%] z-50 grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-5 shadow-lg">
            <div className="space-y-1">
              <Dialog.Title className="text-base font-semibold">
                Post {touched.length} payment{touched.length === 1 ? "" : "s"}?
              </Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">Each line is recorded in the books as its own payment.</Dialog.Description>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/50 p-3 text-xs">
              <dt className="text-muted-foreground">Paid from</dt>
              <dd className="font-medium">{bank?.name ?? "—"}</dd>
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(total, currency)}</dd>
            </dl>
            {later ? (
              <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">
                {later} line{later === 1 ? " is" : "s are"} dated after today ({formatMoney(linesTotal(touched.filter((row) => row.date > today)), currency)}).
                {laterGaps ? ` ${laterGaps} of them still need${laterGaps === 1 ? "s" : ""} details, such as an amount.` : ""}
              </p>
            ) : null}
            {repeats.length ? (
              <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">
                {repeats.slice(0, 3).map((item) => `Line ${item.line} looks the same as line ${item.sameAs}.`).join(" ")}
                {repeats.length > 3 ? ` ${repeats.length - 3} more repeat too.` : ""} Check it is not entered twice.
              </p>
            ) : null}
            {postedBefore ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {postedBefore} line{postedBefore === 1 ? " looks" : "s look"} already posted for the same day. Posting again records the money twice.
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" variant={later && due.length ? "outline" : "default"} disabled={laterGaps > 0} onClick={() => void postLines(touched)}>
                {later && due.length ? `Post all ${touched.length}` : "Post"}
              </Button>
              {later && due.length ? (
                <Button type="button" size="sm" onClick={() => void postLines(due)}>
                  Post {due.length} up to today
                </Button>
              ) : null}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </PageShell>
  );
}
