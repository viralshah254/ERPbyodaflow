"use client";

import * as React from "react";
import * as Icons from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  ODAFLOW_SALES_REP_ROLE,
  odaflowBuyerTypeHint,
  odaflowBuyerTypeLabel,
  odaflowChannelLabel,
} from "@/lib/odaflow/channel-labels";
import { arrivalOrderLabel, modernTradeArrival } from "@/lib/odaflow/queue-display";

export type OdaflowSourceInfo = {
  orderTitle?: string;
  odaflowChannel?: string;
  /** SFA customer name from the original order. */
  sfaCustomerName?: string;
  /** SFA branch the goods are delivered to. Billing stays on the supermarket customer. */
  deliveryAddress?: string;
  salesRepName?: string;
  salesRepPhone?: string;
  purchaseOrderNumber?: string;
  sourcePdfUrl?: string;
  externalOrderId?: string;
};

export function OdaflowPdfPreview({
  url,
  title,
  defaultExpanded = true,
  className,
  fill = false,
}: {
  url: string;
  title: string;
  defaultExpanded?: boolean;
  className?: string;
  /** Stretch the iframe to fill a side pane. */
  fill?: boolean;
}) {
  const [expanded, setExpanded] = React.useState(defaultExpanded);

  return (
    <div
      className={cn(
        "space-y-2 border-t border-sky-200/60 pt-1 dark:border-sky-900/40",
        expanded && fill && "flex min-h-0 flex-1 flex-col",
        className
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <p className="min-w-[12rem] flex-1 text-xs text-muted-foreground">
          Original SFA order PDF — confirm quantities and customer before approving.
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? (
              <>
                <Icons.ChevronUp className="mr-1.5 h-3.5 w-3.5" />
                Hide preview
              </>
            ) : (
              <>
                <Icons.ChevronDown className="mr-1.5 h-3.5 w-3.5" />
                Show preview
              </>
            )}
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-8" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Icons.ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              Open in new tab
            </a>
          </Button>
        </div>
      </div>
      {expanded ? (
        <div
          className={cn(
            "overflow-hidden rounded-md border bg-white dark:bg-muted/20",
            fill && "relative min-h-[24rem] min-w-0 flex-1 lg:min-h-0"
          )}
        >
          <iframe
            title={title}
            src={url}
            className={cn(
              "w-full border-0 bg-white",
              fill ? "h-[min(70vh,640px)] lg:absolute lg:inset-0 lg:h-full" : "h-[min(70vh,640px)]"
            )}
          />
        </div>
      ) : null}
    </div>
  );
}

function BuyerTypeBadge({ channel }: { channel?: string }) {
  const label = odaflowBuyerTypeLabel(channel);
  const hint = odaflowBuyerTypeHint(channel);
  return (
    <Badge
      variant="secondary"
      className="text-[10px] font-semibold uppercase tracking-wide"
      title={hint}
    >
      {label}
    </Badge>
  );
}

function PlacedByRow({
  name,
  phone,
  role,
  compact = false,
}: {
  name: string;
  phone?: string;
  role?: string | null;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", compact ? "text-xs" : "text-sm")}>
      <Icons.UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="text-muted-foreground">
        Placed by <span className="font-medium text-foreground">{name}</span>
      </span>
      {role ? (
        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">
          {role}
        </Badge>
      ) : null}
      {phone ? <span className="text-xs text-muted-foreground">{phone}</span> : null}
    </div>
  );
}

export function OdaflowSourceCard({
  info,
  compact = false,
  showPdfPreview = true,
  pdfPreviewDefaultExpanded = true,
  pdfInAttachments = false,
  showPdfLink = true,
  className,
  pdfFill = false,
  strip = false,
  bare = false,
}: {
  info: OdaflowSourceInfo;
  compact?: boolean;
  showPdfPreview?: boolean;
  /** When showPdfPreview is true, start with the inline iframe collapsed if false. */
  pdfPreviewDefaultExpanded?: boolean;
  /** The order page shows the PDF in the Attachments tab, so the card stays a summary. */
  pdfInAttachments?: boolean;
  /** Compact card link that opens the PDF in a new tab. Hide when a pane already shows the file. */
  showPdfLink?: boolean;
  className?: string;
  /** Stretch the inline PDF to fill a side pane. */
  pdfFill?: boolean;
  /** One-line summary bar; the full details and PDF open below it on demand. */
  strip?: boolean;
  /** Details only, no card or title (used inside the strip). */
  bare?: boolean;
}) {
  const [stripOpen, setStripOpen] = React.useState(false);
  const arrival = modernTradeArrival({
    channel: info.odaflowChannel,
    orderTitle: info.orderTitle,
    purchaseOrderNumber: info.purchaseOrderNumber,
  });
  const title = arrival
    ? arrivalOrderLabel(arrival)
    : info.orderTitle ??
      (info.odaflowChannel ? `${odaflowChannelLabel(info.odaflowChannel)} order` : "Odaflow order");
  const channel = odaflowChannelLabel(info.odaflowChannel);
  const placerRole =
    arrival === "field" ? "Merchandiser" : arrival === "email_lpo" ? null : ODAFLOW_SALES_REP_ROLE;

  if (strip) {
    const facts = [
      info.sfaCustomerName ? { label: "SFA", value: info.sfaCustomerName } : null,
      info.deliveryAddress ? { label: "Deliver to", value: info.deliveryAddress } : null,
      info.salesRepName
        ? { label: placerRole ?? "Placed by", value: [info.salesRepName, info.salesRepPhone].filter(Boolean).join(" · ") }
        : null,
    ].filter(Boolean) as Array<{ label: string; value: string }>;
    return (
      <div
        className={cn(
          "overflow-hidden rounded-lg border border-sky-300/50 bg-gradient-to-r from-sky-500/[0.08] via-sky-500/[0.03] to-transparent dark:border-sky-800/60",
          className
        )}
      >
        <button
          type="button"
          onClick={() => setStripOpen((v) => !v)}
          aria-expanded={stripOpen}
          className="group flex w-full min-w-0 items-center gap-2.5 px-3 py-1.5 text-left text-xs hover:bg-sky-500/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300">
            <Icons.ShoppingBag className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="shrink-0 font-semibold text-sky-950 dark:text-sky-100">{title}</span>
          <BuyerTypeBadge channel={info.odaflowChannel} />
          <span className="flex min-w-0 flex-1 items-center gap-x-3 overflow-hidden">
            {facts.map((f) => (
              <span key={f.label} className="hidden min-w-0 truncate text-muted-foreground first:inline md:inline" title={`${f.label}: ${f.value}`}>
                <span className="mr-1 opacity-70">{f.label}</span>
                <span className="font-medium text-foreground">{f.value}</span>
              </span>
            ))}
          </span>
          {info.sourcePdfUrl ? (
            <Icons.FileText className="h-3.5 w-3.5 shrink-0 text-sky-700/70 dark:text-sky-300/70" aria-label="Has the original PDF" />
          ) : null}
          <span className="flex shrink-0 items-center gap-1 text-muted-foreground group-hover:text-foreground">
            <span className="hidden sm:inline">{stripOpen ? "Less" : "Details"}</span>
            <Icons.ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", stripOpen && "rotate-180")} aria-hidden />
          </span>
        </button>
        {stripOpen ? (
          <div className="animate-in fade-in slide-in-from-top-1 border-t border-sky-300/40 px-3 pb-3 pt-2 dark:border-sky-800/50">
            <OdaflowSourceCard
              info={info}
              showPdfPreview={showPdfPreview}
              pdfPreviewDefaultExpanded={pdfPreviewDefaultExpanded}
              pdfInAttachments={pdfInAttachments}
              bare
            />
          </div>
        ) : null}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        className={cn(
          "rounded-md border border-sky-200/80 bg-sky-50/80 px-3 py-2 text-sm dark:border-sky-900/50 dark:bg-sky-950/30",
          className
        )}
      >
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-2">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-sky-950 dark:text-sky-100">{title}</p>
              <BuyerTypeBadge channel={info.odaflowChannel} />
            </div>
            {info.sfaCustomerName ? (
              <p className="text-xs text-muted-foreground">
                SFA customer: <span className="font-medium text-foreground">{info.sfaCustomerName}</span>
              </p>
            ) : null}
            {info.deliveryAddress ? (
              <p className="text-xs text-muted-foreground">
                Deliver to: <span className="font-medium text-foreground">{info.deliveryAddress}</span>
              </p>
            ) : null}
            {info.salesRepName ? (
              <PlacedByRow name={info.salesRepName} phone={info.salesRepPhone} role={placerRole} compact />
            ) : (
              <p className="text-xs text-muted-foreground">{channel}</p>
            )}
          </div>
          {showPdfLink && info.sourcePdfUrl ? (
            <Button type="button" size="sm" variant="outline" className="h-8 shrink-0" asChild>
              <a href={info.sourcePdfUrl} target="_blank" rel="noopener noreferrer">
                <Icons.FileText className="mr-1.5 h-3.5 w-3.5" />
                View PDF
              </a>
            </Button>
          ) : null}
        </div>
        {showPdfPreview && info.sourcePdfUrl ? (
          <div className={cn("mt-3", pdfFill && "flex min-h-0 flex-1 flex-col")}>
            <OdaflowPdfPreview
              url={info.sourcePdfUrl}
              title={`Original SFA order — ${title}`}
              defaultExpanded={pdfPreviewDefaultExpanded}
              fill={pdfFill}
              className={pdfFill ? "min-h-0 flex-1 border-0 pt-0" : undefined}
            />
          </div>
        ) : null}
      </div>
    );
  }

  const details = (
    <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">Order type</p>
            <p className="font-medium">{title}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">SFA buyer type</p>
            <p className="font-medium">{odaflowBuyerTypeLabel(info.odaflowChannel)}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{odaflowBuyerTypeHint(info.odaflowChannel)}</p>
          </div>
          {info.sfaCustomerName ? (
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground">SFA customer</p>
              <p className="font-medium">{info.sfaCustomerName}</p>
            </div>
          ) : null}
          {info.deliveryAddress ? (
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground">Deliver to</p>
              <p className="font-medium">{info.deliveryAddress}</p>
            </div>
          ) : null}
          {channel ? (
            <div>
              <p className="text-xs text-muted-foreground">Channel</p>
              <p className="font-medium">{channel}</p>
            </div>
          ) : null}
          {info.externalOrderId ? (
            <div>
              <p className="text-xs text-muted-foreground">SFA order ID</p>
              <p className="font-medium font-mono text-xs break-all">{info.externalOrderId}</p>
            </div>
          ) : null}
        </div>

        {info.salesRepName ? (
          <div className="rounded-md border border-sky-200/60 bg-white/60 px-3 py-2 dark:border-sky-900/40 dark:bg-sky-950/20">
            <PlacedByRow name={info.salesRepName} phone={info.salesRepPhone} role={placerRole} />
          </div>
        ) : null}

        {info.sourcePdfUrl ? (
          pdfInAttachments ? (
            <p className="text-xs text-muted-foreground border-t border-sky-200/60 pt-2 dark:border-sky-900/40">
              The original order PDF is in the Attachments tab.
            </p>
          ) : showPdfPreview ? (
            <OdaflowPdfPreview
              url={info.sourcePdfUrl}
              title={`Original SFA order — ${title}`}
              defaultExpanded={pdfPreviewDefaultExpanded}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-sky-200/60 dark:border-sky-900/40">
              <p className="text-xs text-muted-foreground flex-1 min-w-[12rem]">
                Confirm the original SFA order PDF before posting — quantities and customer details should match.
              </p>
              <Button type="button" size="sm" variant="default" asChild>
                <a href={info.sourcePdfUrl} target="_blank" rel="noopener noreferrer">
                  <Icons.ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                  Preview original PDF
                </a>
              </Button>
            </div>
          )
        ) : (
          <p className="text-xs text-muted-foreground border-t border-sky-200/60 dark:border-sky-900/40 pt-2">
            No PDF was attached from Odaflow for this order.
          </p>
        )}
    </>
  );

  if (bare) return <div className={cn("space-y-3 text-sm", className)}>{details}</div>;

  return (
    <Card className={cn("border-sky-200/80 bg-sky-50/50 dark:border-sky-900/50 dark:bg-sky-950/20", className)}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Icons.ShoppingBag className="h-4 w-4 text-sky-700 dark:text-sky-300" />
            Odaflow SFA order
          </CardTitle>
          <BuyerTypeBadge channel={info.odaflowChannel} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {details}
      </CardContent>
    </Card>
  );
}
