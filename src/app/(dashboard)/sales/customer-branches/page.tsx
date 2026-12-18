"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { BranchEditorSheet } from "@/components/customers/BranchEditorSheet";
import { CustomerBranchesPanel } from "@/components/customers/CustomerBranchesPanel";
import { fetchBranchCustomersApi, type BranchCustomerRow } from "@/lib/api/party-sites";
import { useCanWriteSales } from "@/lib/rbac/use-write-guard";
import { cn } from "@/lib/utils";
import * as Icons from "lucide-react";
import { toast } from "sonner";

/** Customers that have branches; choosing one shows its branches beside the list. */
export default function CustomerBranchesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const canWrite = useCanWriteSales();
  const selectedId = searchParams.get("customer") ?? "";
  // Opened from an order's Ship to ("Save new branch"): the add form for that customer, name filled in.
  const addRequested = searchParams.get("add") === "1" && Boolean(selectedId);
  const addName = searchParams.get("name") ?? "";
  const [search, setSearch] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [customers, setCustomers] = React.useState<BranchCustomerRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [addingForSelected, setAddingForSelected] = React.useState(addRequested);
  const [panelKey, setPanelKey] = React.useState(0);
  const requestRef = React.useRef(0);

  React.useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = React.useCallback(async () => {
    const request = ++requestRef.current;
    setError(null);
    try {
      const rows = await fetchBranchCustomersApi(query || undefined);
      if (request === requestRef.current) setCustomers(rows);
    } catch (err) {
      if (request !== requestRef.current) return;
      setCustomers([]);
      setError(err instanceof Error ? err.message : "Could not load customers.");
    }
  }, [query]);

  React.useEffect(() => { void load(); }, [load]);

  const select = (partyId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("customer", partyId);
    router.replace(`/sales/customer-branches?${params.toString()}`, { scroll: false });
  };

  const selected = customers?.find((c) => c.partyId === selectedId) ?? null;

  return (
    <PageShell>
      <PageHeader
        title="Branches"
        titleClassName="text-base sm:text-base"
        titleAddon={<span className="text-xs text-muted-foreground">Names saved here are the names every SFA rep sees.</span>}
        dense
        breadcrumbs={[
          { label: "SFA sync", href: "/sales/odaflow-customer-matching" },
          { label: "Branches" },
        ]}
        sticky
        actions={canWrite ? (
          <Button size="sm" title={selected ? `Add a branch to ${selected.name}` : undefined} onClick={() => setAdding(true)}>
            <Icons.Plus className="mr-1 h-4 w-4" />
            Add branch
          </Button>
        ) : undefined}
      />
      <div className="grid gap-4 px-4 pb-8 pt-3 md:grid-cols-[minmax(220px,300px)_1fr]">
        <aside className="space-y-2" aria-label="Customers">
          <Input
            aria-label="Search customers or branches"
            placeholder="Search customer or branch…"
            className="h-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {error ? (
            <div role="alert" className="space-y-2 text-sm">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
            </div>
          ) : customers === null ? (
            <p role="status" className="text-sm text-muted-foreground">Loading customers…</p>
          ) : customers.length === 0 ? (
            <p className="text-sm text-muted-foreground">{query ? "No customer or branch matches." : "No customer has branches yet."}</p>
          ) : (
            <ul className="max-h-[calc(100vh-9rem)] divide-y overflow-y-auto rounded-md border">
              {customers.map((customer) => {
                const active = customer.partyId === selectedId;
                return (
                  <li key={customer.partyId}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => select(customer.partyId)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-muted/60",
                        active && "bg-muted"
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium" title={customer.name}>{customer.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {customer.code ? `${customer.code} · ` : ""}
                          {customer.matchedBranches ? `${customer.matchedBranches} matching branch${customer.matchedBranches === 1 ? "" : "es"}` : customer.supermarket ? "Supermarket" : "Direct"}
                        </span>
                      </span>
                      <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-xs">{customer.branchCount}</Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section aria-label="Branches of the chosen customer" className="min-w-0">
          {selectedId ? (
            <CustomerBranchesPanel
              key={`${selectedId}:${panelKey}`}
              partyId={selectedId}
              canWrite={canWrite}
              embedded
              title={selected ? (
                <h2 className="truncate text-base font-semibold" title={selected.name}>
                  {selected.name}
                  {selected.code ? <span className="ml-2 text-xs font-normal text-muted-foreground">{selected.code}</span> : null}
                </h2>
              ) : null}
            />
          ) : (
            <EmptyState icon="GitBranch" title="Choose a customer" description="Its branches show here, where you can add and rename them." />
          )}
        </section>
      </div>

      <BranchEditorSheet
        open={adding}
        onOpenChange={setAdding}
        site={null}
        partyId={selectedId || undefined}
        onSaved={() => { void load(); setPanelKey((n) => n + 1); }}
      />
      <BranchEditorSheet
        open={addingForSelected && Boolean(selectedId)}
        onOpenChange={(open) => {
          if (open) return;
          setAddingForSelected(false);
          const params = new URLSearchParams(searchParams.toString());
          params.delete("add");
          params.delete("name");
          router.replace(`/sales/customer-branches?${params.toString()}`, { scroll: false });
        }}
        site={null}
        partyId={selectedId}
        initialName={addName}
        onSaved={() => {
          void load();
          setPanelKey((n) => n + 1);
          if (addRequested) toast.success("Branch saved. Go back to the order: it is in the Ship to list now.");
        }}
      />
    </PageShell>
  );
}
