"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { fetchSfaSalesReps, updateSfaSalesRepTill, type SfaSalesRep } from "@/lib/api/sfa-sales-reps";

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function SfaSalesRepTillsPanel({ canWrite }: { canWrite: boolean }) {
  const [reps, setReps] = React.useState<SfaSalesRep[]>([]);
  const [query, setQuery] = React.useState("");
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(true);
  const [savingId, setSavingId] = React.useState<string | null>(null);

  const load = React.useCallback(async (q = "") => {
    setLoading(true);
    try {
      const data = await fetchSfaSalesReps(q);
      setReps(data.reps);
      setDrafts(Object.fromEntries(data.reps.map((rep) => [rep.id, rep.tillNumber ?? ""])));
    } catch (error) {
      toast.error(errorText(error, "Could not load sales reps from OdaFlow SFA."));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const save = async (rep: SfaSalesRep) => {
    const next = (drafts[rep.id] ?? "").trim();
    if (next && !/^\d{3,20}$/.test(next)) {
      toast.error("Enter a numeric M-Pesa till number (3–20 digits).");
      return;
    }
    if ((rep.tillNumber ?? "") === next) {
      toast.message("Till is already up to date.");
      return;
    }
    setSavingId(rep.id);
    try {
      const updated = await updateSfaSalesRepTill(rep.id, next || null);
      setReps((rows) => rows.map((row) => (row.id === updated.id ? updated : row)));
      setDrafts((current) => ({ ...current, [updated.id]: updated.tillNumber ?? "" }));
      toast.success(updated.tillNumber
        ? `Till ${updated.tillNumber} saved on ${updated.name}.`
        : `Till cleared on ${updated.name}.`);
    } catch (error) {
      toast.error(errorText(error, "Could not save the till on the sales rep."));
    } finally {
      setSavingId(null);
    }
  };

  const columns = [
    {
      id: "name",
      header: "Sales rep",
      sticky: true,
      accessor: (rep: SfaSalesRep) => (
        <div className="min-w-0">
          <div className="font-medium">{rep.name}</div>
          <div className="text-xs text-muted-foreground">
            {[rep.phone, rep.areaName].filter(Boolean).join(" · ") || "SFA sales rep"}
          </div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      accessor: (rep: SfaSalesRep) => (
        <span className={rep.isActive === false ? "text-muted-foreground" : undefined}>
          {rep.isActive === false ? "Inactive" : rep.tillNumber ? "Till set" : "Needs till"}
        </span>
      ),
    },
    {
      id: "till",
      header: "M-Pesa till",
      accessor: (rep: SfaSalesRep) => (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={`Till for ${rep.name}`}
            inputMode="numeric"
            className="w-36"
            value={drafts[rep.id] ?? ""}
            disabled={!canWrite || savingId === rep.id}
            placeholder="e.g. 9605751"
            onChange={(e) => setDrafts((current) => ({ ...current, [rep.id]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save(rep);
              }
            }}
          />
          {canWrite && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={savingId === rep.id || (drafts[rep.id] ?? "") === (rep.tillNumber ?? "")}
              onClick={() => void save(rep)}
            >
              {savingId === rep.id ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[12rem] flex-1 space-y-1">
          <label htmlFor="sfa-rep-till-search" className="text-sm font-medium">Search</label>
          <Input
            id="sfa-rep-till-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or phone"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void load(query);
              }
            }}
          />
        </div>
        <Button type="button" variant="outline" disabled={loading} onClick={() => void load(query)}>
          {loading ? "Loading…" : "Find"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Tills are saved on the sales rep in OdaFlow SFA. The next sales order selection will load with the till already set.
      </p>
      <DataTable
        data={reps}
        columns={columns}
        emptyMessage={loading ? "Loading sales reps…" : "No SFA sales reps match."}
        scrollMode="natural"
        size="comfortable"
      />
    </div>
  );
}
