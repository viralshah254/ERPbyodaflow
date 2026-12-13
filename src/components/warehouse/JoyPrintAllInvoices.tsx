"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  fetchJoyLoadInvoicePdfs,
  printJoyLoadInvoiceBlobs,
  type JoyPrintableInvoice,
} from "@/lib/api/joy-dispatch";
import { MAX_PRINT_COPIES, preloadPdfMerge } from "@/lib/print-pdf";

type Props = {
  note: { number: string };
  /** Posted or signed invoices only, in the order they should print. */
  invoices: JoyPrintableInvoice[];
  disabled?: boolean;
  /** Optional help text shown beside the button. */
  hint?: string;
};

type Prefetch = { key: string; promise: Promise<Blob[]> };

/**
 * "Print all N" button for a route pick list. Asks for copies of each invoice,
 * then sends every invoice to the system printer as a single job.
 * Invoice PDFs start downloading as soon as the dialog opens, so by the time
 * the user has typed the copies the job is usually ready.
 */
export function JoyPrintAllInvoices({ note, invoices, disabled, hint }: Props) {
  const [open, setOpen] = React.useState(false);
  const [copies, setCopies] = React.useState("1");
  const [printing, setPrinting] = React.useState(false);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const prefetch = React.useRef<Prefetch | null>(null);
  const latestRun = React.useRef(0);

  const count = invoices.length;
  const key = invoices.map((row) => row.invoiceId).join("|");
  const parsed = Number.parseInt(copies, 10);
  const copiesOk = Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_PRINT_COPIES;

  const startFetch = React.useCallback((): Promise<Blob[]> => {
    if (prefetch.current?.key === key) return prefetch.current.promise;
    // Identifies this download. The fetch reports "0 of N" before it returns its
    // promise, so progress cannot be matched against the promise itself.
    const run = ++latestRun.current;
    const promise = fetchJoyLoadInvoicePdfs(invoices, (done, total) => {
      if (latestRun.current === run) setProgress({ done, total });
    });
    // Forget a failed download so the next attempt starts fresh.
    promise.catch(() => {
      if (latestRun.current === run) prefetch.current = null;
    });
    prefetch.current = { key, promise };
    return promise;
  }, [invoices, key]);

  const reset = () => {
    latestRun.current += 1;
    prefetch.current = null;
    setProgress(null);
  };

  const onOpenChange = (next: boolean) => {
    if (printing) return;
    setOpen(next);
    if (next) {
      setCopies("1");
      preloadPdfMerge();
      void startFetch().catch(() => undefined);
    } else {
      reset();
    }
  };

  const confirm = async () => {
    if (!copiesOk || printing || !count) return;
    setPrinting(true);
    try {
      const blobs = await startFetch();
      const ok = await printJoyLoadInvoiceBlobs(note, blobs, parsed, (message) => toast.error(message));
      if (ok) {
        setOpen(false);
        reset();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not print the invoices.");
      setProgress(null);
    } finally {
      setPrinting(false);
    }
  };

  if (!count) return null;

  const loading = progress != null && progress.done < progress.total;
  const many = count === 1 ? "" : "s";
  const totalCopies = copiesOk ? count * parsed : count;
  const status = loading
    ? `Loading invoices ${progress.done} of ${progress.total}…`
    : progress
      ? `${count} invoice${many} ready · ${totalCopies} will print.`
      : null;

  const button = (
    <Button variant="outline" disabled={disabled || printing} onClick={() => onOpenChange(true)}>
      <Printer className="mr-1.5 size-4" aria-hidden />
      {printing ? "Preparing…" : `Print all ${count}`}
    </Button>
  );

  return (
    <>
      {hint ? (
        <div className="flex flex-wrap items-center gap-3">
          {button}
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      ) : (
        button
      )}
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content
            className={cn(
              "fixed left-[50%] top-[50%] z-50 grid w-full max-w-sm translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200",
              "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
            )}
          >
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void confirm();
              }}
            >
              <div className="space-y-1">
                <Dialog.Title className="text-lg font-semibold leading-none tracking-tight">
                  Print all invoices
                </Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">
                  {count === 1
                    ? "How many copies of this invoice?"
                    : `How many copies of each invoice? All ${count} posted or signed invoices print in one job.`}
                </Dialog.Description>
              </div>
              <div className="space-y-2">
                <Label htmlFor="joy-print-copies">Copies of each invoice</Label>
                <Input
                  id="joy-print-copies"
                  type="number"
                  min={1}
                  max={MAX_PRINT_COPIES}
                  inputMode="numeric"
                  value={copies}
                  onChange={(event) => setCopies(event.target.value)}
                  onFocus={(event) => event.currentTarget.select()}
                  className="h-10"
                  disabled={printing}
                  autoFocus
                />
                <p className="min-h-4 text-xs text-muted-foreground" aria-live="polite">
                  {!copiesOk && copies !== ""
                    ? `Enter a number from 1 to ${MAX_PRINT_COPIES}.`
                    : status ?? `${totalCopies} cop${totalCopies === 1 ? "y" : "ies"} in total.`}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" disabled={printing} onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={printing || !copiesOk}>
                  {printing ? (loading ? "Loading…" : "Preparing…") : `Print ${count} invoice${many}`}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
