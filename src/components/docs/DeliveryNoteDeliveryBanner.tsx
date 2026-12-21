"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { JoyGoodsReceivedNotes } from "@/components/warehouse/JoyGoodsReceivedNotes";
import {
  fetchJoyDeliveryNoteDelivery,
  markJoyDeliveryNoteDelivered,
  type JoyDeliveryNoteDeliveryState,
} from "@/lib/api/joy-dispatch";
import { restoreJoyDeliveryNoteAsDelivered, undoJoyDeliveryNoteDelivered } from "@/lib/api/joy-delivery-undo";

/**
 * For a customer who takes the delivery note first (Naivas). Edits are normal edits until the goods received note is
 * recorded (only after Create issued the stock). From then, edits are the goods received note: what gets invoiced, with
 * the difference left on the truck to account for.
 */
export function DeliveryNoteDeliveryBanner({
  deliveryNoteId,
  kind,
  onKind,
  onState,
  onDocumentChanged,
}: {
  deliveryNoteId: string;
  /** The choice for an edit before delivery: a correction, sent with the save. */
  kind?: "GOODS_RECEIVED" | "CORRECTION";
  onKind?: (kind: "GOODS_RECEIVED" | "CORRECTION" | undefined) => void;
  /** Told the route state each time it loads or changes (the edit page asks on save from it). */
  onState?: (state: JoyDeliveryNoteDeliveryState | null) => void;
  /** The delivery note's lines changed here (put back as delivered): reload it. */
  onDocumentChanged?: () => void;
}) {
  const [state, setState] = React.useState<JoyDeliveryNoteDeliveryState | null>(null);
  const onStateRef = React.useRef(onState);
  onStateRef.current = onState;
  React.useEffect(() => { onStateRef.current?.(state); }, [state]);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetchJoyDeliveryNoteDelivery(deliveryNoteId)
      .then((next) => { if (!cancelled) setState(next); })
      .catch(() => { if (!cancelled) setState(null); });
    return () => { cancelled = true; };
  }, [deliveryNoteId]);
  const reload = React.useCallback(async () => {
    setState(await fetchJoyDeliveryNoteDelivery(deliveryNoteId).catch(() => null));
  }, [deliveryNoteId]);

  if (!state?.onRoute || !state.deliveryNoteFirst) return null;
  const pickList = (
    <Link className="font-medium text-primary hover:underline" href={`/warehouse/route-pick-lists/${encodeURIComponent(state.noteId)}`}>
      {state.pickListNumber}
    </Link>
  );

  if (state.invoiceLocked) {
    return (
      <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        {state.invoiceNumber ?? "The invoice"} is signed, so {state.deliveryNoteNumber ?? "this delivery note"} is final. For what
        the customer did not take, make a credit note on {state.invoiceNumber ?? "the invoice"} to the route store: it then
        shows on pick list {pickList} to account for.
      </div>
    );
  }

  // After Transfer stock, a delivery note whose stock left went with the goods: the next edit is its goods received note.
  const wentWithGoods = Boolean(state.stockTransferred && state.stockIssued);
  if (wentWithGoods && !state.deliveredAt) {
    return (
      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
        <p className="font-medium">Went with the goods (stock transferred on pick list {pickList})</p>
        <p className="mt-1">
          Edit it only to enter what the customer&apos;s goods received note shows. What they did not take stays on the truck and
          must be accounted for under Route loads.
        </p>
        <div className="mt-2">
          <JoyGoodsReceivedNotes
            noteId={state.noteId}
            salesOrderId={state.salesOrderId}
            files={state.goodsReceivedNotes ?? []}
            canUpload
            onUploaded={reload}
            uploadLabel="Upload the goods received note (optional)"
          />
        </div>
      </div>
    );
  }

  if (state.deliveredAt) {
    return (
      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
        <p className="font-medium">
          {`Delivered ${new Date(state.deliveredAt).toLocaleString()}${state.deliveredByName ? ` by ${state.deliveredByName}` : ""}`}
        </p>
        <p className="mt-1">
          Enter what the goods received note shows. What it did not take stays on the truck of pick list {pickList} and must be
          accounted for under Route loads. This edit is kept in the history as the goods received note change.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <JoyGoodsReceivedNotes
            noteId={state.noteId}
            salesOrderId={state.salesOrderId}
            files={state.goodsReceivedNotes ?? []}
            canUpload
            onUploaded={reload}
            uploadLabel="Upload the goods received note (optional)"
          />
          {wentWithGoods ? null : <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={busy}
            title="Pressed by mistake? Back to not received yet, while nothing was edited, invoiced or uploaded since."
            onClick={async () => {
              if (!window.confirm(`Undo delivered on ${state.deliveryNoteNumber ?? "this delivery note"}? It goes back to not received yet.`)) return;
              setBusy(true);
              try {
                setState(await undoJoyDeliveryNoteDelivered(deliveryNoteId));
                toast.success("Back to not received yet.");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not undo delivered");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Working…" : "Undo delivered"}
          </Button>}
          {state.changedSinceDelivered && !state.invoiceNumber ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={busy}
              title="The goods received note edit was wrong? Back to the quantities that went out, before you enter it again."
              onClick={async () => {
                const dn = state.deliveryNoteNumber ?? "this delivery note";
                if (!window.confirm(
                  `Put ${dn} back to what went out with the goods? Its lines, the sales order and the pick list go back to the ` +
                  `delivery note as delivered, and the stock taken back into the route store leaves again. It stays marked ` +
                  `delivered: then enter the goods received note quantities again.`,
                )) return;
                setBusy(true);
                try {
                  setState(await restoreJoyDeliveryNoteAsDelivered(deliveryNoteId));
                  onDocumentChanged?.();
                  toast.success(`${dn} is back to what went out. Enter the goods received note quantities again.`);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not put the delivery note back");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Working…" : "Back to the delivery note as delivered"}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  // Before the goods received note, every edit (a product removed included) is a normal edit of what the truck delivers.
  if (!state.stockIssued) {
    return (
      <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        Edits are normal edits of {state.deliveryNoteNumber ?? "this delivery note"}. Its stock has not left the store yet: use
        Create on pick list {pickList} first. After that, when the customer&apos;s goods received note is back, record it here.
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50/60 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950/30">
      <p>
        Edits are normal edits of {state.deliveryNoteNumber ?? "this delivery note"} (pick list {pickList}). When the
        customer&apos;s goods received note is back, press the button first: the delivery note as it is now counts as
        delivered, and your edit after it is what gets invoiced. What they did not take stays on the truck to account for.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              setState(await markJoyDeliveryNoteDelivered(deliveryNoteId));
              onKind?.(undefined);
              toast.success("Marked delivered. Now enter the goods received note quantities.");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not mark it delivered");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Working…" : "Goods received note back (the goods reached the customer)"}
        </Button>
        <span className="text-xs text-muted-foreground">Or upload it, which also marks it delivered:</span>
        <JoyGoodsReceivedNotes
          noteId={state.noteId}
          salesOrderId={state.salesOrderId}
          files={state.goodsReceivedNotes ?? []}
          canUpload
          onUploaded={async () => { onKind?.(undefined); await reload(); }}
        />
      </div>
    </div>
  );
}
