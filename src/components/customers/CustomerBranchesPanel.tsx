"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { fetchPartySitesApi, type PartySiteRow } from "@/lib/api/party-sites";
import { BranchEditorSheet, branchAddressText } from "./BranchEditorSheet";
import { BranchesTable } from "./BranchesTable";
import * as Icons from "lucide-react";

type Props = { partyId: string; canWrite: boolean };

/**
 * Delivery branches of one customer. Adding or renaming one here updates the
 * supermarket's branch in SFA (one shared master), so reps see the same name.
 */
export function CustomerBranchesPanel({ partyId, canWrite }: Props) {
  const [sites, setSites] = React.useState<PartySiteRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [editor, setEditor] = React.useState<{ site: PartySiteRow | null } | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const page = await fetchPartySitesApi({ partyId, limit: 2000, withDetails: true });
      setSites(page.items);
    } catch (err) {
      setSites([]);
      setError(err instanceof Error ? err.message : "Could not load branches.");
    }
  }, [partyId]);

  React.useEffect(() => {
    setSites(null);
    void load();
  }, [load]);

  const visible = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = [...(sites ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return rows;
    return rows.filter((s) => [s.name, s.code, s.phone, branchAddressText(s)].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [sites, search]);

  return (
    <section className="space-y-4" aria-label="Branches">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Branches</h2>
          <p className="text-sm text-muted-foreground">
            Delivery branches of this customer. Names saved here are the names SFA reps see. Invoices stay on this customer.
          </p>
        </div>
        {canWrite ? (
          <Button onClick={() => setEditor({ site: null })}>
            <Icons.Plus className="mr-1.5 h-4 w-4" />
            Add branch
          </Button>
        ) : null}
      </div>

      <Input
        aria-label="Search branches"
        placeholder="Search name, code, address, phone…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-md"
      />

      {error ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load()}>Retry branches</Button>
        </div>
      ) : sites === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading branches…</p>
      ) : visible.length === 0 ? (
        <EmptyState
          icon="GitBranch"
          title={sites.length === 0 ? "No branches yet" : "No matching branches"}
          description={sites.length === 0 ? "Add the places this customer takes deliveries." : "Try a different search."}
          action={sites.length === 0 && canWrite ? { label: "Add branch", onClick: () => setEditor({ site: null }) } : undefined}
        />
      ) : (
        <BranchesTable rows={visible} canWrite={canWrite} onEdit={(site) => setEditor({ site })} onChanged={() => void load()} />
      )}

      <BranchEditorSheet
        open={editor !== null}
        onOpenChange={(open) => { if (!open) setEditor(null); }}
        site={editor?.site ?? null}
        partyId={partyId}
        onSaved={() => void load()}
      />
    </section>
  );
}
