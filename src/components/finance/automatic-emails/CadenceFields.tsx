"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CADENCE_PRESETS, nextSendTimes, presetId, sendDay, type StatementCadence } from "@/lib/finance/statement-cadence";
import { cn } from "@/lib/utils";

/** How often, from which day and at what time, with the dates that gives. */
export function CadenceFields({ value, onChange, idPrefix }: { value: StatementCadence; onChange: (next: StatementCadence) => void; idPrefix: string }) {
  const [custom, setCustom] = React.useState(presetId(value) === "custom");
  const chosen = custom ? "custom" : presetId(value);
  const next = nextSendTimes(value, 3);
  const set = (change: Partial<StatementCadence>) => onChange({ ...value, ...change });
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="How often" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[...CADENCE_PRESETS, { id: "custom", label: "Other", unit: "DAY" as const, every: value.unit === "DAY" ? value.every : 10 }].map((preset) => (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={chosen === preset.id}
            onClick={() => {
              setCustom(preset.id === "custom");
              set({ unit: preset.unit, every: preset.every });
            }}
            className={cn(
              "rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              chosen === preset.id ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted/60"
            )}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {custom ? (
        <label className="flex items-center gap-2 text-sm">
          Every
          <Input type="number" min={1} max={366} className="w-20 tabular-nums" value={Number.isFinite(value.every) ? value.every : ""} onChange={(e) => set({ unit: "DAY", every: Math.trunc(e.target.valueAsNumber) })} />
          days
        </label>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-start`}>Starting on</Label>
          <Input id={`${idPrefix}-start`} type="date" value={value.startDate} onChange={(e) => set({ startDate: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-time`}>Time</Label>
          <Input id={`${idPrefix}-time`} type="time" value={value.time} onChange={(e) => set({ time: e.target.value.slice(0, 5) })} />
        </div>
      </div>
      {next.length ? (
        <p className="text-xs text-muted-foreground">
          Next: <span className="text-foreground">{next.map(sendDay).join(" · ")}</span>
        </p>
      ) : null}
    </div>
  );
}
