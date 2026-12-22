"use client";

import * as React from "react";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  fetchSfaPriceSyncApi,
  startSfaPriceSyncApi,
  type SfaPriceSyncState,
} from "@/lib/api/odaflow-integration";

function when(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * "Sync prices to SFA": sends the SFA price tag's prices to every product already in SFA,
 * General Trade and Modern Trade, overwriting SFA's prices. Shows when that last happened.
 */
export function SfaPriceSyncBar({ canWrite = true }: { canWrite?: boolean }) {
  const [state, setState] = React.useState<SfaPriceSyncState | null>(null);
  const [starting, setStarting] = React.useState(false);
  const wasRunning = React.useRef(false);

  const load = React.useCallback(async () => {
    try {
      setState(await fetchSfaPriceSyncApi());
    } catch {
      setState(null);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const running = state?.status === "running";
  React.useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [running, load]);

  React.useEffect(() => {
    if (running) {
      wasRunning.current = true;
      return;
    }
    if (!wasRunning.current || !state) return;
    wasRunning.current = false;
    if (state.status === "done") toast.success(`SFA prices updated for ${state.productsUpdated ?? 0} products.`);
    if (state.status === "failed") toast.error(state.error || "Price sync to SFA failed.");
  }, [running, state]);

  if (!state) return null;

  const start = async () => {
    setStarting(true);
    try {
      setState(await startSfaPriceSyncApi());
      toast.message("Sending prices to SFA… this takes a minute or two.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start the price sync.");
    } finally {
      setStarting(false);
    }
  };

  const tagName = state.sfaPriceTag?.name;
  const skippedTotal = (state.skipped ?? []).reduce((sum, s) => sum + s.count, 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3">
      <div className="min-w-0 space-y-0.5 text-sm">
        <p className="font-medium text-foreground">
          SFA prices {tagName ? <>come from <span className="font-semibold">{tagName}</span> (the Default tag)</> : "need a Default price tag"}
        </p>
        <p className="text-xs text-muted-foreground">
          {running ? (
            <>Sending prices to SFA (General and Modern Trade)… started {when(state.startedAt)}</>
          ) : state.status === "done" ? (
            <>
              Last synced {when(state.finishedAt)} · {state.productsUpdated ?? 0} products updated
              {state.updated ? ` (GT ${state.updated.gt} · MT ${state.updated.mt})` : ""}
              {skippedTotal ? ` · ${skippedTotal} left as they were` : ""}
            </>
          ) : state.status === "failed" ? (
            <span className="text-destructive">Last sync failed {when(state.finishedAt)}: {state.error}</span>
          ) : (
            <>Prices have not been synced to SFA from here yet.</>
          )}
        </p>
        {!running && state.status === "done" && state.skipped?.length ? (
          <p className="text-[11px] text-muted-foreground">
            {state.skipped.slice(0, 3).map((s) => `${s.count} × ${s.reason}`).join(" · ")}
          </p>
        ) : null}
      </div>
      {canWrite ? (
        <Button type="button" size="sm" disabled={running || starting || !tagName} onClick={() => void start()}>
          {running || starting ? (
            <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Icons.RefreshCw className="mr-2 h-4 w-4" />
          )}
          {running ? "Syncing prices…" : "Sync prices to SFA"}
        </Button>
      ) : null}
    </div>
  );
}
