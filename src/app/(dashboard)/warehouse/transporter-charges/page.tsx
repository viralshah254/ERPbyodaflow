"use client";

import * as React from "react";
import Link from "next/link";
import { Check, CircleAlert, Link2, Sparkles, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { PageShell, LIST_PAGE_BODY_PAGINATED_CLASS, LIST_PAGE_SHELL_CLASS } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { FormattedDecimalInput } from "@/components/ui/formatted-decimal-input";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { RowActions } from "@/components/ui/row-actions";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePagination } from "@/components/ui/table-pagination";
import { fetchPartiesPageApi } from "@/lib/api/parties";
import {
  fetchTransporterBills,
  fetchTransporterCharges,
  matchTransporterCharges,
  unmatchTransporterCharges,
  updateTransporterCharge,
  type TransporterBillRow,
  type TransporterChargeRow,
  type TransporterChargeStatus,
  type TransporterChargeSummary,
} from "@/lib/api/transporter-charges";
import { formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { formatMoney } from "@/lib/money";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";
import { DateRangePresets } from "@/components/ui/date-range-filter";

const STATUS_TABS: Array<{ id: TransporterChargeStatus; label: string }> = [
  { id: "OPEN", label: "To match" },
  { id: "MATCHED", label: "Matched" },
  { id: "VOID", label: "Removed" },
];

const EMPTY_SUMMARY: TransporterChargeSummary = {
  openCount: 0,
  openAmount: 0,
  openWithoutCost: 0,
  matchedCount: 0,
  matchedAmount: 0,
};

function kes(amount: number): string {
  return formatMoney(amount, "KES");
}

function sameMoney(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.01;
}

/** Text cell that saves on blur or Enter when the value changed. */
function InlineText({
  value,
  onSave,
  placeholder,
  label,
  disabled,
  className,
}: {
  value: string;
  onSave: (next: string) => Promise<void>;
  placeholder: string;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = React.useState(value);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setDraft(value), [value]);
  async function commit() {
    if (draft.trim() === value.trim()) return;
    setBusy(true);
    try {
      await onSave(draft);
    } catch {
      setDraft(value);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
        if (event.key === "Escape") setDraft(value);
      }}
      placeholder={placeholder}
      aria-label={label}
      disabled={disabled || busy}
      className={cn("h-8", className)}
    />
  );
}

function InlineCost({
  value,
  onSave,
  label,
  disabled,
}: {
  value: number;
  onSave: (next: number) => Promise<void>;
  label: string;
  disabled?: boolean;
}) {
  const initial = value > 0 ? String(value) : "";
  const [draft, setDraft] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setDraft(initial), [initial]);
  async function commit() {
    const next = draft.trim() ? Number(draft.replace(/,/g, "")) : 0;
    if (!Number.isFinite(next) || next < 0) {
      setDraft(initial);
      return;
    }
    if (sameMoney(next, value)) return;
    setBusy(true);
    try {
      await onSave(next);
    } catch {
      setDraft(initial);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormattedDecimalInput
      value={draft}
      onValueChange={setDraft}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
      }}
      placeholder="Not set"
      aria-label={label}
      disabled={disabled || busy}
      className={cn("h-8 text-right", !value && "placeholder:text-amber-600")}
    />
  );
}

export default function TransporterChargesPage() {
  const canEdit = useHasPermission("inventory.write", "inventory.transfer", "purchasing.bills.write");
  const canMatch = useHasPermission("purchasing.bills.write");

  const [status, setStatus] = React.useState<TransporterChargeStatus>("OPEN");
  const [transporter, setTransporter] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [offset, setOffset] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(50);
  const [pageSizes, setPageSizes] = React.useState<number[]>([25, 50, 100]);
  const [rows, setRows] = React.useState<TransporterChargeRow[]>([]);
  const [summary, setSummary] = React.useState<TransporterChargeSummary>(EMPTY_SUMMARY);
  const [totalCount, setTotalCount] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [version, setVersion] = React.useState(0);
  const [selected, setSelected] = React.useState<Map<string, TransporterChargeRow>>(new Map());
  const [busy, setBusy] = React.useState(false);
  const [matchOpen, setMatchOpen] = React.useState(false);

  React.useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = searchInput.trim();
      setSearch((current) => {
        if (current === next) return current;
        setOffset(0);
        return next;
      });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchTransporterCharges({
      transporterPartyId: transporter?.id,
      status,
      search,
      from,
      to,
      limit: pageSize,
      offset,
    })
      .then((page) => {
        if (cancelled) return;
        setRows(page.items);
        setSummary(page.summary);
        setTotalCount(page.totalCount);
        setHasMore(page.hasMore);
        if (page.pageSizeOptions?.length) setPageSizes(page.pageSizeOptions);
      })
      .catch((error) => {
        if (cancelled) return;
        setRows([]);
        setTotalCount(0);
        setHasMore(false);
        toast.error(error instanceof Error ? error.message : "Failed to load transporter charges.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [transporter?.id, status, search, from, to, pageSize, offset, version]);

  React.useEffect(() => {
    setSelected(new Map());
  }, [status, transporter?.id]);

  const reload = () => setVersion((v) => v + 1);
  const selectedRows = React.useMemo(() => [...selected.values()], [selected]);
  const selectedTotal = selectedRows.reduce((sum, row) => sum + (row.amount || 0), 0);
  const selectedTransporters = new Set(selectedRows.map((row) => row.transporterPartyId));
  const oneTransporter = selectedTransporters.size === 1 ? selectedRows[0] : undefined;
  const suggestions = status === "OPEN" ? rows.filter((row) => row.suggestedBill) : [];
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id));
  const showTransporterColumn = !transporter;

  function replaceRow(next: TransporterChargeRow) {
    setRows((prev) => prev.map((row) => (row.id === next.id ? next : row)));
    setSelected((prev) => {
      if (!prev.has(next.id)) return prev;
      const copy = new Map(prev);
      copy.set(next.id, next);
      return copy;
    });
  }

  async function saveCharge(row: TransporterChargeRow, patch: { waybill?: string; amount?: number }) {
    try {
      const next = await updateTransporterCharge(row.id, patch);
      replaceRow(next);
      if (patch.amount !== undefined) {
        setSummary((prev) => ({
          ...prev,
          openAmount: prev.openAmount - (row.amount || 0) + (next.amount || 0),
          openWithoutCost: prev.openWithoutCost - (row.amount > 0 ? 0 : 1) + (next.amount > 0 ? 0 : 1),
        }));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save.");
      throw error;
    }
  }

  async function removeCharge(row: TransporterChargeRow, restore = false) {
    try {
      await updateTransporterCharge(row.id, restore ? { reopen: true } : { void: true });
      toast.success(
        restore
          ? `${row.deliveryNoteNumber ?? "Charge"} is back in To match.`
          : `${row.deliveryNoteNumber ?? "Charge"} removed. Its cost is off the trip.`
      );
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the charge.");
    }
  }

  async function acceptSuggestions(targets: TransporterChargeRow[]) {
    if (!targets.length) return;
    setBusy(true);
    let done = 0;
    for (const row of targets) {
      try {
        await matchTransporterCharges(row.suggestedBill!.id, [row.id]);
        done += 1;
      } catch (error) {
        toast.error(
          `${row.deliveryNoteNumber ?? row.waybill}: ${error instanceof Error ? error.message : "could not match"}`
        );
      }
    }
    setBusy(false);
    if (done) toast.success(`${done} charge${done === 1 ? "" : "s"} matched to ${done === 1 ? "its bill" : "their bills"}.`);
    setSelected(new Map());
    reload();
  }

  async function unmatch(ids: string[]) {
    setBusy(true);
    try {
      const result = await unmatchTransporterCharges(ids);
      toast.success(`${result.unmatched} charge${result.unmatched === 1 ? "" : "s"} back in To match.`);
      setSelected(new Map());
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not unmatch.");
    } finally {
      setBusy(false);
    }
  }

  function toggleAll(checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const row of rows) {
        if (checked) next.set(row.id, row);
        else next.delete(row.id);
      }
      return next;
    });
  }

  function toggleOne(row: TransporterChargeRow, checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (checked) next.set(row.id, row);
      else next.delete(row.id);
      return next;
    });
  }

  const colCount = 8 + (showTransporterColumn ? 1 : 0);

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Transporter charges"
        description="What each transporter is owed per delivery. Match the charges to the transporter's bill when it comes in."
        breadcrumbs={[
          { label: "Warehouse", href: "/warehouse/overview" },
          { label: "Dispatch", href: "/warehouse/dispatch" },
          { label: "Transporter charges" },
        ]}
        sticky
      />
      <div className={`${LIST_PAGE_BODY_PAGINATED_CLASS} gap-4 pb-24`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <SummaryTile
            label="To match"
            value={kes(summary.openAmount)}
            detail={`${summary.openCount} deliver${summary.openCount === 1 ? "y" : "ies"} waiting for a bill`}
            active={status === "OPEN"}
            onClick={() => {
              setStatus("OPEN");
              setOffset(0);
            }}
          />
          <SummaryTile
            label="No cost yet"
            value={String(summary.openWithoutCost)}
            detail={summary.openWithoutCost ? "Type the cost, or match the bill and it fills in" : "Every open delivery has a cost"}
            tone={summary.openWithoutCost ? "warn" : undefined}
          />
          <SummaryTile
            label="Matched"
            value={kes(summary.matchedAmount)}
            detail={`${summary.matchedCount} deliver${summary.matchedCount === 1 ? "y" : "ies"} on a bill`}
            active={status === "MATCHED"}
            onClick={() => {
              setStatus("MATCHED");
              setOffset(0);
            }}
          />
        </div>

        <Card>
          <CardContent className="space-y-4 p-0">
            <div className="flex flex-col gap-3 border-b px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
              <div role="tablist" aria-label="Charge status" className="inline-flex rounded-lg border bg-muted/40 p-1">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={status === tab.id}
                    onClick={() => {
                      setStatus(tab.id);
                      setOffset(0);
                    }}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      status === tab.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:items-center">
                <div className="lg:w-64">
                  <AsyncSearchableSelect
                    value={transporter?.id}
                    selectedOption={transporter}
                    onValueChange={(id) => {
                      if (!id) setTransporter(null);
                      setOffset(0);
                    }}
                    onOptionSelect={(option) => {
                      setTransporter(option);
                      setOffset(0);
                    }}
                    loadOptions={async (query, page) => {
                      const result = await fetchPartiesPageApi({
                        role: "supplier",
                        search: query,
                        limit: 30,
                        cursor: page?.cursor ?? undefined,
                      });
                      return {
                        options: result.items.map((party) => ({ id: party.id, label: party.name, description: party.code })),
                        nextCursor: result.nextCursor,
                      };
                    }}
                    placeholder="All transporters"
                    searchPlaceholder="Supplier name or code"
                    recentStorageKey="dispatch:transporter"
                    recentItemsLabel="Recent transporters"
                    allowClear
                  />
                </div>
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Waybill, delivery, invoice, customer, bill"
                  aria-label="Search charges"
                  className="lg:w-72"
                />
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={from}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setOffset(0);
                    }}
                    aria-label="Sent from"
                    className="w-full lg:w-40"
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    type="date"
                    value={to}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setOffset(0);
                    }}
                    aria-label="Sent to"
                    className="w-full lg:w-40"
                  />
                </div>
                <DateRangePresets from={from} to={to} onChange={(range) => { setFrom(range.from); setTo(range.to); setOffset(0); }} allowAll />
              </div>
            </div>

            {suggestions.length && canMatch ? (
              <div className="mx-4 flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/40 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <p>
                    <span className="font-medium">
                      {suggestions.length} bill{suggestions.length === 1 ? "" : "s"} found
                    </span>{" "}
                    that name the waybill or invoice of a delivery on this page. Check the amounts in the Bill column, then
                    match them in one go.
                  </p>
                </div>
                <Button size="sm" disabled={busy} onClick={() => void acceptSuggestions(suggestions)}>
                  <Check className="mr-1.5 h-4 w-4" />
                  Match {suggestions.length === 1 ? "it" : `all ${suggestions.length}`}
                </Button>
              </div>
            ) : null}

            <Table searchable={false} dataScope="page">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(value) => toggleAll(value === true)}
                      aria-label="Select all on this page"
                      disabled={!rows.length || status === "VOID"}
                    />
                  </TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Delivery</TableHead>
                  <TableHead>Customer</TableHead>
                  {showTransporterColumn ? <TableHead>Transporter</TableHead> : null}
                  <TableHead className="w-52">Waybill</TableHead>
                  <TableHead className="w-36 text-right">Cost before VAT</TableHead>
                  <TableHead className="min-w-56">Bill</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const editable = row.status === "OPEN" && canEdit;
                  const suggestion = row.suggestedBill;
                  const differs = suggestion && row.amount > 0 && !sameMoney(row.amount, suggestion.net);
                  return (
                    <TableRow key={row.id} data-state={selected.has(row.id) ? "selected" : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={selected.has(row.id)}
                          onCheckedChange={(value) => toggleOne(row, value === true)}
                          aria-label={`Select ${row.deliveryNoteNumber ?? row.waybill ?? row.id}`}
                          disabled={row.status === "VOID"}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatNairobiDate(row.dispatchedAt) || "—"}
                      </TableCell>
                      <TableCell>
                        {row.deliveryNoteId ? (
                          <Link href={`/docs/delivery-note/${row.deliveryNoteId}`} className="font-medium underline-offset-2 hover:underline">
                            {row.deliveryNoteNumber ?? "Delivery"}
                          </Link>
                        ) : (
                          <span className="font-medium">{row.deliveryNoteNumber ?? "—"}</span>
                        )}
                        {row.invoiceNumber ? (
                          <div className="text-xs text-muted-foreground">
                            Invoice{" "}
                            {row.invoiceId ? (
                              <Link href={`/docs/invoice/${row.invoiceId}`} className="underline-offset-2 hover:underline">
                                {row.invoiceNumber}
                              </Link>
                            ) : (
                              row.invoiceNumber
                            )}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-56 truncate" title={row.customerName}>
                        {row.customerName ?? "—"}
                      </TableCell>
                      {showTransporterColumn ? (
                        <TableCell className="max-w-48 truncate" title={row.transporterName}>
                          {row.transporterName}
                        </TableCell>
                      ) : null}
                      <TableCell className="py-1.5">
                        {editable ? (
                          <InlineText
                            value={row.waybill ?? ""}
                            onSave={(waybill) => saveCharge(row, { waybill })}
                            placeholder="Add waybill"
                            label={`Waybill for ${row.deliveryNoteNumber ?? row.id}`}
                            className="font-mono text-xs"
                          />
                        ) : (
                          <span className="font-mono text-xs">{row.waybill || "—"}</span>
                        )}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {editable ? (
                          <InlineCost
                            value={row.amount}
                            onSave={(amount) => saveCharge(row, { amount })}
                            label={`Cost for ${row.deliveryNoteNumber ?? row.id}`}
                          />
                        ) : row.amount > 0 ? (
                          kes(row.amount)
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {row.status === "MATCHED" && row.billId ? (
                          <div className="flex items-center gap-1.5">
                            <Check className="h-4 w-4 text-emerald-600" />
                            <Link href={`/docs/bill/${row.billId}`} className="font-medium underline-offset-2 hover:underline">
                              Bill {row.billNumber}
                            </Link>
                          </div>
                        ) : suggestion ? (
                          <div className="flex items-center gap-2">
                            <div className="min-w-0">
                              <Link
                                href={`/docs/bill/${suggestion.id}`}
                                className="text-sm font-medium underline-offset-2 hover:underline"
                              >
                                Bill {suggestion.number}
                              </Link>
                              <div className={cn("text-xs", differs ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                                {kes(suggestion.net)} before VAT
                                {differs ? ` · differs by ${kes(Math.abs(suggestion.net - row.amount))}` : ""}
                                {" · "}
                                {suggestion.matchedOn === "waybill" ? "same waybill" : "names the invoice"}
                              </div>
                            </div>
                            {canMatch ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 shrink-0 px-2 text-xs"
                                disabled={busy}
                                onClick={() => void acceptSuggestions([row])}
                              >
                                Match
                              </Button>
                            ) : null}
                          </div>
                        ) : row.status === "OPEN" ? (
                          <span className="text-xs text-muted-foreground">Waiting for the bill</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <RowActions
                          actions={[
                            ...(row.status === "OPEN" && canEdit
                              ? [
                                  {
                                    label: "Remove charge",
                                    icon: "Trash2" as const,
                                    variant: "destructive" as const,
                                    onClick: () => void removeCharge(row),
                                  },
                                ]
                              : []),
                            ...(row.status === "MATCHED" && canMatch
                              ? [{ label: "Unmatch from bill", icon: "Unlink" as const, onClick: () => void unmatch([row.id]) }]
                              : []),
                            ...(row.status === "VOID" && canEdit
                              ? [{ label: "Restore", icon: "RotateCcw" as const, onClick: () => void removeCharge(row, true) }]
                              : []),
                          ]}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!loading && !rows.length ? (
                  <TableRow>
                    <TableCell colSpan={colCount} className="py-12 text-center text-sm text-muted-foreground">
                      {search || from || to || transporter ? (
                        "Nothing matches these filters."
                      ) : status === "OPEN" ? (
                        <>
                          Nothing waiting. On{" "}
                          <Link href="/warehouse/dispatch" className="underline underline-offset-2">
                            Dispatch
                          </Link>
                          , choose <span className="font-medium">Transporter</span> to send notes with a supplier such as NTL.
                        </>
                      ) : status === "MATCHED" ? (
                        "No charges matched to a bill yet."
                      ) : (
                        "Nothing removed."
                      )}
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
            <div className="px-4 pb-4">
              <TablePagination
                pageOffset={offset}
                pageSize={pageSize}
                itemCount={rows.length}
                hasMore={hasMore}
                totalCount={totalCount}
                loading={loading && rows.length === 0}
                busy={loading && rows.length > 0}
                onPrevious={() => setOffset((o) => Math.max(0, o - pageSize))}
                onNext={() => setOffset((o) => o + pageSize)}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setOffset(0);
                }}
                pageSizeOptions={pageSizes}
                entityLabel="charges"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {selectedRows.length ? (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="flex w-full max-w-3xl flex-col gap-3 rounded-xl border bg-background/95 px-4 py-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <span className="font-medium">
                {selectedRows.length} selected · {kes(selectedTotal)}
              </span>
              {selectedTransporters.size > 1 ? (
                <span className="ml-2 inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <CircleAlert className="h-3.5 w-3.5" />
                  From {selectedTransporters.size} transporters. A bill covers one.
                </span>
              ) : oneTransporter ? (
                <span className="ml-2 text-muted-foreground">{oneTransporter.transporterName}</span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
                Clear
              </Button>
              {status === "OPEN" && canMatch ? (
                <Button size="sm" disabled={!oneTransporter || busy} onClick={() => setMatchOpen(true)}>
                  <Link2 className="mr-1.5 h-4 w-4" />
                  Match to a bill
                </Button>
              ) : null}
              {status === "MATCHED" && canMatch ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void unmatch(selectedRows.map((r) => r.id))}>
                  <Undo2 className="mr-1.5 h-4 w-4" />
                  Unmatch
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {oneTransporter ? (
        <MatchBillSheet
          open={matchOpen}
          onOpenChange={setMatchOpen}
          transporterPartyId={oneTransporter.transporterPartyId}
          transporterName={oneTransporter.transporterName}
          charges={selectedRows}
          onMatched={() => {
            setMatchOpen(false);
            setSelected(new Map());
            reload();
          }}
        />
      ) : null}
    </PageShell>
  );
}

function SummaryTile({
  label,
  value,
  detail,
  active,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  detail: string;
  active?: boolean;
  tone?: "warn";
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "rounded-xl border bg-card px-4 py-3 text-left transition-colors",
        onClick && "hover:border-primary/40",
        active && "border-primary/60 ring-1 ring-primary/20"
      )}
    >
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-1 text-xl font-semibold tabular-nums", tone === "warn" && "text-amber-700 dark:text-amber-400")}>
        {value}
      </div>
      <div className="mt-0.5 text-xs text-muted-foreground">{detail}</div>
    </Comp>
  );
}

function MatchBillSheet({
  open,
  onOpenChange,
  transporterPartyId,
  transporterName,
  charges,
  onMatched,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transporterPartyId: string;
  transporterName: string;
  charges: TransporterChargeRow[];
  onMatched: () => void;
}) {
  const [search, setSearch] = React.useState("");
  const [bills, setBills] = React.useState<TransporterBillRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [billId, setBillId] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setBillId("");
    setSearch("");
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const handle = window.setTimeout(() => {
      void fetchTransporterBills(transporterPartyId, search)
        .then((items) => {
          if (!cancelled) setBills(items);
        })
        .catch((error) => {
          if (!cancelled) toast.error(error instanceof Error ? error.message : "Failed to load bills.");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, transporterPartyId, search]);

  const chargeTotal = charges.reduce((sum, row) => sum + (row.amount || 0), 0);
  const withoutCost = charges.filter((row) => !(row.amount > 0)).length;
  const suggestedIds = new Set(charges.map((row) => row.suggestedBill?.id).filter(Boolean));
  const ordered = [...bills].sort((a, b) => Number(suggestedIds.has(b.id)) - Number(suggestedIds.has(a.id)));
  const bill = bills.find((row) => row.id === billId);
  const remaining = bill ? bill.net - bill.matchedAmount : 0;
  const singleWithoutCost = charges.length === 1 && withoutCost === 1;
  const difference = bill && !singleWithoutCost ? chargeTotal - remaining : 0;

  async function confirm() {
    if (!bill) return;
    setSaving(true);
    try {
      const result = await matchTransporterCharges(bill.id, charges.map((row) => row.id));
      toast.success(`${result.matched} charge${result.matched === 1 ? "" : "s"} matched to bill ${result.bill.number}.`);
      onMatched();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not match.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Match to a bill</SheetTitle>
          <SheetDescription>
            {charges.length} deliver{charges.length === 1 ? "y" : "ies"} by {transporterName} · {kes(chargeTotal)} before VAT
            {withoutCost ? ` · ${withoutCost} without a cost` : ""}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 py-4">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Bill number, waybill or note"
            aria-label="Search bills"
            autoFocus
          />
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1" role="radiogroup" aria-label="Bills">
            {ordered.map((row) => {
              const active = row.id === billId;
              const fullyMatched = row.matchedAmount > 0 && row.matchedAmount >= row.net - 0.005;
              return (
                <button
                  key={row.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setBillId(row.id)}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                    active ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted/50"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">Bill {row.number}</span>
                        {suggestedIds.has(row.id) ? <Badge variant="secondary">Names this waybill</Badge> : null}
                        {fullyMatched ? <Badge variant="outline">Already matched</Badge> : null}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {[formatNairobiDate(row.date), row.reference || row.supplierInvoiceNumber, row.notes]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-medium tabular-nums">{kes(row.net)}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">{kes(row.total)} with VAT</div>
                      {row.matchedAmount > 0 && !fullyMatched ? (
                        <div className="text-xs text-muted-foreground tabular-nums">{kes(row.matchedAmount)} matched</div>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
            {!loading && !bills.length ? (
              <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                {search
                  ? "No bill from this transporter matches that search."
                  : `No bills from ${transporterName} yet. Enter their bill under Supplier Invoices, then match it here.`}
              </p>
            ) : null}
          </div>
          {bill ? (
            <div className="space-y-1.5 rounded-lg border bg-muted/30 px-4 py-3 text-sm">
              <Row label="Deliveries selected" value={singleWithoutCost ? "No cost yet" : kes(chargeTotal)} />
              <Row
                label={bill.matchedAmount > 0 ? "Left on the bill before VAT" : "Bill before VAT"}
                value={kes(remaining)}
              />
              <div className="border-t pt-1.5">
                {singleWithoutCost ? (
                  <p className="text-emerald-700 dark:text-emerald-400">The delivery takes the bill&apos;s {kes(remaining)} as its cost.</p>
                ) : sameMoney(difference, 0) ? (
                  <p className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <Check className="h-4 w-4" /> Amounts agree
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                    <CircleAlert className="h-4 w-4" />
                    {difference > 0
                      ? `Deliveries are ${kes(difference)} more than the bill`
                      : `Bill is ${kes(-difference)} more than the deliveries`}
                  </p>
                )}
              </div>
            </div>
          ) : null}
        </div>
        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!bill || saving} onClick={() => void confirm()}>
            {saving ? "Matching…" : bill ? `Match to bill ${bill.number}` : "Choose a bill"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}
