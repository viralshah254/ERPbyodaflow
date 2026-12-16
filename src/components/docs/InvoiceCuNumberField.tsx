"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveInvoiceCuNumberApi } from "@/lib/api/documents";
import { toast } from "sonner";

/**
 * The invoice a credit note credits, with its KRA CU number.
 * Invoices signed outside the ERP (Sage history) have none: the user may type it from the printed copy.
 * Optional: only needed when the credit note is sent to KRA (customers without a KRA PIN are not).
 */
export function InvoiceCuNumberField({
  invoice,
  canEdit,
  onSaved,
}: {
  invoice: { id: string; typeKey: string; number: string; cuInvoiceNumber?: string | null };
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [value, setValue] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const cu = invoice.cuInvoiceNumber?.trim();
  const link = (
    <Link className="text-primary underline-offset-2 hover:underline" href={`/docs/${invoice.typeKey}/${invoice.id}`}>
      {invoice.number}
    </Link>
  );
  if (cu) {
    return (
      <div className="flex flex-col">
        {link}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">CU {cu}</span>
      </div>
    );
  }
  if (!canEdit) {
    return (
      <div className="flex flex-col">
        {link}
        <span className="text-xs font-normal text-muted-foreground">No KRA CU number</span>
      </div>
    );
  }
  const save = async () => {
    const text = value.trim();
    if (!text) return;
    setSaving(true);
    try {
      await saveInvoiceCuNumberApi(invoice.id, text);
      toast.success(`CU number saved on ${invoice.number}.`);
      setValue("");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The CU number could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      {link}
      <span className="text-xs font-normal text-muted-foreground">
        No KRA CU number. If this credit note goes to KRA, copy it from the printed invoice. Optional for customers without a KRA PIN.
      </span>
      <form
        className="flex max-w-sm items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="CU invoice number"
          aria-label={`KRA CU number of ${invoice.number}`}
          className="h-8 font-normal"
          inputMode="numeric"
          disabled={saving}
        />
        <Button type="submit" size="sm" variant="outline" disabled={saving || !value.trim()}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </form>
    </div>
  );
}
