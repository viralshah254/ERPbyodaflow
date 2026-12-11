"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MAX_LENGTH = 40;
const ALLOWED = /^[A-Za-z0-9][A-Za-z0-9/_.-]*$/;

/** Reason a typed invoice number can't be used, or null. The server checks the same rules and that it is unused. */
export function invoiceNumberProblem(value: string): string | null {
  const next = value.trim();
  if (!next) return "Enter an invoice number.";
  if (next.length > MAX_LENGTH) return `Keep it to ${MAX_LENGTH} characters.`;
  if (!ALLOWED.test(next)) return "Use letters, digits and / - _ . only.";
  return null;
}

/** Invoice number, editable while the invoice is a draft. Saved only on Save or Enter, never on blur. */
export function InvoiceNumberField({
  value,
  onSave,
}: {
  value: string;
  onSave: (next: string) => Promise<void>;
}) {
  const [draft, setDraft] = React.useState(value);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setDraft(value);
    setError(null);
  }, [value]);

  const dirty = draft.trim() !== value;

  async function save() {
    if (saving || !dirty) return;
    const problem = invoiceNumberProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(draft.trim());
    } catch (err) {
      setError((err as Error).message || "Could not change the invoice number.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-full min-w-0 space-y-1">
      <Input
        value={draft}
        aria-label="Invoice number"
        aria-invalid={Boolean(error)}
        className="font-mono"
        maxLength={MAX_LENGTH}
        disabled={saving}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void save();
          } else if (event.key === "Escape") {
            setDraft(value);
            setError(null);
          }
        }}
      />
      {dirty || error ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="link" size="sm" className="h-auto p-0" disabled={saving || !dirty} onClick={() => void save()}>
            {saving ? "Saving…" : "Save number"}
          </Button>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-muted-foreground"
            disabled={saving}
            onClick={() => {
              setDraft(value);
              setError(null);
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Can be changed until the invoice is posted.</p>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
