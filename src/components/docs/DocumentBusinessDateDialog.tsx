"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";

type DocumentBusinessDateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** YYYY-MM-DD prefills; falls back to today in Nairobi. */
  defaultDate?: string | null;
  title: string;
  description?: string;
  dateLabel?: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: (date: string) => void | Promise<void>;
};

/**
 * Compact date confirm for Sign and post / Post — defaults to today, still editable.
 */
export function DocumentBusinessDateDialog({
  open,
  onOpenChange,
  defaultDate,
  title,
  description = "This date prints on the document. Change it only when the paper should show a different day.",
  dateLabel = "Invoice date",
  confirmLabel = "Sign and post",
  busy = false,
  onConfirm,
}: DocumentBusinessDateDialogProps) {
  const today = todayNairobiYmd();
  const initial = React.useMemo(() => {
    const raw = defaultDate?.trim().slice(0, 10) ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;
  }, [defaultDate, today]);
  const [date, setDate] = React.useState(initial);

  React.useEffect(() => {
    if (open) setDate(initial);
  }, [open, initial]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          className={cn(
            "fixed left-[50%] top-[50%] z-50 grid w-full max-w-sm translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 rounded-lg",
          )}
        >
          <div className="space-y-1">
            <Dialog.Title className="text-lg font-semibold leading-none tracking-tight">{title}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">{description}</Dialog.Description>
          </div>
          <div className="space-y-2">
            <Label htmlFor="document-business-date">{dateLabel}</Label>
            <Input
              id="document-business-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10"
              disabled={busy}
            />
            <p className="text-xs text-muted-foreground">Defaults to today ({today}).</p>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy || !/^\d{4}-\d{2}-\d{2}$/.test(date)}
              onClick={() => void onConfirm(date)}
            >
              {busy ? "Working…" : confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
