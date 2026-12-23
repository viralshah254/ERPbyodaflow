"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { DocumentStatusActor } from "@/lib/types/documents";
import { UserRound } from "lucide-react";

const ROLE_LABEL: Record<string, string> = {
  drafted: "Drafted by",
  submitted: "Submitted by",
  approved: "Approved by",
  posted: "Posted by",
  cancelled: "Cancelled by",
  reversed: "Reversed by",
  updated: "Last updated by",
};

type StatusTone = "neutral" | "success" | "warning" | "danger" | "info";

function statusTone(status: string): StatusTone {
  const s = status.toUpperCase();
  if (["APPROVED", "POSTED", "FULFILLED", "DELIVERED", "PAID", "CLOSED", "COMPLETED"].includes(s)) return "success";
  if (["PENDING_APPROVAL", "PROCESSING", "PARTIALLY_FULFILLED", "PARTIAL", "SUBMITTED"].includes(s)) return "warning";
  if (["CANCELLED", "REJECTED", "REVERSED", "VOID"].includes(s)) return "danger";
  if (s === "DRAFT") return "neutral";
  return "info";
}

const PILL_TONE: Record<StatusTone, string> = {
  neutral: "border-border bg-muted/60 text-muted-foreground",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  info: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
};

const DOT_TONE: Record<StatusTone, string> = {
  neutral: "bg-muted-foreground/60",
  success: "bg-emerald-500",
  warning: "bg-amber-500 animate-pulse",
  danger: "bg-destructive",
  info: "bg-sky-500",
};

interface DocumentStatusBarProps {
  status: string;
  className?: string;
  /** When set, shows e.g. "Approved by Jane Doe" next to the status. */
  statusActor?: DocumentStatusActor | null;
  /** Creator display name — shown as a badge when status is past draft. */
  createdByName?: string | null;
}

/** Status pill with who moved it there; sits beside the document title. */
export function DocumentStatusBar({
  status,
  statusActor,
  createdByName,
  className,
}: DocumentStatusBarProps) {
  const actorLabel =
    statusActor?.name && statusActor.role
      ? `${ROLE_LABEL[statusActor.role] ?? "By"} ${statusActor.name}`
      : null;
  const showCreatedBadge =
    !!createdByName?.trim() &&
    status !== "DRAFT" &&
    !(statusActor?.role === "drafted" && statusActor.name === createdByName);
  const tone = statusTone(status);

  return (
    <div data-guide-status className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
          PILL_TONE[tone]
        )}
        aria-label={`Status ${status.replace(/_/g, " ")}`}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", DOT_TONE[tone])} aria-hidden />
        {status.replace(/_/g, " ")}
      </span>
      {actorLabel && <span className="text-muted-foreground">{actorLabel}</span>}
      {showCreatedBadge && (
        <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[11px] font-normal normal-case tracking-normal">
          <UserRound className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
          Created by {createdByName}
        </Badge>
      )}
    </div>
  );
}
