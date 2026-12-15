"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";

/**
 * Asked when a delivery-note-first customer's (Naivas) delivery note is opened for Edit, or saved, before its goods
 * received note was recorded: is this a normal edit, or are these the quantities from their goods received note?
 */
export function RouteDeliveryKindDialog({
  open,
  deliveryNoteNumber,
  onChoose,
  onCancel,
}: {
  open: boolean;
  deliveryNoteNumber: string;
  onChoose: (kind: "GOODS_RECEIVED" | "CORRECTION") => void;
  onCancel: () => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg">
          <Dialog.Title className="text-lg font-semibold">What is this change to {deliveryNoteNumber}?</Dialog.Title>
          <Dialog.Description asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Normal edit:</span> what the truck delivers changes (a product
                removed included). A cut goes back to the route store.
              </p>
              <p>
                <span className="font-medium text-foreground">Goods received note back:</span> {deliveryNoteNumber} as it was
                last saved counts as delivered. The quantities you enter are what the customer received and is invoiced for.
                What they did not take stays on the truck to account for.
              </p>
            </div>
          </Dialog.Description>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onCancel}>Cancel</Button>
            <Button variant="outline" onClick={() => onChoose("CORRECTION")}>Normal edit</Button>
            <Button onClick={() => onChoose("GOODS_RECEIVED")}>Goods received note back</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
