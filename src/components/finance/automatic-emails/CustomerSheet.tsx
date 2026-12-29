"use client";

import * as React from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveAutoEmailCustomer, type AutoEmailCustomer, type AutoEmailKind } from "@/lib/api/automatic-emails";
import { cadenceLabel, type StatementCadence } from "@/lib/finance/statement-cadence";
import { CadenceFields } from "./CadenceFields";
import { Section, SheetFrame } from "./SettingsSheet";

/** One customer's own schedule and CC. */
export function CustomerSheet({ kind, customer, companyCadence, onSaved, onClose }: { kind: AutoEmailKind; customer: AutoEmailCustomer; companyCadence: StatementCadence; onSaved: () => void; onClose: () => void }) {
  const [own, setOwn] = React.useState(Boolean(customer.cadence));
  const [cadence, setCadence] = React.useState(customer.cadence ?? companyCadence);
  const [cc, setCc] = React.useState(customer.cc.join(", "));
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await saveAutoEmailCustomer(customer.id, { cc, ...(kind === "STATEMENT" ? { cadence: own ? cadence : null } : {}) });
      toast.success(`${customer.name} saved`);
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };
  return (
    <SheetFrame title={customer.name} description={customer.emails.join(", ") || "No email address"} saving={saving} onSave={() => void save()} onClose={onClose}>
      {kind === "STATEMENT" ? (
        <Section title="When to send">
          <label className="flex items-center justify-between gap-4 text-sm">
            <span>
              Own schedule
              <span className="block text-xs text-muted-foreground">Off: same as everyone, {cadenceLabel(companyCadence).toLowerCase()}.</span>
            </span>
            <Switch checked={own} onCheckedChange={setOwn} aria-label="Own schedule" />
          </label>
          {own ? <CadenceFields value={cadence} onChange={setCadence} idPrefix="customer" /> : null}
        </Section>
      ) : null}
      <Section title="CC" hint="Copied on all of this customer's automatic emails, as well as your company CC.">
        <Input aria-label="CC" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="manager@customer.com" />
      </Section>
    </SheetFrame>
  );
}
