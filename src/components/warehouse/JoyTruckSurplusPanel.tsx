"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { JoyGoodsReceivedNotes } from "@/components/warehouse/JoyGoodsReceivedNotes";
import {
  accountForJoyLoadSurplus,
  fetchJoySurplusStores,
  type JoyLoadNote,
  type JoyLoadSurplusEntry,
  type JoyLoadSurplusLine,
  type JoySurplusStores,
} from "@/lib/api/joy-dispatch";

const SELECT = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

function qty(n: number) {
  return String(Math.round(n * 10000) / 10000);
}

function num(raw: string) {
  const value = Number(raw.trim() || 0);
  return Number.isFinite(value) ? value : NaN;
}

function entryText(entry: JoyLoadSurplusEntry) {
  if (entry.outcome === "RETURNED") return `Returned in good condition to ${entry.warehouseName ?? "a store"}`;
  if (entry.outcome === "DAMAGED") return `Damaged, moved to ${entry.warehouseName ?? "the damaged store"}`;
  if (entry.outcome === "REINVOICED") return `Invoiced again to the customer on ${entry.invoiceNumber ?? "a corrected invoice"}`;
  if (entry.outcome === "CUSTOMER_BILLED") {
    const against = [entry.deliveryNoteNumber, entry.firstInvoiceNumber].filter(Boolean).join(" / ");
    return `Second invoice to ${entry.customerName ?? "the customer"}${entry.salesOrderNumber ? ` on order ${entry.salesOrderNumber}` : ""}${against ? `, against ${against}` : ""}`;
  }
  return `Not accounted for, billed to ${entry.salesRepName ?? "the sales rep"}`;
}

function when(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });
}

function skuOf(note: JoyLoadNote, productId: string) {
  return note.lines.find((line) => line.productId === productId)?.sku;
}

/** Which delivered delivery notes were cut by the goods received note, so the extra stock can be traced. */
function CutSources({ note, productId }: { note: JoyLoadNote; productId: string }) {
  const rows = (note.lines.find((line) => line.productId === productId)?.allocations ?? [])
    .filter((row) => row.deliveredQty != null && (row.truckCutQty ?? 0) > 0);
  if (!rows.length) {
    return <p className="text-xs text-muted-foreground">It came from a credit note against a signed invoice.</p>;
  }
  const dnOf = (salesOrderId: string) => note.results.find((row) => row.salesOrderId === salesOrderId);
  return (
    <ul className="space-y-1 text-xs text-muted-foreground">
      {rows.map((row) => (
        <li key={`${row.salesOrderId}-${row.lineId}`}>
          <span className="font-medium text-foreground">{row.customerName}</span>
          {row.shipTo ? <> · ship to {row.shipTo}</> : null}
          {" · "}
          <Link className="text-primary hover:underline" href={`/docs/sales-order/${encodeURIComponent(row.salesOrderId)}`}>
            {row.salesOrderNumber}
          </Link>
          {" · "}
          {dnOf(row.salesOrderId)?.deliveryNoteId ? (
            <Link className="text-primary hover:underline" href={`/docs/delivery-note/${encodeURIComponent(dnOf(row.salesOrderId)!.deliveryNoteId!)}`}>
              {dnOf(row.salesOrderId)?.deliveryNoteNumber ?? "delivery note"}
            </Link>
          ) : "delivery note"}
          {` went out with ${qty(row.deliveredQty ?? 0)}, goods received note ${qty(row.invoiceQty)}: ${qty(row.truckCutQty ?? 0)} to account for`}
        </li>
      ))}
    </ul>
  );
}

/** One product: how many came back good, damaged, go on the rep's bill, or are invoiced to the customer. */
function AccountForm({
  note,
  line,
  stores,
  onDone,
  onCancel,
}: {
  note: JoyLoadNote;
  line: JoyLoadSurplusLine;
  stores: JoySurplusStores;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const reps = note.salesReps ?? [];
  const [good, setGood] = React.useState(qty(line.outstandingQty));
  const [goodStore, setGoodStore] = React.useState(stores.defaultReturnStoreId ?? stores.returnStores[0]?.id ?? "");
  const [damaged, setDamaged] = React.useState("");
  const [damagedStore, setDamagedStore] = React.useState(stores.defaultDamagedStoreId ?? stores.damagedStores[0]?.id ?? "");
  const [billed, setBilled] = React.useState("");
  const [rep, setRep] = React.useState(reps.length === 1 ? reps[0].id : "");
  /** Customers on this load with the product: a later goods received note can show they took it after all. */
  const orders = React.useMemo(() => {
    const rows = note.lines.find((row) => row.productId === line.productId)?.allocations ?? [];
    const seen = new Map<string, (typeof rows)[number]>();
    for (const row of rows) if (!seen.has(row.salesOrderId)) seen.set(row.salesOrderId, row);
    return [...seen.values()];
  }, [note.lines, line.productId]);
  const [customerQty, setCustomerQty] = React.useState("");
  const [order, setOrder] = React.useState(
    () => orders.find((row) => (row.truckCutQty ?? 0) > 0)?.salesOrderId ?? (orders.length === 1 ? orders[0].salesOrderId : ""),
  );
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const amounts = { good: num(good), damaged: num(damaged), billed: num(billed), customer: num(customerQty) };
  const total = amounts.good + amounts.damaged + amounts.billed + amounts.customer;
  const left = Math.round((line.outstandingQty - total) * 10000) / 10000;
  const invalid = Object.values(amounts).some((n) => Number.isNaN(n) || n < 0);
  const problem = invalid
    ? "Quantities must be zero or more."
    : total <= 0
      ? "Enter at least one quantity."
      : left < 0
        ? `That is ${qty(-left)} more than the ${qty(line.outstandingQty)} to account for.`
        : amounts.good > 0 && !goodStore
          ? "Choose the store the good stock went back to."
          : amounts.damaged > 0 && !damagedStore
            ? "Set up a damaged-goods store first (Inventory → Stores → mark as Damaged)."
            : amounts.billed > 0 && !rep
              ? reps.length ? "Choose the sales rep to bill." : "Add the sales rep to this load before billing them."
              : amounts.customer > 0 && !order
                ? "Choose the customer order to invoice."
                : null;

  async function save() {
    if (problem) return;
    setBusy(true);
    try {
      await accountForJoyLoadSurplus(note.id, {
        productId: line.productId,
        reason: reason.trim() || undefined,
        entries: [
          ...(amounts.good > 0 ? [{ outcome: "RETURNED" as const, quantity: amounts.good, warehouseId: goodStore }] : []),
          ...(amounts.damaged > 0 ? [{ outcome: "DAMAGED" as const, quantity: amounts.damaged, warehouseId: damagedStore }] : []),
          ...(amounts.billed > 0 ? [{ outcome: "REP_BILLED" as const, quantity: amounts.billed, salesRepId: rep }] : []),
          ...(amounts.customer > 0 ? [{ outcome: "CUSTOMER_BILLED" as const, quantity: amounts.customer, salesOrderId: order }] : []),
        ],
      });
      toast.success(`${line.name}: ${qty(total)} accounted for.`);
      await onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the extra stock.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-3" data-arrow-nav="">
      <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-end">
        <div className="space-y-1">
          <Label htmlFor={`good-${line.productId}`}>Came back good</Label>
          <Input id={`good-${line.productId}`} inputMode="decimal" value={good} onChange={(e) => setGood(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`good-store-${line.productId}`}>Put back in</Label>
          <select id={`good-store-${line.productId}`} className={SELECT} value={goodStore} onChange={(e) => setGoodStore(e.target.value)}>
            <option value="">Choose a store</option>
            {stores.returnStores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}{store.id === note.routeWarehouseId ? " (stays in the route store)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`damaged-${line.productId}`}>Damaged</Label>
          <Input id={`damaged-${line.productId}`} inputMode="decimal" placeholder="0" value={damaged} onChange={(e) => setDamaged(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`damaged-store-${line.productId}`}>Damaged store</Label>
          <select id={`damaged-store-${line.productId}`} className={SELECT} value={damagedStore} onChange={(e) => setDamagedStore(e.target.value)}>
            {stores.damagedStores.length ? null : <option value="">No damaged-goods store set up</option>}
            {stores.damagedStores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`billed-${line.productId}`}>Not accounted for</Label>
          <Input id={`billed-${line.productId}`} inputMode="decimal" placeholder="0" value={billed} onChange={(e) => setBilled(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`rep-${line.productId}`}>Bill to sales rep</Label>
          <select id={`rep-${line.productId}`} className={SELECT} value={rep} onChange={(e) => setRep(e.target.value)}>
            <option value="">{reps.length ? "Choose the sales rep" : "No sales rep on this load"}</option>
            {reps.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`customer-${line.productId}`}>Customer took it</Label>
          <Input id={`customer-${line.productId}`} inputMode="decimal" placeholder="0" value={customerQty} onChange={(e) => setCustomerQty(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`order-${line.productId}`}>Second invoice to</Label>
          <select id={`order-${line.productId}`} className={SELECT} value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="">Choose the customer order</option>
            {orders.map((row) => (
              <option key={row.salesOrderId} value={row.salesOrderId}>
                {row.customerName}{row.shipTo ? ` · ${row.shipTo}` : ""} · {row.salesOrderNumber}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Good stock moves out of {note.routeWarehouseName} by transfer. Damaged stock goes to the damaged-goods store.
        What is not accounted for becomes an invoice to the sales rep at the customer&apos;s price, for them to pay.
        When the customer did take it (for example a second goods received note against the delivery note), it goes on a
        second invoice to that customer at their order&apos;s price. Their first invoice stays as it is.
      </p>
      <div className="space-y-1">
        <Label htmlFor={`reason-${line.productId}`}>What happened (optional)</Label>
        <Textarea
          id={`reason-${line.productId}`}
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="For example: Naivas took 98, 2 crushed in the crate"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || Boolean(problem)} onClick={() => void save()}>
          {busy ? "Saving…" : `Record ${Number.isNaN(total) || total <= 0 ? "" : `${qty(total)} `}${line.unit ?? ""}`.trim()}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
        <span className="text-xs text-muted-foreground" role="status">
          {problem ?? (left > 0 ? `${qty(left)} still to account for after this.` : "Everything accounted for.")}
        </span>
      </div>
    </div>
  );
}

/**
 * Stock that went on the truck but is on no delivery note or invoice, e.g. an order cut after loading.
 * The warehouse records what happened to it, and the pick list keeps that record.
 */
export function JoyTruckSurplusPanel({ note, canEdit, onChanged }: { note: JoyLoadNote; canEdit: boolean; onChanged: () => Promise<void> }) {
  const lines = note.surplusLines ?? [];
  const history = note.surplus ?? [];
  const [open, setOpen] = React.useState<string | null>(null);
  const [stores, setStores] = React.useState<JoySurplusStores | null>(null);

  async function start(productId: string) {
    if (!stores) {
      try {
        setStores(await fetchJoySurplusStores());
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not load the stores.");
        return;
      }
    }
    setOpen(productId);
  }

  const waiting = note.accounting && !note.accounting.ready ? note.accounting.waiting : [];
  // While some orders still have no invoice (or delivery note, for Naivas-type customers) the documents are
  // still being made and the truck has not left with them: the gap is not extra stock yet, so it is not shown.
  const documentsMissing = waiting.some((row) => row.needs === "DOCUMENTS");
  if ((!lines.length || documentsMissing) && !history.length) return null;
  const outstanding = documentsMissing ? [] : lines.filter((line) => line.outstandingQty > 0);
  const blocked = waiting.length > 0;

  return (
    <Card className={outstanding.length && !blocked ? "border-amber-500/60" : undefined}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Extra stock on the truck</CardTitle>
        <p className="text-sm text-muted-foreground">
          {outstanding.length
            ? "More is on the truck than its delivery notes and invoices take out (an order cut, or a credit note sending goods back). Record what happened to it."
            : "Everything that went on the truck is on a document or accounted for."}
        </p>
        {outstanding.length && blocked ? (
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm" role="status">
            <p className="font-medium">
              Accounting starts when every invoice is signed. Waiting for {waiting.length} {waiting.length === 1 ? "invoice" : "invoices"}:
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {waiting.slice(0, 12).map((row) => (
                <li key={row.salesOrderId}>
                  <span className="text-foreground">{row.customerName}</span> · {row.salesOrderNumber} ·{" "}
                  invoice not signed yet
                </li>
              ))}
              {waiting.length > 12 ? <li>and {waiting.length - 12} more</li> : null}
            </ul>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {outstanding.map((line) => (
          <div key={line.productId} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                {skuOf(note, line.productId) ? <span className="mr-2 font-mono text-xs text-muted-foreground">{skuOf(note, line.productId)}</span> : null}
                <span className="font-medium">{line.name}</span>
                <span className="text-muted-foreground">
                  {" "}· {qty(line.loadedQty)} sent, {qty(line.onDocumentsQty)} on documents
                  {(line.creditedQty ?? 0) > 0 ? `, ${qty(line.creditedQty!)} credited back` : ""}
                  {line.accountedQty > 0 ? `, ${qty(line.accountedQty)} accounted for` : ""}
                </span>{" "}
                <span className={blocked ? "font-medium text-muted-foreground" : "font-medium text-amber-700 dark:text-amber-400"}>
                  {qty(line.outstandingQty)} {line.unit ?? ""} {blocked ? "extra" : "to account for"}
                </span>
              </p>
              {canEdit && !blocked && open !== line.productId ? (
                <Button size="sm" variant="outline" onClick={() => void start(line.productId)}>Account for it</Button>
              ) : null}
            </div>
            <CutSources note={note} productId={line.productId} />
            {line.credits?.length ? (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {line.credits.map((credit) => (
                  <li key={credit.creditNoteId}>
                    {qty(credit.quantity)} credited back on {credit.creditNoteNumber}
                    {credit.customerName ? ` · ${credit.customerName}` : ""}
                    {credit.invoiceNumber ? ` · invoice ${credit.invoiceNumber}` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
            {open === line.productId && stores ? (
              <AccountForm
                note={note}
                line={line}
                stores={stores}
                onCancel={() => setOpen(null)}
                onDone={async () => {
                  setOpen(null);
                  await onChanged();
                }}
              />
            ) : null}
          </div>
        ))}
        {history.length ? (
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Recorded</p>
            <ul className="divide-y rounded-md border text-sm">
              {history.map((entry) => (
                <li key={entry.id} className="space-y-0.5 px-3 py-2">
                  <p>
                    <span className="font-medium">
                      {qty(entry.quantity)} {entry.unit ?? ""}{" "}
                      {skuOf(note, entry.productId) ? <span className="font-mono text-xs text-muted-foreground">{skuOf(note, entry.productId)} </span> : null}
                      {entry.name}
                    </span>
                    <span className="text-muted-foreground"> · {entryText(entry)}</span>
                    {entry.transferNumber ? <span className="text-muted-foreground"> · {entry.transferNumber}</span> : null}
                    {entry.invoiceId ? (
                      <>
                        <span className="text-muted-foreground"> · </span>
                        <Link className="text-primary hover:underline" href={`/docs/invoice/${encodeURIComponent(entry.invoiceId)}`}>
                          {entry.invoiceNumber ?? "Invoice"}
                        </Link>
                        {typeof entry.amount === "number" ? <span className="text-muted-foreground"> · KES {entry.amount.toFixed(2)}</span> : null}
                      </>
                    ) : null}
                  </p>
                  {entry.outcome === "CUSTOMER_BILLED" && entry.invoiceId && entry.salesOrderId ? (
                    <JoyGoodsReceivedNotes
                      noteId={note.id}
                      salesOrderId={entry.salesOrderId}
                      invoiceId={entry.invoiceId}
                      files={note.goodsReceivedNotes ?? []}
                      canUpload={canEdit}
                      onUploaded={onChanged}
                      uploadLabel="Upload the goods received note for this invoice"
                    />
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {[entry.recordedByName, when(entry.recordedAt), entry.reason].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
