"use client";
import { Table as InteractiveTable } from "@/components/ui/table";


import * as React from "react";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TablePagination } from "@/components/ui/table-pagination";
import {
  confirmMultichainLinkApi,
  fetchMultichainPreviewApi,
  type MultichainPreviewParty,
  type MultichainPreviewRow,
  type MultichainPreviewStatus,
} from "@/lib/api/odaflow-integration";

const STATUS_LABEL: Record<MultichainPreviewStatus, string> = {
  mapped: "Mapped",
  suggested: "Suggested",
  ambiguous: "Ambiguous",
  unmatched_sfa: "Unmatched SFA",
  unmatched_erp: "Unmatched ERP",
};

function statusVariant(status: MultichainPreviewStatus): "default" | "secondary" | "outline" | "destructive" {
  if (status === "mapped") return "default";
  if (status === "suggested") return "secondary";
  if (status === "ambiguous") return "destructive";
  return "outline";
}

const PAGE_SIZE_OPTIONS = [20, 50, 100];

function rowKey(row: MultichainPreviewRow, index: number) {
  return row.sfa?.id ?? row.erp?.id ?? `row-${index}`;
}

export function OdaflowMultichainMappingBoard({
  canSave,
  reviewOnly = false,
  onChanged,
}: {
  canSave: boolean;
  /** Customers tab: suggested, unmatched, and ambiguous chains only. */
  reviewOnly?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = React.useState<MultichainPreviewRow[]>([]);
  const [erpParties, setErpParties] = React.useState<MultichainPreviewParty[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  const [skipped, setSkipped] = React.useState<Set<string>>(new Set());
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  const [query, setQuery] = React.useState("");
  const [pageOffset, setPageOffset] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(PAGE_SIZE_OPTIONS[0]);

  /** After a confirm the table stays up, on the same page, while it reloads. */
  const loadPreview = React.useCallback(async (opts?: { keepTable?: boolean }) => {
    if (!opts?.keepTable) setLoading(true);
    try {
      const data = await fetchMultichainPreviewApi();
      setRows(data.rows);
      setErpParties(data.erpParties);
      const nextPicked: Record<string, string> = {};
      for (const row of data.rows) {
        if (row.sfa?.id && row.erp?.id) nextPicked[row.sfa.id] = row.erp.id;
      }
      setPicked(nextPicked);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load Multichain preview");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  // One shared list for every row. A plain <select> per row drew customers × supermarkets
  // options (1.4 million for Joy) and froze the browser (30 Dec 2026).
  const partyOptions = React.useMemo(
    () => erpParties.map((party) => ({ id: party.id, label: party.code ? `${party.name} (${party.code})` : party.name })),
    [erpParties]
  );

  const reviewRows = React.useMemo(
    () =>
      rows
        .map((row, index) => ({ row, key: rowKey(row, index) }))
        .filter(({ row, key }) => {
          if (skipped.has(key)) return false;
          if (!reviewOnly) return true;
          return row.status === "suggested" || row.status === "ambiguous" || row.status === "unmatched_sfa";
        }),
    [rows, skipped, reviewOnly]
  );
  const matchingRows = React.useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return reviewRows;
    return reviewRows.filter(({ row }) =>
      [row.sfa?.name, row.sfa?.code, row.erp?.name, row.erp?.code, STATUS_LABEL[row.status]]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(text)
    );
  }, [reviewRows, query]);
  // Confirming or skipping the last row of the last page falls back to the page before it.
  const offset = Math.min(pageOffset, Math.max(0, Math.ceil(matchingRows.length / pageSize) - 1) * pageSize);
  const pageRows = matchingRows.slice(offset, offset + pageSize);

  const handleConfirm = async (row: MultichainPreviewRow, key: string) => {
    const sfaId = row.sfa?.id;
    if (!sfaId) return;
    const erpPartyId = picked[sfaId] || row.erp?.id;
    if (!erpPartyId) {
      toast.error("Choose an ERP Multichain party first.");
      return;
    }
    setBusyKey(key);
    try {
      await confirmMultichainLinkApi({ sfaSupermarketId: sfaId, erpPartyId });
      toast.success(`Mapped ${row.sfa?.name ?? "supermarket"} to the customer master.`);
      await loadPreview({ keepTable: true });
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not confirm mapping");
    } finally {
      setBusyKey(null);
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading Multichain preview…</div>;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {reviewOnly
          ? "Multichain is a customer-master row that matches an SFA supermarket. Confirm a unique name match. Chains with no master customer, or more than one possible name, stay listed here and are not created."
          : "Match SFA supermarket HQs to customers in the master. Suggested matches are not applied until you confirm."}
      </p>
      {reviewRows.length === 0 ? (
        <div className="text-sm text-muted-foreground py-4 text-center">
          {reviewOnly
            ? "No unmatched SFA chains. Confirmed chains are in the list below."
            : "No Multichain HQs to review."}
        </div>
      ) : (
        <div className="space-y-3">
          <Input
            type="search"
            aria-label="Search supermarkets to match"
            placeholder="Search supermarkets to match…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPageOffset(0);
            }}
            className="max-w-sm"
          />
          <InteractiveTable className="w-full text-sm" searchable={false} sortable={false}>
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 pr-4 font-medium text-muted-foreground">SFA supermarket</th>
                <th className="text-left py-2 pr-4 font-medium text-muted-foreground">Customer master</th>
                <th className="text-left py-2 pr-4 font-medium text-muted-foreground">Status</th>
                <th className="text-left py-2 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(({ row, key }) => {
                const sfaId = row.sfa?.id;
                const selected = sfaId ? picked[sfaId] ?? row.erp?.id ?? "" : "";
                return (
                  <tr key={key} className="border-b align-top hover:bg-muted/30">
                    <td className="py-3 pr-4">
                      {row.sfa ? (
                        <div>
                          <div className="font-medium">{row.sfa.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {row.sfa.code ? `${row.sfa.code} · ` : ""}
                            {row.sfa.branchCount} {row.sfa.branchCount === 1 ? "branch" : "branches"}
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 min-w-[16rem]">
                      {row.status === "unmatched_erp" ? (
                        <div>
                          <div className="font-medium">{row.erp?.name}</div>
                          <div className="text-xs text-muted-foreground">{row.erp?.code ?? "No SFA match"}</div>
                        </div>
                      ) : row.status === "mapped" ? (
                        <div>
                          <div className="font-medium">{row.erp?.name}</div>
                          <div className="text-xs text-muted-foreground">{row.erp?.code ?? "—"}</div>
                        </div>
                      ) : (
                        <SearchableSelect
                          className="w-full"
                          value={selected || undefined}
                          disabled={!canSave}
                          onValueChange={(id) => {
                            if (!sfaId) return;
                            setPicked((prev) => ({ ...prev, [sfaId]: id }));
                          }}
                          options={partyOptions}
                          placeholder="Select ERP party…"
                          searchPlaceholder="Search name or code…"
                          emptyMessage="No customer matches."
                          allowClear
                        />
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant={statusVariant(row.status)}>{STATUS_LABEL[row.status]}</Badge>
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-2">
                        {row.sfa && row.status !== "mapped" ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!canSave || busyKey === key}
                            onClick={() => void handleConfirm(row, key)}
                          >
                            {busyKey === key ? (
                              <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : null}
                            Confirm
                          </Button>
                        ) : null}
                        {row.status !== "mapped" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setSkipped((prev) => {
                                const next = new Set(prev);
                                next.add(key);
                                return next;
                              })
                            }
                          >
                            Skip
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </InteractiveTable>
          <TablePagination
            pageOffset={offset}
            pageSize={pageSize}
            itemCount={pageRows.length}
            hasMore={offset + pageRows.length < matchingRows.length}
            totalCount={matchingRows.length}
            entityLabel="supermarkets"
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPageOffset(0);
            }}
            onPrevious={() => setPageOffset(Math.max(0, offset - pageSize))}
            onNext={() => setPageOffset(offset + pageSize)}
          />
        </div>
      )}
    </div>
  );
}
