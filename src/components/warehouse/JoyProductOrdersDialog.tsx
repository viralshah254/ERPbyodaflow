"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchJoyProductOrders,
  setJoyOrderLineQuantity,
  type JoyProductOrderSortBy,
  type JoyProductOrderSortDir,
} from "@/lib/api/joy-dispatch";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export type ProductOrderPreview = {
  salesOrderId: string;
  number: string;
  customer: string;
  shipTo?: string;
  salesRep?: string;
  lineId: string;
  quantity: number;
  locked: boolean;
  lockReason?: string;
};

export type JoyProductOrdersSource =
  | { kind: "note"; noteId: string; productId: string }
  | { kind: "waiting"; warehouseId: string; sourceWarehouseId?: string; productId: string };

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function SortArrows({
  label,
  field,
  sortBy,
  sortDir,
  onSort,
}: {
  label: string;
  field: JoyProductOrderSortBy;
  sortBy: JoyProductOrderSortBy;
  sortDir: JoyProductOrderSortDir;
  onSort: (field: JoyProductOrderSortBy, dir: JoyProductOrderSortDir) => void;
}) {
  const active = sortBy === field;
  return (
    <th className="px-3 py-2 font-medium first:px-5" aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
      <div className="inline-flex items-center gap-1">
        <span>{label}</span>
        <span className="inline-flex flex-col">
          <button
            type="button"
            className={cn(
              "-mb-0.5 rounded p-0.5 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active && sortDir === "asc" ? "text-foreground" : "text-muted-foreground/50",
            )}
            aria-label={`Sort ${label} A to Z`}
            onClick={() => onSort(field, "asc")}
          >
            <ArrowUp className="size-3" aria-hidden />
          </button>
          <button
            type="button"
            className={cn(
              "-mt-0.5 rounded p-0.5 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active && sortDir === "desc" ? "text-foreground" : "text-muted-foreground/50",
            )}
            aria-label={`Sort ${label} Z to A`}
            onClick={() => onSort(field, "desc")}
          >
            <ArrowDown className="size-3" aria-hidden />
          </button>
        </span>
      </div>
    </th>
  );
}

function QuantityEditor({
  row,
  unit,
  disabled,
  onSaved,
}: {
  row: ProductOrderPreview;
  unit?: string;
  disabled: boolean;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = React.useState(String(row.quantity));
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setValue(String(row.quantity));
  }, [row.quantity, row.lineId, row.salesOrderId]);

  const parsed = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(parsed) && parsed >= 0;
  const dirty = valid && Math.abs(parsed - row.quantity) > 0.0001;

  const save = () => {
    if (!valid || !dirty || busy) return;
    setBusy(true);
    void setJoyOrderLineQuantity(row.salesOrderId, row.lineId, parsed)
      .then(async (result) => {
        toast.success(
          result.salesOrderUpdated === false
            ? `${row.number} pick list is now ${parsed} ${unit || "pieces"} (this product is no longer on the sales order).`
            : `${row.number} now has ${parsed} ${unit || "pieces"}.`,
        );
        await onSaved();
      })
      .catch((error) => toast.error(errorMessage(error, "Could not update the quantity")))
      .finally(() => setBusy(false));
  };

  if (disabled) {
    return (
      <div className="text-right">
        <p className="font-medium tabular-nums">{row.quantity} <span className="text-xs font-normal text-muted-foreground">{unit || "pcs"}</span></p>
        {row.lockReason ? <p className="mt-0.5 text-xs text-muted-foreground">{row.lockReason}</p> : null}
      </div>
    );
  }

  return (
    <form
      className="flex items-center justify-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Input
        aria-label={`Quantity for ${row.customer}`}
        inputMode="decimal"
        value={value}
        disabled={busy}
        className="h-8 w-24 text-right tabular-nums"
        onChange={(event) => setValue(event.target.value.replace(/[^\d.]/g, ""))}
      />
      <Button type="submit" size="sm" variant="outline" disabled={!dirty || busy}>
        {busy ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

export function JoyProductOrdersDialog({
  open,
  onOpenChange,
  productName,
  sku,
  unit,
  source,
  canEdit,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productName: string;
  sku?: string;
  unit?: string;
  source: JoyProductOrdersSource | null;
  canEdit: boolean;
  onSaved: () => Promise<void>;
}) {
  const [sortBy, setSortBy] = React.useState<JoyProductOrderSortBy>("customer");
  const [sortDir, setSortDir] = React.useState<JoyProductOrderSortDir>("asc");
  const [orders, setOrders] = React.useState<ProductOrderPreview[]>([]);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (nextSortBy: JoyProductOrderSortBy, nextSortDir: JoyProductOrderSortDir) => {
    if (!source) {
      setOrders([]);
      return;
    }
    setLoading(true);
    try {
      const result = await fetchJoyProductOrders({
        productId: source.productId,
        ...(source.kind === "note"
          ? { noteId: source.noteId }
          : { warehouseId: source.warehouseId, sourceWarehouseId: source.sourceWarehouseId }),
        sortBy: nextSortBy,
        sortDir: nextSortDir,
      });
      setOrders(result.items);
      setSortBy(result.sortBy);
      setSortDir(result.sortDir);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the product orders"));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [source]);

  React.useEffect(() => {
    if (!open || !source) {
      setOrders([]);
      setSortBy("customer");
      setSortDir("asc");
      return;
    }
    void load("customer", "asc");
  }, [open, source, load]);

  const refresh = async () => {
    await onSaved();
    await load(sortBy, sortDir);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex h-[min(92vh,calc(100vh-1.5rem))] w-[min(80rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border bg-background shadow-lg",
          )}
        >
          <div className="border-b px-5 py-4">
            <Dialog.Title className={`text-lg font-semibold leading-snug ${CAPS_ON_PRODUCT_CLASS}`}>
              {productName}
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              {sku ? <span className="font-medium text-foreground">SKU {sku}. </span> : null}
              Each row is a customer who ordered this product. Saving a quantity updates that sales order.
              Until the stock is transferred, it also changes what the transfer moves, and the change is kept on the transfer note.
              Once an invoice or delivery note exists, the quantity stays.
            </Dialog.Description>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {loading && !orders.length ? (
              <p className="px-5 py-8 text-sm text-muted-foreground">Loading orders…</p>
            ) : orders.length ? (
              <table className="w-full min-w-[52rem] text-sm">
                <thead className="sticky top-0 bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <SortArrows
                      label="Customer"
                      field="customer"
                      sortBy={sortBy}
                      sortDir={sortDir}
                      onSort={(field, dir) => void load(field, dir)}
                    />
                    <SortArrows
                      label="Ship to"
                      field="shipTo"
                      sortBy={sortBy}
                      sortDir={sortDir}
                      onSort={(field, dir) => void load(field, dir)}
                    />
                    <th className="px-3 py-2 font-medium">Sales rep</th>
                    <SortArrows
                      label="Sales order"
                      field="salesOrder"
                      sortBy={sortBy}
                      sortDir={sortDir}
                      onSort={(field, dir) => void load(field, dir)}
                    />
                    <th className="px-5 py-2 text-right font-medium">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((row) => (
                    <tr key={`${row.salesOrderId}:${row.lineId}`} className="border-t">
                      <td className="px-5 py-3 font-medium">{row.customer}</td>
                      <td className="max-w-[16rem] px-3 py-3 text-muted-foreground">
                        {row.shipTo?.trim() ? (
                          <span className="block truncate" title={row.shipTo}>
                            {row.shipTo}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-3 text-muted-foreground">{row.salesRep || "—"}</td>
                      <td className="px-3 py-3">
                        <Link
                          className="font-mono font-medium text-primary underline-offset-2 hover:underline"
                          href={`/docs/sales-order/${encodeURIComponent(row.salesOrderId)}`}
                        >
                          {row.number}
                        </Link>
                      </td>
                      <td className="px-5 py-3">
                        <QuantityEditor row={row} unit={unit} disabled={!canEdit || row.locked} onSaved={refresh} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-5 py-8 text-sm text-muted-foreground">No orders include this product.</p>
            )}
          </div>
          <div className="flex justify-end border-t px-5 py-3">
            <Dialog.Close asChild>
              <Button type="button" variant="outline">Close</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
