"use client";

import * as React from "react";
import { useHistorySystem } from "@/lib/org/history-system";
import * as Dialog from "@radix-ui/react-dialog";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  searchPartyLookupOptionsApi,
  type PartyLookupOption,
} from "@/lib/api/parties";
import {
  describePartyReferenceCounts,
  fetchPartyMergeApi,
  fetchPartyMergePreviewApi,
  mergePartyApi,
  type PartyMergePreview,
  type PartyMergeStatus,
} from "@/lib/api/party-merge";
import { cn } from "@/lib/utils";

type CustomerMergeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The duplicate: the customer that goes away. */
  customer: { id: string; name: string; code?: string } | null;
  /** When the merge starts (the duplicate leaves the list at once) and when it is done. */
  onMerged?: (status: PartyMergeStatus) => void;
  /** How often to ask the server how far the merge has got. */
  pollMs?: number;
};

/**
 * Merge a duplicate customer (e.g. "Rymatt", a spelling slip) into the real one ("Raymatt").
 * Everything the duplicate has moves to the kept customer; the duplicate is hidden.
 */
export function CustomerMergeDialog({
  open,
  onOpenChange,
  customer,
  onMerged,
  pollMs = 2_000,
}: CustomerMergeDialogProps) {
  const historySystem = useHistorySystem();
  const [query, setQuery] = React.useState("");
  const [options, setOptions] = React.useState<PartyLookupOption[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [kept, setKept] = React.useState<PartyLookupOption | null>(null);
  const [preview, setPreview] = React.useState<PartyMergePreview | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [merging, setMerging] = React.useState(false);
  const [running, setRunning] = React.useState<PartyMergeStatus | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setQuery("");
    setOptions([]);
    setKept(null);
    setPreview(null);
    setPreviewError(null);
    setRunning(null);
  }, [open, customer?.id]);

  // Follow the merge on the server until it is done.
  const runningId = running?.status === "RUNNING" ? running.mergeId : null;
  const onMergedRef = React.useRef(onMerged);
  onMergedRef.current = onMerged;
  React.useEffect(() => {
    if (!open || !runningId) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      fetchPartyMergeApi(runningId)
        .then((status) => {
          if (cancelled) return;
          setRunning(status);
          if (status.status === "DONE") {
            toast.success(
              `${status.fromName} merged into ${status.intoName}. ${status.total.toLocaleString()} ${status.total === 1 ? "record" : "records"} moved.`,
            );
            if (status.sfaStillHasBoth) {
              toast.message(
                "Both customers are still in SFA. Merge them in SFA too, so new orders come in once.",
              );
            }
            onMergedRef.current?.(status);
            onOpenChange(false);
          }
        })
        .catch(() => {
          // A blip while the server restarts: the merge carries on; ask again next time.
        });
    }, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, runningId, pollMs, onOpenChange]);

  React.useEffect(() => {
    if (!open || kept) return;
    const search = query.trim();
    if (search.length < 2) {
      setOptions([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchPartyLookupOptionsApi({
        role: "customer",
        status: "ACTIVE",
        search,
        limit: 20,
      })
        .then((items) => {
          if (!cancelled)
            setOptions(items.filter((item) => item.id !== customer?.id));
        })
        .catch(() => {
          if (!cancelled) setOptions([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, kept, customer?.id]);

  React.useEffect(() => {
    if (!customer || !kept) return;
    let cancelled = false;
    setPreview(null);
    setPreviewError(null);
    fetchPartyMergePreviewApi(customer.id, kept.id)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (!cancelled)
          setPreviewError(
            err instanceof Error
              ? err.message
              : "Could not load what will move.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [customer, kept]);

  async function handleMerge() {
    if (!customer || !kept) return;
    setMerging(true);
    try {
      const status = await mergePartyApi(customer.id, kept.id);
      setRunning(status);
      onMerged?.(status);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not merge the customers.",
      );
    } finally {
      setMerging(false);
    }
  }

  const moving = preview
    ? describePartyReferenceCounts(preview.from.counts)
    : [];

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => !merging && onOpenChange(next)}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] pointer-events-auto bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          className={cn(
            "fixed left-[50%] top-[50%] z-[80] pointer-events-auto grid w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-5 rounded-xl border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
          )}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-muted text-foreground">
              <Icons.Merge className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0 space-y-1">
              <Dialog.Title className="text-lg font-semibold leading-tight">
                Merge duplicate customer
              </Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                {customer ? (
                  <>
                    <span className="font-medium text-foreground">
                      {customer.name}
                    </span>
                    {customer.code ? ` (${customer.code})` : ""} will be merged
                    into the customer you keep.
                  </>
                ) : null}
              </Dialog.Description>
            </div>
          </div>

          {running ? (
            <MergeProgress status={running} />
          ) : !kept ? (
            <div className="space-y-2">
              <label
                htmlFor="customer-merge-search"
                className="text-sm font-medium"
              >
                Customer to keep
              </label>
              <Input
                id="customer-merge-search"
                autoFocus
                placeholder="Search by name, code or phone"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <div
                className="max-h-64 overflow-y-auto rounded-lg border"
                role="listbox"
                aria-label="Customers"
              >
                {searching && options.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">
                    Searching…
                  </p>
                ) : options.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">
                    {query.trim().length < 2
                      ? "Type at least 2 letters."
                      : "No customer found."}
                  </p>
                ) : (
                  options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="flex w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted focus:bg-muted focus:outline-none"
                      onClick={() => setKept(option)}
                    >
                      <span className="font-medium">{option.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {[option.code, option.phone, option.description]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Keep</p>
                  <p className="truncate font-medium">
                    {kept.label}
                    {kept.code ? (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        ({kept.code})
                      </span>
                    ) : null}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={merging}
                  onClick={() => setKept(null)}
                >
                  Change
                </Button>
              </div>

              {previewError ? (
                <p className="text-sm text-destructive">{previewError}</p>
              ) : !preview ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Icons.Loader2 className="h-4 w-4 animate-spin" /> Counting
                  what will move…
                </p>
              ) : (
                <div className="space-y-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                  <p className="font-medium">Moves to {preview.into.name}:</p>
                  {moving.length === 0 ? (
                    <p className="text-muted-foreground">
                      {preview.from.name} has no orders, invoices or other
                      records.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-muted-foreground">
                      {moving.map((line) => (
                        <li key={line} className="flex gap-2">
                          <span
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/40"
                            aria-hidden
                          />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="pt-1 text-muted-foreground">
                    Invoice and credit note numbers and amounts stay as they
                    are. {preview.from.name} is then removed from your customer
                    list.
                  </p>
                </div>
              )}
              {preview ? (
                <div
                  className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
                  role="alert"
                >
                  <p className="font-medium text-destructive">
                    This cannot be undone.
                  </p>
                  <p className="text-muted-foreground">
                    A customer with a long history, such as one imported from{" "}
                    {historySystem}, can take several minutes to merge. Please be patient
                    and wait for it to finish.
                  </p>
                </div>
              ) : null}
            </div>
          )}

          <div className="flex justify-end gap-2">
            {running?.status === "RUNNING" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Close, keep merging
              </Button>
            ) : running?.status === "FAILED" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={merging}
                  onClick={() => onOpenChange(false)}
                >
                  Close
                </Button>
                <Button
                  type="button"
                  disabled={merging}
                  onClick={() => void handleMerge()}
                >
                  Try again
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={merging}
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!kept || !preview || merging}
                  onClick={() => void handleMerge()}
                >
                  {merging ? (
                    <>
                      <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Merging…
                    </>
                  ) : kept ? (
                    `Merge into ${kept.label}`
                  ) : (
                    "Merge"
                  )}
                </Button>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MergeProgress({ status }: { status: PartyMergeStatus }) {
  if (status.status === "FAILED") {
    return (
      <div
        className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        role="alert"
      >
        <p className="font-medium text-destructive">
          The merge stopped before it finished.
        </p>
        <p className="text-muted-foreground">
          {status.total.toLocaleString()} records were moved.{" "}
          {status.error ?? ""} Try again to move the rest.
        </p>
      </div>
    );
  }
  const step =
    status.stepIndex && status.stepCount
      ? ` (step ${status.stepIndex} of ${status.stepCount})`
      : "";
  return (
    <div
      className="space-y-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm"
      role="status"
      aria-live="polite"
    >
      <p className="flex items-center gap-2 font-medium">
        <Icons.Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Merging {status.fromName} into {status.intoName}…
      </p>
      <p className="text-muted-foreground">
        {status.total.toLocaleString()}{" "}
        {status.total === 1 ? "record" : "records"} moved so far{step}.
      </p>
      <p className="text-muted-foreground">
        Please wait. A customer with a long history can take several minutes. If
        you close this window the merge carries on, and {status.fromName} stays
        out of your customer list.
      </p>
    </div>
  );
}
