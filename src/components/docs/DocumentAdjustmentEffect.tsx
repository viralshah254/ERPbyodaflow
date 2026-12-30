"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { fetchDocumentDetailApi, patchDocumentApi } from "@/lib/api/documents";
import { fetchWarehouseOptions } from "@/lib/api/lookups";
import { COMPLAINT_CREDIT_REASONS, fetchReturnsPolicyApi, type ReturnReason } from "@/lib/api/returns-policy";
import { fetchJoyRouteCreditTarget, type JoyRouteCreditTarget } from "@/lib/api/joy-dispatch";

/** Route invoices: the user picks only the store; the server sets the reason from it. */
const ROUTE_RETURN = "PHYSICAL_ROUTE";
import { suggestedReturnWarehouseId } from "@/lib/docs/credit-return-warehouse";
import type { DocumentDetailRecord } from "@/lib/types/documents";
import { toast } from "sonner";

export function DocumentAdjustmentEffect({ document, canEdit, onSaved }: { document: DocumentDetailRecord; canEdit: boolean; onSaved: () => Promise<unknown> }) {
  const [effect, setEffect] = React.useState(document.adjustmentEffect ?? "");
  const [warehouse, setWarehouse] = React.useState(document.warehouseId ?? "");
  const [returnReason, setReturnReason] = React.useState(document.returnReason ?? "");
  const [warehouses, setWarehouses] = React.useState<Array<{ id: string; label: string; purpose?: string; stockDisposition?: string }>>([]);
  const [reasons, setReasons] = React.useState<ReturnReason[]>([]);
  const [busy, setBusy] = React.useState(false);
  /** The store the credited invoice issued from: where an invoicing-error return goes back to. */
  const [invoiceWarehouseId, setInvoiceWarehouseId] = React.useState<string | undefined>(undefined);
  /** The pick list the credited invoice was made on, when it is a route invoice. */
  const [routeTarget, setRouteTarget] = React.useState<JoyRouteCreditTarget | null>(null);
  const editable = canEdit && document.status === "DRAFT" && document.stockAccountingVersion === 1;
  const supplier = document.type === "purchase-credit-note";
  const credit = document.type === "credit-note" || supplier;
  /** Raised from the Credit notes screen for a customer complaint: reasons are expiry, mould, damages. */
  const complaint = !supplier && document.complaintCredit === true;
  const needsWarehouse = effect === "SUPPLIER_RETURN" || effect === "PHYSICAL_RETURN";

  React.useEffect(() => {
    setEffect(document.adjustmentEffect ?? "");
    setWarehouse(document.warehouseId ?? "");
    setReturnReason(document.returnReason ?? "");
  }, [document.adjustmentEffect, document.warehouseId, document.returnReason]);

  const previousSuggestion = React.useRef("");

  React.useEffect(() => {
    if (!needsWarehouse || !editable) return;
    void fetchWarehouseOptions({ includeDisposition: true }).then(setWarehouses).catch(() => toast.error("Warehouses could not load."));
  }, [needsWarehouse, editable]);

  const sourceInvoiceId = document.sourceDocument?.typeKey === "invoice" ? document.sourceDocument.id : undefined;
  React.useEffect(() => {
    if (supplier || complaint || !credit || !sourceInvoiceId) return;
    let cancelled = false;
    void fetchJoyRouteCreditTarget(document.id)
      .then((target) => { if (!cancelled) setRouteTarget(target); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [supplier, complaint, credit, sourceInvoiceId, document.id]);
  const routeOpen = Boolean(routeTarget && !routeTarget.closed);
  const routeChosen = routeOpen && effect === "PHYSICAL_RETURN";

  React.useEffect(() => {
    if (supplier || !editable || !credit || !sourceInvoiceId) return;
    let cancelled = false;
    void fetchDocumentDetailApi("invoice", sourceInvoiceId, { include: ["core"] })
      .then((invoice) => { if (!cancelled) setInvoiceWarehouseId(invoice?.warehouseId?.trim() || undefined); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [supplier, editable, credit, sourceInvoiceId]);

  React.useEffect(() => {
    if (supplier || !editable || !credit) return;
    if (complaint) {
      setReasons(COMPLAINT_CREDIT_REASONS);
      return;
    }
    void fetchReturnsPolicyApi()
      .then((policy) => setReasons(policy.reasons.filter((row) => row.active)))
      .catch(() => setReasons([
        { code: "DAMAGED", label: "Damages", damaged: true, action: "NEVER_RESELL", active: true },
        { code: "NOT_ORDERED", label: "Not ordered", action: "BACK_ON_SALE", active: true },
        { code: "OVERSTOCKED", label: "Overstocked", action: "BACK_ON_SALE", active: true },
        { code: "INVOICING_ERROR", label: "Invoicing error (finance)", action: "BACK_ON_SALE", active: true },
      ]));
  }, [supplier, complaint, editable, credit]);

  React.useEffect(() => {
    if (routeChosen) {
      if (!warehouse && routeTarget) setWarehouse(routeTarget.routeWarehouseId);
      return;
    }
    if (effect !== "PHYSICAL_RETURN" || !returnReason || !warehouses.length) return;
    const reason = reasons.find((row) => row.code === returnReason);
    if (!reason) return;
    const suggested = suggestedReturnWarehouseId(reason, warehouses, invoiceWarehouseId);
    if (!suggested) return;
    if (!warehouse || warehouse === previousSuggestion.current) {
      previousSuggestion.current = suggested;
      if (warehouse !== suggested) setWarehouse(suggested);
    }
  }, [routeChosen, effect, returnReason, warehouse, warehouses, reasons, invoiceWarehouseId, routeTarget]);

  if (document.stockAccountingVersion !== 1) return <p className="text-xs font-normal text-muted-foreground">Update the connected backend to manage stock effects with return accounting.</p>;

  const goodsReturns = document.companyAverageCosting || document.goodsReturnsAllowed;
  const physicalReady = effect !== "PHYSICAL_RETURN" || ((routeChosen || Boolean(returnReason)) && Boolean(warehouse));
  const supplierReady = effect !== "SUPPLIER_RETURN" || Boolean(warehouse);

  return <div className="space-y-2 text-sm">
    <select aria-label="Adjustment stock effect" value={routeChosen ? ROUTE_RETURN : effect === "PHYSICAL_RETURN" && returnReason ? `PHYSICAL:${returnReason}` : effect} disabled={!editable || busy} className="h-9 w-full rounded-md border bg-background px-2 font-normal" onChange={(event) => {
      const value = event.target.value;
      if (value === ROUTE_RETURN) {
        setEffect("PHYSICAL_RETURN");
        setReturnReason("");
        if (!warehouse && routeTarget) setWarehouse(routeTarget.routeWarehouseId);
        return;
      }
      if (value.startsWith("PHYSICAL:")) {
        const code = value.slice("PHYSICAL:".length);
        setEffect("PHYSICAL_RETURN");
        setReturnReason(code);
        const reason = reasons.find((row) => row.code === code);
        const suggested = reason ? suggestedReturnWarehouseId(reason, warehouses, invoiceWarehouseId) : "";
        if (suggested && (!warehouse || warehouse === previousSuggestion.current)) {
          previousSuggestion.current = suggested;
          setWarehouse(suggested);
        }
        return;
      }
      setEffect(value as typeof effect);
      setReturnReason("");
      if (value !== "SUPPLIER_RETURN" && value !== "PHYSICAL_RETURN") setWarehouse("");
    }}>
      <option value="">Choose the stock effect</option>
      {credit ? <>
        {!complaint && <option value="PRICE_DECREASE">Price correction only — no stock movement</option>}
        {supplier ? (
          <option disabled={!document.companyAverageCosting} value="SUPPLIER_RETURN">Return goods to supplier</option>
        ) : <>
          {routeOpen ? (
            <option disabled={!goodsReturns} value={ROUTE_RETURN}>Goods came back — pick the store</option>
          ) : reasons.filter((reason) => reason.code !== "ROUTE_ACCOUNT").map((reason) => (
            <option key={reason.code} disabled={!goodsReturns} value={`PHYSICAL:${reason.code}`}>{reason.label} — pick destination warehouse</option>
          ))}
        </>}
      </> : <option value="PRICE_INCREASE">Additional charge — no stock movement</option>}
    </select>
    {needsWarehouse && <select aria-label={supplier ? "Supplier return warehouse" : "Destination warehouse"} disabled={!editable || busy} className="h-9 w-full rounded-md border bg-background px-2 font-normal" value={warehouse} onChange={(event) => setWarehouse(event.target.value)}>
      <option value="">Choose the {supplier ? "issuing" : "destination"} warehouse</option>
      {warehouses.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
    </select>}
    {routeChosen && routeTarget && <p className="text-xs font-normal text-muted-foreground">
      {warehouse === routeTarget.routeWarehouseId
        ? <>Back in {routeTarget.routeWarehouseName}, the route store this invoice issued from. When this credit note posts, pick list {routeTarget.number} shows
          the goods as extra stock on the truck, accounted for under Route loads.</>
        : <>The goods are taken into this store directly and do not show on pick list {routeTarget.number}.</>}
    </p>}
    {effect === "PHYSICAL_RETURN" && !routeChosen && <p className="text-xs font-normal text-muted-foreground">{returnReason === "INVOICING_ERROR"
      ? "Use this when the invoice was wrong but the goods are fine. Stock goes back to the store the invoice issued from, usually its route, so it can be invoiced again."
      : "Stock returns into the warehouse you pick. Change the store if the suggested one is wrong."}</p>}
    {effect === "SUPPLIER_RETURN" && <p className="text-xs font-normal text-muted-foreground">Stock leaves at carrying cost. Any supplier price difference posts separately.</p>}
    {editable && <Button size="sm" variant="outline" disabled={busy || !effect || !physicalReady || !supplierReady} onClick={async () => {
      setBusy(true);
      try {
        await patchDocumentApi(document.type, document.id, {
          adjustmentEffect: effect as DocumentDetailRecord["adjustmentEffect"],
          ...(effect === "PHYSICAL_RETURN" ? { returnReason, warehouseId: warehouse } : {}),
          ...(effect === "SUPPLIER_RETURN" ? { warehouseId: warehouse } : {}),
          ...(effect === "PRICE_DECREASE" ? { returnReason: "" } : {}),
        });
        await onSaved();
        toast.success("Adjustment stock effect saved.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Adjustment could not save.");
      } finally {
        setBusy(false);
      }
    }}>Save stock effect</Button>}
  </div>;
}
