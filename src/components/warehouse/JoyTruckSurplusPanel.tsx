"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ResizableSearchSelect } from "@/components/ui/resizable-search-select";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { searchPartyLookupPageApi } from "@/lib/api/parties";
import { fetchPartySitesApi } from "@/lib/api/party-sites";
import { JoyGoodsReceivedNotes } from "@/components/warehouse/JoyGoodsReceivedNotes";
import {
  accountForJoyLoadSurplus,
  fetchJoySurplusStores,
  invoiceJoyLoadSurplusToCustomer,
  type JoyLoadNote,
  type JoyLoadSurplusEntry,
  type JoyLoadSurplusLine,
  type JoySecondDeliveryNoteChoice,
  type JoySurplusStores,
} from "@/lib/api/joy-dispatch";

const SELECT = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
/** Ship-to option for a customer with no branch: the customer's own name. */
const NO_BRANCH = "__customer__";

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
  if (entry.outcome === "CUSTOMER_BILLED" && !entry.salesOrderId) {
    return `Invoiced to ${entry.customerName ?? "a customer"} (not on this load)${entry.shipTo && entry.shipTo !== entry.customerName ? `, ship to ${entry.shipTo}` : ""}`;
  }
  if (entry.outcome === "CUSTOMER_BILLED") {
    const against = [entry.deliveryNoteNumber, entry.firstInvoiceNumber].filter(Boolean).join(" / ");
    const deliveryNote = entry.secondDeliveryNote === "NEW"
      ? `, on new delivery note ${entry.secondDeliveryNoteNumber ?? ""}`.trimEnd()
      : entry.secondDeliveryNote === "REUSED" ? `, on the same delivery note ${entry.secondDeliveryNoteNumber ?? ""}`.trimEnd() : "";
    return `Second invoice to ${entry.customerName ?? "the customer"}${entry.salesOrderNumber ? ` on order ${entry.salesOrderNumber}` : ""}${against ? `, against ${against}` : ""}${deliveryNote}`;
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
      {rows.map((row) => {
        const cancelled = dnOf(row.salesOrderId)?.cancelledDeliveryNote;
        return (
        <li key={`${row.salesOrderId}-${row.lineId}`}>
          <span className="font-medium text-foreground">{row.customerName}</span>
          {row.shipTo ? <> · ship to {row.shipTo}</> : null}
          {" · "}
          <Link className="text-primary hover:underline" href={`/docs/sales-order/${encodeURIComponent(row.salesOrderId)}`}>
            {row.salesOrderNumber}
          </Link>
          {" · "}
          {cancelled ? (
            <Link className="text-primary hover:underline" href={`/docs/delivery-note/${encodeURIComponent(cancelled.id)}`}>
              {cancelled.number ?? "delivery note"}
            </Link>
          ) : dnOf(row.salesOrderId)?.deliveryNoteId ? (
            <Link className="text-primary hover:underline" href={`/docs/delivery-note/${encodeURIComponent(dnOf(row.salesOrderId)!.deliveryNoteId!)}`}>
              {dnOf(row.salesOrderId)?.deliveryNoteNumber ?? "delivery note"}
            </Link>
          ) : "delivery note"}
          {cancelled
            ? ` went out with ${qty(row.deliveredQty ?? 0)} and was cancelled: ${qty(row.truckCutQty ?? 0)} to account for`
            : ` went out with ${qty(row.deliveredQty ?? 0)}, goods received note ${qty(row.invoiceQty)}: ${qty(row.truckCutQty ?? 0)} to account for`}
        </li>
        );
      })}
    </ul>
  );
}

/** The order's first delivery note on this load, if it has one. */
function originalDeliveryNote(note: JoyLoadNote, salesOrderId: string) {
  const result = (note.results ?? []).find((row) => row.salesOrderId === salesOrderId);
  return result?.deliveryNoteId ? { id: result.deliveryNoteId, number: result.deliveryNoteNumber ?? "the delivery note" } : null;
}

/**
 * Asked before a second invoice is made on an order that has a delivery note: does the customer (Naivas) take it
 * against the original delivery note, or does it go with a new delivery note of its own on the same route?
 */
function SecondDeliveryNoteQuestion({
  idPrefix,
  original,
  value,
  onChange,
}: {
  idPrefix: string;
  original: { id: string; number: string };
  value: JoySecondDeliveryNoteChoice | "";
  onChange: (value: JoySecondDeliveryNoteChoice) => void;
}) {
  const options: Array<{ value: JoySecondDeliveryNoteChoice; label: string; hint: string }> = [
    {
      value: "REUSE",
      label: `Use ${original.number} again`,
      hint: `The second invoice prints delivery note ${original.number}. No new delivery note is made.`,
    },
    {
      value: "NEW",
      label: "Make a new delivery note",
      hint: "A new delivery note with just these products goes with the second invoice, to send to the customer on the same route.",
    },
  ];
  return (
    <fieldset className="space-y-1.5 rounded-md border bg-background p-3">
      <legend className="px-1 text-sm font-medium">Delivery note for the second invoice</legend>
      {options.map((option) => (
        <label key={option.value} htmlFor={`${idPrefix}-${option.value}`} className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            id={`${idPrefix}-${option.value}`}
            type="radio"
            name={idPrefix}
            className="mt-1"
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>
            <span className="font-medium">{option.label}</span>
            <span className="block text-xs text-muted-foreground">{option.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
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
  const [deliveryNote, setDeliveryNote] = React.useState<JoySecondDeliveryNoteChoice | "">("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const amounts = { good: num(good), damaged: num(damaged), billed: num(billed), customer: num(customerQty) };
  const firstDeliveryNote = order ? originalDeliveryNote(note, order) : null;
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
                : amounts.customer > 0 && firstDeliveryNote && !deliveryNote
                  ? `Choose whether the second invoice uses ${firstDeliveryNote.number} again or gets a new delivery note.`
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
          ...(amounts.customer > 0
            ? [{
              outcome: "CUSTOMER_BILLED" as const, quantity: amounts.customer, salesOrderId: order,
              ...(firstDeliveryNote && deliveryNote ? { deliveryNote } : {}),
            }]
            : []),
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
          <ResizableSearchSelect
            id={`rep-${line.productId}`}
            storageKey="truck-surplus-rep"
            defaultWidth={380}
            value={rep}
            onValueChange={setRep}
            disabled={!reps.length}
            placeholder={reps.length ? "Search the sales rep" : "No sales rep on this load"}
            searchPlaceholder="Search by name or phone…"
            emptyMessage="No sales rep on this load matches."
            options={reps.map((row) => ({ id: row.id, label: row.name, columns: [row.phone] }))}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`customer-${line.productId}`}>Customer took it</Label>
          <Input id={`customer-${line.productId}`} inputMode="decimal" placeholder="0" value={customerQty} onChange={(e) => setCustomerQty(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`order-${line.productId}`}>Second invoice to</Label>
          <ResizableSearchSelect
            id={`order-${line.productId}`}
            storageKey="truck-surplus-customer"
            value={order}
            onValueChange={(next) => {
              if (next !== order) setDeliveryNote("");
              setOrder(next);
            }}
            placeholder="Search the customer"
            searchPlaceholder="Search customer, ship to, order or sales rep…"
            emptyMessage="No customer on this load matches."
            options={orders.map((row) => ({
              id: row.salesOrderId,
              label: row.customerName,
              columns: [
                row.shipTo ? `Ship to ${row.shipTo}` : undefined,
                row.salesOrderNumber,
                row.salesRepName ? `Rep ${row.salesRepName}` : undefined,
                (row.truckCutQty ?? 0) > 0 ? `${qty(row.truckCutQty!)} cut` : undefined,
              ],
              keywords: row.branchName,
            }))}
          />
        </div>
      </div>
      {amounts.customer > 0 && firstDeliveryNote ? (
        <SecondDeliveryNoteQuestion
          idPrefix={`second-dn-${line.productId}`}
          original={firstDeliveryNote}
          value={deliveryNote}
          onChange={setDeliveryNote}
        />
      ) : null}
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
 * The customer took several products of the extra stock: pick their order, enter a quantity per product,
 * and one second invoice goes out for all of them instead of one invoice per product.
 */
function CustomerInvoiceForm({
  note,
  lines,
  onDone,
  onCancel,
}: {
  note: JoyLoadNote;
  lines: JoyLoadSurplusLine[];
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  /** Orders on the load that carry at least one product still to account for. */
  const orders = React.useMemo(() => {
    const outstanding = new Set(lines.map((line) => line.productId));
    const seen = new Map<string, {
      salesOrderId: string;
      salesOrderNumber: string;
      customerName: string;
      shipTo?: string;
      salesRepName?: string;
      products: Set<string>;
    }>();
    for (const loadLine of note.lines) {
      if (!outstanding.has(loadLine.productId)) continue;
      for (const row of loadLine.allocations ?? []) {
        const order = seen.get(row.salesOrderId) ?? {
          salesOrderId: row.salesOrderId,
          salesOrderNumber: row.salesOrderNumber,
          customerName: row.customerName,
          shipTo: row.shipTo,
          salesRepName: row.salesRepName,
          products: new Set<string>(),
        };
        order.products.add(loadLine.productId);
        seen.set(row.salesOrderId, order);
      }
    }
    return [...seen.values()].sort((a, b) => b.products.size - a.products.size || a.customerName.localeCompare(b.customerName));
  }, [note.lines, lines]);
  /** "load": a customer whose order is on this load. "other": any customer, at their own price list. */
  const [mode, setMode] = React.useState<"load" | "other">(orders.length ? "load" : "other");
  const [order, setOrder] = React.useState(orders.length === 1 ? orders[0].salesOrderId : "");
  const [party, setParty] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [site, setSite] = React.useState<AsyncSearchableSelectOption | null>(null);
  const [shipTo, setShipTo] = React.useState("");
  const [quantities, setQuantities] = React.useState<Record<string, string>>({});
  const [deliveryNote, setDeliveryNote] = React.useState<JoySecondDeliveryNoteChoice | "">("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const other = mode === "other";
  const chosen = other ? undefined : orders.find((row) => row.salesOrderId === order);
  const firstDeliveryNote = chosen ? originalDeliveryNote(note, chosen.salesOrderId) : null;
  const customerName = other ? party?.label ?? "" : chosen?.customerName ?? "";
  const onOrder = other ? (party ? lines : []) : chosen ? lines.filter((line) => chosen.products.has(line.productId)) : [];
  const offOrder = chosen ? lines.length - onOrder.length : 0;
  const entered = onOrder
    .map((line) => ({ line, quantity: num(quantities[line.productId] ?? "") }))
    .filter((row) => Number.isNaN(row.quantity) || row.quantity !== 0);
  const problem = other && !party
    ? "Choose the customer to invoice."
    : !other && !chosen
    ? "Choose the customer order to invoice."
    : entered.some((row) => Number.isNaN(row.quantity) || row.quantity < 0)
      ? "Quantities must be zero or more."
      : !entered.length
        ? "Enter a quantity for at least one product."
        : entered.find((row) => row.quantity - row.line.outstandingQty > 0.0001)
          ? (() => {
            const over = entered.find((row) => row.quantity - row.line.outstandingQty > 0.0001)!;
            return `Only ${qty(over.line.outstandingQty)} ${over.line.name} is left to account for.`;
          })()
          : firstDeliveryNote && !deliveryNote
            ? `Choose whether the second invoice uses ${firstDeliveryNote.number} again or gets a new delivery note.`
            : null;

  function setQty(productId: string, value: string) {
    setQuantities((current) => ({ ...current, [productId]: value }));
  }

  const loadParties = React.useCallback(
    (query: string, page?: { cursor: string | null }) =>
      searchPartyLookupPageApi({ role: "customer", status: "ACTIVE", search: query, limit: 50, cursor: page?.cursor ?? "0" }),
    [],
  );
  const partyId = party?.id;
  /** The customer's branches, as on a sales order. First the customer itself, for one with no branch. */
  const loadSites = React.useCallback(async (query: string, page?: { cursor: string | null }) => {
    if (!partyId) return { options: [], nextCursor: null };
    const cursor = page?.cursor && page.cursor !== "0" ? page.cursor : undefined;
    const result = await fetchPartySitesApi({ partyId, status: "ACTIVE", search: query.trim() || undefined, limit: 20, cursor });
    const options: AsyncSearchableSelectOption[] = result.items.map((row) => ({
      id: row.id,
      label: row.name.trim(),
      description: [row.code, row.address?.line1].filter(Boolean).join(" · ") || undefined,
    }));
    const needle = query.trim().toLowerCase();
    if (!cursor && (!needle || customerName.toLowerCase().includes(needle))) {
      options.unshift({ id: NO_BRANCH, label: customerName, description: "No branch: ship to the customer" });
    }
    return { options, nextCursor: result.nextCursor };
  }, [partyId, customerName]);

  async function save() {
    if (problem || (!chosen && !party)) return;
    setBusy(true);
    try {
      const pickedSite = site && site.id !== NO_BRANCH && site.label.trim().toLowerCase() === shipTo.trim().toLowerCase() ? site.id : undefined;
      await invoiceJoyLoadSurplusToCustomer(note.id, {
        ...(chosen
          ? { salesOrderId: chosen.salesOrderId, ...(firstDeliveryNote && deliveryNote ? { deliveryNote } : {}) }
          : { partyId: party!.id, shipTo: shipTo.trim() || undefined, shipToSiteId: pickedSite }),
        reason: reason.trim() || undefined,
        lines: entered.map((row) => ({ productId: row.line.productId, quantity: row.quantity })),
      });
      toast.success(`One invoice to ${customerName} for ${entered.length} ${entered.length === 1 ? "product" : "products"}.`);
      await onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not invoice the customer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-3" data-arrow-nav="">
      {other ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="multi-party">Customer took it: one invoice to</Label>
            <AsyncSearchableSelect
              id="multi-party"
              value={party?.id ?? ""}
              selectedOption={party}
              onValueChange={(next) => {
                if (!next) {
                  setParty(null);
                  setSite(null);
                  setShipTo("");
                }
              }}
              onOptionSelect={(option) => {
                if (option?.id !== party?.id) setQuantities({});
                setParty(option);
                setSite(null);
                setShipTo(option?.label ?? "");
              }}
              loadOptions={loadParties}
              placeholder="Search any customer"
              searchPlaceholder="Search by name, code or phone…"
              emptyMessage="No customer matches."
              recentStorageKey="lookup:recent-truck-surplus-customer"
              wrapLabels
              minDropdownWidth={320}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="multi-site">Ship to</Label>
            <AsyncSearchableSelect
              id="multi-site"
              value={site?.id ?? ""}
              selectedOption={site}
              onValueChange={(next) => {
                if (!next) setSite(null);
              }}
              onOptionSelect={(option) => {
                setSite(option);
                if (option) setShipTo(option.label);
              }}
              loadOptions={loadSites}
              reloadToken={partyId ?? ""}
              disabled={!party}
              placeholder={party ? "Choose a branch" : "Choose a customer first"}
              searchPlaceholder="Search a branch, or type one"
              emptyMessage="No branch matches. Use what you typed."
              onCreateNew={(query) => {
                setSite(null);
                setShipTo(query.trim());
              }}
              createNewLabel="Use this as the ship to"
              recentStorageKey={partyId ? `lookup:recent-ship-to:${partyId}` : undefined}
              wrapLabels
              minDropdownWidth={300}
            />
            <Input
              id="multi-ship-to"
              aria-label="Ship to as it prints on the invoice"
              disabled={!party}
              value={shipTo}
              placeholder={customerName || "Branch name"}
              onChange={(e) => setShipTo(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Pick a branch, or type the branch name. A new name is saved as a branch on the customer. Empty ships to the customer.
            </p>
          </div>
        </div>
      ) : (
      <div className="space-y-1">
        <Label htmlFor="multi-order">Customer took it: one second invoice to</Label>
        <ResizableSearchSelect
          id="multi-order"
          storageKey="truck-surplus-customer"
          value={order}
          onValueChange={(next) => {
            if (next !== order) {
              setQuantities({});
              setDeliveryNote("");
            }
            setOrder(next);
          }}
          placeholder="Search the customer"
          searchPlaceholder="Search customer, ship to, order or sales rep…"
          emptyMessage="No customer on this load matches."
          options={orders.map((row) => ({
            id: row.salesOrderId,
            label: row.customerName,
            columns: [
              row.shipTo ? `Ship to ${row.shipTo}` : undefined,
              row.salesOrderNumber,
              row.salesRepName ? `Rep ${row.salesRepName}` : undefined,
              `${row.products.size} ${row.products.size === 1 ? "product" : "products"}`,
            ],
          }))}
        />
      </div>
      )}
      <Button
        size="sm"
        variant="link"
        type="button"
        className="h-auto px-0"
        disabled={busy || (!other && !orders.length)}
        onClick={() => {
          setQuantities({});
          setMode(other ? "load" : "other");
        }}
      >
        {other ? "Back to customers on this load" : "Customer not on this load? Invoice any customer"}
      </Button>
      {chosen || (other && party) ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {other
                ? `Extra stock on the truck. Leave a product blank to keep it out of the invoice.`
                : `Products on ${customerName}'s order with extra stock. Leave a product blank to keep it out of the invoice.`}
            </p>
            <Button
              size="sm"
              variant="ghost"
              type="button"
              onClick={() => setQuantities(Object.fromEntries(onOrder.map((line) => [line.productId, qty(line.outstandingQty)])))}
            >
              Fill all
            </Button>
          </div>
          <ul className="divide-y rounded-md border bg-background">
            {onOrder.map((line) => (
              <li key={line.productId} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 px-3 py-2">
                <label htmlFor={`multi-qty-${line.productId}`} className="min-w-0 text-sm">
                  {skuOf(note, line.productId) ? (
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{skuOf(note, line.productId)}</span>
                  ) : null}
                  <span className="font-medium">{line.name}</span>
                  <span className="text-muted-foreground"> · {qty(line.outstandingQty)} {line.unit ?? ""} to account for</span>
                </label>
                <Input
                  id={`multi-qty-${line.productId}`}
                  inputMode="decimal"
                  placeholder="0"
                  value={quantities[line.productId] ?? ""}
                  onChange={(e) => setQty(line.productId, e.target.value)}
                />
              </li>
            ))}
          </ul>
          {firstDeliveryNote ? (
            <SecondDeliveryNoteQuestion
              idPrefix="multi-second-dn"
              original={firstDeliveryNote}
              value={deliveryNote}
              onChange={setDeliveryNote}
            />
          ) : null}
          {offOrder > 0 ? (
            <p className="text-xs text-muted-foreground">
              {offOrder} other {offOrder === 1 ? "product is" : "products are"} not on this order, so {offOrder === 1 ? "it has" : "they have"} no
              price for this customer. Account for {offOrder === 1 ? "it" : "them"} on {offOrder === 1 ? "its" : "their"} own line.
            </p>
          ) : null}
        </>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {other
          ? `All the products go on one invoice to the customer at their own price list, issued from ${note.routeWarehouseName}. ` +
            "The customer then shows on this load's customer list with the invoice."
          : `All the products go on one second invoice to the customer at their order's prices, issued from ${note.routeWarehouseName}. ` +
            "Their first invoice stays as it is."}
      </p>
      <div className="space-y-1">
        <Label htmlFor="multi-reason">What happened (optional)</Label>
        <Textarea
          id="multi-reason"
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="For example: second goods received note from Gacheri for the credited items"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || Boolean(problem)} onClick={() => void save()}>
          {busy ? "Saving…" : entered.length ? `Send one invoice for ${entered.length} ${entered.length === 1 ? "product" : "products"}` : "Send one invoice"}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
        <span className="text-xs text-muted-foreground" role="status">{problem ?? ""}</span>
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
  const [multi, setMulti] = React.useState(false);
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
    setMulti(false);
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
        {canEdit && !blocked && outstanding.length > 0 ? (
          multi ? (
            <CustomerInvoiceForm
              note={note}
              lines={outstanding}
              onCancel={() => setMulti(false)}
              onDone={async () => {
                setMulti(false);
                await onChanged();
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2">
              <p className="text-xs text-muted-foreground">
                Did a customer take some of this, on this load or not? Put it all on one invoice instead of one invoice per product.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setOpen(null);
                  setMulti(true);
                }}
              >
                {outstanding.length > 1 ? "Invoice several to one customer" : "Invoice to a customer"}
              </Button>
            </div>
          )
        ) : null}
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
              {history.map((entry, index) => (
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
                  {entry.outcome === "CUSTOMER_BILLED" && entry.invoiceId && entry.salesOrderId &&
                  history.findIndex((row) => row.invoiceId === entry.invoiceId) === index ? (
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
