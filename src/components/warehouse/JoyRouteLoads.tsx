"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import { useHasPermission } from "@/lib/rbac/use-write-guard";
import {
  allocateJoyLoad,
  cancelJoyLoadNote,
  createJoyDeliveryNotes,
  generateJoyInvoices,
  markJoyLoadOrderDelivered,
  createJoyLoadNote,
  createJoyRouteDocuments,
  printJoyLoadNotePdf,
  fetchJoyLoadNotes,
  fetchJoyLoadNoteDetail,
  leaveOutJoyShortStock,
  saveJoyCrateSizes,
  setJoyLoadCrateSizes,
  setJoyLoadSalesReps,
  signPostJoyLoadInvoices,
  transferJoyLoadStock,
  type JoyLoadDocumentPlan,
  type JoyLoadNote,
  type JoyLoadNotes,
  type JoySecondInvoice,
  type JoyWaitingRoute,
} from "@/lib/api/joy-dispatch";
import { documentActionApi, printDocumentPdfApi } from "@/lib/api/documents";
import { DocumentBusinessDateDialog } from "@/components/docs/DocumentBusinessDateDialog";
import { JoyPrintAllInvoices } from "@/components/warehouse/JoyPrintAllInvoices";
import { JoyTruckSurplusPanel } from "@/components/warehouse/JoyTruckSurplusPanel";
import { JoyGoodsReceivedNotes } from "@/components/warehouse/JoyGoodsReceivedNotes";
import { JoyRouteLoadList } from "@/components/warehouse/JoyRouteLoadList";
import { useAccountingOnly } from "@/lib/api/invoice-posting";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";
import { printTransferPdf } from "@/lib/api/warehouse-transfers";
import { ArrowLeftRight, Check, ChevronRight, ClipboardList, ExternalLink, MapPin, PenLine, Printer, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { SfaSalesRepsField, type PickedSalesRep } from "@/components/sales/SfaSalesRepPicker";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { Checkbox } from "@/components/ui/checkbox";
import { JoyCrateTable, useCrateDrafts, type CrateTableRow } from "@/components/warehouse/JoyCrateTable";
import { JoyProductOrdersDialog } from "@/components/warehouse/JoyProductOrdersDialog";
import { crateSheetDirty, productCrateChanges, sortByJoySku } from "@/lib/warehouse/joy-crates";

function roundQty(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function parseQty(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

function gapText(gap: number): string {
  if (Math.abs(gap) < 0.0001) return "Matches the truck.";
  return gap < 0 ? `Take ${roundQty(Math.abs(gap))} off the orders.` : `Put ${roundQty(gap)} back on the orders.`;
}

function lockedDocumentPlan(note: JoyLoadNote): JoyLoadDocumentPlan | null {
  if (note.results.some((row) => row.invoiceId)) return "both";
  if (note.documentPlan === "delivery_note" && note.results.some((row) => row.deliveryNoteId)) return "delivery_note";
  return null;
}

/** Same place a new invoice or delivery note opens: the document, or the list when a load made several. */
function createdDocumentsHref(plan: JoyLoadDocumentPlan, note: JoyLoadNote): string | null {
  const type = plan === "delivery_note" ? "delivery-note" : "invoice";
  const ids = [...new Set(
    note.results
      .map((row) => (plan === "delivery_note" ? row.deliveryNoteId : row.invoiceId))
      .filter((id): id is string => Boolean(id))
  )];
  if (ids.length === 1) return `/docs/${type}/${encodeURIComponent(ids[0])}`;
  if (ids.length > 1) return `/docs/${type}?ids=${ids.join(",")}`;
  return null;
}

function LoadDocumentActions({
  busyPlan,
  disabled,
  locked,
  resumeDeliveryNote,
  resumeInvoice,
  onChoose,
}: {
  busyPlan: JoyLoadDocumentPlan | null;
  disabled?: boolean;
  locked: JoyLoadDocumentPlan | null;
  resumeDeliveryNote?: boolean;
  resumeInvoice?: boolean;
  onChoose: (plan: JoyLoadDocumentPlan) => void;
}) {
  const showNote = locked == null || locked === "delivery_note";
  const showInvoice = locked == null || locked === "both";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {showNote ? (
          <Button
            type="button"
            variant="outline"
            className="h-auto whitespace-normal"
            disabled={disabled || busyPlan != null}
            onClick={() => onChoose("delivery_note")}
          >
            {busyPlan === "delivery_note" ? "Working…" : resumeDeliveryNote ? "Continue delivery note" : "Delivery note only"}
          </Button>
        ) : null}
        {showInvoice ? (
          <Button
            type="button"
            className="h-auto whitespace-normal"
            disabled={disabled || busyPlan != null}
            onClick={() => onChoose("both")}
          >
            {busyPlan === "both" ? "Working…" : resumeInvoice ? "Continue invoice and delivery note" : "Invoice and delivery note"}
          </Button>
        ) : null}
      </div>
      {locked ? (
        <p className="max-w-xl text-sm text-muted-foreground">
          {locked === "delivery_note"
            ? "The delivery note is ready. Open it when you want the invoice."
            : "This load already started. Continue finishes the invoice and the delivery note."}
        </p>
      ) : null}
    </div>
  );
}

function resetShellScroll() {
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  document.getElementById("app-root")?.scrollTo(0, 0);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/** Older notes saved "C4 FRIDAY - C4 FRIDAY" when a warehouse code equals its name. */
export function loaderNotePath(id: string): string {
  return `/warehouse/route-pick-lists/${encodeURIComponent(id)}`;
}

function truckStage(note: JoyLoadNote): string {
  if (note.status === "AWAITING_FINANCE" || note.status === "INVOICING") return "Finance review";
  if (note.status === "OPEN" || note.status === "CONFIRMED") return "Invoices & delivery notes";
  if (note.status === "INVOICED") return "Documents done";
  return note.status;
}

function placeLabel(label: string): string {
  const [code, ...rest] = label.split(" - ");
  const name = rest.join(" - ");
  return name && code.trim().toUpperCase() === name.trim().toUpperCase() ? name.trim() : label;
}

const QTY_INPUT = "h-8 w-24 border-muted-foreground/40 text-right tabular-nums";

function formatWhen(value?: string): string {
  if (!value) return "";
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return "";
  return when.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function formatWhenParts(value?: string): { date: string; time: string; compact: string } | null {
  if (!value) return null;
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return null;
  const date = when.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const time = when.toLocaleString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = when.toLocaleString(undefined, { day: "numeric", month: "short" });
  return { date, time, compact: `${day} · ${time}` };
}

type LoadMilestone = {
  key: string;
  label: string;
  at?: string;
  icon: typeof ClipboardList;
};

function loadMilestones(note: JoyLoadNote): LoadMilestone[] {
  return [
    { key: "created", label: "Created", at: note.createdAt || note.date, icon: ClipboardList },
  ].filter((step): step is LoadMilestone & { at: string } => Boolean(step.at));
}

function LoadNoteHeader({
  note,
  status,
  routeHint,
  titleClassName,
  headerClassName,
}: {
  note: JoyLoadNote;
  status?: React.ReactNode;
  routeHint?: string;
  titleClassName?: string;
  headerClassName?: string;
}) {
  const milestones = loadMilestones(note);
  return (
    <CardHeader className={headerClassName ?? "space-y-2"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CardTitle className={titleClassName}>{note.number}</CardTitle>
          <span className="rounded-md border border-border/80 bg-muted/25 px-2 py-0.5 font-mono text-sm font-medium tracking-wide">
            {note.truck}
          </span>
        </div>
        {status}
      </div>
      <div
        className="flex items-stretch overflow-x-auto rounded-md border border-border/80 bg-muted/10 text-xs"
        aria-label={milestones.length ? "Load route and timeline" : "Load route"}
      >
        <div className="flex shrink-0 items-center gap-1.5 border-r border-border/60 px-2.5 py-1.5 font-medium">
          <MapPin className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          <span>{placeLabel(note.routeWarehouseName)}</span>
          {routeHint ? (
            <span className="hidden font-normal text-muted-foreground sm:inline">
              <span className="px-1" aria-hidden>·</span>
              {routeHint}
            </span>
          ) : null}
        </div>
        {milestones.length ? (
          <ol className="flex min-w-0 flex-1 items-stretch">
            {milestones.map((step, index) => {
              const parts = formatWhenParts(step.at);
              const Icon = step.icon;
              const current = index === milestones.length - 1;
              return (
                <li
                  key={step.key}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 ${
                    index > 0 ? "border-l border-border/60" : ""
                  } ${current ? "bg-primary/10 text-foreground" : "text-muted-foreground"}`}
                >
                  <Icon className="size-3 shrink-0 opacity-80" aria-hidden />
                  <span className="shrink-0 font-medium uppercase tracking-wide">{step.label}</span>
                  {parts ? <span className="tabular-nums text-foreground/90">{parts.compact}</span> : null}
                </li>
              );
            })}
          </ol>
        ) : routeHint ? (
          <span className="px-2.5 py-1.5 text-muted-foreground sm:hidden">{routeHint}</span>
        ) : null}
      </div>
    </CardHeader>
  );
}

type LoadOrder = {
  id: string;
  number: string;
  customer: string;
  shipTo?: string;
  salesRep?: string;
  branch?: string;
  when?: string;
};

function ordersOnNote(note: JoyLoadNote): LoadOrder[] {
  if (note.orders?.length) {
    return note.orders.map((row) => ({
      id: row.id,
      number: row.number,
      customer: row.customerName,
      shipTo: row.shipTo,
      salesRep: row.salesRepName,
      branch: row.branchName,
    }));
  }
  const seen = new Map<string, LoadOrder>();
  for (const line of note.lines) {
    for (const row of line.allocations) {
      if (seen.has(row.salesOrderId)) continue;
      seen.set(row.salesOrderId, {
        id: row.salesOrderId,
        number: row.salesOrderNumber,
        customer: row.customerName,
        shipTo: row.shipTo,
        salesRep: row.salesRepName,
        branch: row.branchName,
      });
    }
  }
  return [...seen.values()].sort(
    (a, b) => a.customer.localeCompare(b.customer, "en", { sensitivity: "base" }) || a.number.localeCompare(b.number),
  );
}

type LoadInvoiceResult = JoyLoadNote["results"][number];

/** The order's delivery note was cancelled after its stock left: its goods are under Account for. */
function CancelledDeliveryNote({ row }: { row?: LoadInvoiceResult }) {
  const cancelled = row?.cancelledDeliveryNote;
  if (!cancelled) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Link className="text-muted-foreground line-through hover:underline" href={`/docs/delivery-note/${cancelled.id}`} target="_blank" rel="noopener noreferrer">
        {cancelled.number ?? "Delivery note"}
      </Link>
      <span className="text-xs text-amber-700 dark:text-amber-400">Cancelled. Account for its stock.</span>
    </span>
  );
}

/** A customer who takes the delivery note first (Naivas) has it; the invoice waits for their goods received note. */
function awaitingGoodsReceived(row?: LoadInvoiceResult): boolean {
  return Boolean(row?.deliveryNoteFirst && row.deliveryNoteId && row.stockIssued && !row.invoiceId);
}

/** The order's documents are done once its stock left on them. One made on another screen is not enough. */
function orderDocumentsDone(row?: LoadInvoiceResult): boolean {
  return Boolean(row?.stockIssued && (row.invoiceId || awaitingGoodsReceived(row)));
}

function invoiceIsPosted(status?: string) {
  return status === "POSTED" || status === "PARTIALLY_PAID" || status === "PAID";
}

function invoiceIsSigned(row?: LoadInvoiceResult) {
  return row?.kraSigning?.status === "signed";
}

/** Print all only sends finished invoices: posted or ICU signed, never drafts. */
function invoiceIsPrintable(row?: LoadInvoiceResult) {
  if (!row?.invoiceId) return false;
  return invoiceIsSigned(row) || invoiceIsPosted(row.invoiceStatus);
}

function invoiceNeedsSignPost(row?: LoadInvoiceResult) {
  if (!row?.invoiceId) return false;
  if (invoiceIsSigned(row) || invoiceIsPosted(row.invoiceStatus)) return false;
  // Signed only once its stock left the route store (Create). Until then the invoice is a draft you can still edit.
  return Boolean(row.stockIssued);
}

/** After an order's invoice: its credit notes and the invoice it was invoiced again on (a credited, corrected invoice). */
function InvoiceCorrectionLinks({ note, orderId, newTab = true }: { note: JoyLoadNote; orderId: string; newTab?: boolean }) {
  const row = (note.invoiceCorrections ?? []).find((item) => item.salesOrderId === orderId);
  if (!row) return null;
  const target = newTab ? { target: "_blank", rel: "noopener noreferrer" } : {};
  const corrected = row.correctedInvoice;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      {row.creditNotes.length ? <span className="text-muted-foreground">credited on</span> : null}
      {row.creditNotes.map((cn) => (
        <Link key={cn.id} className="text-primary hover:underline" href={`/docs/credit-note/${cn.id}`} {...target}>
          {cn.number}
        </Link>
      ))}
      {corrected ? (
        <>
          <span className="text-muted-foreground">→ invoiced again on</span>
          <Link className="font-medium text-primary hover:underline" href={`/docs/invoice/${corrected.id}`} {...target}>
            {corrected.number}
          </Link>
          <span className={corrected.signed ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
            {corrected.signed ? "Signed" : corrected.status === "DRAFT" ? "Draft" : corrected.status.toLowerCase()}
          </span>
        </>
      ) : null}
    </span>
  );
}

/** Post & Sign column: Signed when ICU signed, else a post action while the invoice is still open. */
function InvoiceSignColumn({
  row,
  accountingOnly,
  busy,
  disabled,
  onPost,
}: {
  row?: LoadInvoiceResult;
  accountingOnly: boolean;
  busy: boolean;
  disabled?: boolean;
  onPost: () => void;
}) {
  if (!row?.invoiceId) return <span className="w-[7.5rem] shrink-0" aria-hidden />;
  if (invoiceIsSigned(row)) {
    return <span className="w-[7.5rem] shrink-0 text-xs font-medium text-emerald-700 dark:text-emerald-400">Signed</span>;
  }
  if (invoiceIsPosted(row.invoiceStatus)) {
    return <span className="w-[7.5rem] shrink-0 text-xs text-muted-foreground">Posted</span>;
  }
  if (!row.stockIssued) {
    return (
      <span className="w-[7.5rem] shrink-0 text-xs text-muted-foreground" title="Sign after Create issues the stock. The invoice can still be edited.">
        Sign after Create
      </span>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-8 w-[7.5rem] shrink-0 px-2"
      disabled={disabled || busy}
      onClick={onPost}
    >
      {busy ? "Working…" : accountingOnly ? "Post" : "Post & Sign"}
    </Button>
  );
}

function InvoicePrintColumn({
  row,
  busy,
  disabled,
  onPrint,
}: {
  row?: LoadInvoiceResult;
  busy: boolean;
  disabled?: boolean;
  onPrint: () => void;
}) {
  if (!row?.invoiceId) return <span className="w-[5.5rem] shrink-0" aria-hidden />;
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-8 w-[5.5rem] shrink-0 px-2"
      disabled={disabled || busy}
      onClick={onPrint}
    >
      {busy ? "…" : (
        <>
          <Printer className="mr-1 size-3.5" aria-hidden />
          Print
        </>
      )}
    </Button>
  );
}

/**
 * Second invoices for one order, made from extra stock on the truck. Without an order: invoices to customers
 * who are not on the load, who took some of the extra.
 */
function secondInvoicesFor(note: JoyLoadNote, salesOrderId?: string): JoySecondInvoice[] {
  return (note.secondInvoices ?? []).filter((row) => (salesOrderId ? row.salesOrderId === salesOrderId : !row.salesOrderId));
}

/** Posted or signed second invoices, for Print all. */
function printableSecondInvoices(note: JoyLoadNote) {
  return (note.secondInvoices ?? [])
    .filter((row) => invoiceIsPrintable(row as unknown as LoadInvoiceResult))
    .map((row) => ({ invoiceId: row.invoiceId, invoiceNumber: row.invoiceNumber }));
}

/**
 * Rows under a customer on the route list: each second invoice from extra stock on the truck, with what is on
 * it, and the same Post & Sign and Print as the first invoice. With no salesOrderId: a row per customer who is
 * not on the load but was invoiced from the extra, with their ship to.
 */
function SecondInvoiceRows({
  note,
  salesOrderId,
  canFinance,
  indent,
  onChanged,
}: {
  note: JoyLoadNote;
  salesOrderId?: string;
  canFinance: boolean;
  /** Line the text up with the customer column when the list has a checkbox column. */
  indent?: boolean;
  onChanged: () => Promise<void>;
}) {
  const accountingOnly = useAccountingOnly();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [postTarget, setPostTarget] = React.useState<JoySecondInvoice | null>(null);
  const invoices = secondInvoicesFor(note, salesOrderId);
  if (!invoices.length) return null;
  const confirmPost = (date: string) => {
    const target = postTarget;
    setPostTarget(null);
    if (!target) return;
    setBusy(`post:${target.invoiceId}`);
    void documentActionApi("invoice", target.invoiceId, "post", undefined, { date })
      .then(async (result) => {
        toast.success(result.kraNotice || (accountingOnly ? "Second invoice posted." : "Second invoice signed and posted."));
        await onChanged();
      })
      .catch((error) => toast.error(errorMessage(error, accountingOnly ? "Could not post the invoice" : "Could not sign and post the invoice")))
      .finally(() => setBusy(null));
  };
  const print = (invoice: JoySecondInvoice) => {
    setBusy(`print:${invoice.invoiceId}`);
    void printDocumentPdfApi("invoice", invoice.invoiceId, invoice.invoiceNumber || "Invoice", (message) => toast.error(message))
      .catch((error) => toast.error(errorMessage(error, "Could not print the invoice")))
      .finally(() => setBusy(null));
  };
  return (
    <>
      {invoices.map((invoice) => {
        const row = invoice as unknown as LoadInvoiceResult;
        const items = invoice.lines.map((line) => `${roundQty(line.quantity)} ${line.unit ?? ""} ${line.name}`.replace(/\s+/g, " ").trim());
        const offLoad = !invoice.salesOrderId;
        return (
          <li
            key={invoice.invoiceId}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-l-2 border-l-amber-500/70 bg-amber-500/5 px-3 py-2 text-sm"
          >
            {indent ? <span className="h-4 w-4 shrink-0" aria-hidden /> : null}
            <span className="min-w-[10rem] flex-1 basis-[12rem]">
              {offLoad ? <span className="block font-medium">{invoice.customerName ?? "Customer"}</span> : null}
              <span className="flex flex-wrap items-center gap-x-2">
                <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
                  {offLoad ? "From extra stock" : "Second invoice"}
                </Badge>
                <Link className="font-mono font-medium text-primary hover:underline" href={`/docs/invoice/${encodeURIComponent(invoice.invoiceId)}`} target="_blank" rel="noopener noreferrer">
                  {invoice.invoiceNumber ?? "Invoice"}
                </Link>
                <span className="text-xs text-muted-foreground">
                  KES {invoice.amount.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                {invoice.deliveryNoteId ? (
                  <span className="text-xs text-muted-foreground">
                    {invoice.deliveryNote === "NEW" ? "new delivery note " : "same delivery note "}
                    <Link
                      className="font-mono text-primary hover:underline"
                      href={`/docs/delivery-note/${encodeURIComponent(invoice.deliveryNoteId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {invoice.deliveryNoteNumber ?? "delivery note"}
                    </Link>
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground" title={items.join("\n")}>
                {offLoad ? "Not on this load's orders, took: " : "Extra stock the customer took: "}
                {items.length > 3 ? `${items.slice(0, 3).join(", ")} and ${items.length - 3} more` : items.join(", ")}
              </span>
            </span>
            {offLoad ? (
              <span className="w-[12rem] shrink-0 truncate text-muted-foreground sm:w-[16rem]" title={invoice.shipTo?.trim() || undefined}>
                {invoice.shipTo?.trim() || invoice.customerName || "—"}
              </span>
            ) : (
              <span className="w-[12rem] shrink-0 sm:w-[16rem]" aria-hidden />
            )}
            {canFinance ? (
              <InvoiceSignColumn
                row={row}
                accountingOnly={accountingOnly}
                busy={busy === `post:${invoice.invoiceId}`}
                disabled={busy != null && busy !== `post:${invoice.invoiceId}`}
                onPost={() => setPostTarget(invoice)}
              />
            ) : (
              <span className="w-[7.5rem] shrink-0" aria-hidden />
            )}
            <InvoicePrintColumn
              row={row}
              busy={busy === `print:${invoice.invoiceId}`}
              disabled={busy != null && busy !== `print:${invoice.invoiceId}`}
              onPrint={() => print(invoice)}
            />
          </li>
        );
      })}
      <DocumentBusinessDateDialog
        open={postTarget != null}
        onOpenChange={(open) => {
          if (!open) setPostTarget(null);
        }}
        defaultDate={postTarget?.invoiceDate}
        title={accountingOnly ? "Post second invoice" : "Sign and post second invoice"}
        description="Confirm the date that prints on the second invoice."
        dateLabel="Invoice date"
        confirmLabel={accountingOnly ? "Post" : "Sign and post"}
        busy={busy != null && busy.startsWith("post:")}
        onConfirm={confirmPost}
      />
    </>
  );
}

type LoadedLine = JoyLoadNote["lines"][number];

function LoadedQtyBadge({ qty, unit }: { qty: number; unit?: string }) {
  return (
    <span className="inline-flex h-7 min-w-[3.25rem] shrink-0 items-center justify-center gap-0.5 rounded-md border border-border/80 bg-background px-1.5 text-xs font-semibold tabular-nums">
      {qty}
      <span className="text-[10px] font-normal text-muted-foreground">{unit ?? "EA"}</span>
    </span>
  );
}

function ProductOrderLink({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`text-left text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary ${CAPS_ON_PRODUCT_CLASS}`}
      onClick={onClick}
    >
      {name}
    </button>
  );
}

function LoadedProductsPanel({
  title,
  lines,
  tone = "neutral",
  collapsible = false,
  onProduct,
}: {
  title: string;
  lines: Array<{ line: LoadedLine; loaded: number }>;
  tone?: "neutral" | "attention";
  collapsible?: boolean;
  onProduct?: (productId: string) => void;
}) {
  if (!lines.length) return null;
  const shell =
    tone === "attention"
      ? "border-amber-500/35 bg-amber-500/[0.06]"
      : "border-border/80 bg-muted/15";
  const header =
    tone === "attention"
      ? "border-amber-500/25 bg-amber-500/10"
      : "border-border/80 bg-muted/25";
  const listTone = tone === "attention" ? "divide-amber-500/20" : "divide-border/70";
  const skuLabel = `${lines.length} SKU${lines.length === 1 ? "" : "s"}`;
  const orderedLines = sortByJoySku(lines.map((row) => ({ ...row, sku: row.line.sku, name: row.line.name })));
  const productList = (listClassName = "") => (
    <ul className={`divide-y ${listTone} ${listClassName}`.trim()}>
      {orderedLines.map(({ line, loaded }) => (
        <li key={line.productId} className="flex items-start gap-3 px-3 py-2.5">
          <LoadedQtyBadge qty={loaded} unit={line.unit} />
          <div className="min-w-0 flex-1 pt-0.5">
            {line.sku ? (
              <p className="text-[11px] font-medium leading-none text-muted-foreground">SKU {line.sku}</p>
            ) : null}
            {onProduct ? (
              <p className={line.sku ? "mt-1" : ""}>
                <ProductOrderLink name={line.name} onClick={() => onProduct(line.productId)} />
              </p>
            ) : (
              <p className={`text-sm leading-snug ${line.sku ? "mt-1" : ""} ${CAPS_ON_PRODUCT_CLASS}`}>{line.name}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );

  if (collapsible) {
    return (
      <details className={`group overflow-hidden rounded-lg border ${shell}`}>
        <summary
          className={`flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 marker:content-none ${header} [&::-webkit-details-marker]:hidden`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <ChevronRight
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
              aria-hidden
            />
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</span>
          </span>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{skuLabel}</span>
        </summary>
        {productList("border-t border-border/60")}
      </details>
    );
  }

  return (
    <section aria-label={title} className={`overflow-hidden rounded-lg border ${shell}`}>
      <div className={`flex items-center justify-between border-b px-3 py-2 ${header}`}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
        <span className="text-xs tabular-nums text-muted-foreground">{skuLabel}</span>
      </div>
      {productList()}
    </section>
  );
}

function lineQtyByProduct(note: JoyLoadNote): Map<string, { loaded: number; unit?: string; sku?: string; name: string }> {
  const map = new Map<string, { loaded: number; unit?: string; sku?: string; name: string }>();
  for (const line of note.lines) {
    map.set(line.productId, {
      loaded: Number(line.loadedQty ?? 0),
      unit: line.unit,
      sku: line.sku,
      name: line.name,
    });
  }
  return map;
}

const EPS = 0.0001;

type ProgressStep = { key: string; label: string; done: boolean; hint?: string };

function loadProgress(note: JoyLoadNote): ProgressStep[] {
  const results = new Map(note.results.map((row) => [row.salesOrderId, row]));
  const packedOrders = [...new Set(note.lines.flatMap((line) =>
    line.allocations.filter((row) => row.invoiceQty > EPS).map((row) => row.salesOrderId)))];
  const notesDone = packedOrders.length > 0 && packedOrders.every((id) => results.get(id)?.deliveryNoteId);
  const invoicesDone = packedOrders.length > 0 && packedOrders.every((id) => orderDocumentsDone(results.get(id)));
  const notesMade = packedOrders.filter((id) => results.get(id)?.deliveryNoteId).length;
  const invoicesMade = packedOrders.filter((id) => orderDocumentsDone(results.get(id))).length;
  const orderCount = note.salesOrderIds.length;
  return [
    { key: "orders", label: "Orders", done: true, hint: `${orderCount} order${orderCount === 1 ? "" : "s"}` },
    {
      key: "documents",
      label: "Invoices & delivery notes",
      done: note.documentPlan === "delivery_note" ? notesDone : invoicesDone,
      hint: packedOrders.length
        ? note.documentPlan === "delivery_note" && !invoicesMade
          ? `${notesMade} of ${packedOrders.length} delivery notes`
          : `${invoicesMade} of ${packedOrders.length} done`
        : undefined,
    },
  ];
}

function LoadProgress({ note }: { note: JoyLoadNote }) {
  const steps = loadProgress(note);
  const current = steps.findIndex((step) => !step.done);
  return (
    <nav aria-label="Load progress" className="overflow-x-auto rounded-xl border bg-card">
      <ol className="flex min-w-max items-stretch">
        {steps.map((step, index) => {
          const active = index === current;
          return (
            <li
              key={step.key}
              aria-current={active ? "step" : undefined}
              className={cn(
                "relative flex min-w-[8.5rem] flex-1 items-center gap-2.5 px-3 py-2.5",
                index > 0 && "border-l border-border/60",
                active && "bg-primary/[0.06]",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums",
                  step.done ? "bg-primary text-primary-foreground"
                    : active ? "bg-background text-primary ring-2 ring-primary"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {step.done ? <Check className="size-3.5" aria-hidden /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className={cn("block text-xs font-medium", !step.done && !active && "text-muted-foreground")}>{step.label}</span>
                {step.hint ? <span className="block truncate text-[11px] tabular-nums text-muted-foreground">{step.hint}</span> : null}
              </span>
              {active ? <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function WaitingRouteCard({
  route,
  trucks,
  canLoad,
  canEditOrders,
  activeNote,
  focused,
  onChanged,
}: {
  route: JoyWaitingRoute;
  trucks: string[];
  canLoad: boolean;
  canEditOrders: boolean;
  activeNote?: JoyLoadNote;
  focused?: boolean;
  onChanged: () => Promise<void>;
}) {
  const router = useRouter();
  const [truck, setTruck] = React.useState("");
  const [salesReps, setSalesReps] = React.useState<PickedSalesRep[]>(route.salesReps ?? []);
  const [busy, setBusy] = React.useState(false);
  const truckOptions = React.useMemo(
    () => trucks.map((plate) => ({ id: plate, label: plate })),
    [trucks],
  );
  const filterTrucks = React.useCallback(
    async (query: string) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return truckOptions;
      return truckOptions.filter((row) => row.label.toLowerCase().includes(needle));
    },
    [truckOptions],
  );
  const totalUnits = roundQty(route.products.reduce((sum, product) => sum + product.orderedQty, 0));
  const crateRows: CrateTableRow[] = sortByJoySku(route.products).map((product) => ({
    productId: product.productId,
    sku: product.sku,
    name: product.name,
    pieces: product.orderedQty,
    piecesPerCrate: product.piecesPerCrate ?? null,
    savedPiecesPerCrate: product.piecesPerCrate ?? null,
  }));
  const [crateDrafts, setCrateDraft] = useCrateDrafts(crateRows);
  const [crateBusy, setCrateBusy] = React.useState(false);
  const [openProductId, setOpenProductId] = React.useState<string | null>(null);
  const openProduct = route.products.find((product) => product.productId === openProductId) ?? null;
  const crateChanges = productCrateChanges(crateRows, crateDrafts);
  const saveCrates = () => {
    if (!crateChanges.ok) {
      toast.error(crateChanges.message);
      return;
    }
    if (!crateChanges.items.length) return;
    setCrateBusy(true);
    void saveJoyCrateSizes(crateChanges.items)
      .then(async () => {
        toast.success("Crate sizes saved on the products.");
        await onChanged();
      })
      .catch((error) => toast.error(errorMessage(error, "Could not save the crate sizes")))
      .finally(() => setCrateBusy(false));
  };
  return (
    <Card id={`route-${route.warehouseId}`} className={focused ? "min-w-0 ring-2 ring-primary" : "min-w-0"}>
      <CardHeader className="space-y-1">
        <CardTitle>{placeLabel(route.warehouseName)}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {route.orderCount} order{route.orderCount === 1 ? "" : "s"} · {route.products.length} product{route.products.length === 1 ? "" : "s"} · {totalUnits} units
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <JoyCrateTable
          rows={crateRows}
          drafts={crateDrafts}
          editable={canLoad}
          busy={busy || crateBusy}
          onDraft={setCrateDraft}
          onSaveProducts={canLoad ? saveCrates : undefined}
          saveDisabled={!crateChanges.ok || crateChanges.items.length === 0}
          onProduct={setOpenProductId}
        />
        <JoyProductOrdersDialog
          open={openProduct != null}
          onOpenChange={(next) => { if (!next) setOpenProductId(null); }}
          productName={openProduct?.name ?? ""}
          sku={openProduct?.sku}
          unit={openProduct?.unit}
          source={openProduct ? {
            kind: "waiting",
            warehouseId: route.warehouseId,
            sourceWarehouseId: route.sourceWarehouseId,
            productId: openProduct.productId,
          } : null}
          canEdit={canEditOrders}
          onSaved={onChanged}
        />
        {activeNote ? (
          <p className="rounded-md border bg-muted/50 p-3 text-sm">
            {activeNote.number} is still being packed on this route. Finish that pick list before starting another truck.{" "}
            <Link className="text-primary underline" href={loaderNotePath(activeNote.id)}>
              Open pick list
            </Link>
          </p>
        ) : canLoad ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-md space-y-1">
              <Label htmlFor={`load-reps-${route.warehouseId}`}>Sales reps</Label>
              <SfaSalesRepsField id={`load-reps-${route.warehouseId}`} value={salesReps} onChange={setSalesReps} disabled={busy} />
            </div>
            <div className="w-full max-w-md space-y-1">
              <Label htmlFor={`load-truck-${route.warehouseId}`}>Truck</Label>
              <AsyncSearchableSelect
                id={`load-truck-${route.warehouseId}`}
                value={truck}
                selectedOption={truck ? { id: truck, label: truck } : null}
                onValueChange={(next) => setTruck(next ?? "")}
                loadOptions={filterTrucks}
                searchDebounceMs={0}
                disabled={busy}
                placeholder="Choose a truck"
                searchPlaceholder="Search plate"
                emptyMessage="No truck matches."
                wrapLabels
                minDropdownWidth={280}
              />
            </div>
            <Button
              disabled={!truck || busy || crateBusy}
              onClick={() => {
                const sheet = crateSheetDirty(crateRows, crateDrafts);
                if (!sheet.ok) {
                  toast.error(sheet.message);
                  return;
                }
                setBusy(true);
                void createJoyLoadNote({
                  warehouseId: route.warehouseId, truck, sourceWarehouseId: route.sourceWarehouseId,
                  salesRepIds: salesReps.map((rep) => rep.id),
                  crateSizes: sheet.items,
                })
                  .then((note) => {
                    toast.success(`Pick list ${note.number} created for ${note.truck}.`);
                    router.push(loaderNotePath(note.id));
                  })
                  .catch((error) => toast.error(errorMessage(error, "Could not create the pick list")))
                  .finally(() => setBusy(false));
              }}
            >
              Create pick list
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Warehouse staff choose the truck and create the pick list.</p>
        )}
      </CardContent>
    </Card>
  );
}

/** One product short in a warehouse: code, need, on hand, and the gap. */
type ShortageItem = {
  code?: string;
  name: string;
  need: number;
  have: number;
  missing: number;
  unit?: string;
};

/** Why an invoice, delivery note, or transfer stopped. */
type RouteStoreProblem = {
  kind: "purpose" | "hold" | "inactive" | "stock" | "dispatch-stock";
  message: string;
  items?: ShortageItem[];
};

/** Parse `12 JOY…: needs 500 EA, has 410 EA (missing 90 EA)` segments from a shortage error. */
function parseShortageItems(message: string): ShortageItem[] {
  const body = message.split(/try again:\s*|Short there:\s*/i)[1] ?? "";
  if (!body.trim()) return [];
  return body
    .split(/;\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const match = part.match(
        /^(.+?):\s*needs\s+([\d.]+)(?:\s+(\S+))?\s*,\s*has\s+([\d.]+)(?:\s+\S+)?(?:\s*\(missing\s+([\d.]+)(?:\s+\S+)?\))?/i,
      );
      if (!match) return [];
      const label = match[1].trim();
      const codeMatch = label.match(/^(\d+)\b\s*(.*)$/);
      const code = codeMatch?.[1];
      const name = (codeMatch?.[2] || label).trim() || label;
      const need = Number(match[2]);
      const have = Number(match[4]);
      const missing = match[5] != null ? Number(match[5]) : Math.max(0, need - have);
      if (![need, have, missing].every(Number.isFinite)) return [];
      return [{ code, name, need, have, missing, unit: match[3] }];
    });
}

function routeStoreProblem(error: unknown): RouteStoreProblem | null {
  const message = error instanceof Error ? error.message : "";
  if (/cannot fulfil a sale/i.test(message)) {
    if (/on hold as/i.test(message)) return { kind: "hold", message };
    if (/switched off/i.test(message)) return { kind: "inactive", message };
    return { kind: "purpose", message };
  }
  if (/not enough stock in .+ to transfer/i.test(message) || /short there:/i.test(message)) {
    return { kind: "dispatch-stock", message, items: parseShortageItems(message) };
  }
  if (/not enough stock in/i.test(message)) {
    return { kind: "stock", message, items: parseShortageItems(message) };
  }
  return null;
}

function ShortageList({
  title,
  detail,
  items,
}: {
  title: string;
  detail?: string;
  items: ShortageItem[];
}) {
  return (
    <div role="alert" className="overflow-hidden rounded-lg border border-red-500/40 bg-red-500/[0.06] text-sm text-red-950 dark:text-red-50">
      <div className="border-b border-red-500/25 bg-red-500/10 px-3 py-2.5">
        <p className="font-medium">{title}</p>
        {detail ? <p className="text-muted-foreground dark:text-red-100/70">{detail}</p> : null}
      </div>
      <ul className="divide-y divide-red-500/20">
        {items.map((item) => (
          <li key={`${item.code ?? ""}-${item.name}-${item.need}-${item.have}`} className="flex items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1">
              {item.code ? <span className="block text-[11px] font-medium leading-none text-red-800/80 dark:text-red-200/80">Code {item.code}</span> : null}
              <span className={cn("block leading-snug", item.code && "mt-1", CAPS_ON_PRODUCT_CLASS)}>{item.name}</span>
            </span>
            <span className="shrink-0 text-right text-xs tabular-nums text-red-900/80 dark:text-red-100/80">
              needs {item.need}
              {item.unit ? ` ${item.unit}` : ""} · has {item.have}
              {item.unit ? ` ${item.unit}` : ""}
            </span>
            <span className="inline-flex h-7 min-w-[4.5rem] shrink-0 items-center justify-center rounded-md bg-red-500/15 px-2 text-xs font-semibold tabular-nums text-red-800 dark:text-red-100">
              missing {item.missing}
              {item.unit ? ` ${item.unit}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RouteStoreProblemPanel({
  note,
  problem,
  onLeaveOut,
  onTransfer,
  transferBusy = false,
  busy = false,
  dispatchName,
}: {
  note: JoyLoadNote;
  problem: RouteStoreProblem;
  /** Shown to warehouse staff: send the route without the missing stock. */
  onLeaveOut?: () => void;
  /** Move the shortfall from DISPATCH into this route store now. */
  onTransfer?: () => void;
  transferBusy?: boolean;
  busy?: boolean;
  dispatchName?: string;
}) {
  const [confirming, setConfirming] = React.useState(false);
  const store = placeLabel(note.routeWarehouseName || note.fulfilmentWarehouseName);
  const fromStore = placeLabel(dispatchName || "DISPATCH");
  if (problem.kind === "hold" || problem.kind === "inactive") {
    const hold = problem.message.match(/on hold as (\w+)/i)?.[1];
    return (
      <div role="alert" className="space-y-1.5 rounded-lg border border-red-500/40 bg-red-500/[0.06] px-3 py-2.5 text-sm">
        <p className="font-medium">{hold ? `Stock in ${store} is on hold as ${hold}` : `${store} is switched off`}</p>
        <p className="text-muted-foreground">
          {hold
            ? "Its purpose is fine. In Warehouses, find the store and choose Release as usable under Disposition, then create again."
            : "Switch it back on in Warehouses, then create again."}
        </p>
        <Link
          className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
          href="/master/warehouses"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open Warehouses
          <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>
    );
  }
  if (problem.kind === "purpose") {
    const href = note.fulfilmentWarehouseId
      ? `/master/warehouses?edit=${encodeURIComponent(note.fulfilmentWarehouseId)}`
      : "/master/warehouses";
    return (
      <div role="alert" className="space-y-1.5 rounded-lg border border-red-500/40 bg-red-500/[0.06] px-3 py-2.5 text-sm">
        <p className="font-medium">{store} cannot supply invoices or delivery notes yet</p>
        <p className="text-muted-foreground">Set its purpose, for example Transit for a route store, then create again.</p>
        <Link
          className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          Set the purpose of {store}
          <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>
    );
  }
  const byProduct = new Map(note.lines.map((line) => [line.productId, line]));
  const shorts = (note.stock ?? []).filter((row) => row.shortQty > EPS);
  const fromStock: ShortageItem[] = shorts.map((row) => {
    const line = byProduct.get(row.productId);
    return {
      code: line?.sku?.trim() || undefined,
      name: line?.name ?? row.productId,
      need: row.neededQty,
      // What this pick list can use: stock held for another load does not count.
      have: roundQty(Math.max(0, row.neededQty - row.shortQty)),
      missing: row.shortQty,
      unit: line?.unit,
    };
  });
  const items = fromStock.length ? fromStock : problem.items ?? [];
  return (
    <div className="space-y-2">
      {items.length ? (
        <ShortageList
          title={`Not in ${store} yet`}
          detail={`Transfer these from ${fromStore} into ${store}, then create again.`}
          items={items}
        />
      ) : (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/[0.06] px-3 py-2.5 text-sm text-red-950 dark:text-red-50">
          {problem.message}
        </div>
      )}
      {items.length && (onTransfer || (onLeaveOut && shorts.length)) ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/25 bg-red-500/[0.04] px-3 py-2.5 text-sm">
          {onTransfer ? (
            <Button size="sm" disabled={busy || transferBusy} onClick={onTransfer}>
              <ArrowLeftRight className="mr-1.5 size-3.5" aria-hidden />
              {transferBusy ? "Transferring…" : "Transfer these now"}
            </Button>
          ) : null}
          {onLeaveOut && shorts.length ? (
            <>
              <Button size="sm" variant="outline" disabled={busy || transferBusy} onClick={() => setConfirming(true)}>
                {busy ? "Working…" : "Leave these out and continue"}
              </Button>
              <span className="text-xs text-muted-foreground">
                They come off the orders still waiting, so their delivery notes and invoices go without them.
              </span>
              <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Leave out the missing stock?"
                description={leaveOutSummary(note, shorts.filter((row) => row.neededQty - row.availableQty > EPS))}
                confirmLabel="Leave out"
                onConfirm={onLeaveOut}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Which products come off which waiting orders, for the confirmation. */
function leaveOutSummary(note: JoyLoadNote, shorts: Array<{ productId: string; availableQty: number }>): string {
  const documented = new Set(
    note.results.filter((row) => row.invoiceId || row.deliveryNoteId || row.stockIssued).map((row) => row.salesOrderId),
  );
  const parts = shorts.map((row) => {
    const line = note.lines.find((candidate) => candidate.productId === row.productId);
    const orders = (line?.allocations ?? [])
      .filter((allocation) => !documented.has(allocation.salesOrderId) && allocation.invoiceQty > EPS)
      .map((allocation) => allocation.salesOrderNumber);
    const kept = row.availableQty > EPS ? ` (the ${row.availableQty} in stock still go)` : "";
    return `${line?.name ?? row.productId}${kept}: ${orders.join(", ") || "no waiting orders"}`;
  });
  return `${parts.join(". ")}. The sales orders keep what was ordered; the pick list, delivery notes and invoices go without the rest. Orders that already have documents are not changed.`;
}

function FinanceNoteCard({ note, canFinance, canEdit, onChanged }: { note: JoyLoadNote; canFinance: boolean; canEdit: boolean; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [busyPlan, setBusyPlan] = React.useState<JoyLoadDocumentPlan | null>(null);
  const [recheckBusy, setRecheckBusy] = React.useState(false);
  const busy = busyPlan != null || recheckBusy;
  const fixedPlan = lockedDocumentPlan(note);
  const invoiced = new Set(note.results.filter((row) => row.invoiceId).map((row) => row.salesOrderId));
  const lines = note.lines.map((line) => {
    const loaded = Number(line.loadedQty ?? 0);
    const short = Math.abs(loaded - line.orderedQty) > 0.0001;
    const allocations = line.allocations.map((row) => {
      const key = `${row.salesOrderId}:${row.lineId}`;
      const value = short ? parseQty(qty[key], row.invoiceQty) : row.invoiceQty;
      return { row, key, value };
    });
    const assigned = roundQty(allocations.reduce((sum, a) => sum + (Number.isFinite(a.value) ? a.value : 0), 0));
    const invalid = allocations.some((a) => !Number.isFinite(a.value) || a.value < 0 || a.value > a.row.orderedQty);
    return { line, loaded, short, allocations, gap: roundQty(loaded - assigned), invalid };
  });
  const ready = lines.every((line) => !line.invalid && Math.abs(line.gap) < 0.0001);
  const shortLines = lines.filter((line) => line.short);
  const fullLines = lines.filter((line) => !line.short);
  const mappingIssues = note.mappingIssues ?? [];
  const valuationIssues = note.valuationIssues ?? [];
  const routeNeedsReview = !!note.fulfilmentWarehouseId && note.routeWarehouseId === note.fulfilmentWarehouseId;
  const valuationError = /opening (company-average valuation|stock value)/i.test(note.lastError ?? "");
  const mappingError = /UOM Mapping Required/i.test(note.lastError ?? "");
  const showPreviousError = note.lastError &&
    (!mappingError || note.mappingIssues === undefined) &&
    (!valuationError || note.valuationIssues === undefined);
  const allocationChanged = lines.some(({ allocations }) =>
    allocations.some(({ row, value }) => Math.abs(row.invoiceQty - value) >= 0.0001)
  );
  const canSubmit = ready && ((!mappingIssues.length && !valuationIssues.length) || allocationChanged);
  const completed = note.results.filter((row) => row.stockIssued).length;
  const [openProductId, setOpenProductId] = React.useState<string | null>(null);
  const openLine = note.lines.find((line) => line.productId === openProductId) ?? null;
  return (
    <Card id={`note-${note.id}`}>
      <LoadNoteHeader
        note={note}
        status={
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${(mappingIssues.length || valuationIssues.length || routeNeedsReview)
            ? "bg-amber-500/15 text-amber-900 dark:text-amber-200"
            : "bg-muted text-muted-foreground"}`}>
            {valuationIssues.length ? "Opening value needed" : mappingIssues.length ? "Mapping needed" :
              routeNeedsReview ? "Check route" : shortLines.length ? "Finance review" : "Ready to retry"}
          </span>
        }
      />
      <CardContent className="space-y-4">
        <JoyProductOrdersDialog
          open={openLine != null}
          onOpenChange={(next) => { if (!next) setOpenProductId(null); }}
          productName={openLine?.name ?? ""}
          sku={openLine?.sku}
          unit={openLine?.unit}
          source={openLine ? { kind: "note", noteId: note.id, productId: openLine.productId } : null}
          canEdit={canEdit}
          onSaved={onChanged}
        />
        {routeNeedsReview && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            DISPATCH is listed as the route for this load. Confirm the delivery route on the sales order before the truck leaves.
            {ordersOnNote(note)[0] ? (
              <>
                {" "}
                <Link className="text-primary underline" href={`/docs/sales-order/${encodeURIComponent(ordersOnNote(note)[0].id)}`} target="_blank" rel="noopener noreferrer">Open the sales order</Link>
              </>
            ) : null}
          </p>
        )}
        {valuationIssues.length > 0 && (
          <section aria-label="Opening stock values" className="overflow-hidden rounded-lg border border-amber-500/40 bg-amber-500/[0.06] text-sm">
            <div className="border-b border-amber-500/25 bg-amber-500/10 px-3 py-2.5">
              <p className="font-semibold text-amber-950 dark:text-amber-50">Finance needs to reconcile opening stock values</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Set opening costs for what was loaded, then recheck this load.</p>
            </div>
            <ul className="divide-y divide-amber-500/20">
              {valuationIssues.map((issue) => {
                const onTruck = lineQtyByProduct(note).get(issue.productId);
                const qty = onTruck?.loaded;
                return (
                  <li key={issue.productId}>
                    <Link
                      className="group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-amber-500/10"
                      href={`/inventory/opening-costs?products=${encodeURIComponent(issue.productId)}`}
                    >
                      {qty != null && Number.isFinite(qty) ? (
                        <LoadedQtyBadge qty={qty} unit={onTruck?.unit} />
                      ) : (
                        <span className="size-7 shrink-0 rounded-md border border-dashed border-amber-500/40" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1">
                        {issue.sku ? (
                          <span className="block text-[11px] font-medium leading-none text-muted-foreground">SKU {issue.sku}</span>
                        ) : null}
                        <span className={`block leading-snug group-hover:text-primary ${issue.sku ? "mt-1" : ""} ${CAPS_ON_PRODUCT_CLASS}`}>
                          {issue.name}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center gap-2 border-t border-amber-500/25 bg-amber-500/[0.04] px-3 py-2.5">
              <Button asChild variant="outline" size="sm" className="border-amber-500/30 bg-background/80">
                <Link href={`/inventory/opening-costs?products=${encodeURIComponent(valuationIssues.map((issue) => issue.productId).join(","))}`}>
                  Set opening costs
                </Link>
              </Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={async () => {
                setRecheckBusy(true);
                try { await onChanged(); }
                finally { setRecheckBusy(false); }
              }}>Recheck opening values</Button>
            </div>
          </section>
        )}
        {mappingIssues.length ? (
          <section aria-label="SKU mapping issues" className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{mappingIssues.length} SKU mapping{mappingIssues.length === 1 ? "" : "s"} needed</p>
                <p className="text-sm text-muted-foreground">Verify the sales unit against the SKU’s stock unit, then recheck this load.</p>
              </div>
              <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
                setRecheckBusy(true);
                try { await onChanged(); }
                finally { setRecheckBusy(false); }
              }}>Recheck mappings</Button>
            </div>
            <ul className="divide-y divide-border">
              {mappingIssues.map((issue) => (
                <li key={`${issue.productId}:${issue.unit}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="font-medium">
                      {issue.productSku ? `${issue.productSku} · ` : ""}{issue.productName || issue.description || issue.productId}
                    </p>
                    <p className="flex flex-wrap gap-x-2 text-muted-foreground">
                      <span>Sales unit <strong className="text-foreground">{issue.unit}</strong></span>
                      {issue.orders.map((order) => (
                        <Link key={order.id} className="text-primary underline underline-offset-2" href={`/docs/sales-order/${encodeURIComponent(order.id)}`} target="_blank" rel="noopener noreferrer">{order.number}</Link>
                      ))}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/master/products/${encodeURIComponent(issue.productId)}?tab=packaging`} target="_blank" rel="noopener noreferrer">Open SKU units</Link>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {showPreviousError ? (
          <div role="status" className="rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
            {note.lastError}
          </div>
        ) : null}
        {note.results.some((result) => result.invoiceId || result.deliveryNoteId) && (
          <div className="rounded-lg border border-border/80 bg-muted/10 px-3 py-2 text-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Existing documents</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {note.results.flatMap((result) => [
                result.invoiceId && (
                  <Link
                    key={result.invoiceId}
                    className="rounded-md border border-border/80 bg-background px-2 py-0.5 font-mono text-xs font-medium text-primary hover:bg-muted/40"
                    href={`/docs/invoice/${encodeURIComponent(result.invoiceId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {result.invoiceNumber || "Invoice"}
                  </Link>
                ),
                result.deliveryNoteId && (
                  <Link
                    key={result.deliveryNoteId}
                    className="rounded-md border border-border/80 bg-background px-2 py-0.5 font-mono text-xs font-medium text-primary hover:bg-muted/40"
                    href={`/docs/delivery-note/${encodeURIComponent(result.deliveryNoteId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {result.deliveryNoteNumber || "Delivery note"}
                  </Link>
                ),
              ])}
            </div>
          </div>
        )}
        {completed > 0 && (
          <p className="text-sm text-muted-foreground">
            {completed} order{completed === 1 ? "" : "s"} already {fixedPlan === "delivery_note" ? "issued on a delivery note" : "invoiced and issued"}.
          </p>
        )}
        {fullLines.length ? (
          <LoadedProductsPanel title="Loaded in full" lines={fullLines} collapsible onProduct={setOpenProductId} />
        ) : null}
        {shortLines.map(({ line, loaded, allocations, gap, invalid }) => {
          const matched = !invalid && Math.abs(gap) < 0.0001;
          return (
            <div key={line.productId} className="overflow-hidden rounded-md border">
              <div className="flex flex-wrap items-baseline justify-between gap-2 bg-muted/50 px-3 py-2">
                <p className="text-sm font-medium">
                  {line.sku ? <span className="text-muted-foreground">{line.sku} · </span> : null}
                  <ProductOrderLink name={line.name} onClick={() => setOpenProductId(line.productId)} />
                </p>
                <p className="text-sm tabular-nums">
                  Ordered {line.orderedQty} · loaded <span className="font-semibold">{loaded} {line.unit}</span>
                </p>
              </div>
              <div className="overflow-x-auto"><table className="w-full min-w-[26rem] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5 font-normal">Order</th>
                    <th className="px-3 py-1.5 font-normal">Customer</th>
                    <th className="px-3 py-1.5 text-right font-normal">Ordered</th>
                    <th className="px-3 py-1.5 text-right font-normal">To send</th>
                  </tr>
                </thead>
                <tbody>
                  {allocations.map(({ row, key }) => (
                    <tr key={key} className="border-t">
                      <td className="px-3 py-1.5">
                        <Link className="text-primary hover:underline" href={`/docs/sales-order/${row.salesOrderId}`} target="_blank" rel="noopener noreferrer">
                          {row.salesOrderNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-1.5">
                        {row.customerName}
                        {row.branchName ? <span className="text-muted-foreground"> · {row.branchName}</span> : null}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{row.orderedQty}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex justify-end">
                          <Input
                            className={QTY_INPUT}
                            inputMode="decimal"
                            aria-label={`Quantity for ${row.salesOrderNumber}`}
                            disabled={busy || !canFinance || invoiced.has(row.salesOrderId)}
                            value={qty[key] ?? String(row.invoiceQty)}
                            onChange={(event) => setQty((current) => ({ ...current, [key]: event.target.value }))}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <p
                className={`border-t px-3 py-2 text-sm font-medium ${
                  matched ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {invalid ? "Enter a quantity between zero and the ordered amount for each order." : gapText(gap)}
              </p>
            </div>
          );
        })}
        {canFinance && note.results.some((row) => row.deliveryNoteId || row.invoiceId) ? (
          <LoadDocumentActions
            busyPlan={busyPlan}
            disabled={!canSubmit || note.status !== "AWAITING_FINANCE"}
            locked={fixedPlan}
            resumeDeliveryNote={note.results.some((row) => row.deliveryNoteId)}
            resumeInvoice={note.results.some((row) => row.invoiceId)}
            onChoose={(plan) => {
              setBusyPlan(plan);
              void allocateJoyLoad(
                note.id,
                lines.flatMap((line) =>
                  line.allocations.map((a) => ({ salesOrderId: a.row.salesOrderId, lineId: a.row.lineId, quantity: a.value }))
                ),
                plan
              )
                .then(async (updated) => {
                  toast.success(
                    plan === "delivery_note"
                      ? `${note.number} has delivery notes. Invoices are on standby.`
                      : `${note.number} invoiced. Ready for the truck to leave.`
                  );
                  const href = createdDocumentsHref(plan, updated);
                  if (href) {
                    router.push(href);
                    return;
                  }
                  await onChanged();
                })
                .catch(async (error) => {
                  toast.error(errorMessage(error, plan === "delivery_note" ? "Could not create the delivery notes" : "Could not create the invoices"));
                  await onChanged();
                })
                .finally(() => setBusyPlan(null));
            }}
          />
        ) : canFinance ? (
          <Button
            disabled={!canSubmit || note.status !== "AWAITING_FINANCE" || busy}
            onClick={() => {
              setBusyPlan("delivery_note");
              void allocateJoyLoad(
                note.id,
                lines.flatMap((line) =>
                  line.allocations.map((a) => ({ salesOrderId: a.row.salesOrderId, lineId: a.row.lineId, quantity: a.value }))
                )
              )
                .then(async () => {
                  toast.success(`${note.number} confirmed. Create a delivery note for each order.`);
                  await onChanged();
                })
                .catch(async (error) => {
                  toast.error(errorMessage(error, "Could not confirm the pick list"));
                  await onChanged();
                })
                .finally(() => setBusyPlan(null));
            }}
          >
            {busy ? "Working…" : "Confirm pick list"}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Finance assigns the short across the orders, then the pick list can be confirmed.</p>
        )}
      </CardContent>
    </Card>
  );
}

type RouteDocuments = "both" | "invoice";

const DOCUMENTS_KEY = (routeWarehouseId: string) => `odaflow.joy.routeDocuments.${routeWarehouseId}`;

function readRouteDocuments(note: JoyLoadNote): RouteDocuments {
  if (note.results.some((row) => row.invoiceId && !row.deliveryNoteId)) return "invoice";
  if (note.results.some((row) => row.deliveryNoteId)) return "both";
  try {
    return window.localStorage.getItem(DOCUMENTS_KEY(note.routeWarehouseId)) === "invoice" ? "invoice" : "both";
  } catch {
    return "both";
  }
}

function DocumentsChoice({ value, onChange, disabled }: { value: RouteDocuments; onChange: (value: RouteDocuments) => void; disabled: boolean }) {
  const options: Array<{ value: RouteDocuments; label: string; hint: string }> = [
    { value: "both", label: "Invoice + delivery note", hint: "The delivery note goes with the truck for the customer to sign." },
    { value: "invoice", label: "Invoice only", hint: "No delivery note. The invoice goes with the truck and takes the stock out." },
  ];
  return (
    <div role="radiogroup" aria-label="Documents for this route" className="grid gap-2 sm:grid-cols-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-lg border px-3 py-2.5 text-left transition disabled:opacity-60",
            value === option.value ? "border-primary bg-primary/[0.07] ring-1 ring-primary/40" : "bg-background hover:bg-muted/50",
          )}
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <span aria-hidden className={cn("grid size-4 place-items-center rounded-full border", value === option.value && "border-primary")}>
              {value === option.value ? <span className="size-2 rounded-full bg-primary" /> : null}
            </span>
            {option.label}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">{option.hint}</span>
        </button>
      ))}
    </div>
  );
}

function ConfirmedNoteCard({
  note,
  canLoad,
  canTransfer,
  canFinance,
  canEditOrders,
  dispatchWarehouseName,
  onChanged,
  onCancelled,
}: {
  note: JoyLoadNote;
  canLoad: boolean;
  canTransfer: boolean;
  canFinance: boolean;
  canEditOrders: boolean;
  dispatchWarehouseName?: string;
  onChanged: () => Promise<void>;
  onCancelled?: () => void;
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [problem, setProblem] = React.useState<RouteStoreProblem | null>(null);
  const [confirmTransfer, setConfirmTransfer] = React.useState(false);
  const [justPosted, setPostedTransfer] = React.useState<{ id: string; number: string } | null>(null);
  const postedTransfer = justPosted ?? note.stockTransfer ?? null;
  const [mode, setMode] = React.useState<RouteDocuments>(() => readRouteDocuments(note));
  const crateRows: CrateTableRow[] = sortByJoySku(note.lines).map((line) => ({
    productId: line.productId,
    sku: line.sku,
    name: line.name,
    pieces: Math.max(0, line.orderedQty - (line.outOfStockQty ?? 0)),
    ...(line.outOfStockQty ? { outOfStockQty: line.outOfStockQty } : {}),
    piecesPerCrate: line.piecesPerCrate ?? null,
    crateSkipped: line.crateSkipped,
    savedPiecesPerCrate: line.savedPiecesPerCrate ?? null,
  }));
  const [crateDrafts, setCrateDraft] = useCrateDrafts(crateRows);
  const [crateBusy, setCrateBusy] = React.useState(false);
  const [openProductId, setOpenProductId] = React.useState<string | null>(null);
  const openLine = note.lines.find((line) => line.productId === openProductId) ?? null;
  const crateChanges = productCrateChanges(crateRows, crateDrafts);
  const saveCrates = () => {
    if (!crateChanges.ok) {
      toast.error(crateChanges.message);
      return;
    }
    const sheet = crateSheetDirty(crateRows, crateDrafts);
    if (!sheet.ok) {
      toast.error(sheet.message);
      return;
    }
    if (!crateChanges.items.length) return;
    setCrateBusy(true);
    void setJoyLoadCrateSizes(note.id, sheet.items, true)
      .then(async () => {
        toast.success("Crate sizes saved on the products.");
        await onChanged();
      })
      .catch((error) => toast.error(errorMessage(error, "Could not save the crate sizes")))
      .finally(() => setCrateBusy(false));
  };
  const printList = () => {
    const sheet = crateSheetDirty(crateRows, crateDrafts);
    if (!sheet.ok) {
      toast.error(sheet.message);
      return;
    }
    void printJoyLoadNotePdf(note, (message) => toast.error(message), canLoad && sheet.dirty ? async () => {
      await setJoyLoadCrateSizes(note.id, sheet.items);
      await onChanged();
    } : undefined);
  };
  const accountingOnly = useAccountingOnly();
  const orders = ordersOnNote(note);
  const resultByOrder = new Map(note.results.map((row) => [row.salesOrderId, row]));
  const packed = (orderId: string) =>
    note.lines.some((line) => line.allocations.some((row) => row.salesOrderId === orderId && row.invoiceQty > EPS));
  const pending = orders.filter((order) =>
    packed(order.id) && !orderDocumentsDone(resultByOrder.get(order.id)));
  const pendingIds = pending.map((order) => order.id);
  const pendingKey = pendingIds.join("\0");
  /** Created invoices still open for Post & Sign (KRA / Incotex). Not orders waiting to be created. */
  const signableOrders = orders.filter((order) => invoiceNeedsSignPost(resultByOrder.get(order.id)));
  const signableIds = signableOrders.map((order) => order.id);
  const signableKey = signableIds.join("\0");
  /** While some invoices are still to create, checkboxes pick create targets; once all exist, they pick Sign all targets. */
  const selectingCreate = pending.length > 0;
  const selectableIds = selectingCreate ? pendingIds : signableIds;
  const selectableKey = selectingCreate ? `create:${pendingKey}` : `sign:${signableKey}`;
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set(selectableIds));
  const [documentDate, setDocumentDate] = React.useState(() => todayNairobiYmd());
  const [postTarget, setPostTarget] = React.useState<
    | { kind: "one"; orderId: string; invoiceId: string; invoiceDate?: string }
    | { kind: "all"; count: number; invoiceDate?: string; salesOrderIds?: string[] }
    | null
  >(null);
  React.useEffect(() => {
    setSelectedIds(new Set(selectableIds));
  }, [selectableKey]); // eslint-disable-line react-hooks/exhaustive-deps -- reset when create/sign set changes
  const selectedPending = pending.filter((order) => selectedIds.has(order.id));
  const selectedSignable = signableOrders.filter((order) => selectedIds.has(order.id));
  const allSelectableSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));
  const someSelectableSelected = selectableIds.some((id) => selectedIds.has(id));
  const pendingNotes = orders.filter((order) => {
    const row = resultByOrder.get(order.id);
    return packed(order.id) && !row?.deliveryNoteId && !row?.invoiceId;
  });
  const printableInvoices = orders
    .map((order) => resultByOrder.get(order.id))
    .filter((row): row is LoadInvoiceResult & { invoiceId: string } => invoiceIsPrintable(row))
    .map((row) => ({ invoiceId: row.invoiceId, invoiceNumber: row.invoiceNumber }))
    .concat(printableSecondInvoices(note));
  const started = note.results.some((row) => row.invoiceId || row.deliveryNoteId);
  const selectedCount = selectedPending.length;
  const many = selectedCount === 1 ? "" : "s";
  const allLabel = mode === "invoice"
    ? `Create ${selectedCount} invoice${many}`
    : `Create ${selectedCount} invoice${many} and delivery note${many}`;
  /** Sign all only counts created invoices the user has selected (or every open one while still creating others). */
  const signAllOrders = selectingCreate ? signableOrders : selectedSignable;
  const signAllCount = signAllOrders.length;
  const signAllMany = signAllCount === 1 ? "" : "s";
  const signAllLabel = accountingOnly
    ? `Post ${signAllCount} invoice${signAllMany}`
    : `Sign and post ${signAllCount}`;
  const dateFieldLabel = mode === "invoice" ? "Invoice date" : "Invoice & delivery date";
  const stockShorts = (note.stock ?? []).filter((row) => row.shortQty > EPS);
  const routeStore = placeLabel(note.routeWarehouseName || note.fulfilmentWarehouseName);
  const fromStore = placeLabel(dispatchWarehouseName || "DISPATCH");
  const canTransferNow = canTransfer && !note.transferDone && !started && stockShorts.length > 0;
  /** Documents wait for the transfer. */
  const transferFirst = note.transferRequired === true;
  const transferSummary = `${stockShorts.length} product${stockShorts.length === 1 ? "" : "s"} move from ${fromStore} into ${routeStore}. Stock posts now so invoices and delivery notes can take it from the route.`;
  const showRowSelectors = canFinance && selectableIds.length > 0;

  function chooseMode(next: RouteDocuments) {
    setMode(next);
    try {
      window.localStorage.setItem(DOCUMENTS_KEY(note.routeWarehouseId), next);
    } catch {
      /* Private mode has no storage. */
    }
  }

  const toggleOrder = (orderId: string, on: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(orderId);
      else next.delete(orderId);
      return next;
    });
  };
  const toggleAllSelectable = (on: boolean) => {
    setSelectedIds(on ? new Set(selectableIds) : new Set());
  };

  const run = (key: string, work: () => Promise<void>, failure: string) => {
    setBusy(key);
    void work()
      .then(() => setProblem(null))
      .catch(async (error) => {
        const found = routeStoreProblem(error);
        setProblem(found);
        if (!found) toast.error(errorMessage(error, failure));
        await onChanged();
      })
      .finally(() => setBusy(null));
  };
  const leaveOut = () =>
    run("leave-out", async () => {
      await leaveOutJoyShortStock(note.id);
      toast.success("Missing stock left out. Create the documents again.");
      await onChanged();
    }, "Could not leave out the missing stock");
  const transferStock = () =>
    run("transfer", async () => {
      const result = await transferJoyLoadStock(note.id);
      const transferNumber = result.transfer.number?.trim() || result.transfer.id;
      setPostedTransfer({ id: result.transfer.id, number: transferNumber });
      toast.success(
        result.transfer.number
          ? `Transferred as ${result.transfer.number}. Stock is in ${routeStore}.`
          : `Stock transferred into ${routeStore}.`,
      );
      setProblem(null);
      await onChanged();
    }, "Could not transfer the pick list stock");
  const printTransfer = () => {
    if (!postedTransfer) return;
    setBusy("print-transfer");
    void printTransferPdf(postedTransfer.id, postedTransfer.number, (message) => toast.error(message))
      .finally(() => setBusy(null));
  };
  const createDocuments = (order?: { id: string; number: string }) =>
    run(order ? `doc:${order.id}` : "all", async () => {
      if (order) {
        await createJoyRouteDocuments(note.id, {
          deliveryNotes: mode === "both",
          salesOrderId: order.id,
          date: documentDate,
        });
        toast.success(`Documents created for ${order.number}.`);
      } else {
        const ids = selectedPending.map((row) => row.id);
        if (!ids.length) {
          toast.error("Select at least one customer.");
          return;
        }
        await createJoyRouteDocuments(note.id, {
          deliveryNotes: mode === "both",
          date: documentDate,
          ...(ids.length === pending.length ? {} : { salesOrderIds: ids }),
        });
        toast.success(
          mode === "invoice"
            ? `Invoices created for ${note.number}.`
            : `Invoices and delivery notes created for ${note.number}.`,
        );
      }
      await onChanged();
    }, "Could not create the documents");
  const confirmPostInvoice = (date: string) => {
    if (!postTarget) return;
    const target = postTarget;
    setPostTarget(null);
    if (target.kind === "all") {
      run("post:all", async () => {
        const result = await signPostJoyLoadInvoices(note.id, {
          date,
          ...(target.salesOrderIds?.length ? { salesOrderIds: target.salesOrderIds } : {}),
        });
        if (result.failed.length) {
          toast.error(
            `${result.posted} signed. ${result.failed.length} failed: ${result.failed
              .map((row) => `${row.invoiceNumber || row.invoiceId}: ${row.error}`)
              .join("; ")}`,
          );
        } else {
          toast.success(
            accountingOnly
              ? `Posted ${result.posted} invoice${result.posted === 1 ? "" : "s"}.`
              : `Signed and posted ${result.posted} invoice${result.posted === 1 ? "" : "s"}.`,
          );
        }
        await onChanged();
      }, accountingOnly ? "Could not post the invoices" : "Could not sign and post the invoices");
      return;
    }
    run(`post:${target.orderId}`, async () => {
      const result = await documentActionApi("invoice", target.invoiceId, "post", undefined, { date });
      toast.success(result.kraNotice || (accountingOnly ? "Invoice posted." : "Signed and posted."));
      await onChanged();
    }, accountingOnly ? "Could not post the invoice" : "Could not sign and post the invoice");
  };
  const printInvoice = (orderId: string, invoiceId: string, number?: string) =>
    run(`print:${orderId}`, async () => {
      await printDocumentPdfApi("invoice", invoiceId, number || "Invoice", (message) => toast.error(message));
    }, "Could not print the invoice");
  const openSignAll = () => {
    if (!signAllCount) return;
    const first = signAllOrders[0];
    const row = first ? resultByOrder.get(first.id) : undefined;
    setPostTarget({
      kind: "all",
      count: signAllCount,
      invoiceDate: row?.invoiceDate || documentDate,
      salesOrderIds: signAllOrders.map((order) => order.id),
    });
  };

  return (
    <Card id={`note-${note.id}`} className="min-w-0">
      <LoadNoteHeader note={note} routeHint={`Picked from ${placeLabel(note.fulfilmentWarehouseName)}`} />
      <CardContent className="space-y-4">
        <JoyCrateTable
          rows={crateRows}
          drafts={crateDrafts}
          editable={canLoad}
          busy={busy != null || crateBusy}
          onDraft={setCrateDraft}
          onSaveProducts={canLoad ? saveCrates : undefined}
          saveDisabled={!crateChanges.ok || crateChanges.items.length === 0}
          onProduct={setOpenProductId}
        />
        <JoyProductOrdersDialog
          open={openLine != null}
          onOpenChange={(next) => { if (!next) setOpenProductId(null); }}
          productName={openLine?.name ?? ""}
          sku={openLine?.sku}
          unit={openLine?.unit}
          source={openLine ? { kind: "note", noteId: note.id, productId: openLine.productId } : null}
          canEdit={canEditOrders}
          onSaved={onChanged}
        />
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            {canTransferNow ? (
              <Button size="sm" disabled={busy != null || crateBusy} onClick={() => setConfirmTransfer(true)}>
                <ArrowLeftRight className="mr-1.5 size-3.5" aria-hidden />
                {busy === "transfer" ? "Transferring…" : "Transfer stock"}
              </Button>
            ) : null}
            {postedTransfer ? (
              <Button
                size="sm"
                variant={canTransferNow ? "outline" : "default"}
                disabled={busy != null || crateBusy}
                onClick={printTransfer}
              >
                <Printer className="mr-1.5 size-3.5" aria-hidden />
                {busy === "print-transfer" ? "Preparing…" : "Print transfer"}
              </Button>
            ) : null}
            <Button variant="outline" size="sm" disabled={crateBusy || busy === "transfer" || busy === "print-transfer"} onClick={printList}>
              Print pick list
            </Button>
            {note.loadedAt ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/warehouse/route-pick-lists/stock-report?noteId=${encodeURIComponent(note.id)}`}>Stock movement</Link>
              </Button>
            ) : null}
            {canLoad && !started ? (
              <button
                type="button"
                className="text-sm text-muted-foreground underline-offset-2 hover:underline disabled:opacity-50"
                disabled={busy != null}
                onClick={() => run("cancel", async () => {
                  await cancelJoyLoadNote(note.id);
                  toast.success(`${note.number} cancelled. Its orders are waiting again.`);
                  if (onCancelled) onCancelled();
                  else await onChanged();
                }, "Could not cancel")}
              >
                Cancel pick list
              </button>
            ) : null}
          </div>
          {postedTransfer ? (
            <p className="text-xs text-muted-foreground">
              {postedTransfer.number} is in {routeStore}. The transfer note shows what moved, and any quantity changed on the pick list before it.
            </p>
          ) : canTransferNow ? (
            <p className="text-xs text-muted-foreground">
              Moves the quantities shown above from {fromStore} into {routeStore}, once. If {fromStore} is short, click the product and lower its orders first.
            </p>
          ) : null}
          <ConfirmDialog
            open={confirmTransfer}
            onOpenChange={setConfirmTransfer}
            title={`Transfer stock to ${routeStore}?`}
            description={transferSummary}
            confirmLabel="Transfer stock"
            onConfirm={transferStock}
          />
          {problem?.kind === "dispatch-stock" ? (
            problem.items?.length ? (
              <ShortageList
                title={`Not enough in ${fromStore} to transfer`}
                detail={`These products are short in ${fromStore}. Top up dispatch, or click the product above and lower its orders, then transfer again.`}
                items={problem.items}
              />
            ) : (
              <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/[0.06] px-3 py-2.5 text-sm text-red-950 dark:text-red-50">
                {problem.message}
              </div>
            )
          ) : null}
        </div>
        {problem && problem.kind !== "dispatch-stock" ? (
          <RouteStoreProblemPanel
            note={note}
            problem={problem}
            busy={busy === "leave-out"}
            transferBusy={busy === "transfer"}
            dispatchName={dispatchWarehouseName}
            onTransfer={canTransfer && !note.transferDone && problem.kind === "stock" ? () => setConfirmTransfer(true) : undefined}
            onLeaveOut={canLoad && problem.kind === "stock" ? leaveOut : undefined}
          />
        ) : null}
        <section aria-labelledby={`documents-${note.id}`} className="space-y-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id={`documents-${note.id}`} className="font-semibold">Invoices and delivery notes</h3>
            <span className="text-xs text-muted-foreground">
              {orders.length - pending.length} of {orders.length} order{orders.length === 1 ? "" : "s"} done
            </span>
          </div>
          {transferFirst ? (
            <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/[0.06] px-3 py-2 text-sm text-amber-950 dark:text-amber-50">
              {canTransfer
                ? "Transfer the stock first. Delivery notes and invoices can be made after that."
                : "Waiting for the stock transfer. Delivery notes and invoices can be made after that."}
            </p>
          ) : null}
          {canFinance && pending.length > 0 ? (
            <DocumentsChoice value={mode} onChange={chooseMode} disabled={busy != null} />
          ) : null}
          {canFinance ? (
            <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-background px-3 py-2.5">
              <div className="min-w-[10.5rem] space-y-1">
                <Label htmlFor={`doc-date-${note.id}`} className="text-xs font-medium text-muted-foreground">
                  {dateFieldLabel}
                </Label>
                <Input
                  id={`doc-date-${note.id}`}
                  type="date"
                  value={documentDate}
                  onChange={(e) => setDocumentDate(e.target.value)}
                  className="h-8 w-[10.5rem]"
                  disabled={busy != null}
                />
              </div>
              <p className="max-w-sm pb-1 text-xs text-muted-foreground">
                Prints on the invoice{mode === "both" ? " and delivery note" : ""}. Defaults to today — change it when the paper should show another day.
              </p>
            </div>
          ) : null}
          <ul className="divide-y rounded-lg border bg-background text-sm">
            {showRowSelectors ? (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground">
                <Checkbox
                  checked={allSelectableSelected ? true : someSelectableSelected ? "indeterminate" : false}
                  onCheckedChange={(value) => toggleAllSelectable(value === true)}
                  disabled={busy != null}
                  aria-label={selectingCreate ? "Select all customers to create" : "Select all invoices to sign"}
                />
                <span className="min-w-[10rem] flex-1 basis-[12rem]">Customer</span>
                <span className="w-[12rem] shrink-0 sm:w-[16rem]">Ship to</span>
                {selectingCreate ? <span className="w-[5.5rem] shrink-0 text-center">Create</span> : null}
                <span className="w-[7.5rem] shrink-0 text-center">Post &amp; Sign</span>
                <span className="w-[5.5rem] shrink-0 text-center">Print</span>
              </li>
            ) : (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground">
                <span className="min-w-[10rem] flex-1 basis-[12rem]">Customer</span>
                <span className="w-[12rem] shrink-0 sm:w-[16rem]">Ship to</span>
                <span className="w-[7.5rem] shrink-0 text-center">Post &amp; Sign</span>
                <span className="w-[5.5rem] shrink-0 text-center">Print</span>
              </li>
            )}
            {orders.map((order) => {
              const row = resultByOrder.get(order.id);
              const afterGrn = awaitingGoodsReceived(row);
              const waiting = packed(order.id) && !orderDocumentsDone(row);
              const selectable = showRowSelectors && (
                selectingCreate ? waiting : invoiceNeedsSignPost(row)
              );
              const checked = selectedIds.has(order.id);
              return (
                <React.Fragment key={order.id}>
                <li
                  className={cn(
                    "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5",
                    selectable && checked && "bg-primary/5",
                  )}
                >
                  {showRowSelectors ? (
                    selectable ? (
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => toggleOrder(order.id, value === true)}
                        disabled={busy != null}
                        aria-label={`Select ${order.customer}`}
                      />
                    ) : (
                      <span className="h-4 w-4 shrink-0" aria-hidden />
                    )
                  ) : null}
                  <span className="min-w-[10rem] flex-1 basis-[12rem]">
                    <span className="block font-medium">{order.customer}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      {order.salesRep ? <span>{order.salesRep}</span> : null}
                      <Link
                        className="font-mono font-medium text-primary hover:underline"
                        href={`/docs/sales-order/${encodeURIComponent(order.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {order.number}
                      </Link>
                    </span>
                  </span>
                  <span className="w-[12rem] shrink-0 truncate text-muted-foreground sm:w-[16rem]" title={order.shipTo?.trim() || undefined}>
                    {order.shipTo?.trim() || "—"}
                  </span>
                  {row?.invoiceId ? (
                    <Link className="text-primary hover:underline" href={`/docs/invoice/${row.invoiceId}`} target="_blank" rel="noopener noreferrer">
                      {row.invoiceNumber ?? "Invoice"}
                    </Link>
                  ) : null}
                  {row?.invoiceId ? <InvoiceCorrectionLinks note={note} orderId={order.id} newTab /> : null}
                  <CancelledDeliveryNote row={row} />
                  {row?.deliveryNoteId ? (
                    <Link className="text-primary hover:underline" href={`/docs/delivery-note/${row.deliveryNoteId}`} target="_blank" rel="noopener noreferrer">
                      {row.deliveryNoteNumber ?? "Delivery note"}
                    </Link>
                  ) : row?.invoiceId ? (
                    <span className="text-xs text-muted-foreground">No delivery note</span>
                  ) : null}
                  {!row?.deliveryNoteId && !row?.invoiceId
                    ? (note.outsideDeliveryNotes ?? []).filter((doc) => doc.salesOrderId === order.id).map((doc) => (
                      <span key={doc.deliveryNoteId} className="flex flex-wrap items-center gap-1.5">
                        <Link className="text-primary hover:underline" href={`/docs/delivery-note/${doc.deliveryNoteId}`} target="_blank" rel="noopener noreferrer">
                          {doc.deliveryNoteNumber ?? "Delivery note"}
                        </Link>
                        <span className="text-xs text-amber-700 dark:text-amber-400">
                          {doc.status === "DRAFT"
                            ? "Made from the sales order. Create will use it and match it to the pick list."
                            : `Made from the sales order and already ${doc.status.toLowerCase().replace(/_/g, " ")}. Review it before creating.`}
                        </span>
                      </span>
                    ))
                    : null}
                  {afterGrn ? (
                    <span className="flex flex-wrap items-center gap-1.5">
                      {row?.deliveredAt ? (
                        <span className="text-xs text-muted-foreground">
                          {`Delivered ${new Date(row.deliveredAt).toLocaleDateString()}${row.deliveredByName ? ` by ${row.deliveredByName}` : ""}. Edit the delivery note to the goods received note, then invoice.`}
                        </span>
                      ) : (
                        <>
                          <span className="text-xs text-muted-foreground">Invoice after goods received note</span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2"
                            disabled={busy != null}
                            title="The delivery note went out as it is now. Changes after this count as extra on the truck."
                            onClick={() => run(`grn:${order.id}`, async () => {
                              await markJoyLoadOrderDelivered(note.id, order.id);
                              toast.success(`${row?.deliveryNoteNumber ?? "Delivery note"} marked delivered.`);
                              await onChanged();
                            }, "Could not mark it delivered")}
                          >
                            {busy === `grn:${order.id}` ? "Working…" : "Goods received note back"}
                          </Button>
                        </>
                      )}
                      {canFinance ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2"
                          disabled={busy != null}
                          onClick={() => run(`inv:${order.id}`, async () => {
                            await generateJoyInvoices(note.id, order.id, { date: documentDate });
                            toast.success(`Invoice created for ${order.number}.`);
                            await onChanged();
                          }, "Could not create the invoice")}
                        >
                          {busy === `inv:${order.id}` ? "Working…" : "Create invoice"}
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                  {row?.deliveryNoteId && (row.deliveryNoteFirst || note.documentPlan === "delivery_note") ? (
                    <JoyGoodsReceivedNotes
                      noteId={note.id}
                      salesOrderId={order.id}
                      files={note.goodsReceivedNotes ?? []}
                      // Uploaded where the change is made: the Naivas delivery note or sales order edit. Here it is only listed.
                      canUpload={false}
                      onUploaded={onChanged}
                    />
                  ) : null}
                  {row?.creditNoteId ? (
                    <Link className="text-primary hover:underline" href={`/docs/credit-note/${row.creditNoteId}`} target="_blank" rel="noopener noreferrer">
                      {row.creditNoteNumber ?? "Credit note"}
                    </Link>
                  ) : null}
                  {selectingCreate ? (
                    <span className="flex w-[5.5rem] shrink-0 justify-center">
                      {!packed(order.id) ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : waiting ? (
                        <Button size="sm" variant="outline" className="h-8 px-2" disabled={busy != null || transferFirst} onClick={() => createDocuments(order)}>
                          {busy === `doc:${order.id}` ? "Working…" : row?.deliveryNoteId && row.stockIssued ? "Invoice" : "Create"}
                        </Button>
                      ) : null}
                    </span>
                  ) : !packed(order.id) ? (
                    <span className="text-muted-foreground">Nothing packed</span>
                  ) : waiting && canLoad && !row?.deliveryNoteId ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy != null || transferFirst}
                      onClick={() => run(`dn:${order.id}`, async () => {
                        await createJoyDeliveryNotes(note.id, order.id, { date: documentDate });
                        toast.success(`Delivery note created for ${order.number}.`);
                        await onChanged();
                      }, "Could not create the delivery note")}
                    >
                      {busy === `dn:${order.id}` ? "Working…" : "Create delivery note"}
                    </Button>
                  ) : waiting ? (
                    <span className="text-xs text-muted-foreground">Waiting for finance</span>
                  ) : null}
                  <InvoiceSignColumn
                    row={row}
                    accountingOnly={accountingOnly}
                    busy={busy === `post:${order.id}` || busy === "post:all"}
                    disabled={busy != null && busy !== `post:${order.id}`}
                    onPost={() => {
                      if (row?.invoiceId) {
                        setPostTarget({
                          kind: "one",
                          orderId: order.id,
                          invoiceId: row.invoiceId,
                          invoiceDate: row.invoiceDate,
                        });
                      }
                    }}
                  />
                  <InvoicePrintColumn
                    row={row}
                    busy={busy === `print:${order.id}`}
                    disabled={busy != null && busy !== `print:${order.id}`}
                    onPrint={() => {
                      if (row?.invoiceId) printInvoice(order.id, row.invoiceId, row.invoiceNumber);
                    }}
                  />
                </li>
                <SecondInvoiceRows note={note} salesOrderId={order.id} canFinance={canFinance} indent={showRowSelectors} onChanged={onChanged} />
                </React.Fragment>
              );
            })}
            <SecondInvoiceRows note={note} canFinance={canFinance} indent={showRowSelectors} onChanged={onChanged} />
          </ul>
          {canFinance && (pending.length > 0 || signableOrders.length > 0) ? (
            <div className="flex flex-wrap items-center gap-3">
              {pending.length > 0 && selectedCount > 0 ? (
                <Button disabled={busy != null || transferFirst} onClick={() => createDocuments()}>
                  <ClipboardList className="mr-1.5 size-4" aria-hidden />
                  {busy === "all" ? "Working…" : allLabel}
                </Button>
              ) : pending.length > 0 ? (
                <p className="text-xs text-muted-foreground">Select customers to create documents.</p>
              ) : null}
              {signAllCount > 0 ? (
                <Button
                  variant={pending.length > 0 ? "outline" : "default"}
                  disabled={busy != null}
                  onClick={openSignAll}
                >
                  <PenLine className="mr-1.5 size-4" aria-hidden />
                  {busy === "post:all" ? "Working…" : signAllLabel}
                </Button>
              ) : signableOrders.length > 0 && !selectingCreate ? (
                <p className="text-xs text-muted-foreground">Select invoices to sign and post.</p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {pending.length > 0
                  ? started
                    ? "Picks up where it stopped. Nothing is made twice."
                    : selectedCount === pending.length
                      ? "Every order on this route, in one go. Stock leaves the route store as each one is made."
                      : "Only the selected customers. Deselect any you want to skip for now."
                  : accountingOnly
                    ? "Posts the selected open invoices on this pick list in one go."
                    : "Signs with Incotex (or eTIMS) and posts the selected open invoices in one go."}
              </p>
            </div>
          ) : !canFinance && canLoad && pendingNotes.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                disabled={busy != null}
                onClick={() => run("dns", async () => {
                  await createJoyDeliveryNotes(note.id, undefined, { date: documentDate });
                  toast.success(`Delivery notes created for ${note.number}.`);
                  await onChanged();
                }, "Could not create the delivery notes")}
              >
                {busy === "dns" ? "Working…" : "Create delivery notes"}
              </Button>
              <p className="text-xs text-muted-foreground">Finance creates the invoices.</p>
            </div>
          ) : null}
          <JoyPrintAllInvoices
            note={note}
            invoices={printableInvoices}
            disabled={busy != null}
            hint="Asks for copies, then prints every posted or signed invoice on this pick list. Drafts are skipped."
          />
        </section>
        <DocumentBusinessDateDialog
          open={postTarget != null}
          onOpenChange={(open) => {
            if (!open) setPostTarget(null);
          }}
          defaultDate={postTarget?.invoiceDate || documentDate}
          title={
            postTarget?.kind === "all"
              ? accountingOnly
                ? `Post ${postTarget.count} invoices`
                : `Sign and post ${postTarget.count}`
              : accountingOnly
                ? "Post invoice"
                : "Sign and post"
          }
          description={
            postTarget?.kind === "all"
              ? accountingOnly
                ? "Confirm the date that prints on every open invoice (and linked delivery notes)."
                : "Confirm the date that prints on every open invoice. Each one is signed and posted in one go."
              : mode === "both" || postTarget
                ? "Confirm the date that prints on the invoice and any linked delivery note."
                : "Confirm the date that prints on the invoice."
          }
          dateLabel="Invoice date"
          confirmLabel={
            postTarget?.kind === "all"
              ? accountingOnly
                ? `Post ${postTarget.count}`
                : `Sign and post ${postTarget.count}`
              : accountingOnly
                ? "Post"
                : "Sign and post"
          }
          busy={busy != null && busy.startsWith("post:")}
          onConfirm={confirmPostInvoice}
        />
      </CardContent>
    </Card>
  );
}

function DocumentsDoneCard({ note, canLoad, onChanged }: { note: JoyLoadNote; canLoad: boolean; onChanged: () => Promise<void> }) {
  const accountingOnly = useAccountingOnly();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [postTarget, setPostTarget] = React.useState<
    | { kind: "one"; orderId: string; invoiceId: string; invoiceDate?: string }
    | { kind: "all"; count: number; invoiceDate?: string; salesOrderIds?: string[] }
    | null
  >(null);
  const canFinance = useHasPermission("finance.write");
  const orders = ordersOnNote(note);
  const resultByOrder = new Map(note.results.map((row) => [row.salesOrderId, row]));
  const signableOrders = orders.filter((order) => invoiceNeedsSignPost(resultByOrder.get(order.id)));
  const signableIds = signableOrders.map((order) => order.id);
  const signableKey = signableIds.join("\0");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set(signableIds));
  React.useEffect(() => {
    setSelectedIds(new Set(signableIds));
  }, [signableKey]); // eslint-disable-line react-hooks/exhaustive-deps -- reset when open invoices change
  const selectedSignable = signableOrders.filter((order) => selectedIds.has(order.id));
  const signAllCount = selectedSignable.length;
  const signAllMany = signAllCount === 1 ? "" : "s";
  const signAllLabel = accountingOnly
    ? `Post ${signAllCount} invoice${signAllMany}`
    : `Sign and post ${signAllCount}`;
  const allSignableSelected = signableIds.length > 0 && signableIds.every((id) => selectedIds.has(id));
  const someSignableSelected = signableIds.some((id) => selectedIds.has(id));
  const showRowSelectors = canFinance && signableIds.length > 0;
  const printableInvoices = orders
    .map((order) => resultByOrder.get(order.id))
    .filter((row): row is LoadInvoiceResult & { invoiceId: string } => invoiceIsPrintable(row))
    .map((row) => ({ invoiceId: row.invoiceId, invoiceNumber: row.invoiceNumber }))
    .concat(printableSecondInvoices(note));
  const toggleOrder = (orderId: string, on: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(orderId);
      else next.delete(orderId);
      return next;
    });
  };
  const confirmPostInvoice = (date: string) => {
    if (!postTarget) return;
    const target = postTarget;
    setPostTarget(null);
    if (target.kind === "all") {
      setBusy("post:all");
      void signPostJoyLoadInvoices(note.id, {
        date,
        ...(target.salesOrderIds?.length ? { salesOrderIds: target.salesOrderIds } : {}),
      })
        .then(async (result) => {
          if (result.failed.length) {
            toast.error(
              `${result.posted} signed. ${result.failed.length} failed: ${result.failed
                .map((row) => `${row.invoiceNumber || row.invoiceId}: ${row.error}`)
                .join("; ")}`,
            );
          } else {
            toast.success(
              accountingOnly
                ? `Posted ${result.posted} invoice${result.posted === 1 ? "" : "s"}.`
                : `Signed and posted ${result.posted} invoice${result.posted === 1 ? "" : "s"}.`,
            );
          }
          await onChanged();
        })
        .catch((error) => toast.error(errorMessage(error, accountingOnly ? "Could not post the invoices" : "Could not sign and post the invoices")))
        .finally(() => setBusy(null));
      return;
    }
    setBusy(`post:${target.orderId}`);
    void documentActionApi("invoice", target.invoiceId, "post", undefined, { date })
      .then(async (result) => {
        toast.success(result.kraNotice || (accountingOnly ? "Invoice posted." : "Signed and posted."));
        await onChanged();
      })
      .catch((error) => toast.error(errorMessage(error, accountingOnly ? "Could not post the invoice" : "Could not sign and post the invoice")))
      .finally(() => setBusy(null));
  };
  const printInvoice = (orderId: string, invoiceId: string, number?: string) => {
    setBusy(`print:${orderId}`);
    void printDocumentPdfApi("invoice", invoiceId, number || "Invoice", (message) => toast.error(message))
      .catch((error) => toast.error(errorMessage(error, "Could not print the invoice")))
      .finally(() => setBusy(null));
  };
  const openSignAll = () => {
    if (!signAllCount) return;
    const first = selectedSignable[0];
    const row = first ? resultByOrder.get(first.id) : undefined;
    setPostTarget({
      kind: "all",
      count: signAllCount,
      invoiceDate: row?.invoiceDate,
      salesOrderIds: selectedSignable.map((order) => order.id),
    });
  };
  return (
    <Card id={`note-${note.id}`}>
      <LoadNoteHeader note={note} routeHint="Documents done" />
      <CardContent className="space-y-3">
        <ul className="divide-y rounded-lg border bg-background text-sm">
          {showRowSelectors ? (
            <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground">
              <Checkbox
                checked={allSignableSelected ? true : someSignableSelected ? "indeterminate" : false}
                onCheckedChange={(value) => setSelectedIds(value === true ? new Set(signableIds) : new Set())}
                disabled={busy != null}
                aria-label="Select all invoices to sign"
              />
              <span className="min-w-[10rem] flex-1 basis-[12rem]">Customer</span>
              <span className="w-[12rem] shrink-0 sm:w-[16rem]">Ship to</span>
              <span className="w-[7.5rem] shrink-0 text-center">Post &amp; Sign</span>
              <span className="w-[5.5rem] shrink-0 text-center">Print</span>
            </li>
          ) : (
            <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground">
              <span className="min-w-[10rem] flex-1 basis-[12rem]">Customer</span>
              <span className="w-[12rem] shrink-0 sm:w-[16rem]">Ship to</span>
              <span className="w-[7.5rem] shrink-0 text-center">Post &amp; Sign</span>
              <span className="w-[5.5rem] shrink-0 text-center">Print</span>
            </li>
          )}
          {orders.map((order) => {
            const row = resultByOrder.get(order.id);
            const selectable = showRowSelectors && invoiceNeedsSignPost(row);
            const checked = selectedIds.has(order.id);
            return (
              <React.Fragment key={order.id}>
              <li
                className={cn(
                  "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5",
                  selectable && checked && "bg-primary/5",
                )}
              >
                {showRowSelectors ? (
                  selectable ? (
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => toggleOrder(order.id, value === true)}
                      disabled={busy != null}
                      aria-label={`Select ${order.customer}`}
                    />
                  ) : (
                    <span className="h-4 w-4 shrink-0" aria-hidden />
                  )
                ) : null}
                <span className="min-w-[10rem] flex-1 basis-[12rem]">
                  <span className="block font-medium">{order.customer}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {order.salesRep ? <span>{order.salesRep}</span> : null}
                    <Link className="font-mono font-medium text-primary hover:underline" href={`/docs/sales-order/${encodeURIComponent(order.id)}`} target="_blank" rel="noopener noreferrer">
                      {order.number}
                    </Link>
                  </span>
                </span>
                <span className="w-[12rem] shrink-0 truncate text-muted-foreground sm:w-[16rem]" title={order.shipTo?.trim() || undefined}>
                  {order.shipTo?.trim() || "—"}
                </span>
                {row?.invoiceId ? (
                  <Link className="text-primary hover:underline" href={`/docs/invoice/${row.invoiceId}`} target="_blank" rel="noopener noreferrer">
                    {row.invoiceNumber}
                  </Link>
                ) : null}
                {row?.invoiceId ? <InvoiceCorrectionLinks note={note} orderId={order.id} /> : null}
                <CancelledDeliveryNote row={row} />
                {row?.deliveryNoteId ? (
                  <Link className="text-primary hover:underline" href={`/docs/delivery-note/${row.deliveryNoteId}`} target="_blank" rel="noopener noreferrer">
                    {row.deliveryNoteNumber}
                  </Link>
                ) : null}
                {canFinance ? (
                  <InvoiceSignColumn
                    row={row}
                    accountingOnly={accountingOnly}
                    busy={busy === `post:${order.id}` || busy === "post:all"}
                    disabled={busy != null && busy !== `post:${order.id}`}
                    onPost={() => {
                      if (row?.invoiceId) {
                        setPostTarget({
                          kind: "one",
                          orderId: order.id,
                          invoiceId: row.invoiceId,
                          invoiceDate: row.invoiceDate,
                        });
                      }
                    }}
                  />
                ) : (
                  <span className="w-[7.5rem] shrink-0" aria-hidden />
                )}
                <InvoicePrintColumn
                  row={row}
                  busy={busy === `print:${order.id}`}
                  disabled={busy != null && busy !== `print:${order.id}`}
                  onPrint={() => { if (row?.invoiceId) printInvoice(order.id, row.invoiceId, row.invoiceNumber); }}
                />
              </li>
              <SecondInvoiceRows note={note} salesOrderId={order.id} canFinance={canFinance} indent={showRowSelectors} onChanged={onChanged} />
              </React.Fragment>
            );
          })}
          <SecondInvoiceRows note={note} canFinance={canFinance} indent={showRowSelectors} onChanged={onChanged} />
        </ul>
        <p className="text-sm text-muted-foreground">
          {note.documentPlan === "delivery_note"
            ? "Delivery notes go with the truck. Invoices are on standby and can be raised from each note whenever you are ready."
            : "Sales orders keep the ordered quantities. Invoices show what was loaded."}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {canFinance && signAllCount > 0 ? (
            <Button disabled={busy != null} onClick={openSignAll}>
              <PenLine className="mr-1.5 size-4" aria-hidden />
              {busy === "post:all" ? "Working…" : signAllLabel}
            </Button>
          ) : canFinance && signableOrders.length > 0 ? (
            <p className="text-xs text-muted-foreground">Select invoices to sign and post.</p>
          ) : null}
          <JoyPrintAllInvoices note={note} invoices={printableInvoices} disabled={busy != null} />
          {note.stockTransfer ? (
            <Button
              variant="outline"
              onClick={() => void printTransferPdf(note.stockTransfer!.id, note.stockTransfer!.number, (message) => toast.error(message))}
            >
              <Printer className="mr-1.5 size-4" aria-hidden />
              Print transfer
            </Button>
          ) : null}
        </div>
        <DocumentBusinessDateDialog
          open={postTarget != null}
          onOpenChange={(open) => {
            if (!open) setPostTarget(null);
          }}
          defaultDate={postTarget?.invoiceDate}
          title={
            postTarget?.kind === "all"
              ? accountingOnly
                ? `Post ${postTarget.count} invoices`
                : `Sign and post ${postTarget.count}`
              : accountingOnly
                ? "Post invoice"
                : "Sign and post"
          }
          description={
            postTarget?.kind === "all"
              ? accountingOnly
                ? "Confirm the date that prints on every open invoice (and linked delivery notes)."
                : "Confirm the date that prints on every open invoice. Each one is signed and posted in one go."
              : "Confirm the date that prints on the invoice and any linked delivery note."
          }
          dateLabel="Invoice date"
          confirmLabel={
            postTarget?.kind === "all"
              ? accountingOnly
                ? `Post ${postTarget.count}`
                : `Sign and post ${postTarget.count}`
              : accountingOnly
                ? "Post"
                : "Sign and post"
          }
          busy={busy != null && busy.startsWith("post:")}
          onConfirm={confirmPostInvoice}
        />
      </CardContent>
    </Card>
  );
}

function ClosedNoteCard({ note }: { note: JoyLoadNote }) {
  return (
    <Card id={`note-${note.id}`}>
      <LoadNoteHeader note={note} routeHint="Pick list" titleClassName="text-base" headerClassName="space-y-2 py-4" />
      <CardContent className="space-y-3 pb-4 text-sm">
        {note.documentPlan === "delivery_note" ? (
          <p className="text-muted-foreground">Invoices are on standby. Open a delivery note and create the invoice whenever you are ready.</p>
        ) : null}
        {note.results.map((row) => (
          <div key={row.salesOrderId} className="flex flex-wrap gap-3">
            {row.invoiceId ? (
              <Link className="text-primary hover:underline" href={`/docs/invoice/${row.invoiceId}`} target="_blank" rel="noopener noreferrer">
                {row.invoiceNumber}
              </Link>
            ) : null}
            {row.deliveryNoteId ? (
              <Link className="text-primary hover:underline" href={`/docs/delivery-note/${row.deliveryNoteId}`} target="_blank" rel="noopener noreferrer">
                {row.deliveryNoteNumber}
              </Link>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function Section({
  id,
  title,
  empty,
  children,
}: {
  id: string;
  title: string;
  empty: string;
  children: React.ReactNode;
}) {
  const items = React.Children.toArray(children);
  if (!items.length) {
    return (
      <section id={id} className="space-y-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{empty}</p>
      </section>
    );
  }
  return (
    <section id={id} className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {items}
    </section>
  );
}

function JoyRouteLoadsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const focusWarehouse = params.get("warehouse") ?? "";
  const focusNote = params.get("note") ?? "";
  const step = params.get("step");
  const canLoad = useHasPermission("inventory.write");
  const canSell = useHasPermission("sales.write");
  const [data, setData] = React.useState<JoyLoadNotes | null>(null);

  const reload = React.useCallback(async () => {
    try {
      setData(await fetchJoyLoadNotes());
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the routes"));
    }
  }, []);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const focusedNote = focusNote
    ? data?.notes.find((note) => note.id === focusNote)
    : focusWarehouse ? data?.notes.find((note) => note.routeWarehouseId === focusWarehouse && note.status !== "INVOICED") : undefined;
  const financeView = step === "finance" || (
    step !== "load" && step !== "leave" && step !== "dispatch" &&
    (focusedNote?.status === "AWAITING_FINANCE" || focusedNote?.status === "INVOICING")
  );
  const queueHref = (queue: "dispatch" | "finance") => `?step=${queue}`;

  React.useEffect(() => {
    if (focusNote) router.replace(loaderNotePath(focusNote));
  }, [focusNote, router]);

  React.useEffect(() => {
    if (!data) return;
    resetShellScroll();
  }, [data]);

  if (!data) return <p className="p-3 text-sm text-muted-foreground">Loading routes…</p>;

  const waiting = focusWarehouse
    ? [...data.waiting].sort((a, b) => Number(b.warehouseId === focusWarehouse) - Number(a.warehouseId === focusWarehouse))
    : data.waiting;
  const openedRoute = focusWarehouse ? waiting.find((route) => route.warehouseId === focusWarehouse) : undefined;
  const finance = data.notes.filter((note) => note.status === "AWAITING_FINANCE" || note.status === "INVOICING");

  const loadBlocks =
    !financeView
      ? [
          <Section key="waiting" id="step-load" title="Choose a truck" empty="No approved orders are waiting for a truck.">
            {waiting.map((route) => (
              <WaitingRouteCard
                key={`${route.warehouseId}|${route.sourceWarehouseId ?? ""}`}
                route={route}
                trucks={data.trucks}
                canLoad={canLoad}
                canEditOrders={canLoad || canSell}
                onChanged={reload}
                focused={route.warehouseId === focusWarehouse}
                activeNote={data.notes.find((note) => note.routeWarehouseId === route.warehouseId &&
                  (!route.sourceWarehouseId || !note.fulfilmentWarehouseId || note.fulfilmentWarehouseId === route.sourceWarehouseId) &&
                  (note.status === "OPEN" || note.status === "AWAITING_FINANCE" || note.status === "INVOICING"))}
              />
            ))}
          </Section>,
        ]
      : [];
  const financeBlock = financeView
    ? [<JoyRouteLoadList key="finance" title="Loads awaiting finance" defaultSection="finance" />]
    : [];
  const leaveBlocks = !financeView
    ? [<JoyRouteLoadList key="loads" title="Route loads" defaultSection="all" />]
    : [];

  return (
    <div className="min-w-0 space-y-4 p-3 sm:px-5">
      <nav aria-label="Route load queues" className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant={financeView ? "ghost" : "secondary"}>
          <Link href={queueHref("dispatch")} aria-current={financeView ? undefined : "page"}>Dispatch</Link>
        </Button>
        <Button asChild size="sm" variant={financeView ? "secondary" : "ghost"}>
          <Link href={queueHref("finance")} aria-current={financeView ? "page" : undefined}>Finance Review <Badge variant="outline">{finance.length}</Badge></Link>
        </Button>
      </nav>
      {!financeView && (
        <p className="text-sm text-muted-foreground">
          {openedRoute
            ? `${placeLabel(openedRoute.warehouseName)} is first, from the sales order.`
            : `Choose a route and a truck, then create the pick list for dispatch. Transfer the stock to the route store, then create the invoices and delivery notes.`}
        </p>
      )}
      {financeView ? financeBlock : [...loadBlocks, ...leaveBlocks]}
    </div>
  );
}

export function JoyRouteLoads() {
  return (
    <React.Suspense fallback={<p className="text-sm text-muted-foreground">Loading routes…</p>}>
      <JoyRouteLoadsInner />
    </React.Suspense>
  );
}

function LoadNoteSalesReps({ note, canEdit, onSaved }: { note: JoyLoadNote; canEdit: boolean; onSaved: () => Promise<void> }) {
  const saved = React.useMemo(() => note.salesReps ?? [], [note.salesReps]);
  const [reps, setReps] = React.useState<PickedSalesRep[]>(saved);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setReps(saved), [saved]);
  const dirty = reps.map((rep) => rep.id).join("|") !== saved.map((rep) => rep.id).join("|");
  const editable = canEdit && note.status !== "CANCELLED";
  return (
    <section className="space-y-2 rounded-md border p-3" aria-labelledby="loader-note-reps">
      <h2 id="loader-note-reps" className="text-sm font-medium">Sales reps</h2>
      {editable ? (
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-full max-w-md">
            <SfaSalesRepsField id="loader-note-rep-search" value={reps} onChange={setReps} disabled={busy} />
          </div>
          {dirty && (
            <div className="flex gap-2">
              <Button
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void setJoyLoadSalesReps(note.id, reps.map((rep) => rep.id))
                    .then(async () => {
                      toast.success("Sales reps saved. The pick list PDF now shows them.");
                      await onSaved();
                    })
                    .catch((error) => toast.error(errorMessage(error, "Could not save the sales reps")))
                    .finally(() => setBusy(false));
                }}
              >
                Save reps
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setReps(saved)}>Undo</Button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {saved.length ? saved.map((rep) => [rep.name, rep.phone].filter(Boolean).join(" · ")).join(", ") : "No sales rep on this load."}
        </p>
      )}
    </section>
  );
}

export function JoyLoaderNote({ noteId }: { noteId: string }) {
  const router = useRouter();
  const canLoad = useHasPermission("inventory.write");
  const canTransfer = useHasPermission("inventory.write", "inventory.transfer");
  const canFinance = useHasPermission("finance.write");
  const canSell = useHasPermission("sales.write");
  const [data, setData] = React.useState<{ note: JoyLoadNote | null; dispatchWarehouseName: string } | null>(null);

  // Only this pick list is fetched, so a load of any age opens.
  const reload = React.useCallback(async () => {
    try {
      const detail = await fetchJoyLoadNoteDetail(noteId);
      setData({ note: detail.note, dispatchWarehouseName: detail.dispatchWarehouseName });
    } catch (error) {
      const message = errorMessage(error, "Could not load the pick list");
      if (/not found/i.test(message)) setData({ note: null, dispatchWarehouseName: "DISPATCH" });
      else toast.error(message);
    }
  }, [noteId]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const note = data?.note ?? undefined;
  const back = (
    <Link className="text-sm text-muted-foreground hover:text-foreground hover:underline" href="/warehouse/route-pick-lists">
      Route loads
    </Link>
  );

  if (!data) return <p className="p-3 text-sm text-muted-foreground">Loading the pick list…</p>;
  if (!note) {
    return (
      <div className="space-y-3 p-3 sm:px-5">
        {back}
        <p className="text-sm text-muted-foreground">This pick list was not found.</p>
      </div>
    );
  }

  const created = formatWhen(note.createdAt || note.date);
  return (
    <div className="min-w-0 space-y-4 p-3 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-4">
        <div className="min-w-0 space-y-1">
          {back}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="font-mono text-2xl font-semibold tracking-wide">{note.truck}</h1>
            <p className="text-sm text-muted-foreground">
              {note.number}
              <span aria-hidden> · </span>
              {placeLabel(note.routeWarehouseName)}
              {note.date ? (
                <>
                  <span aria-hidden> · </span>
                  Route date {new Date(note.date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                </>
              ) : null}
              {created ? (
                <>
                  <span aria-hidden> · </span>
                  Created {created}
                </>
              ) : null}
            </p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{truckStage(note)}</p>
      </div>
      {note.status !== "CANCELLED" ? <LoadProgress note={note} /> : null}
      <LoadNoteSalesReps note={note} canEdit={canLoad || canSell} onSaved={reload} />
      <JoyTruckSurplusPanel note={note} canEdit={canLoad} onChanged={reload} />
      {note.status === "AWAITING_FINANCE" || note.status === "INVOICING" ? (
        <FinanceNoteCard note={note} canFinance={canFinance} canEdit={canLoad || canSell} onChanged={reload} />
      ) : note.status === "OPEN" || note.status === "CONFIRMED" ? (
        <ConfirmedNoteCard
          note={note}
          canLoad={canLoad}
          canTransfer={canTransfer}
          canFinance={canFinance}
          canEditOrders={canLoad || canSell}
          dispatchWarehouseName={data.dispatchWarehouseName}
          onChanged={reload}
          onCancelled={() => router.push("/warehouse/route-pick-lists")}
        />
      ) : note.status === "INVOICED" ? (
        <DocumentsDoneCard note={note} canLoad={canLoad} onChanged={reload} />
      ) : (
        <ClosedNoteCard note={note} />
      )}
    </div>
  );
}
