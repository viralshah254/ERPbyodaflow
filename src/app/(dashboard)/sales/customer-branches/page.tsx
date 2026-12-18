"use client";

import * as React from "react";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { BranchEditorSheet } from "@/components/customers/BranchEditorSheet";
import { BranchesTable } from "@/components/customers/BranchesTable";
import { fetchPartySitesApi, type PartySiteRow } from "@/lib/api/party-sites";
import { useCanWriteSales } from "@/lib/rbac/use-write-guard";
import * as Icons from "lucide-react";

const PAGE_SIZE = 100;

/** Every customer's delivery branches in one place: add, rename, and send to SFA. */
export default function CustomerBranchesPage() {
  const canWrite = useCanWriteSales();
  const [search, setSearch] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [missingOnly, setMissingOnly] = React.useState(false);
  const [rows, setRows] = React.useState<PartySiteRow[] | null>(null);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [editor, setEditor] = React.useState<{ site: PartySiteRow | null } | null>(null);
  const requestRef = React.useRef(0);

  React.useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = React.useCallback(async () => {
    const request = ++requestRef.current;
    setError(null);
    setRows(null);
    try {
      const page = await fetchPartySitesApi({ search: query || undefined, sfaMissing: missingOnly, withDetails: true, limit: PAGE_SIZE });
      if (request !== requestRef.current) return;
      setRows(page.items);
      setNextCursor(page.nextCursor);
    } catch (err) {
      if (request !== requestRef.current) return;
      setRows([]);
      setNextCursor(null);
      setError(err instanceof Error ? err.message : "Could not load branches.");
    }
  }, [query, missingOnly]);

  React.useEffect(() => { void load(); }, [load]);

  const loadMore = async () => {
    if (!nextCursor) return;
    const request = requestRef.current;
    setLoadingMore(true);
    try {
      const page = await fetchPartySitesApi({ search: query || undefined, sfaMissing: missingOnly, withDetails: true, limit: PAGE_SIZE, cursor: nextCursor });
      if (request !== requestRef.current) return;
      setRows((old) => [...(old ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more branches.");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <PageShell>
      <PageHeader
        title="Branches"
        description="Delivery branches of every customer. Supermarket branches are one shared SFA master: names saved here are the names every rep sees."
        breadcrumbs={[
          { label: "SFA sync", href: "/sales/odaflow-customer-matching" },
          { label: "Branches" },
        ]}
        sticky
        actions={canWrite ? (
          <Button onClick={() => setEditor({ site: null })}>
            <Icons.Plus className="mr-1.5 h-4 w-4" />
            Add branch
          </Button>
        ) : undefined}
      />
      <div className="space-y-4 px-6 pb-24 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label="Search branches"
            placeholder="Search branch name, code, address…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md"
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} />
            Only branches not in SFA
          </label>
        </div>

        {error && rows?.length === 0 ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>{error}</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>Retry branches</Button>
          </div>
        ) : rows === null ? (
          <p role="status" className="text-sm text-muted-foreground">Loading branches…</p>
        ) : rows.length === 0 ? (
          <EmptyState
            icon="GitBranch"
            title={missingOnly ? "SFA has every branch" : query ? "No matching branches" : "No branches yet"}
            description={missingOnly ? "Every supermarket branch here is also in SFA." : query ? "Try a different search." : "Add the places your customers take deliveries."}
          />
        ) : (
          <>
            <BranchesTable rows={rows} showCustomer canWrite={canWrite} onEdit={(site) => setEditor({ site })} onChanged={() => void load()} />
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>{rows.length} branch{rows.length === 1 ? "" : "es"} shown</span>
              {nextCursor ? (
                <Button variant="outline" size="sm" disabled={loadingMore} onClick={() => void loadMore()}>
                  {loadingMore ? "Loading…" : "Load more"}
                </Button>
              ) : null}
            </div>
          </>
        )}
      </div>

      <BranchEditorSheet
        open={editor !== null}
        onOpenChange={(open) => { if (!open) setEditor(null); }}
        site={editor?.site ?? null}
        onSaved={() => void load()}
      />
    </PageShell>
  );
}
