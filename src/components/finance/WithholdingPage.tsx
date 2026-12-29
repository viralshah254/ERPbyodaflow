"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ColumnResizeHandle, useResizableColumns } from "@/components/ui/resizable-columns";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WithholdingPostedList } from "./WithholdingPostedList";
import { fetchFinanceAccountsApi, type FinanceAccount } from "@/lib/api/finance";
import { searchArCustomerOptionsApi } from "@/lib/api/payments";
import {
  fetchWithholdingAccountApi,
  matchWithholdingApi,
  postWithholdingApi,
  searchWithholdingInvoicesApi,
  type WithholdingInvoice,
  type WithholdingMatchResult,
} from "@/lib/api/vat-withholding";
import {
  applyMatch,
  groupsToPost,
  lineNote,
  lineState,
  readWithholdingFile,
  sumAmount,
  type LineState,
  type WithholdingLine,
} from "@/lib/finance/withholding-sheet";
import { formatNairobiDate, todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

/** Same grid as Collect receipts, Pay suppliers and General payments. */
const DEFAULT_COLUMN_WIDTHS = {
  index: 48,
  date: 84,
  name: 196,
  pin: 96,
  customer: 240,
  reference: 156,
  invoice: 140,
  open: 88,
  amount: 84,
  status: 134,
  actions: 30,
};
type ColumnKey = keyof typeof DEFAULT_COLUMN_WIDTHS;
const COLUMN_ORDER = Object.keys(DEFAULT_COLUMN_WIDTHS) as ColumnKey[];
const COLUMN_LABELS: Record<ColumnKey, string> = {
  index: "#",
  date: "Cert. date",
  name: "Name on certificate",
  pin: "KRA PIN",
  customer: "Customer",
  reference: "Invoice on certificate",
  invoice: "Our invoice",
  open: "Still owed",
  amount: "Withheld",
  status: "Status",
  actions: "",
};
const RIGHT = new Set<ColumnKey>(["open", "amount"]);
/** Every row is one line high, so only the rows in view are drawn. A month is over 3,000 of them. */
const ROW_HEIGHT = 33;
const OVERSCAN = 8;
const NEW_ACCOUNT = "new";

type Filter = "all" | LineState;
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "customer", label: "Choose customer" },
  { id: "account", label: "No invoice" },
  { id: "amount", label: "Check" },
  { id: "ready", label: "Ready" },
  { id: "posted", label: "Already posted" },
];

type Sheet = {
  fileName: string;
  lines: WithholdingLine[];
  samePin: Record<string, string[]>;
  cuAnchors?: unknown[];
  names: Record<string, string>;
  earlier: WithholdingMatchResult["earlierCredits"];
  postingDate: string;
};

function readDraft(key: string): Sheet | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? "null") as Sheet | null;
    return Array.isArray(value?.lines) && value.lines.length ? value : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, value: Sheet | null) {
  try {
    if (value?.lines.length) window.localStorage.setItem(key, JSON.stringify(value));
    else window.localStorage.removeItem(key);
  } catch {
    /* storage full or blocked: the sheet still works for this visit */
  }
}

const plural = (count: number, word: string) => `${count.toLocaleString("en-KE")} ${word}${count === 1 ? "" : "s"}`;
const amountText = (value: number) => value.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sameWithholder = (a: WithholdingLine, b: WithholdingLine) => a.withholderPin === b.withholderPin && a.withholderName === b.withholderName;
const monthName = (month: string) => new Date(`${month}-01T00:00:00.000Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

type RowActions = {
  setCustomer: (line: WithholdingLine, partyId: string, name: string) => void;
  setInvoice: (line: WithholdingLine, invoice: WithholdingInvoice | null) => void;
  remove: (line: WithholdingLine) => void;
  searchCustomers: (line: WithholdingLine, query: string) => Promise<AsyncSearchableSelectOption[]>;
};

const TRIGGER = "h-7 min-h-7 gap-1 px-1.5 py-0 text-xs";

const CertificateRow = React.memo(function CertificateRow({ line, n, busy, actions }: { line: WithholdingLine; n: number; busy: boolean; actions: RowActions }) {
  const found = React.useRef(new Map<string, WithholdingInvoice>());
  const state = lineState(line);
  const note = busy ? "Looking…" : lineNote(line);
  const warn = Boolean(line.error) || state === "customer";
  return (
    <TableRow
      data-certificate={line.certificateNo}
      style={{ height: ROW_HEIGHT }}
      className={cn("[&_td]:overflow-hidden [&_td]:truncate [&_td]:whitespace-nowrap [&_td]:px-1.5 [&_td]:py-0.5", warn && "bg-destructive/5 hover:bg-destructive/10", line.posted && "text-muted-foreground")}
    >
      <TableCell className="tabular-nums text-muted-foreground">{n}</TableCell>
      <TableCell className="tabular-nums">{line.certificateDate.split("-").reverse().join("/")}</TableCell>
      <TableCell title={`${line.withholderName} · ${line.certificateNo}`}>{line.withholderName}</TableCell>
      <TableCell className="font-mono text-[11px]">{line.withholderPin}</TableCell>
      <TableCell title={line.partyName || undefined}>
        {line.posted ? (
          line.partyName
        ) : (
          <AsyncSearchableSelect
            value={line.partyId}
            onValueChange={(id) => {
              if (!id) actions.setCustomer(line, "", "");
            }}
            onOptionSelect={(option) => option && option.id !== line.partyId && actions.setCustomer(line, option.id, option.label)}
            loadOptions={(query) => actions.searchCustomers(line, query)}
            selectedOption={line.partyId ? { id: line.partyId, label: line.partyName } : null}
            placeholder="Choose customer"
            searchPlaceholder="Search customers by name"
            emptyMessage="No customers found."
            triggerClassName={TRIGGER}
            minDropdownWidth={360}
          />
        )}
      </TableCell>
      <TableCell className="font-mono text-[11px]" title={line.invoiceNo}>{line.invoiceNo || "—"}</TableCell>
      <TableCell title={line.invoice ? `${line.invoice.number} · ${formatNairobiDate(line.invoice.date)} · total ${amountText(line.invoice.total)}${line.matchedBy === "CU_ORDER" ? " · found by CU number and amount" : ""}` : undefined}>
        {line.posted ? (
          ""
        ) : (
          <AsyncSearchableSelect
            value={line.invoice?.id ?? ""}
            onValueChange={(id) => {
              if (!id) actions.setInvoice(line, null);
            }}
            onOptionSelect={(option) => {
              const invoice = option ? found.current.get(option.id) : undefined;
              if (invoice) actions.setInvoice(line, invoice);
            }}
            loadOptions={async (query) => {
              const invoices = await searchWithholdingInvoicesApi(line.partyId, query);
              for (const invoice of invoices) found.current.set(invoice.id, invoice);
              return invoices.map((invoice) => ({ id: invoice.id, label: invoice.number, description: formatNairobiDate(invoice.date), aside: amountText(invoice.open) }));
            }}
            reloadToken={line.partyId}
            selectedOption={line.invoice ? { id: line.invoice.id, label: line.invoice.number } : null}
            disabled={!line.partyId}
            allowClear
            placeholder="None"
            searchPlaceholder="Search open invoices"
            emptyMessage="No open invoice found."
            triggerClassName={TRIGGER}
            minDropdownWidth={320}
          />
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums text-muted-foreground">{line.invoice && !line.posted ? amountText(line.invoice.open) : ""}</TableCell>
      <TableCell className="text-right font-medium tabular-nums">{amountText(line.amount)}</TableCell>
      <TableCell
        title={line.error || undefined}
        className={cn(warn ? "text-destructive" : state === "ready" && note === "Ready" ? "text-emerald-700 dark:text-emerald-400" : line.posted || busy ? "" : "text-amber-700 dark:text-amber-400")}
      >
        {note}
      </TableCell>
      <TableCell className="!px-0 text-center">
        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" aria-label={`Remove line ${n}`} onClick={() => actions.remove(line)}>
          <Icons.X className="h-3.5 w-3.5" />
        </Button>
      </TableCell>
    </TableRow>
  );
});

export function WithholdingPage() {
  const canPost = useHasPermission("finance.write", "finance.receipts.write", "admin.settings");
  const orgId = useAuthStore((s) => s.org?.orgId ?? "");
  const draftKey = `erp.withholding.sheet.${orgId || "org"}`;

  const [view, setView] = React.useState<"upload" | "posted">("upload");
  const [sheet, setSheet] = React.useState<Sheet | null>(null);
  const [loadedKey, setLoadedKey] = React.useState("");
  const [reading, setReading] = React.useState(false);
  const [busy, setBusy] = React.useState<ReadonlySet<string>>(() => new Set());
  const [filter, setFilter] = React.useState<Filter>("all");
  const [search, setSearch] = React.useState("");
  /** Offered after one line gets a customer and others from the same withholder still have none. */
  const [spread, setSpread] = React.useState<{ line: WithholdingLine; partyId: string; name: string } | null>(null);
  const [accounts, setAccounts] = React.useState<FinanceAccount[]>([]);
  const [accountId, setAccountId] = React.useState("");
  const [newAccount, setNewAccount] = React.useState("");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [scrollTop, setScrollTop] = React.useState(0);
  const gridRef = React.useRef<HTMLDivElement | null>(null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const columns = useResizableColumns<ColumnKey>("erp.withholding.columns", DEFAULT_COLUMN_WIDTHS);
  const posting = progress != null;
  const lines = React.useMemo(() => sheet?.lines ?? [], [sheet]);

  React.useEffect(() => {
    setSheet(readDraft(draftKey));
    setLoadedKey(draftKey);
  }, [draftKey]);

  React.useEffect(() => {
    if (loadedKey !== draftKey) return;
    const handle = window.setTimeout(() => writeDraft(draftKey, sheet), 600);
    return () => window.clearTimeout(handle);
  }, [draftKey, loadedKey, sheet]);

  React.useEffect(() => {
    if (!canPost) return;
    Promise.all([fetchFinanceAccountsApi(), fetchWithholdingAccountApi()])
      .then(([all, chosen]) => {
        setAccounts(all.filter((account) => account.posts !== false && (account.type === "ASSET" || account.type === "LIABILITY")));
        setAccountId(chosen.id ?? (chosen.code ? NEW_ACCOUNT : ""));
        setNewAccount(chosen.id || !chosen.code ? "" : `${chosen.code} ${chosen.name}`);
      })
      .catch((error: Error) => toast.error(error.message || "Could not load the ledger accounts."));
  }, [canPost]);

  React.useEffect(() => {
    if (!posting) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [posting]);

  const upload = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setReading(true);
    try {
      const read = await readWithholdingFile(file);
      if (!read) {
        toast.error("No certificates found in that file.", { description: "It needs the columns Withholder PIN, Invoice No, Certificate Date, VAT Withholding Amount and WHT Certificate No." });
        return;
      }
      const result = await matchWithholdingApi(read.rows);
      const names = Object.fromEntries(result.customers.map((customer) => [customer.id, customer.name]));
      const byCertificate = new Map(result.matches.map((match) => [match.certificateNo, match]));
      setSheet({
        fileName: file.name,
        lines: read.rows.map((row) => applyMatch(row, byCertificate.get(row.certificateNo), (id) => names[id] ?? id)),
        samePin: result.samePin,
        cuAnchors: result.cuAnchors,
        names,
        earlier: result.earlierCredits,
        postingDate: result.postingDate,
      });
      setFilter("all");
      setSearch("");
      setSpread(null);
      if (read.skipped.length) {
        toast.warning(`${plural(read.skipped.length, "row")} left out.`, {
          description: read.skipped.slice(0, 4).map((row) => `Row ${row.line}: ${row.reason}.`).join(" ") + (read.skipped.length > 4 ? ` ${read.skipped.length - 4} more.` : ""),
          duration: 15_000,
        });
      }
    } catch (error) {
      toast.error((error as Error).message || "Could not read that file.");
    } finally {
      setReading(false);
    }
  };

  const patchLines = (nos: ReadonlySet<string>, patch: (line: WithholdingLine) => WithholdingLine) =>
    setSheet((current) => (current ? { ...current, lines: current.lines.map((line) => (nos.has(line.certificateNo) ? patch(line) : line)) } : current));

  /** Give lines a customer, then look for their invoices on that customer. */
  const giveCustomer = async (targets: WithholdingLine[], partyId: string, name: string) => {
    const nos = new Set(targets.map((line) => line.certificateNo));
    patchLines(nos, (line) => ({ ...line, partyId, partyName: name, invoice: null, matchedBy: null, otherPin: false, error: undefined }));
    if (!partyId) return;
    setBusy((current) => new Set([...current, ...nos]));
    try {
      const taken = lines.flatMap((line) => (line.invoice && !nos.has(line.certificateNo) ? [line.invoice.id] : []));
      const result = await matchWithholdingApi(
        targets.map(({ certificateNo, withholderPin, withholderName, invoiceNo, certificateDate, amount }) => ({ certificateNo, withholderPin, withholderName, invoiceNo, certificateDate, amount, partyId })),
        taken,
        sheet?.cuAnchors,
      );
      const byCertificate = new Map(result.matches.map((match) => [match.certificateNo, match]));
      // Skip a line whose customer or invoice was changed again while this was loading.
      patchLines(nos, (line) => {
        const match = byCertificate.get(line.certificateNo);
        if (!match || line.partyId !== partyId || line.invoice) return line;
        return { ...line, invoice: match.invoice ?? null, matchedBy: match.matchedBy ?? null, posted: match.posted };
      });
    } catch (error) {
      toast.error((error as Error).message || "Could not look for the invoices.", { description: "The customer is set. Choose the invoice yourself, or leave it on account." });
    } finally {
      setBusy((current) => new Set([...current].filter((no) => !nos.has(no))));
    }
  };

  const latest = React.useRef<RowActions>(null as unknown as RowActions);
  latest.current = {
    setCustomer: (line, partyId, name) => {
      const others = partyId ? lines.some((other) => other !== line && other.certificateNo !== line.certificateNo && !other.partyId && !other.posted && sameWithholder(other, line)) : false;
      setSpread(others ? { line, partyId, name } : null);
      void giveCustomer([line], partyId, name);
    },
    setInvoice: (line, invoice) => patchLines(new Set([line.certificateNo]), (current) => ({ ...current, invoice, matchedBy: invoice ? "USER" : null, otherPin: false, error: undefined })),
    remove: (line) => setSheet((current) => (current ? { ...current, lines: current.lines.filter((other) => other.certificateNo !== line.certificateNo) } : current)),
    searchCustomers: async (line, query) => {
      const own = query.trim() ? [] : (sheet?.samePin[line.withholderPin] ?? []).map((id) => ({ id, label: sheet?.names[id] ?? id, description: "Same KRA PIN" }));
      const all = await searchArCustomerOptionsApi(query);
      return [...own, ...all.filter((option) => !own.some((mine) => mine.id === option.id))];
    },
  };
  // Handlers that never change, so editing one line does not redraw the others.
  const actions = React.useMemo<RowActions>(
    () => ({
      setCustomer: (...args) => latest.current.setCustomer(...args),
      setInvoice: (...args) => latest.current.setInvoice(...args),
      remove: (...args) => latest.current.remove(...args),
      searchCustomers: (...args) => latest.current.searchCustomers(...args),
    }),
    [],
  );

  const counts = React.useMemo(() => {
    const out: Record<Filter, number> = { all: lines.length, customer: 0, account: 0, amount: 0, ready: 0, posted: 0 };
    for (const line of lines) out[lineState(line)] += 1;
    return out;
  }, [lines]);

  const shown = React.useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return lines
      .map((line, index) => ({ line, n: index + 1 }))
      .filter(({ line }) => {
        if (filter !== "all" && lineState(line) !== filter) return false;
        if (!words.length) return true;
        const text = `${line.withholderName} ${line.withholderPin} ${line.partyName} ${line.invoiceNo} ${line.invoice?.number ?? ""} ${line.certificateNo} ${line.amount}`.toLowerCase();
        return words.every((word) => text.includes(word));
      });
  }, [filter, lines, search]);

  const height = gridRef.current?.clientHeight || 900;
  const first = Math.max(0, Math.min(Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN, shown.length - 1));
  const last = Math.min(shown.length, Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN);

  const toTop = () => {
    if (gridRef.current) gridRef.current.scrollTop = 0;
    setScrollTop(0);
  };

  const groups = React.useMemo(() => groupsToPost(lines), [lines]);
  const toPost = groups.reduce((sum, group) => sum + group.lines.length, 0);
  const total = sumAmount(groups);
  const spreadTargets = spread ? lines.filter((line) => !line.partyId && !line.posted && sameWithholder(line, spread.line)) : [];
  const failed = lines.filter((line) => line.error);

  const requestPost = () => {
    if (busy.size) return void toast.info("Still looking for invoices. Try again in a moment.");
    if (!groups.length) return void toast.error("Choose a customer on at least one line.");
    if (!accountId) return void toast.error("Choose the ledger account for the withheld VAT.");
    if (!sheet?.postingDate) return void toast.error("Choose the posting date.");
    setConfirmOpen(true);
  };

  const post = async () => {
    if (!sheet || posting) return;
    setConfirmOpen(false);
    setProgress({ done: 0, total: groups.length });
    let certificates = 0;
    let amount = 0;
    let problems = 0;
    // One customer at a time. A problem on one does not hold back the others.
    for (const [index, group] of groups.entries()) {
      const nos = new Set(group.lines.map((line) => line.certificateNo));
      try {
        const result = await postWithholdingApi({
          partyId: group.partyId,
          postingDate: sheet.postingDate,
          accountId: accountId === NEW_ACCOUNT ? undefined : accountId,
          fileName: sheet.fileName,
          rows: group.lines.map(({ certificateNo, withholderPin, withholderName, invoiceNo, certificateDate, amount: value, invoice }) => ({
            certificateNo, withholderPin, withholderName, invoiceNo, certificateDate, amount: value, documentId: invoice?.id,
          })),
        });
        certificates += result.posted;
        amount += result.amount;
        setSheet((current) => (current ? { ...current, lines: current.lines.filter((line) => !nos.has(line.certificateNo)) } : current));
      } catch (error) {
        problems += 1;
        const message = (error as Error).message || "Did not post.";
        patchLines(nos, (line) => ({ ...line, error: message }));
      }
      setProgress({ done: index + 1, total: groups.length });
    }
    setProgress(null);
    toTop();
    const summary = `${plural(certificates, "certificate")} posted, ${formatMoney(amount, "KES")}.`;
    if (problems) {
      toast.error(`${plural(problems, "customer")} did not post.`, { description: `${summary} The lines left in red say why.` });
      return;
    }
    const left = lines.length - toPost - counts.posted;
    toast.success(summary, left ? { description: `${plural(left, "line")} without a customer stay here.` } : undefined);
    if (!left) {
      setSheet(null);
      setView("posted");
    }
  };

  const header = (
    <PageHeader
      title="KRA withholding"
      dense
      titleClassName="text-base sm:text-lg"
      breadcrumbs={[{ label: "Finance", href: "/finance" }, { label: "KRA withholding" }]}
      sticky
      showCommandHint
      titleAddon={
        view === "upload" && lines.length ? (
          <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
            To post <span className="font-semibold text-foreground">{formatMoney(total, "KES")}</span>
            <span className="mx-1.5">·</span>
            {plural(toPost, "certificate")}
            <span className="mx-1.5">·</span>
            {plural(groups.length, "customer")}
          </p>
        ) : null
      }
      actions={
        <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="View">
          {(["upload", "posted"] as const).map((id) => (
            <Button key={id} type="button" size="sm" variant={view === id ? "secondary" : "ghost"} aria-pressed={view === id} disabled={posting} className="h-7 px-2.5 text-xs" onClick={() => setView(id)}>
              {id === "upload" ? "Upload" : "Posted"}
            </Button>
          ))}
        </div>
      }
    />
  );

  if (view === "posted" || !canPost) {
    return (
      <PageShell className={LIST_PAGE_SHELL_CLASS}>
        {header}
        <WithholdingPostedList />
      </PageShell>
    );
  }

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      {header}
      <fieldset disabled={posting} className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-xs shadow-sm">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" aria-label="KRA withholding Excel file" onChange={(event) => void upload(event.target.files?.[0])} />
          <Button type="button" size="sm" variant={lines.length ? "outline" : "default"} className="h-8" disabled={reading} onClick={() => fileRef.current?.click()} data-tutorial-hint="withholding-upload">
            {reading ? <Icons.Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Icons.Upload className="mr-1.5 h-3.5 w-3.5" />}
            {reading ? "Finding customers and invoices…" : "Upload Excel"}
          </Button>
          <span className="min-w-0 truncate text-muted-foreground" title={sheet?.fileName}>
            {sheet?.fileName ?? "VAT customers withheld and paid to KRA."}
          </span>
          {sheet ? (
            <div className="ml-auto flex flex-wrap items-center gap-1.5" data-tutorial-hint="withholding-settings">
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                Posting date
                <Input type="date" max={todayNairobiYmd()} className="h-8 w-[8.5rem] px-2 text-xs" value={sheet.postingDate} onChange={(event) => setSheet({ ...sheet, postingDate: event.target.value })} />
              </label>
              <span className="text-[11px] text-muted-foreground">Withheld VAT goes to</span>
              <SearchableSelect
                value={accountId}
                onValueChange={setAccountId}
                options={[...(newAccount ? [{ id: NEW_ACCOUNT, label: newAccount }] : []), ...accounts.map((account) => ({ id: account.id, label: `${account.code} ${account.name}` }))]}
                placeholder="Choose account"
                searchPlaceholder="Type to search account"
                className="w-56"
                triggerClassName="h-8 px-2 text-xs"
              />
            </div>
          ) : null}
        </div>

        {sheet?.earlier.length ? (
          <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Sage already credited KRA withholding for {sheet.earlier.map((row) => `${monthName(row.month)} (${plural(row.customers, "credit")}, ${formatMoney(row.amount, "KES")})`).join(" and ")}. Posting these certificates credits those customers a second time.
          </p>
        ) : null}

        {spread && spreadTargets.length ? (
          <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/50 px-2.5 py-1.5 text-xs">
            <span>
              {plural(spreadTargets.length, "more line")} from {spread.line.withholderName} {spreadTargets.length === 1 ? "has" : "have"} no customer.
            </span>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setSpread(null);
                void giveCustomer(spreadTargets, spread.partyId, spread.name);
              }}
            >
              Use {spread.name} for {spreadTargets.length === 1 ? "it" : "all"}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSpread(null)}>
              I will choose each
            </Button>
          </div>
        ) : null}

        {lines.length ? (
          <>
            <div className="flex flex-wrap items-center gap-1.5" data-tutorial-hint="withholding-filters">
              {FILTERS.filter((item) => item.id === "all" || item.id === filter || counts[item.id]).map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="sm"
                  variant={filter === item.id ? "secondary" : "ghost"}
                  aria-pressed={filter === item.id}
                  className="h-7 gap-1.5 px-2 text-xs"
                  onClick={() => {
                    setFilter(item.id);
                    toTop();
                  }}
                >
                  {item.label}
                  <span className={cn("tabular-nums text-muted-foreground", item.id === "customer" && "font-semibold text-destructive")}>{counts[item.id].toLocaleString("en-KE")}</span>
                </Button>
              ))}
              <Input
                aria-label="Search certificates"
                className="ml-auto h-8 w-64 px-2 text-xs"
                placeholder="Search customer, invoice, PIN or certificate"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  toTop();
                }}
              />
            </div>

            <div
              ref={gridRef}
              className="h-[calc(100dvh-16rem)] min-h-[20rem] overflow-auto rounded-md border"
              onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
              data-tutorial-hint="withholding-lines"
            >
              <table className="table-fixed caption-bottom text-xs" style={{ width: columns.totalWidth, minWidth: "100%" }}>
                <colgroup>
                  {COLUMN_ORDER.map((key) => (
                    <col key={key} style={{ width: columns.widths[key] }} />
                  ))}
                </colgroup>
                <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                  <TableRow className="hover:bg-transparent [&_th]:relative [&_th]:h-7 [&_th]:overflow-hidden [&_th]:text-ellipsis [&_th]:whitespace-nowrap [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-[11px] [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal">
                    {COLUMN_ORDER.map((key) => (
                      <TableHead key={key} className={cn(RIGHT.has(key) && "text-right")}>
                        {COLUMN_LABELS[key]}
                        {key !== "index" && key !== "actions" ? (
                          <ColumnResizeHandle label={COLUMN_LABELS[key]} width={columns.widths[key]} onResize={(width) => columns.setWidth(key, width)} onReset={() => columns.resetWidth(key)} />
                        ) : null}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {first > 0 ? <tr aria-hidden style={{ height: first * ROW_HEIGHT }} /> : null}
                  {shown.slice(first, last).map(({ line, n }) => (
                    <CertificateRow key={line.certificateNo} line={line} n={n} busy={busy.has(line.certificateNo)} actions={actions} />
                  ))}
                  {last < shown.length ? <tr aria-hidden style={{ height: (shown.length - last) * ROW_HEIGHT }} /> : null}
                  {!shown.length ? (
                    <TableRow>
                      <TableCell colSpan={COLUMN_ORDER.length} className="py-8 text-center text-muted-foreground">
                        No certificates match.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pr-16">
              <p className={cn("mr-auto text-[11px]", failed.length ? "text-destructive" : "text-muted-foreground")}>
                {failed.length
                  ? `${failed[0]!.partyName}: ${failed[0]!.error}`
                  : "Certificates with no open invoice stay on the customer's account. Unposted lines are kept on this computer."}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const before = sheet;
                  setSheet(null);
                  toast.info("Sheet cleared.", { action: { label: "Undo", onClick: () => setSheet(before) } });
                }}
              >
                Clear
              </Button>
              <Button type="button" size="sm" onClick={requestPost} data-tutorial-hint="withholding-post">
                {progress ? `Posting customer ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : "Post withholding"}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex min-h-[20rem] flex-1 flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center">
            <Icons.FileSpreadsheet className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">Upload the withholding certificates from iTax</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Customers and invoices are filled in from the KRA PIN and invoice number. You check them, choose the ones that are missing, then post. Each invoice goes down by the VAT the customer paid to KRA.
            </p>
          </div>
        )}
      </fieldset>

      <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-[50%] top-[50%] z-50 grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-5 shadow-lg">
            <div className="space-y-1">
              <Dialog.Title className="text-base font-semibold">Post {plural(toPost, "certificate")}?</Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">Each customer gets one credit for the VAT they withheld.</Dialog.Description>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/50 p-3 text-xs">
              <dt className="text-muted-foreground">Customers</dt>
              <dd className="font-medium tabular-nums">{groups.length}</dd>
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(total, "KES")}</dd>
              <dt className="text-muted-foreground">Posting date</dt>
              <dd className="font-medium">{formatNairobiDate(sheet?.postingDate)}</dd>
              <dt className="text-muted-foreground">Account</dt>
              <dd className="font-medium">{accountId === NEW_ACCOUNT ? newAccount : accounts.filter((account) => account.id === accountId).map((account) => `${account.code} ${account.name}`)[0]}</dd>
            </dl>
            {counts.amount ? <p className="text-xs text-amber-700 dark:text-amber-400">{plural(counts.amount, "line")} may have the wrong customer or invoice. Look at them under “Check” first.</p> : null}
            {counts.customer ? <p className="text-xs text-muted-foreground">{plural(counts.customer, "line")} without a customer will stay on the screen.</p> : null}
            {sheet?.earlier.length ? <p className="text-xs font-medium text-destructive">Sage already credited {sheet.earlier.map((row) => monthName(row.month)).join(" and ")}. Those customers will be credited twice.</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={() => void post()}>
                Post
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </PageShell>
  );
}
