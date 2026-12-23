"use client";

import * as React from "react";
import { toast } from "sonner";
import * as Icons from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ITEM_ROLE_STORE_LABELS,
  fetchDefaultWarehousesApi,
  saveDefaultWarehousesApi,
  type DefaultWarehouses,
} from "@/lib/api/default-warehouses";
import { fetchWarehouseOptions, type LookupOption } from "@/lib/api/lookups";
import {
  downloadOpeningStockSheetApi,
  importOpeningStockApi,
  type ImportOpeningStockResult,
} from "@/lib/api/import-export";
import { useHasPermission } from "@/lib/rbac/use-write-guard";

const NONE = "__none";

/**
 * Opening stock in two steps: download an Excel sheet of every product (store pre-filled from the
 * product type's default, with a store dropdown), fill Counted qty, upload it back.
 */
export function OpeningStockPanel({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported?: () => void | Promise<void>;
}) {
  const isAdmin = useHasPermission("admin.settings");
  const [stores, setStores] = React.useState<LookupOption[]>([]);
  const [defaults, setDefaults] = React.useState<DefaultWarehouses>({});
  const [savedDefaults, setSavedDefaults] = React.useState<DefaultWarehouses>({});
  const [savingDefaults, setSavingDefaults] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [result, setResult] = React.useState<ImportOpeningStockResult | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setResult(null);
    void Promise.all([fetchWarehouseOptions(), fetchDefaultWarehousesApi()])
      .then(([opts, current]) => {
        setStores(opts);
        setDefaults(current);
        setSavedDefaults(current);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Stores could not load."));
  }, [open]);

  const dirty = ITEM_ROLE_STORE_LABELS.some(({ role }) => (defaults[role] ?? "") !== (savedDefaults[role] ?? ""));

  const saveDefaults = async () => {
    setSavingDefaults(true);
    try {
      const saved = await saveDefaultWarehousesApi(defaults);
      setDefaults(saved);
      setSavedDefaults(saved);
      toast.success("Default stores saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Default stores could not be saved.");
    } finally {
      setSavingDefaults(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    try {
      await downloadOpeningStockSheetApi((msg) => toast.error(msg || "Sheet could not download."));
    } finally {
      setDownloading(false);
    }
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setResult(null);
    try {
      const res = await importOpeningStockApi(file);
      setResult(res);
      if (res.imported > 0) {
        toast.success(`Opening stock loaded: ${res.imported} line(s)${res.adjustmentNumber ? ` (${res.adjustmentNumber})` : ""}`);
        await onImported?.();
      } else {
        toast.info("Nothing to change: every counted quantity already matches.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Opening stock upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const storeName = (id?: string) => stores.find((s) => s.id === id)?.label;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Opening stock</SheetTitle>
          <SheetDescription>
            Load the stock you have on the shelf today. Download the sheet, fill in what you counted, and upload it.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">Default store per product type</h3>
              <p className="text-xs text-muted-foreground">
                The sheet fills each product&apos;s store from its type. You can still change any row in Excel.
              </p>
            </div>
            {ITEM_ROLE_STORE_LABELS.map(({ role, label }) => (
              <div key={role} className="grid grid-cols-[130px_1fr] items-center gap-3">
                <Label className="text-sm">{label}</Label>
                {isAdmin ? (
                  <Select
                    value={defaults[role] ?? NONE}
                    onValueChange={(v) => setDefaults((d) => ({ ...d, [role]: v === NONE ? undefined : v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="No default" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No default</SelectItem>
                      {stores.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-sm">{storeName(defaults[role]) ?? "No default"}</span>
                )}
              </div>
            ))}
            {isAdmin && (
              <Button size="sm" variant="outline" disabled={!dirty || savingDefaults} onClick={() => void saveDefaults()}>
                {savingDefaults ? "Saving…" : "Save default stores"}
              </Button>
            )}
          </section>

          <section className="space-y-2 border-t pt-5">
            <h3 className="text-sm font-medium">1. Download the sheet</h3>
            <p className="text-xs text-muted-foreground">
              Every product with its code, unit, store and the stock the system holds now. Pick a different store
              from the dropdown if needed. Enter the <span className="font-medium">Counted qty</span>; leave it blank to skip a product.
            </p>
            {dirty && <p className="text-xs text-amber-700">Save the default stores first so the sheet uses them.</p>}
            <Button onClick={() => void download()} disabled={downloading || dirty}>
              <Icons.Download className="mr-2 h-4 w-4" />
              {downloading ? "Preparing…" : "Download Excel sheet"}
            </Button>
          </section>

          <section className="space-y-2 border-t pt-5">
            <h3 className="text-sm font-medium">2. Upload the filled sheet</h3>
            <p className="text-xs text-muted-foreground">
              Stock is set to the counted quantity in that store. Uploading the same sheet again changes nothing.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv"
              className="hidden"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Icons.Upload className="mr-2 h-4 w-4" />
              {uploading ? "Loading…" : "Upload sheet"}
            </Button>
            {result && (
              <div className="rounded-md border p-3 text-sm space-y-1">
                <p>
                  Loaded {result.imported} line(s)
                  {result.adjustmentNumber ? ` as ${result.adjustmentNumber}` : ""}
                  {result.unchanged ? ` · ${result.unchanged} already matched` : ""}
                  {result.skipped?.length ? ` · ${result.skipped.length} skipped` : ""}
                </p>
                {result.skipped?.length ? (
                  <ul className="text-xs text-muted-foreground list-disc pl-4 max-h-40 overflow-y-auto">
                    {result.skipped.map((s) => (
                      <li key={`${s.row}-${s.reason}`}>Row {s.row}: {s.reason}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
