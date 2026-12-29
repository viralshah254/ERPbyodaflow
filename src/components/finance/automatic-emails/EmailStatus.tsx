import * as React from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import type { AutoEmailStatus } from "@/lib/api/automatic-emails";

const STATUS: Record<AutoEmailStatus, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  QUEUED: { label: "Waiting", variant: "info" },
  SENDING: { label: "Sending", variant: "info" },
  SENT: { label: "Sent", variant: "success" },
  FAILED: { label: "Not sent", variant: "danger" },
  UNKNOWN: { label: "Check", variant: "warning" },
  SKIPPED: { label: "Skipped", variant: "default" },
};

export function EmailStatus({ status }: { status: AutoEmailStatus }) {
  return <StatusBadge status={status} {...STATUS[status]} />;
}
