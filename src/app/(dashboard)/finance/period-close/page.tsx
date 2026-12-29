"use client";

import { ReturnToBanner } from "@/components/finance/ReturnToBanner";
import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PageLayout } from "@/components/layout/page-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  closeFinancePeriodApi,
  fetchCloseChecklistApi,
  fetchFinancePeriodsApi,
  fetchInvoiceCogsExceptionsApi,
  formatFinancePeriodLoadError,
  retryInvoiceCogsApi,
  type CloseChecklistItem,
  type FinancePeriod,
  type InvoiceCogsException,
} from "@/lib/api/finance";
import { fiscalPeriodHasEnded, openPeriodsOldestFirst } from "@/lib/finance/current-fiscal-period";
import { formatNairobiDate } from "@/lib/format/nairobi-datetime";
import { toast } from "sonner";
import * as Icons from "lucide-react";

function ChecklistRow({ item }: { item: CloseChecklistItem }) {
  const isOk = item.count === 0;
  return (
    <div
      className={cn(
        "flex items-center justify-between p-3 border rounded-lg",
        isOk
          ? "border-green-200 bg-green-50/40 dark:border-green-800/30 dark:bg-green-900/10"
          : item.severity === "error"
          ? "border-red-200 bg-red-50/40 dark:border-red-800/30 dark:bg-red-900/10"
          : "border-amber-200 bg-amber-50/40 dark:border-amber-800/30 dark:bg-amber-900/10"
      )}
    >
      <div className="flex items-center gap-3">
        {isOk ? (
          <Icons.CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
        ) : item.severity === "error" ? (
          <Icons.XCircle className="h-4 w-4 text-red-600 shrink-0" />
        ) : (
          <Icons.AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
        )}
        <div><span className="text-sm font-medium">{item.label}</span>{item.detail && <p className="mt-1 max-w-3xl break-words text-xs text-muted-foreground">{item.detail}</p>}</div>
      </div>
      <div className="flex items-center gap-2">
        {!isOk && (
          <Badge variant={item.severity === "error" ? "destructive" : "outline"} className="text-xs">
            {item.key === "no_open_fiscal_period"
              ? "Blocked"
              : `${item.count} pending`}
          </Badge>
        )}
        {isOk ? (
          <Badge variant="outline" className="text-xs text-green-700 border-green-300">
            Clear
          </Badge>
        ) : (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" asChild>
            <Link href={item.action}>Resolve</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

const periodName = (period: FinancePeriod) => `${period.fiscalYear} · P${period.periodNumber}`;
const periodDates = (period: FinancePeriod) => `${formatNairobiDate(period.startDate)} – ${formatNairobiDate(period.endDate)}`;

export default function PeriodClosePage() {
  const [loading, setLoading] = React.useState<"close" | null>(null);
  const [periods, setPeriods] = React.useState<FinancePeriod[]>([]);
  const [periodsLoadFailed, setPeriodsLoadFailed] = React.useState(false);
  const [checklist, setChecklist] = React.useState<CloseChecklistItem[]>([]);
  const [cogsExceptions, setCogsExceptions] = React.useState<InvoiceCogsException[]>([]);
  const [retryingCogsId, setRetryingCogsId] = React.useState<string | null>(null);
  const [checklistLoading, setChecklistLoading] = React.useState(false);

  const [selectedPeriodId, setSelectedPeriodId] = React.useState("");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const latestRequest = React.useRef(0);

  const openPeriods = React.useMemo(() => openPeriodsOldestFirst(periods), [periods]);
  const openPeriodRow = openPeriods.find((period) => period.id === selectedPeriodId);
  const currentPeriodId = openPeriodRow?.id;
  const earlierOpenPeriod = openPeriodRow && openPeriods[0] !== openPeriodRow ? openPeriods[0] : undefined;
  const hasOpenPeriod = Boolean(currentPeriodId);

  const hasBlockers = checklist.some((item) => item.count > 0 && item.severity === "error");
  const hasWarnings = checklist.some((item) => item.count > 0 && item.severity === "warning");

  // Without a period to keep, the page opens on the oldest open period: periods are closed in order.
  const refreshAll = React.useCallback(async (keepPeriodId?: string) => {
    const request = ++latestRequest.current;
    const isLatest = () => request === latestRequest.current;
    setChecklistLoading(true);
    setChecklist([]);
    setCogsExceptions([]);
    try {
      const loadedPeriods = await fetchFinancePeriodsApi();
      if (!isLatest()) return;
      const open = openPeriodsOldestFirst(loadedPeriods);
      const selected = open.find((period) => period.id === keepPeriodId) ?? open[0];
      setPeriods(loadedPeriods);
      setSelectedPeriodId(selected?.id ?? "");
      setPeriodsLoadFailed(false);
      const [checklistRes, cogsItems] = await Promise.all([
        fetchCloseChecklistApi(selected?.id),
        fetchInvoiceCogsExceptionsApi(selected?.id),
      ]);
      if (!isLatest()) return;
      setChecklist(checklistRes.items);
      setCogsExceptions(cogsItems);
    } catch (error) {
      if (!isLatest()) return;
      setPeriods([]);
      setSelectedPeriodId("");
      setChecklist([]);
      setCogsExceptions([]);
      setPeriodsLoadFailed(true);
      toast.error(formatFinancePeriodLoadError(error));
    } finally {
      if (isLatest()) setChecklistLoading(false);
    }
  }, []);

  const closeSelectedPeriod = async () => {
    if (!openPeriodRow) {
      toast.error("No open fiscal period to close.");
      return;
    }
    setLoading("close");
    try {
      await closeFinancePeriodApi(openPeriodRow.id);
      toast.success(`Period ${periodName(openPeriodRow)} closed.`);
      await refreshAll();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(null);
    }
  };

  React.useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  return (
    <PageLayout
      title="Period Close"
      description="Close accounting periods and lock transactions"
    >
      <div className="space-y-6 max-w-2xl">
        <ReturnToBanner />
        {/* Status summary — always visible so “no periods” isn't hidden */}
        <div className="flex flex-wrap items-start gap-3 p-3 rounded-lg border bg-card text-sm">
          <Icons.Calendar className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-1">
            {periodsLoadFailed ? (
              <p className="text-destructive">
                Could not load fiscal periods. Use refresh above or check your connection and permissions, then try again.
              </p>
            ) : periods.length === 0 ? (
              <p>
                No fiscal periods are configured yet.{" "}
                <Link href="/settings/financial/fiscal-years" className="font-medium text-primary underline underline-offset-4">
                  Create periods in Fiscal years
                </Link>{" "}
                before you can close one.
              </p>
            ) : (
              <p className="text-foreground">
                {periods.filter((p) => p.status === "OPEN").length} open ·{" "}
                {periods.filter((p) => p.status === "CLOSED").length} closed
                {!hasOpenPeriod && periods.length > 0 ? (
                  <span className="text-muted-foreground">
                    {" "}
                    · All periods are closed. Use <strong className="font-medium">Reopen period</strong> below or{" "}
                    <Link href="/settings/financial/fiscal-years" className="font-medium text-primary underline underline-offset-4">
                      Fiscal years
                    </Link>{" "}
                    to add a new open period.
                  </span>
                ) : null}
              </p>
            )}
            {openPeriods.length > 0 && (
              <div className="space-y-2 pt-1">
                <Select
                  value={selectedPeriodId}
                  onValueChange={(id) => { setSelectedPeriodId(id); void refreshAll(id); }}
                  disabled={loading !== null}
                >
                  <SelectTrigger className="w-full sm:w-[28rem]" aria-label="Period to close">
                    <SelectValue placeholder="Choose a period" />
                  </SelectTrigger>
                  <SelectContent>
                    {openPeriods.map((period) => (
                      <SelectItem key={period.id} value={period.id}>
                        {periodName(period)} · {periodDates(period)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {earlierOpenPeriod && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    An earlier period, {periodName(earlierOpenPeriod)}, is still open.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Live checklist */}
        <Card data-tutorial-hint="period-close-checklist">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Pre-Close Checklist</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => void refreshAll(selectedPeriodId)} disabled={checklistLoading} aria-label="Refresh checklist">
              <Icons.RefreshCw className={cn("h-3.5 w-3.5", checklistLoading && "animate-spin")} />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {checklist.length === 0 && !checklistLoading && (
              <p className="text-sm text-muted-foreground text-center py-4">No checklist data available.</p>
            )}
            {checklist.map((item) => (
              <ChecklistRow key={item.key} item={item} />
            ))}
            {checklist.length > 0 && !hasBlockers && !hasWarnings && (
              <div className="flex items-center gap-2 pt-2 text-sm text-green-700 font-medium">
                <Icons.CheckCircle2 className="h-4 w-4" />
                All checks passed — ready to close this period.
              </div>
            )}
            {hasBlockers && (
              <div className="flex items-center gap-2 pt-2 text-sm text-red-600 font-medium">
                <Icons.XCircle className="h-4 w-4" />
                Resolve all errors before closing the period.
              </div>
            )}
          </CardContent>
        </Card>

        <Card id="invoice-cogs">
          <CardHeader>
            <CardTitle>Invoice COGS Recovery</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {cogsExceptions.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-green-700">
                <Icons.CheckCircle2 className="h-4 w-4" />
                No pending or failed invoice COGS for this period.
              </div>
            ) : (
              cogsExceptions.map((item) => (
                <div key={item.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{item.number}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(item.date).toLocaleDateString()} · Attempt {item.attemptCount}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={item.status === "FAILED" ? "destructive" : "outline"}>
                        {item.processing ? "PROCESSING" : item.status}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={item.processing || retryingCogsId === item.id}
                        onClick={async () => {
                          setRetryingCogsId(item.id);
                          try {
                            await retryInvoiceCogsApi(item.id);
                            await refreshAll(selectedPeriodId);
                            toast.success(`COGS retry queued for ${item.number}.`);
                          } catch (error) {
                            toast.error((error as Error).message);
                          } finally {
                            setRetryingCogsId(null);
                          }
                        }}
                      >
                        <Icons.RotateCcw className="mr-2 h-3.5 w-3.5" />
                        Retry
                      </Button>
                    </div>
                  </div>
                  {item.lastError ? (
                    <p className="text-xs text-destructive break-words">{item.lastError}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Queued for automatic recovery.</p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Close / Reopen actions */}
        <Card>
          <CardHeader>
            <CardTitle>Close Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button
              className="w-full"
              size="lg"
              data-tutorial-hint="period-close-action"
              disabled={loading !== null || checklistLoading || checklist.length === 0 || hasBlockers || !hasOpenPeriod}
              onClick={() => setConfirmOpen(true)}
            >
              <Icons.Lock className="mr-2 h-4 w-4" />
              {hasBlockers
                ? "Resolve blockers to close"
                : !hasOpenPeriod
                  ? "No open period to close"
                  : openPeriodRow
                    ? `Close period ${periodName(openPeriodRow)}`
                    : "Close period"}
            </Button>
            <Button variant="outline" className="w-full" size="lg" asChild><Link href="/finance/period-governance"><Icons.Unlock className="mr-2 h-4 w-4"/>Request reopening or warning review</Link></Button>
            <p className="text-xs text-muted-foreground mt-2 text-center">
              Closing a period prevents any transactions from being posted to it. Only users with{" "}
              <code>finance.close.write</code> permission can close. Reopening requires an independently approved request.
            </p>
          </CardContent>
        </Card>
        {openPeriodRow && (
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title={`Close period ${periodName(openPeriodRow)}?`}
            description={[
              `${periodDates(openPeriodRow)}. Nothing can be posted to these dates after closing, and reopening needs an approved request.`,
              fiscalPeriodHasEnded(openPeriodRow) ? "" : "This period has not ended yet.",
              earlierOpenPeriod ? `An earlier period, ${periodName(earlierOpenPeriod)}, is still open.` : "",
            ].filter(Boolean).join(" ")}
            confirmLabel="Close period"
            variant="destructive"
            onConfirm={() => void closeSelectedPeriod()}
          />
        )}
      </div>
    </PageLayout>
  );
}
