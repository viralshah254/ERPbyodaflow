"use client";

import * as React from "react";
import * as Icons from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { fetchOdaflowQueue, type OdaflowQueueItem } from "@/lib/api/odaflow-integration";
import { OdaflowQueueOrderSheet } from "@/components/integrations/OdaflowQueueOrderSheet";
import { formatNairobiRelativeTime } from "@/lib/format/nairobi-datetime";
import {
  formatOrderAmount,
  orderTypeLabel,
  placerRoleLabel,
  resolveCustomerLabel,
  resolveSalesRepName,
  resolveSalesRepPhone,
  isNewCustomerApprovalHold,
  summarizeQueueWarning,
} from "@/lib/odaflow/queue-display";

const QUEUE_STATUS_OPTIONS = [
  { value: "pending", label: "Needs review" },
  { value: "failed", label: "Failed" },
  { value: "resolved", label: "Sent to sales orders" },
  { value: "ignored", label: "Removed" },
];

const ALL_CHANNELS = "__all__";

const EVENT_TYPE_OPTIONS = [
  { value: ALL_CHANNELS, label: "All channels" },
  { value: "order.modern_trade", label: "All modern trade" },
  { value: "order.modern_trade|email_lpo", label: "Email LPO" },
  { value: "order.distributor", label: "Distributor" },
  { value: "order.direct", label: "Direct Customer" },
  { value: "order.van_sales", label: "Van Sales" },
];

function parseChannelFilter(value: string): {
  eventType?: string;
  intake?: "email_lpo" | "field";
} {
  if (value === ALL_CHANNELS) return {};
  const [eventType, intake] = value.split("|");
  if (intake === "email_lpo" || intake === "field") return { eventType, intake };
  return { eventType };
}

function mappingReason(mapping: NonNullable<OdaflowQueueItem["unresolvedMappings"]>[number]): string {
  if (mapping.reason?.trim()) return mapping.reason.trim();
  if (mapping.type === "customer") return `Customer not matched: ${mapping.displayName ?? mapping.odaflowId}`;
  if (mapping.type === "product") return `Product not matched: ${mapping.displayName ?? mapping.odaflowId}`;
  if (mapping.type === "price") return `Price missing: ${mapping.displayName ?? mapping.odaflowId}`;
  return `${mapping.type}: ${mapping.displayName ?? mapping.odaflowId}`;
}

function issueSummary(item: OdaflowQueueItem): string {
  const payload = item.rawPayload as { erpPartyId?: unknown } | undefined;
  const customerAlreadyInErp = typeof payload?.erpPartyId === "string" && payload.erpPartyId.trim().length > 0;
  const mappings = (item.unresolvedMappings ?? []).filter(
    (mapping) => !(customerAlreadyInErp && mapping.type === "customer" && isNewCustomerApprovalHold(mapping.reason))
  );
  const rawLines = (item.rawPayload as { lines?: Array<{ erpProductId?: string }> } | undefined)?.lines ?? [];
  const productUnresolvedIndexes = new Set(
    mappings
      .filter((m) => m.type === "product" && typeof m.lineIndex === "number")
      .map((m) => m.lineIndex as number)
  );
  const maxUnresolvedIndex = productUnresolvedIndexes.size
    ? Math.max(...productUnresolvedIndexes)
    : -1;
  const total = Math.max(rawLines.length, maxUnresolvedIndex + 1);
  const matched = rawLines.reduce((count, line, index) => {
    if (productUnresolvedIndexes.has(index)) return count;
    return line.erpProductId ? count + 1 : count;
  }, 0);

  const parts: string[] = [];
  if (total > 0 && matched < total) {
    parts.push(`${matched}/${total} products matched`);
  }

  const counts = new Map<string, number>();
  for (const mapping of mappings) {
    const reason = mappingReason(mapping);
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  for (const [reason, count] of counts) {
    parts.push(count > 1 ? `${reason} (${count})` : reason);
  }

  if (parts.length > 0) return parts.join(" · ");
  const blockReason =
    customerAlreadyInErp && isNewCustomerApprovalHold(item.blockReason) ? "" : (item.blockReason ?? "");
  return summarizeQueueWarning(blockReason) || "Needs review";
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

type OdaflowSyncQueuePanelProps = {
  refreshKey?: number;
  onQueueChanged?: () => void;
  initialOpenQueueId?: string | null;
  initialCustomerId?: string | null;
  initialCustomerName?: string | null;
  showPricingReminder?: boolean;
  onDeepLinkConsumed?: () => void;
};

export function OdaflowSyncQueuePanel({
  refreshKey = 0,
  onQueueChanged,
  initialOpenQueueId = null,
  initialCustomerId = null,
  initialCustomerName = null,
  showPricingReminder = false,
  onDeepLinkConsumed,
}: OdaflowSyncQueuePanelProps) {
  const [queueItems, setQueueItems] = React.useState<OdaflowQueueItem[]>([]);
  const [queueTotal, setQueueTotal] = React.useState(0);
  const [queueLoading, setQueueLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const hasLoadedRef = React.useRef(false);
  const requestSeq = React.useRef(0);
  const [queueStatus, setQueueStatus] = React.useState("pending");
  const [queueEventType, setQueueEventType] = React.useState(ALL_CHANNELS);
  const [queuePage, setQueuePage] = React.useState(1);
  const [customerSearch, setCustomerSearch] = React.useState("");
  const [salesRepSearch, setSalesRepSearch] = React.useState("");
  const [purchaseOrderSearch, setPurchaseOrderSearch] = React.useState("");
  const debouncedCustomer = useDebouncedValue(customerSearch, 300);
  const debouncedSalesRep = useDebouncedValue(salesRepSearch, 300);
  const debouncedPurchaseOrder = useDebouncedValue(purchaseOrderSearch, 300);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [latchedReturnContext, setLatchedReturnContext] = React.useState<{
    customerId: string;
    customerName: string | null;
    showPricingReminder: boolean;
  } | null>(null);

  const loadQueue = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    const firstLoad = !hasLoadedRef.current;
    if (firstLoad) setQueueLoading(true);
    else setRefreshing(true);
    try {
      const channel = parseChannelFilter(queueEventType);
      const res = await fetchOdaflowQueue({
        status: queueStatus,
        eventType: channel.eventType,
        intake: channel.intake,
        page: queuePage,
        limit: 20,
        customer: debouncedCustomer || undefined,
        salesRep: debouncedSalesRep || undefined,
        purchaseOrder: debouncedPurchaseOrder || undefined,
      });
      if (seq !== requestSeq.current) return;
      hasLoadedRef.current = true;
      setQueueItems(
        res.items
          .filter((i) => i.eventType.startsWith("order."))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          )
      );
      setQueueTotal(res.total);
    } catch {
      if (seq !== requestSeq.current) return;
      toast.error("Failed to load orders");
    } finally {
      if (seq === requestSeq.current) {
        setQueueLoading(false);
        setRefreshing(false);
      }
    }
  }, [queueStatus, queueEventType, queuePage, debouncedCustomer, debouncedSalesRep, debouncedPurchaseOrder]);

  React.useEffect(() => {
    void loadQueue();
  }, [loadQueue, refreshKey]);

  React.useEffect(() => {
    setQueuePage(1);
  }, [debouncedCustomer, debouncedSalesRep, debouncedPurchaseOrder]);

  React.useEffect(() => {
    if (!initialOpenQueueId) return;
    setSelectedId(initialOpenQueueId);
    setSheetOpen(true);
    if (initialCustomerId) {
      setLatchedReturnContext({
        customerId: initialCustomerId,
        customerName: initialCustomerName,
        showPricingReminder,
      });
    }
  }, [initialOpenQueueId, initialCustomerId, initialCustomerName, showPricingReminder]);

  function openOrder(id: string) {
    setLatchedReturnContext(null);
    setSelectedId(id);
    setSheetOpen(true);
  }

  function handleSheetChanged() {
    void loadQueue();
    onQueueChanged?.();
  }

  const hasSearch = Boolean(debouncedCustomer || debouncedSalesRep || debouncedPurchaseOrder);

  return (
    <>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Click an order to review its lines, match customers and products, and send it to Sales Orders.
        </p>

        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Status</label>
            <Select
              value={queueStatus}
              onValueChange={(v) => {
                setQueueStatus(v);
                setQueuePage(1);
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUEUE_STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Channel</label>
            <Select
              value={queueEventType}
              onValueChange={(v) => {
                setQueueEventType(v);
                setQueuePage(1);
              }}
            >
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EVENT_TYPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-[180px] flex-1">
            <label className="text-xs text-muted-foreground block mb-1">Order or PO number</label>
            <div className="relative">
              <Icons.Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={purchaseOrderSearch}
                onChange={(e) => setPurchaseOrderSearch(e.target.value)}
                placeholder="ODA-GT-B0325569 or PO number"
                className="pl-8"
              />
            </div>
          </div>
          <div className="min-w-[180px] flex-1">
            <label className="text-xs text-muted-foreground block mb-1">Search customer</label>
            <div className="relative">
              <Icons.Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Customer name or SFA ID"
                className="pl-8"
              />
            </div>
          </div>
          <div className="min-w-[180px] flex-1">
            <label className="text-xs text-muted-foreground block mb-1">Search sales rep</label>
            <div className="relative">
              <Icons.UserRound className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={salesRepSearch}
                onChange={(e) => setSalesRepSearch(e.target.value)}
                placeholder="Rep name or phone"
                className="pl-8"
              />
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadQueue()} disabled={queueLoading || refreshing}>
            <Icons.RefreshCw className={`h-3.5 w-3.5 mr-1 ${queueLoading || refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {queueLoading && queueItems.length === 0 ? (
          <div className="text-muted-foreground text-sm py-4">Loading orders…</div>
        ) : queueItems.length === 0 ? (
          <div className="text-muted-foreground text-sm py-6 text-center">
            {hasSearch ? "No orders match your search." : "No orders in this view."}
          </div>
        ) : (
          <div className="space-y-3">
            {queueItems.map((item) => {
              const summary = item.orderSummary;
              const customer = resolveCustomerLabel(item, summary);
              const salesRep = resolveSalesRepName(item, summary);
              const salesRepPhone = resolveSalesRepPhone(item, summary);
              const orderType = orderTypeLabel(item, summary);
              const role = placerRoleLabel(item, summary);
              const amount = formatOrderAmount(item, summary);
              const when = formatNairobiRelativeTime(item.createdAt);

              return (
                <Card
                  key={item._id}
                  className="cursor-pointer transition-colors hover:border-primary/40 hover:bg-muted/20"
                  onClick={() => openOrder(item._id)}
                >
                  <CardContent className="pt-4 pb-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="min-w-0">
                            <p className="text-base font-semibold truncate">{customer}</p>
                            <p className="text-sm text-muted-foreground truncate">{orderType}</p>
                          </div>
                          <div className="text-right shrink-0">
                            {amount ? (
                              <p className="text-sm font-semibold whitespace-nowrap">{amount}</p>
                            ) : null}
                            <span className="text-xs text-muted-foreground whitespace-nowrap block">
                              {when}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                          {salesRep ? (
                            <span className="inline-flex items-center gap-1.5 flex-wrap">
                              <Icons.UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="text-muted-foreground">
                                Placed by{" "}
                                <span className="font-medium text-foreground">{salesRep}</span>
                              </span>
                              {role ? (
                                <span className="text-[10px] uppercase tracking-wide rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                                  {role}
                                </span>
                              ) : null}
                              {salesRepPhone ? (
                                <span className="text-xs text-muted-foreground">{salesRepPhone}</span>
                              ) : null}
                            </span>
                          ) : null}
                          <span className="text-xs font-mono text-muted-foreground/80">
                            PO {summary?.purchaseOrderNumber || item.displayRef || item.odaflowId}
                          </span>
                        </div>

                        <p className="text-sm text-amber-800 dark:text-amber-200">{issueSummary(item)}</p>
                        <p className="text-xs text-muted-foreground">Tap to review products and create sales order</p>
                      </div>
                      <Icons.ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground mt-1" />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {queueTotal > 20 && (
          <div className="flex justify-between items-center pt-2">
            <span className="text-sm text-muted-foreground">{queueTotal} total</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={queuePage <= 1} onClick={() => setQueuePage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={queuePage * 20 >= queueTotal}
                onClick={() => setQueuePage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <OdaflowQueueOrderSheet
        queueId={selectedId}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onChanged={handleSheetChanged}
        initialCustomerId={latchedReturnContext?.customerId ?? null}
        initialCustomerName={latchedReturnContext?.customerName ?? null}
        showPricingReminder={latchedReturnContext?.showPricingReminder ?? false}
        onDeepLinkConsumed={onDeepLinkConsumed}
      />
    </>
  );
}
