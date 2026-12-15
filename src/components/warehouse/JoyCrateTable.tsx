"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import {
  crateRowStamp,
  crateSplit,
  draftForCrate,
  parseCrateDraft,
  sortByJoySku,
  type CrateDraftRow,
} from "@/lib/warehouse/joy-crates";

export type CrateTableRow = CrateDraftRow & {
  sku?: string;
  name: string;
  pieces: number;
  /** Left out for lack of stock; pieces already excludes it. */
  outOfStockQty?: number;
};

export function useCrateDrafts(rows: CrateDraftRow[]) {
  const stamp = crateRowStamp(rows);
  const [stored, setStored] = React.useState(() => ({
    stamp,
    drafts: Object.fromEntries(rows.map((row) => [row.productId, draftForCrate(row)])),
  }));
  let drafts = stored.drafts;
  if (stored.stamp !== stamp) {
    drafts = Object.fromEntries(rows.map((row) => [row.productId, draftForCrate(row)]));
    setStored({ stamp, drafts });
  }
  const setDraft = React.useCallback((productId: string, value: string) => {
    setStored((prev) => ({ ...prev, drafts: { ...prev.drafts, [productId]: value } }));
  }, []);
  return [drafts, setDraft] as const;
}

function crateCells(pieces: number, draft: string): { crates: string; loose: string } | null {
  const parsed = parseCrateDraft(draft);
  const split = parsed.ok ? crateSplit(pieces, parsed.piecesPerCrate) : null;
  if (!split) return null;
  return { crates: String(split.crates), loose: String(split.loose) };
}

export function JoyCrateTable({
  rows,
  drafts,
  editable,
  busy = false,
  onDraft,
  onSaveProducts,
  saveDisabled = false,
  onProduct,
}: {
  rows: CrateTableRow[];
  drafts: Record<string, string>;
  editable: boolean;
  busy?: boolean;
  onDraft: (productId: string, value: string) => void;
  onSaveProducts?: () => void;
  saveDisabled?: boolean;
  onProduct?: (productId: string) => void;
}) {
  const ordered = sortByJoySku(rows);
  let totalPieces = 0;
  let totalCrates = 0;
  for (const row of ordered) {
    totalPieces += row.pieces;
    const packed = crateCells(row.pieces, drafts[row.productId] ?? "");
    if (packed) totalCrates += Number(packed.crates);
  }
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Orders are counted in pieces. Crates use how many pieces fill one crate.
          Clear a box to leave that row blank on the printed pick list, so it can be written by hand.
        </p>
        <p className="text-xs text-muted-foreground">Total is every piece. Crates are full crates. Pcs are the pieces left over.</p>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[48rem] table-fixed text-sm" aria-label="Products to pick">
          <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-16 px-3 py-2 font-medium">SKU</th>
              <th className="px-3 py-2 font-medium">Product</th>
              <th className="w-24 px-3 py-2 text-right font-medium">Total</th>
              <th className="w-20 px-3 py-2 text-right font-medium">Crates</th>
              <th className="w-16 px-3 py-2 text-right font-medium" title="Pieces left over after full crates">Pcs</th>
              <th className="w-32 px-3 py-2 text-right font-medium">Pieces / crate</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((row) => {
              const draft = drafts[row.productId] ?? "";
              const packed = crateCells(row.pieces, draft);
              const invalid = draft.trim() !== "" && !parseCrateDraft(draft).ok;
              return (
                <tr key={row.productId} className="border-t">
                  <td className="px-3 py-1.5 align-top tabular-nums">{row.sku?.trim() || "—"}</td>
                  <td className="break-words px-3 py-1.5 align-top">
                    {onProduct ? (
                      <button
                        type="button"
                        className={`text-left text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary ${CAPS_ON_PRODUCT_CLASS}`}
                        onClick={() => onProduct(row.productId)}
                      >
                        {row.name}
                      </button>
                    ) : (
                      <span className={CAPS_ON_PRODUCT_CLASS}>{row.name}</span>
                    )}
                    {row.outOfStockQty ? (
                      <span className="mt-0.5 block text-xs font-medium text-amber-700 dark:text-amber-400">
                        Out of stock · {row.outOfStockQty} left out
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-1.5 text-right align-top font-medium tabular-nums">{row.pieces}</td>
                  <td className="px-3 py-1.5 text-right align-top font-medium tabular-nums">
                    {packed ? packed.crates : <span className="font-normal text-muted-foreground">—</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right align-top font-medium tabular-nums">
                    {packed ? packed.loose : <span className="font-normal text-muted-foreground">—</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right align-top">
                    {editable ? (
                      <div className="ml-auto w-[4.75rem]">
                        <Input
                          aria-label={`Pieces in one crate for ${row.name}`}
                          inputMode="numeric"
                          value={draft}
                          disabled={busy}
                          placeholder="Skip"
                          title={row.savedPiecesPerCrate ? `Saved on the product: ${row.savedPiecesPerCrate} pieces in a crate` : "No crate size on this product yet"}
                          className="h-8 px-2 text-right tabular-nums"
                          onChange={(event) => onDraft(row.productId, event.target.value.replace(/\D/g, "").slice(0, 4))}
                        />
                        {invalid ? <p className="mt-1 text-[11px] text-destructive">Use 2 or more</p> : null}
                      </div>
                    ) : (
                      <span className="tabular-nums text-muted-foreground">{draft || "Skip"}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {ordered.length ? (
            <tfoot className="border-t-2 bg-muted/30 font-semibold">
              <tr>
                <td className="px-3 py-2" />
                <td className="px-3 py-2">
                  Total ({ordered.length} line{ordered.length === 1 ? "" : "s"})
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{totalPieces.toLocaleString("en-KE")}</td>
                <td className="px-3 py-2 text-right tabular-nums" aria-label="Total crates">
                  {totalCrates.toLocaleString("en-KE")}
                </td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {editable && onSaveProducts ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || saveDisabled}
            title={saveDisabled ? "Change a count to save it on the product." : undefined}
            onClick={onSaveProducts}
          >
            {busy ? "Saving…" : "Save on products"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Saves a changed count on the product for the next load. A cleared box applies only to this pick list.
          </p>
        </div>
      ) : null}
    </div>
  );
}
