"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PageLayout } from "@/components/layout/page-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  clearCustomerTaxTagsApi,
  fetchCustomerTaxTagOverridesApi,
  fetchTaxConfigsApi,
  updateTaxConfigApi,
  type CustomerTaxTagOverride,
  type TaxConfigRow,
} from "@/lib/api/pricing";

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function DefaultTaxTagPage() {
  const [tags, setTags] = React.useState<TaxConfigRow[] | null>(null);
  const [overrides, setOverrides] = React.useState<CustomerTaxTagOverride[]>([]);
  const [choice, setChoice] = React.useState("");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const [rows, own] = await Promise.all([fetchTaxConfigsApi(), fetchCustomerTaxTagOverridesApi()]);
      setTags(rows);
      setOverrides(own);
      setPicked([]);
      setChoice(rows.find((t) => t.isDefault)?.id ?? "");
      setError("");
    } catch (e) {
      setError(errorText(e, "Could not load tax tags."));
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const current = tags?.find((t) => t.isDefault);
  const selected = tags?.find((t) => t.id === choice);
  const allPicked = overrides.length > 0 && picked.length === overrides.length;

  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    try {
      toast.success(await action());
      await load();
    } catch (e) {
      toast.error(errorText(e, "Could not save."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageLayout
      title="Default tax tag"
      description="The VAT treatment every customer gets on new sales orders and invoices, unless the customer has a tax tag of their own."
      breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Default tax tag" }]}
    >
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !tags ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Default for all customers</CardTitle>
              <CardDescription>
                Applies to new documents. Documents already made keep their VAT.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="max-w-md space-y-2">
                <Label htmlFor="default-tax-tag">Tax tag</Label>
                <Select value={choice} onValueChange={setChoice}>
                  <SelectTrigger id="default-tax-tag">
                    <SelectValue placeholder="Choose a tax tag" />
                  </SelectTrigger>
                  <SelectContent>
                    {tags
                      .filter((t) => t.isActive || t.isDefault)
                      .map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {selected ? (
                  <p className="text-xs text-muted-foreground">
                    {selected.rate === 0
                      ? "No VAT is added."
                      : selected.pricesAreTaxInclusive
                        ? `Prices already include ${selected.rate}% VAT.`
                        : `${selected.rate}% VAT is added on top of the price.`}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  disabled={busy || !choice || choice === current?.id}
                  onClick={() =>
                    void run(async () => {
                      await updateTaxConfigApi(choice, { isDefault: true });
                      return "Default tax tag saved.";
                    })
                  }
                >
                  Save
                </Button>
                <Link href="/pricing/workspace/tax-tags" className="text-sm text-primary underline-offset-4 hover:underline">
                  Add or edit tax tags
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Customers with their own tax tag ({overrides.length})</CardTitle>
              <CardDescription>
                These customers do not follow the default. Select the ones that should.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {overrides.length === 0 ? (
                <p className="text-sm text-muted-foreground">None. Every customer follows the default.</p>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            aria-label="Select all customers"
                            checked={allPicked}
                            onCheckedChange={(on) => setPicked(on === true ? overrides.map((c) => c.customerId) : [])}
                          />
                        </TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead>Their tax tag</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {overrides.map((c) => (
                        <TableRow key={c.customerId}>
                          <TableCell>
                            <Checkbox
                              aria-label={`Select ${c.name}`}
                              checked={picked.includes(c.customerId)}
                              onCheckedChange={(on) =>
                                setPicked((prev) =>
                                  on === true ? [...prev, c.customerId] : prev.filter((id) => id !== c.customerId)
                                )
                              }
                            />
                          </TableCell>
                          <TableCell>{c.name}</TableCell>
                          <TableCell>{tags.find((t) => t.id === c.taxConfigId)?.name ?? "Deleted tag"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <Button
                    variant="outline"
                    disabled={busy || picked.length === 0}
                    onClick={() =>
                      void run(async () => {
                        const { cleared } = await clearCustomerTaxTagsApi(picked);
                        return `${cleared} customer${cleared === 1 ? "" : "s"} now follow the default.`;
                      })
                    }
                  >
                    Use the default for selected ({picked.length})
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </PageLayout>
  );
}
