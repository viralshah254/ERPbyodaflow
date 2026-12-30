"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DocumentLineProductDescription } from "@/components/docs/DocumentLineProductDescription";
import { fetchWarehouseOptions, type LookupOption } from "@/lib/api/lookups";
import { COMPLAINT_CREDIT_REASONS, fetchReturnsPolicyApi, type ReturnReason } from "@/lib/api/returns-policy";
import { fetchJoyRouteCreditTarget, type JoyRouteCreditTarget } from "@/lib/api/joy-dispatch";
import { creditQuantityPreview } from "@/lib/docs/credit-quantity-preview";
import { suggestedReturnWarehouseId } from "@/lib/docs/credit-return-warehouse";
import { deliveryLinePrimaryLabel } from "@/lib/documents/format-delivery-line";
import { numericItemCodeSort } from "@/lib/products/item-code";
import type { DocumentDetailRecord } from "@/lib/types/documents";

type Effect = NonNullable<DocumentDetailRecord["adjustmentEffect"]>;

export function CreditNoteEditor({
  document, partyName, quantities, onQuantity, effect, onEffect, warehouse, onWarehouse,
  returnReason, onReturnReason, editable, busy, dirty, onSave, formatAmount, fmcgOrg, onDate,
}: {
  document: DocumentDetailRecord;
  partyName: string;
  quantities: Record<string, string>;
  onQuantity: (id: string, value: string) => void;
  effect: Effect | "";
  onEffect: (effect: Effect) => void;
  warehouse: string;
  onWarehouse: (warehouse: string) => void;
  returnReason: string;
  onReturnReason: (reason: string) => void;
  editable: boolean;
  busy: boolean;
  dirty: boolean;
  onSave: () => void;
  formatAmount: (value: number) => string;
  fmcgOrg: boolean;
  /** Changes the credit date. Sign and post uses the saved date. */
  onDate?: (date: string) => void;
}) {
  const supplier = document.type === "purchase-credit-note";
  /** Raised from the Credit notes screen for a customer complaint: reasons are expiry, mould, damages. */
  const complaint = !supplier && document.complaintCredit === true;
  const returnEffect: Effect = supplier ? "SUPPLIER_RETURN" : "PHYSICAL_RETURN";
  const goodsReturns = document.companyAverageCosting || document.goodsReturnsAllowed;
  const source = document.sourceDocument;
  const covers = document.coveredInvoices?.length
    ? document.coveredInvoices
    : source
      ? [source]
      : [];
  const preview = creditQuantityPreview(document.lines, quantities);
  const [warehouses, setWarehouses] = React.useState<LookupOption[]>([]);
  const [warehouseError, setWarehouseError] = React.useState(false);
  const [reasons, setReasons] = React.useState<ReturnReason[]>([]);
  /** The open pick list of the credited invoice. Route credits ask only for the store, not a reason. */
  const [routeTarget, setRouteTarget] = React.useState<JoyRouteCreditTarget | null>(null);
  const sourceInvoiceId = source?.typeKey === "invoice" ? source.id : undefined;
  React.useEffect(() => {
    if (supplier || complaint || !sourceInvoiceId) return;
    let active = true;
    void fetchJoyRouteCreditTarget(document.id)
      .then((target) => { if (active) setRouteTarget(target && !target.closed ? target : null); })
      .catch(() => {});
    return () => { active = false; };
  }, [supplier, complaint, sourceInvoiceId, document.id]);
  const routeMode = Boolean(routeTarget) && document.stockAccountingVersion === 1;
  const needsWarehouse = effect === "SUPPLIER_RETURN" || effect === "PHYSICAL_RETURN";
  const needsReason = !supplier && !routeMode && effect === "PHYSICAL_RETURN";
  const physicalSelected = !supplier && effect === "PHYSICAL_RETURN";
  const orderedLines = React.useMemo(
    () =>
      [...document.lines].sort(
        (a, b) =>
          numericItemCodeSort({ sku: a.productSku }) - numericItemCodeSort({ sku: b.productSku }) ||
          deliveryLinePrimaryLabel(a).localeCompare(deliveryLinePrimaryLabel(b)),
      ),
    [document.lines],
  );

  React.useEffect(() => {
    if (!needsWarehouse || !editable) return;
    let active = true;
    void fetchWarehouseOptions({ includeDisposition: true }).then((rows) => {
      if (active) {
        setWarehouses(rows);
        setWarehouseError(false);
      }
    }).catch(() => { if (active) setWarehouseError(true); });
    return () => { active = false; };
  }, [needsWarehouse, editable]);

  React.useEffect(() => {
    if (supplier || !editable || document.stockAccountingVersion !== 1) return;
    if (complaint) {
      setReasons(COMPLAINT_CREDIT_REASONS);
      return;
    }
    let active = true;
    void fetchReturnsPolicyApi().then((policy) => {
      if (!active) return;
      setReasons(policy.reasons.filter((row) => row.active));
    }).catch(() => {
      if (active) {
        setReasons([
          { code: "DAMAGED", label: "Damages", damaged: true, action: "NEVER_RESELL", active: true },
          { code: "NOT_ORDERED", label: "Not ordered", action: "BACK_ON_SALE", active: true },
          { code: "OVERSTOCKED", label: "Overstocked", action: "BACK_ON_SALE", active: true },
        ]);
      }
    });
    return () => { active = false; };
  }, [supplier, complaint, editable, document.stockAccountingVersion]);

  const previousSuggestion = React.useRef("");

  const selectReason = (code: string) => {
    onEffect("PHYSICAL_RETURN");
    onReturnReason(code);
    const reason = reasons.find((row) => row.code === code);
    const suggested = reason ? suggestedReturnWarehouseId(reason, warehouses) : "";
    if (suggested && (!warehouse || warehouse === previousSuggestion.current)) {
      onWarehouse(suggested);
      previousSuggestion.current = suggested;
    }
  };

  // Route credit: the goods go back to the route store the invoice issued from unless the user picks another.
  React.useEffect(() => {
    if (!routeMode || !physicalSelected || warehouse || !routeTarget) return;
    onWarehouse(routeTarget.routeWarehouseId);
  }, [routeMode, physicalSelected, warehouse, routeTarget, onWarehouse]);

  React.useEffect(() => {
    if (routeMode || !physicalSelected || !returnReason || !warehouses.length) return;
    const reason = reasons.find((row) => row.code === returnReason);
    if (!reason) return;
    const suggested = suggestedReturnWarehouseId(reason, warehouses);
    if (!suggested) return;
    if (!warehouse || warehouse === previousSuggestion.current) {
      previousSuggestion.current = suggested;
      if (warehouse !== suggested) onWarehouse(suggested);
    }
  }, [routeMode, physicalSelected, returnReason, warehouse, warehouses, reasons, onWarehouse]);

  const saveBlocked =
    busy ||
    !dirty ||
    Boolean(preview.error) ||
    !preview.selected ||
    (document.stockAccountingVersion === 1 && (
      !effect ||
      (effect === "SUPPLIER_RETURN" && !warehouse) ||
      (effect === "PHYSICAL_RETURN" && ((!routeMode && !returnReason) || !warehouse))
    ));

  return (
    <section aria-label="Credit note editor" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border bg-card px-3 py-2.5 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">{supplier ? "Supplier" : "Customer"}</p>
          <p className="font-medium [overflow-wrap:anywhere]">{partyName}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{covers.length > 1 ? "Invoices" : supplier ? "Original bill" : "Invoice"}</p>
          {covers.length ? (
            <p className="font-medium">
              {covers.map((item, index) => (
                <React.Fragment key={item.id}>
                  {index > 0 ? <span className="text-muted-foreground"> · </span> : null}
                  <Link className="text-primary underline-offset-2 hover:underline" href={`/docs/${item.typeKey}/${item.id}`}>{item.number}</Link>
                </React.Fragment>
              ))}
            </p>
          ) : <span>Unlinked credit</span>}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Credit date</p>
          {editable && onDate ? (
            <Input
              type="date"
              aria-label="Credit date"
              className="h-8 w-[10.5rem]"
              value={document.date?.slice(0, 10) ?? ""}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value;
                if (/^\d{4}-\d{2}-\d{2}$/.test(next)) onDate(next);
              }}
            />
          ) : (
            <p className="font-medium tabular-nums">{document.date?.slice(0, 10) || "—"}</p>
          )}
        </div>
        {document.priceListName && <div><p className="text-xs text-muted-foreground">Price list</p><p className="font-medium break-words">{document.priceListName}</p></div>}
      </div>

      {document.stockAccountingVersion === 1 && (
        <fieldset className="rounded-lg border bg-card px-3 pb-3 pt-1" disabled={!editable || busy}>
          <legend className="px-1 text-sm font-medium">Stock effect</legend>
          {supplier ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                { value: "PRICE_DECREASE" as const, title: "Price correction", detail: "Adjusts the credit amount only." },
                { value: returnEffect, title: "Return goods to supplier", detail: "Issues stock from the selected warehouse." },
              ]).map((option) => (
                <label key={option.value} className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-sm has-[:disabled]:opacity-70 ${effect === option.value ? "border-primary bg-primary/5" : ""}`}>
                  <input type="radio" name="credit-stock-effect" className="mt-1 accent-primary"
                    checked={effect === option.value} disabled={option.value === returnEffect && !document.companyAverageCosting}
                    onChange={() => { onEffect(option.value); onReturnReason(""); }} />
                  <span><span className="block font-medium">{option.title}</span><span className="block text-xs text-muted-foreground">{option.detail}</span></span>
                </label>
              ))}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {!complaint && <label className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-sm has-[:disabled]:opacity-70 ${effect === "PRICE_DECREASE" ? "border-primary bg-primary/5" : ""}`}>
                <input type="radio" name="credit-stock-effect" className="mt-1 accent-primary"
                  checked={effect === "PRICE_DECREASE"}
                  onChange={() => { onEffect("PRICE_DECREASE"); onReturnReason(""); onWarehouse(""); }} />
                <span><span className="block font-medium">Price correction</span><span className="block text-xs text-muted-foreground">Adjusts the credit amount only.</span></span>
              </label>}
              {routeMode ? (
                <label className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-sm has-[:disabled]:opacity-70 ${physicalSelected ? "border-primary bg-primary/5" : ""}`}>
                  <input type="radio" name="credit-stock-effect" className="mt-1 accent-primary"
                    checked={physicalSelected}
                    disabled={!goodsReturns}
                    onChange={() => {
                      onEffect("PHYSICAL_RETURN");
                      onReturnReason("");
                      if (!warehouse && routeTarget) onWarehouse(routeTarget.routeWarehouseId);
                    }} />
                  <span>
                    <span className="block font-medium">Goods came back</span>
                    <span className="block text-xs text-muted-foreground">Receives the credited goods into the store you pick.</span>
                  </span>
                </label>
              ) : reasons.map((reason) => (
                <label key={reason.code} className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-sm has-[:disabled]:opacity-70 ${physicalSelected && returnReason === reason.code ? "border-primary bg-primary/5" : ""}`}>
                  <input type="radio" name="credit-stock-effect" className="mt-1 accent-primary"
                    checked={physicalSelected && returnReason === reason.code}
                    disabled={!goodsReturns}
                    onChange={() => selectReason(reason.code)} />
                  <span>
                    <span className="block font-medium">{reason.label}</span>
                    <span className="block text-xs text-muted-foreground">Receives stock into the warehouse you pick.</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {needsWarehouse && (
            <label className="mt-2 block text-sm">
              {supplier ? "Issuing warehouse" : "Destination warehouse"}
              <select
                aria-label={supplier ? "Issuing warehouse" : "Destination warehouse"}
                className="mt-1 block w-full max-w-sm rounded-md border bg-background p-2"
                value={warehouse}
                onChange={(event) => onWarehouse(event.target.value)}
              >
                <option value="">Choose warehouse</option>
                {warehouse && !warehouses.some((row) => row.id === warehouse) && <option value={warehouse}>{warehouse}</option>}
                {warehouses.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
              </select>
              {needsReason && !returnReason && <span className="mt-1 block text-xs text-muted-foreground">Choose a reason above, then confirm or change the warehouse.</span>}
              {routeMode && physicalSelected && routeTarget && (
                <span className="mt-1 block text-xs text-muted-foreground">
                  {warehouse === routeTarget.routeWarehouseId
                    ? <>Back in {routeTarget.routeWarehouseName}, the route store this invoice issued from. Pick list {routeTarget.number}{routeTarget.truck ? ` (truck ${routeTarget.truck})` : ""} shows it as extra stock on the truck, accounted for under Route loads.</>
                    : <>The goods are taken into this store directly and do not show on pick list {routeTarget.number}.</>}
                </span>
              )}
              {warehouseError && <span className="text-xs text-destructive">Warehouses could not load.</span>}
            </label>
          )}
        </fieldset>
      )}

      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-3 py-2">
          <h2 className="text-sm font-semibold">Items to credit</h2>
          {editable && <p className="text-xs text-muted-foreground">Enter 0 to leave an item off.</p>}
        </div>
        {document.lines.length === 0 && <p className="p-3 text-sm text-muted-foreground">No credit lines. Use Edit to add items.</p>}
        <div className="credit-note-lines divide-y" data-arrow-nav="">
          <div className="credit-note-row credit-note-head bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span>Product</span><span>Already credited</span><span>Available</span><span>Credit qty</span><span className="text-right">Line total</span>
          </div>
          {orderedLines.map((line, index) => {
            const capacity = line.creditCapacity;
            const qty = line.id ? quantities[line.id] ?? String(line.qty ?? "") : String(line.qty ?? "");
            const linePreview = line.id ? creditQuantityPreview([line], { [line.id]: qty }) : null;
            return (
              <div key={line.id ?? index} className="credit-note-row px-3 py-2 text-sm">
                <DocumentLineProductDescription line={line} fmcgOrg={fmcgOrg} />
                <div data-credit-label="Already credited" className="tabular-nums">{capacity?.credited ?? "—"}
                  {capacity && capacity.reserved > 0 && <span className="block text-xs text-muted-foreground">{capacity.reserved} on other credits</span>}
                </div>
                <div data-credit-label="Available" className="font-medium tabular-nums">{capacity?.available ?? "—"}{line.unit && <span className="ml-1 text-xs font-normal text-muted-foreground">{line.unit}</span>}</div>
                <div data-credit-label="Credit qty">
                  <Input data-arrow-field="qty" aria-label={`Quantity to credit for ${line.description}`} aria-invalid={Boolean(linePreview?.error)} type="number" min={0} step="any"
                    max={capacity?.available ?? line.sourceQuantity} value={qty} disabled={!editable || busy || !line.id}
                    className="h-8 max-w-28 tabular-nums" onChange={(event) => { if (line.id) onQuantity(line.id, event.target.value); }} />
                </div>
                <div data-credit-label="Line total" className="credit-note-amount font-medium tabular-nums">{linePreview?.error ? "—" : formatAmount(linePreview?.total ?? line.amount ?? 0)}</div>
              </div>
            );
          })}
        </div>
        {source && document.lines.some((line) => !line.creditCapacity) && <p className="border-t px-3 py-2 text-xs text-muted-foreground">Availability is unavailable for lines marked with a dash. The server checks linked quantities on save.</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5">
        <div role={preview.error && dirty ? "alert" : "status"}>
          <p className="text-xs text-muted-foreground">{dirty ? "Unsaved credit total" : "Credit total"}</p>
          <p className="font-semibold tabular-nums">{preview.error ? "—" : formatAmount(preview.total)} <span className="ml-2 text-sm font-normal text-muted-foreground">VAT {preview.error ? "—" : formatAmount(preview.tax)}</span></p>
          {dirty && preview.error && <p className="text-sm text-destructive">{preview.error}</p>}
        </div>
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            {document.stockAccountingVersion === 1 && !effect && <p className="text-xs text-muted-foreground">Choose a stock effect to save.</p>}
            {document.stockAccountingVersion === 1 && effect === "PHYSICAL_RETURN" && ((!routeMode && !returnReason) || !warehouse) && (
              <p className="text-xs text-muted-foreground">{routeMode ? "Choose the store the goods went back to." : "Choose a reason and destination warehouse to save."}</p>
            )}
            <Button disabled={saveBlocked} onClick={onSave}>
              {busy ? "Saving…" : "Save credit draft"}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
