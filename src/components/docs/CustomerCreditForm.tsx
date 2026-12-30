"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { convertDocumentApi, fetchDocumentDetailApi, fetchDocumentListPageApi } from "@/lib/api/documents";
import { fetchWarehouseOptions, type LookupOption } from "@/lib/api/lookups";
import { searchPartyLookupPageApi } from "@/lib/api/parties";
import { fetchReturnsPolicyApi, type ReturnReason } from "@/lib/api/returns-policy";
import { suggestedReturnWarehouseId } from "@/lib/docs/credit-return-warehouse";
import type { DocListRow, DocumentDetailRecord } from "@/lib/types/documents";
import { cn } from "@/lib/utils";

const PRICE_ONLY = "PRICE_ONLY";
const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm";
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const loadCustomers = (query: string, page?: { cursor: string | null }) =>
  searchPartyLookupPageApi({ role: "customer", status: "ACTIVE", search: query, limit: 50, cursor: page?.cursor ?? "0" });

/** Customer, then their invoice, then what came back: makes a draft credit note (org flag uncostedReturns). */
export function CustomerCreditForm({ onCreated, portalContainer }: { onCreated?: () => void; portalContainer?: HTMLElement | null }) {
  const router = useRouter();
  const [customer, setCustomer] = React.useState<{ id: string; label: string } | null>(null);
  const [search, setSearch] = React.useState("");
  const [invoices, setInvoices] = React.useState<DocListRow[]>([]);
  const [moreInvoices, setMoreInvoices] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [invoice, setInvoice] = React.useState<DocumentDetailRecord | null>(null);
  const [opening, setOpening] = React.useState(false);
  const [quantities, setQuantities] = React.useState<Record<string, string>>({});
  const [reasons, setReasons] = React.useState<ReturnReason[]>([]);
  const [reason, setReason] = React.useState("");
  const [warehouses, setWarehouses] = React.useState<LookupOption[]>([]);
  const [warehouse, setWarehouse] = React.useState("");
  const [date, setDate] = React.useState(today);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const openRequest = React.useRef(0);

  React.useEffect(() => {
    let active = true;
    const failed = (e: unknown) => { if (active) setError((e as Error).message); };
    fetchWarehouseOptions({ includeDisposition: true }).then((rows) => { if (active) setWarehouses(rows); }).catch(failed);
    fetchReturnsPolicyApi()
      .then((policy) => { if (active) setReasons(policy.reasons.filter((row) => row.active && row.code !== "ROUTE_ACCOUNT")); })
      .catch(failed);
    return () => { active = false; };
  }, []);

  const customerId = customer?.id ?? "";
  React.useEffect(() => {
    if (!customerId && !search.trim()) { setInvoices([]); setMoreInvoices(false); setLoading(false); return; }
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      fetchDocumentListPageApi("invoice", { status: "POSTED", limit: 20, search, partyId: customerId || undefined })
        .then((page) => { if (active) { setInvoices(page.items); setMoreInvoices(page.hasMore); setError(""); } })
        .catch((e) => { if (active) setError((e as Error).message); })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [customerId, search]);

  const clearInvoice = () => { openRequest.current++; setInvoice(null); setQuantities({}); setOpening(false); };

  async function openInvoice(row: DocListRow) {
    const request = ++openRequest.current;
    setOpening(true);
    setError("");
    setInvoice(null);
    setQuantities({});
    try {
      const doc = await fetchDocumentDetailApi("invoice", row.id);
      if (request !== openRequest.current) return;
      if (!doc || doc.status !== "POSTED") throw new Error("Choose a posted invoice.");
      setInvoice(doc);
    } catch (e) {
      if (request === openRequest.current) setError((e as Error).message);
    } finally {
      if (request === openRequest.current) setOpening(false);
    }
  }

  const lines = invoice?.lines.filter((line) => line.id && line.productId && (line.qty ?? 0) > 0) ?? [];
  const available = (line: (typeof lines)[number]) => line.creditCapacity?.available ?? line.qty ?? 0;
  const entered = (line: (typeof lines)[number]) => Number(quantities[line.id!] || 0);
  const chosen = lines.filter((line) => entered(line) > 0);
  const wrong = lines.find((line) => !Number.isFinite(entered(line)) || entered(line) < 0 || entered(line) > available(line));
  const goodsBack = Boolean(reason) && reason !== PRICE_ONLY;
  // Invoices from Tally show line amounts before VAT. The server works out the VAT on the draft.
  const beforeVat = lines.length > 0 && lines.every((line) => line.tax == null);
  const value = chosen.reduce((sum, line) => sum + (Number(line.amount ?? 0) * entered(line)) / line.qty!, 0);

  const missing = [
    !invoice && (customer ? "choose the invoice" : "choose the customer and invoice"),
    invoice && !chosen.length && "enter a quantity",
    wrong && `check the quantity of ${wrong.productName ?? wrong.description}`,
    invoice && !reason && "choose the reason",
    invoice && goodsBack && !warehouse && "choose the store",
    invoice && !date && "choose the date",
  ].filter((item): item is string => Boolean(item));

  function chooseReason(code: string) {
    setReason(code);
    const row = reasons.find((item) => item.code === code);
    setWarehouse(row ? suggestedReturnWarehouseId(row, warehouses, invoice?.warehouseId) : "");
  }

  async function save() {
    if (saving || missing.length || !invoice) return;
    setSaving(true);
    setError("");
    try {
      const draft = await convertDocumentApi("invoice", invoice.id, {
        targetType: "credit-note",
        date,
        adjustmentEffect: goodsBack ? "PHYSICAL_RETURN" : "PRICE_DECREASE",
        ...(goodsBack ? { returnReason: reason, warehouseId: warehouse } : {}),
        lines: chosen.map((line) => ({ sourceLineId: line.id, quantity: entered(line) })),
      });
      toast.success("Draft credit note created. Check it, then sign and post.");
      onCreated?.();
      router.push(`/docs/credit-note/${encodeURIComponent(draft.id)}`);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="credit-customer">Customer</Label>
          <AsyncSearchableSelect
            id="credit-customer"
            value={customerId}
            selectedOption={customer}
            onValueChange={(id) => { if (!id) { setCustomer(null); clearInvoice(); } }}
            onOptionSelect={(option) => {
              setCustomer(option ? { id: option.id, label: option.label } : null);
              setSearch("");
              clearInvoice();
            }}
            loadOptions={loadCustomers}
            placeholder="Select customer"
            searchPlaceholder="Type name, code or phone"
            emptyMessage="No customers found."
            recentStorageKey="lookup:recent-customers"
            allowClear
            disabled={saving}
            portalContainer={portalContainer}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="credit-invoice">Invoice</Label>
          <Input
            id="credit-invoice"
            value={search}
            disabled={saving}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={customer ? "Search this customer's invoices" : "Or type an invoice number"}
          />
        </div>
        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">Loading invoices…</p>
        ) : invoices.length ? (
          <ul aria-label="Invoices" className="max-h-56 divide-y overflow-y-auto rounded-md border">
            {invoices.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={invoice?.id === row.id}
                  onClick={() => void openInvoice(row)}
                  className={cn("flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50", invoice?.id === row.id && "bg-primary/10")}
                >
                  <span className="min-w-0">
                    <span className="font-medium">{row.number}</span>
                    <span className="ml-2 text-muted-foreground">{row.date?.slice(0, 10)}{customer ? "" : ` · ${row.party ?? ""}`}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{row.currency} {row.total?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : customer || search.trim() ? (
          <p className="text-sm text-muted-foreground">No posted invoices found.</p>
        ) : null}
        {moreInvoices && !loading && <p className="text-xs text-muted-foreground">Showing 20 invoices. Type the number to find another.</p>}
        {opening && <p role="status" className="text-sm text-muted-foreground">Opening invoice…</p>}
      </section>

      {invoice && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Quantities to credit on {invoice.number}</h3>
            <Button type="button" variant="outline" size="sm" disabled={saving || !lines.length}
              onClick={() => setQuantities(Object.fromEntries(lines.map((line) => [line.id!, String(available(line))])))}>
              Credit everything
            </Button>
          </div>
          {lines.length ? (
            <ul className="divide-y rounded-md border">
              {lines.map((line) => (
                <li key={line.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <label htmlFor={`credit-qty-${line.id}`} className="min-w-0 text-sm">
                    {line.productName ?? line.description}
                    <span className="block text-xs text-muted-foreground">
                      {available(line)} of {line.qty} {line.unit} left to credit
                    </span>
                  </label>
                  <Input
                    id={`credit-qty-${line.id}`}
                    aria-label={`Quantity ${line.productName ?? line.description}`}
                    className="w-24 shrink-0 text-right"
                    type="number" min="0" step="any" max={available(line)}
                    disabled={saving || available(line) <= 0}
                    aria-invalid={wrong?.id === line.id}
                    value={quantities[line.id!] ?? ""}
                    onChange={(event) => setQuantities((current) => ({ ...current, [line.id!]: event.target.value }))}
                  />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm">This invoice has no product lines to credit.</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="credit-reason">Reason</Label>
              <select id="credit-reason" className={selectClass} value={reason} disabled={saving} onChange={(event) => chooseReason(event.target.value)}>
                <option value="">Choose the reason</option>
                <optgroup label="Goods came back">
                  {reasons.map((row) => <option key={row.code} value={row.code}>{row.label}</option>)}
                </optgroup>
                <optgroup label="No goods came back">
                  <option value={PRICE_ONLY}>Price correction</option>
                </optgroup>
              </select>
            </div>
            {goodsBack && (
              <div className="space-y-1.5">
                <Label htmlFor="credit-store">Store the goods go to</Label>
                <select id="credit-store" className={selectClass} value={warehouse} disabled={saving} onChange={(event) => setWarehouse(event.target.value)}>
                  <option value="">Choose the store</option>
                  {warehouses.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="credit-date">Credit note date</Label>
              <Input id="credit-date" type="date" value={date} disabled={saving} onChange={(event) => setDate(event.target.value)} />
            </div>
          </div>
        </section>
      )}

      {error && <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-red-600 dark:text-red-300">{error}</p>}

      <div className="space-y-2 border-t pt-4">
        {chosen.length > 0 && invoice && (
          <p className="text-sm">
            {chosen.length} {chosen.length === 1 ? "line" : "lines"}, {invoice.currency}{" "}
            {value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            {beforeVat ? " before VAT" : " including VAT"}
          </p>
        )}
        <Button type="button" disabled={saving || missing.length > 0} aria-describedby="credit-missing" onClick={() => void save()}>
          {saving ? "Creating draft…" : "Create draft credit note"}
        </Button>
        <p id="credit-missing" className="text-sm text-muted-foreground">
          {missing.length ? `To continue, ${missing.join(", ")}.` : "Nothing is posted or sent to KRA until you sign the draft."}
        </p>
      </div>
    </div>
  );
}

/** The same form in a side panel, for the Customer returns screen. */
export function CustomerCreditPanel({ onCreated }: { onCreated?: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Create customer return</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          className="w-full overflow-y-auto sm:max-w-2xl"
          onInteractOutside={(event) => {
            if ((event.target as HTMLElement).closest?.("[data-async-searchable-panel]")) event.preventDefault();
          }}
        >
          <div ref={setHost}>
            <SheetHeader>
              <SheetTitle>Customer return</SheetTitle>
              <SheetDescription>Choose the customer and invoice, then enter what came back.</SheetDescription>
            </SheetHeader>
            <div className="py-5">
              <CustomerCreditForm portalContainer={host} onCreated={() => { setOpen(false); onCreated?.(); }} />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
