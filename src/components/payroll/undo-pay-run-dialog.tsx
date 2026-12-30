"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { undoPayRunApi } from "@/lib/api/payroll";
import { formatMoney } from "@/lib/money";
import type { PayRun } from "@/lib/payroll/types";

/** A run can be undone at any stage until its payment is recorded. Posted runs also need journal rights. */
export function canUndoPayRun(run: PayRun, permissions: string[], supported: boolean) {
  return supported && run.status !== "CANCELLED" && !run.paymentRef && permissions.includes("finance.approve")
    && (run.status !== "PROCESSED" || permissions.includes("finance.post_journal"));
}

export function UndoPayRunDialog({ run, onClose, onUndone }: { run: PayRun | null; onClose: () => void; onUndone: () => Promise<void> | void }) {
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const runId = run?.id;
  React.useEffect(() => { setReason(""); }, [runId]);
  if (!run) return null;
  const fromHr = run.payrollOrigin !== "ERP";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await undoPayRunApi(run.id, reason.trim());
      toast.success(fromHr ? `${run.number} undone. HR can run this month again in about a minute.` : `${run.number} undone. You can create a new pay run for this month.`);
      onClose();
      await onUndone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not undo this pay run.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-6 shadow-lg">
          <Dialog.Title className="text-lg font-semibold">Undo {run.number}?</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted-foreground">
            {run.month} · net {formatMoney(run.totalNet, run.currency)}. Only undo this if employees have not been paid.
          </Dialog.Description>
          <form onSubmit={submit} className="mt-4 space-y-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>The run is cancelled and kept on record.</li>
              {run.status === "PROCESSED" && <li>A reversing journal is posted, so the ledger returns to where it was.</li>}
              {fromHr
                ? <li>The run is also undone in HR: payslips are withdrawn, and loan repayments and deductions are released. Run payroll again from HR.</li>
                : <li>These employees can be included in a new pay run for the month.</li>}
            </ul>
            <div className="space-y-1">
              <Label htmlFor="undo-reason">Reason</Label>
              <Textarea id="undo-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Keep run</Button>
              <Button type="submit" variant="destructive" disabled={saving || reason.trim().length < 3}>{saving ? "Undoing…" : "Undo run"}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
