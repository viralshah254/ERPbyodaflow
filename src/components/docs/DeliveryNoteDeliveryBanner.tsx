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
export function DeliveryNoteDeliveryBanner({ deliveryNoteId }: { deliveryNoteId: string }) {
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

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 px-4 py-3 text-sm">
      <p className="min-w-[16rem] flex-1">
        Not delivered yet (pick list {pickList}). Changes now are corrections before the truck leaves. If this delivery note
        already went out and you are entering the goods received note, mark it delivered first so the difference is accounted for.
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            setState(await markJoyDeliveryNoteDelivered(deliveryNoteId));
            toast.success("Marked delivered. Now enter the goods received note quantities.");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not mark it delivered");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Working…" : "Goods received note back: mark delivered"}
      </Button>
      <div className="basis-full text-xs text-muted-foreground">
        Or upload it: that also marks it delivered.{" "}
        <JoyGoodsReceivedNotes
          noteId={state.noteId}
          salesOrderId={state.salesOrderId}
          files={state.goodsReceivedNotes ?? []}
          canUpload
          onUploaded={reload}
        />
      </div>
    </div>
  );
}
