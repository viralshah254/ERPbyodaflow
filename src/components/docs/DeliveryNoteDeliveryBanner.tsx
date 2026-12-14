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

/**
 * For a customer who takes the delivery note first (Naivas): says whether the delivery note already went out.
 * Before that, edits are corrections. After it, edits from the goods received note leave the difference on the truck.
 */
export function DeliveryNoteDeliveryBanner({
  deliveryNoteId,
  kind,
  onKind,
}: {
  deliveryNoteId: string;
  /** The choice for an edit before delivery: a correction, sent with the save. */
  kind?: "GOODS_RECEIVED" | "CORRECTION";
  onKind?: (kind: "GOODS_RECEIVED" | "CORRECTION" | undefined) => void;
}) {
  const [state, setState] = React.useState<JoyDeliveryNoteDeliveryState | null>(null);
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

  const correction = kind === "CORRECTION";
  return (
    <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50/60 px-4 py-3 text-sm dark:border-amber-700 dark:bg-amber-950/30">
      <div>
        <p className="font-medium">What is this change? Choose one before you save.</p>
        <p className="mt-1 text-muted-foreground">
          {state.deliveryNoteNumber ?? "This delivery note"} on pick list {pickList} is not marked delivered yet.
        </p>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What is this change">
        <Button
          size="sm"
          variant="outline"
          role="radio"
          aria-checked={false}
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
        <Button
          size="sm"
          variant={correction ? "default" : "outline"}
          role="radio"
          aria-checked={correction}
          disabled={busy}
          onClick={() => onKind?.(correction ? undefined : "CORRECTION")}
        >
          Correction: the truck has not left yet
        </Button>
      </div>
      {correction ? (
        <p className="text-xs text-muted-foreground">
          Saved as a correction before the truck left, with your name, in the delivery note history. A cut goes back to the
          route store and is not counted as extra. Add the reason on the last step.
        </p>
      ) : (
        <div className="text-xs text-muted-foreground">
          Have the goods received note? Upload it: that also marks the delivery note delivered.{" "}
          <JoyGoodsReceivedNotes
            noteId={state.noteId}
            salesOrderId={state.salesOrderId}
            files={state.goodsReceivedNotes ?? []}
            canUpload
            onUploaded={async () => { onKind?.(undefined); await reload(); }}
          />
        </div>
      )}
    </div>
  );
}
