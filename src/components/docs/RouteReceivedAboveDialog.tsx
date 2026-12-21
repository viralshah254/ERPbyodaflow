"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";

export type ReceivedAboveSource = "ROUTE" | "DISPATCH";

/** The server's ROUTE_STOCK_CHOICE details: what the customer received above the delivery note, and where it can come from. */
export type ReceivedAbovePlan = {
  loadNoteId: string;
  loadNoteNumber: string;
  deliveryNoteNumber?: string;
  customerName?: string;
  routeStore: string;
  dispatchStore?: string;
  lines: Array<{
    productId: string;
    name: string;
    unit?: string;
    deliveredQty: number;
    receivedQty: number;
    extraQty: number;
    spareQty: number;
    spareFrom: Array<{ kind: "DELIVERY_NOTE_CUT" | "CREDIT_NOTE"; customerName?: string; document?: string; quantity: number }>;
    storeQty: number;
    dispatchQty: number;
  }>;
};

export function isReceivedAbovePlan(value: unknown): value is ReceivedAbovePlan {
  const plan = value as ReceivedAbovePlan | null;
  return Boolean(plan && typeof plan.loadNoteNumber === "string" && Array.isArray(plan.lines));
}

const n = (value: number) => Number(value.toFixed(4)).toLocaleString();

/**
 * A route delivery note saved with more than went out (the customer's goods received note shows more). Stock cannot
 * come from nowhere: the user chooses to take the extra from the route (stock cut from other customers' delivery
 * notes or credited back, not yet accounted for, or free in the route store) or to move it from the dispatch store.
 * The route is recommended when it has enough; with none, only the transfer is offered.
 */
export function RouteReceivedAboveDialog({
  plan,
  submitting,
  onChoose,
  onCancel,
}: {
  plan: ReceivedAbovePlan | null;
  submitting?: boolean;
  onChoose: (source: ReceivedAboveSource) => void;
  onCancel: () => void;
}) {
  const lines = plan?.lines ?? [];
  const routeCovers = lines.length > 0 && lines.every((row) => row.spareQty + row.storeQty + 1e-6 >= row.extraQty);
  const routeHasAny = lines.some((row) => row.spareQty + row.storeQty > 1e-6);
  const dispatchCovers = Boolean(plan?.dispatchStore) && lines.every((row) => row.dispatchQty + 1e-6 >= row.extraQty);
  const route = plan?.routeStore ?? "the route";
  const dispatch = plan?.dispatchStore ?? "the dispatch store";

  return (
    <Dialog.Root open={Boolean(plan)} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-[50%] top-[50%] z-50 grid max-h-[90vh] w-full max-w-2xl translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto rounded-lg border bg-background p-6 shadow-lg">
          <Dialog.Title className="text-lg font-semibold">
            {plan?.customerName ?? "The customer"} received more than {plan?.deliveryNoteNumber ?? "the delivery note"} carried
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground">
            They are invoiced for what they received, so the extra has to come from stock. Choose where it comes from.
            Pick list {plan?.loadNoteNumber}, route store {route}.
          </Dialog.Description>

          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 text-right font-medium">Went out</th>
                  <th className="px-3 py-2 text-right font-medium">Received</th>
                  <th className="px-3 py-2 text-right font-medium">Extra</th>
                  <th className="px-3 py-2 text-right font-medium">Spare on route</th>
                  <th className="px-3 py-2 text-right font-medium">In dispatch</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((row) => {
                  const onRoute = row.spareQty + row.storeQty;
                  return (
                    <tr key={row.productId} className="border-t align-top">
                      <td className="px-3 py-2">
                        <div className="font-medium">{row.name}</div>
                        {row.spareFrom.length > 0 || row.storeQty > 1e-6 ? (
                          <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                            {row.spareFrom.map((src, index) => (
                              <li key={index}>
                                {n(src.quantity)} {src.kind === "CREDIT_NOTE" ? "credited back" : "cut after delivery"}
                                {src.customerName ? ` · ${src.customerName}` : ""}{src.document ? ` (${src.document})` : ""}
                              </li>
                            ))}
                            {row.spareFrom.length > 0 ? <li>Not yet accounted for: {n(row.spareQty)}</li> : null}
                            {row.storeQty > 1e-6 ? <li>Free in {route}: {n(row.storeQty)}</li> : null}
                          </ul>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{n(row.deliveredQty)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{n(row.receivedQty)}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">{n(row.extraQty)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${onRoute + 1e-6 >= row.extraQty ? "text-emerald-700" : "text-destructive"}`}>
                        {n(onRoute)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{n(row.dispatchQty)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 text-sm">
            {routeCovers ? (
              <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <span className="font-medium">Recommended: use the stock on the route.</span> It is already there, so nothing
                moves from dispatch. Unaccounted extra is used first, then free stock in {route}.
              </p>
            ) : (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                {routeHasAny
                  ? `${route} does not have enough spare for this.`
                  : `${route} has no spare stock of ${lines.length === 1 ? "this product" : "these products"}.`}{" "}
                Transfer it from {dispatch} to {route}: the transfer is posted now and the delivery note takes it.
              </p>
            )}
            {!dispatchCovers && !routeCovers ? (
              <p className="text-destructive">
                {plan?.dispatchStore ? `${dispatch} does not have enough either.` : "No dispatch store is set up."} Receive the
                stock first, or invoice the delivery note as it went out.
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">Your choice is recorded on the pick list and in the delivery note history with your name.</p>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onCancel} disabled={submitting}>Cancel</Button>
            <Button
              variant={routeCovers ? "outline" : "default"}
              disabled={submitting || !dispatchCovers}
              onClick={() => onChoose("DISPATCH")}
            >
              Transfer from dispatch
            </Button>
            {routeCovers ? (
              <Button disabled={submitting} onClick={() => onChoose("ROUTE")}>
                Use route stock
              </Button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
