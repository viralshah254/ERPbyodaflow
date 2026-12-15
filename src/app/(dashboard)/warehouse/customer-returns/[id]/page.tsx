"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AsyncSearchableSelect } from "@/components/ui/async-searchable-select";
import { useCanWriteInventory } from "@/lib/rbac/use-write-guard";
import {
  CUSTOMER_RETURN_STATUS_LABEL,
  fetchCandidateInvoicesApi,
  fetchCustomerReturnApi,
  resendCustomerReturnToSfaApi,
  verifyCustomerReturnApi,
  type CandidateInvoice,
  type CustomerReturnDetail,
  type ReturnCondition,
} from "@/lib/api/customer-returns";
import { fetchAllWarehousesApi, type BackendWarehouse } from "@/lib/api/warehouses";
import { fetchProductsApi } from "@/lib/api/products";
import { fetchPartiesPageApi } from "@/lib/api/parties";
import { kes, RETURN_STATUS_VARIANT } from "@/lib/customer-returns-ui";
import { toast } from "sonner";

type LineInput = {
  receivedQty: string;
  condition: ReturnCondition | "";
  productId: string;
  productLabel?: string;
  unitPrice: string;
  note: string;
};

const CONDITIONS: Array<{ value: ReturnCondition; label: string }> = [
  { value: "GOOD", label: "Good — inspect & resell" },
  { value: "DAMAGED", label: "Damaged" },
  { value: "EXPIRED", label: "Expired" },
];

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

export default function CustomerReturnDetailPage() {
  const { id } = useParams<{ id: string }>();
  const canWrite = useCanWriteInventory();
  const [data, setData] = React.useState<CustomerReturnDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [warehouses, setWarehouses] = React.useState<BackendWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = React.useState("");
  const [partyId, setPartyId] = React.useState("");
  const [partyLabel, setPartyLabel] = React.useState("");
  const [invoices, setInvoices] = React.useState<CandidateInvoice[]>([]);
  const [invoiceId, setInvoiceId] = React.useState("");
  const [lines, setLines] = React.useState<Record<string, LineInput>>({});
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const d = await fetchCustomerReturnApi(id);
      setData(d);
      setPartyId(d.partyId ?? "");
      setPartyLabel(d.party?.name ?? "");
      setInvoiceId(d.invoiceId ?? "");
      setWarehouseId(d.warehouseId ?? "");
      setLines(
        Object.fromEntries(
          d.lines.map((l) => [
            l.lineId,
            {
              receivedQty: l.receivedQty != null ? String(l.receivedQty) : String(l.claimedQty),
              condition: l.condition ?? (/expir/i.test(l.reason ?? "") ? "EXPIRED" : /damag/i.test(l.reason ?? "") ? "DAMAGED" : ""),
              productId: l.productId ?? "",
              productLabel: l.product?.name,
              unitPrice: l.unitPrice != null ? String(l.unitPrice) : "",
              note: l.verificationNote ?? "",
            },
          ]),
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load this return.");
    }
  }, [id]);

  React.useEffect(() => {
    void load();
    void fetchAllWarehousesApi()
      .then((rows) => setWarehouses(rows.filter((w) => (w.status ?? "ACTIVE") === "ACTIVE")))
      .catch(() => undefined);
  }, [load]);

  const awaiting = data?.status === "AWAITING_GOODS";

  React.useEffect(() => {
    if (!awaiting || !canWrite || !partyId) {
      setInvoices([]);
      return;
    }
    let cancelled = false;
    fetchCandidateInvoicesApi(id, partyId)
      .then((r) => {
        if (!cancelled) setInvoices(r.items);
      })
      .catch(() => {
        if (!cancelled) setInvoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [id, partyId, awaiting, canWrite]);

  // Prefer a quarantine / returns store as the default destination.
  React.useEffect(() => {
    if (warehouseId || !warehouses.length || !awaiting) return;
    const quarantine = warehouses.find((w) => w.purpose === "QUARANTINE" || /return|quarant/i.test(w.name));
    if (quarantine) setWarehouseId(quarantine.id);
  }, [warehouses, warehouseId, awaiting]);

  const chosenInvoice = invoices.find((i) => i.id === invoiceId) ?? null;
  const setLine = (lineId: string, patch: Partial<LineInput>) =>
    setLines((cur) => ({ ...cur, [lineId]: { ...cur[lineId], ...patch } }));

  const estimate = React.useMemo(() => {
    if (!data) return 0;
    return data.lines.reduce((sum, l) => {
      const input = lines[l.lineId];
      const qty = Number(input?.receivedQty || 0);
      if (!qty) return sum;
      const inv = chosenInvoice?.lines.find((x) => x.productId === (input.productId || l.productId));
      if (inv && inv.quantity > 0) return sum + (inv.amount * qty) / inv.quantity;
      const price = Number(input?.unitPrice || 0);
      return sum + price * qty;
    }, 0);
  }, [data, lines, chosenInvoice]);

  const submit = async () => {
    if (!data) return;
    if (!warehouseId) return toast.error("Choose the warehouse the goods were received into.");
    if (!partyId) return toast.error("Choose the ERP customer.");
    if (data.invoiceRequired && !invoiceId) return toast.error("Choose the original invoice. KRA needs it for the credit note.");
    const payload = data.lines.map((l) => {
      const input = lines[l.lineId];
      const qty = Number(input.receivedQty);
      return {
        lineId: l.lineId,
        receivedQty: Number.isFinite(qty) ? qty : -1,
        condition: input.condition || undefined,
        productId: input.productId || undefined,
        unitPrice: input.unitPrice !== "" ? Number(input.unitPrice) : undefined,
        note: input.note || undefined,
      };
    });
    const bad = payload.find((p) => p.receivedQty < 0);
    if (bad) return toast.error("Enter a received quantity (0 or more) on every line.");
    const nothing = payload.every((p) => p.receivedQty === 0);
    if (nothing && !confirm("Nothing was received. Close this return without a credit note?")) return;
    setSaving(true);
    try {
      const res = await verifyCustomerReturnApi(id, {
        warehouseId,
        partyId,
        invoiceId: invoiceId || null,
        note: note.trim() || undefined,
        lines: payload,
      });
      toast.success(
        res.creditNote
          ? `Goods verified. Credit note ${res.creditNote.number} ${data.creditNoteApprovalRequired ? "sent for approval" : "drafted"}.`
          : "Recorded: nothing received.",
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not verify this return.");
    } finally {
      setSaving(false);
    }
  };

  if (error) {
    return (
      <PageShell>
        <PageHeader title="Customer return" breadcrumbs={[{ label: "Customer returns", href: "/warehouse/customer-returns" }, { label: "Return" }]} />
        <div className="p-6 text-sm text-destructive">{error}</div>
      </PageShell>
    );
  }
  if (!data) {
    return (
      <PageShell>
        <div className="p-6 text-sm text-muted-foreground">Loading…</div>
      </PageShell>
    );
  }

  const editable = awaiting && canWrite;

  return (
    <PageShell>
      <PageHeader
        title={`Return ${data.returnNumber ?? data.odaflowReturnId}`}
        description={`${data.customerName ?? "Customer"} · claimed ${kes(data.claimedValue)}`}
        breadcrumbs={[
          { label: "Warehouse", href: "/warehouse/overview" },
          { label: "Customer returns", href: "/warehouse/customer-returns" },
          { label: data.returnNumber ?? "Return" },
        ]}
        sticky
        actions={<StatusBadge status={data.status} label={CUSTOMER_RETURN_STATUS_LABEL[data.status]} variant={RETURN_STATUS_VARIANT[data.status]} />}
      />
      <div className="space-y-6 p-6 pb-16">
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Approved in the SFA</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <div>
                {data.approvedBy?.name ?? "—"}
                {data.approvedBy?.role ? <span className="text-muted-foreground"> · {data.approvedBy.role}</span> : null}
              </div>
              <div className="text-muted-foreground">{data.approvedAt ? new Date(data.approvedAt).toLocaleString("en-KE") : ""}</div>
              {data.recordedBy?.name ? <div className="text-muted-foreground">Recorded by {data.recordedBy.name}</div> : null}
              {data.reason ? <div>Reason: {data.reason}</div> : null}
              {data.notes ? <div className="text-muted-foreground">{data.notes}</div> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Customer & invoice</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {editable ? (
                <>
                  <div className="space-y-1">
                    <Label>ERP customer</Label>
                    <AsyncSearchableSelect
                      value={partyId}
                      selectedOption={partyId ? { id: partyId, label: partyLabel || partyId } : null}
                      onValueChange={(v) => {
                        setPartyId(v);
                        setInvoiceId("");
                      }}
                      onOptionSelect={(o) => setPartyLabel(o?.label ?? "")}
                      loadOptions={async (q) => {
                        const page = await fetchPartiesPageApi({ role: "customer", search: q, limit: 20 });
                        return page.items.map((p) => ({ id: p.id, label: p.name, description: p.code }));
                      }}
                      placeholder={data.customerName ? `Match "${data.customerName}"` : "Choose customer"}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Original invoice{data.invoiceRequired ? "" : " (optional)"}</Label>
                    <select className={selectClass} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} disabled={!partyId}>
                      <option value="">{invoices.length ? "Choose invoice" : partyId ? "No posted invoices with these products" : "Choose the customer first"}</option>
                      {invoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.number} · {new Date(inv.date).toLocaleDateString("en-KE")} · {kes(inv.total)}
                        </option>
                      ))}
                    </select>
                    {data.invoiceNumber ? <p className="text-xs text-muted-foreground">SFA says invoice {data.invoiceNumber}.</p> : null}
                    <p className="text-xs text-muted-foreground">With an invoice, the credit uses the invoiced price and VAT.</p>
                  </div>
                </>
              ) : (
                <>
                  <div>{data.party?.name ?? data.customerName ?? "—"}</div>
                  <div className="text-muted-foreground">
                    Invoice: {data.invoice ? <Link className="underline" href={`/docs/invoice/${data.invoice.id}`}>{data.invoice.number}</Link> : "—"}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Credit</CardTitle>
              <CardDescription>
                {data.creditNoteApprovalRequired ? "Credit notes need approval before posting." : "Credit notes are posted by finance after review."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.creditNote ? (
                <>
                  <Link className="font-medium underline" href={`/docs/credit-note/${data.creditNote.id}`}>
                    {data.creditNote.number}
                  </Link>
                  <div>
                    {kes(data.creditNote.total)} · <StatusBadge status={data.creditNote.status} />
                  </div>
                </>
              ) : (
                <div>{awaiting ? `Estimated ${kes(estimate)}` : "No credit note"}</div>
              )}
              {data.verifiedAt ? (
                <div className="text-muted-foreground">
                  Verified by {data.verifiedByName ?? "—"} on {new Date(data.verifiedAt).toLocaleString("en-KE")}
                  {data.warehouse ? ` into ${data.warehouse.name}` : ""}
                </div>
              ) : null}
              {data.sfaNotify ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  SFA update: {data.sfaNotify.status.toLowerCase()}
                  {data.sfaNotify.status !== "SENT" && canWrite ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs"
                      onClick={async () => {
                        try {
                          await resendCustomerReturnToSfaApi(id);
                          await load();
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : "Could not resend.");
                        }
                      }}
                    >
                      Resend
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {data.cancelledReason ? <div className="text-muted-foreground">{data.cancelledReason}</div> : null}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{editable ? "Count and check the goods" : "Lines"}</CardTitle>
            {editable ? (
              <CardDescription>
                Enter what physically arrived and its condition. Leave 0 for anything that did not come back. You cannot receive more than the SFA approved.
              </CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4 p-0">
            {editable ? (
              <div className="grid gap-3 px-6 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Received into warehouse</Label>
                  <select className={selectClass} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                    <option value="">Choose warehouse</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                        {w.code ? ` (${w.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}
            <Table searchable={false} dataScope="page">
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>SFA reason</TableHead>
                  <TableHead className="text-right">Approved qty</TableHead>
                  <TableHead className="text-right">SFA price</TableHead>
                  <TableHead className="text-right">SFA value</TableHead>
                  <TableHead className="w-28 text-right">Received</TableHead>
                  <TableHead className="w-48">Condition</TableHead>
                  {editable && !chosenInvoice ? <TableHead className="w-28 text-right">Credit price</TableHead> : null}
                  <TableHead>Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.lines.map((l) => {
                  const input = lines[l.lineId];
                  const productMissing = !l.productId;
                  return (
                    <TableRow key={l.lineId}>
                      <TableCell className="min-w-56">
                        {editable && productMissing ? (
                          <AsyncSearchableSelect
                            value={input?.productId ?? ""}
                            selectedOption={input?.productId ? { id: input.productId, label: input.productLabel ?? input.productId } : null}
                            onValueChange={(v) => setLine(l.lineId, { productId: v })}
                            onOptionSelect={(o) => setLine(l.lineId, { productLabel: o?.label })}
                            loadOptions={async (q) => {
                              const items = await fetchProductsApi({ search: q, limit: 20 });
                              return items.map((p) => ({ id: p.id, label: p.name, description: p.sku }));
                            }}
                            placeholder={`Match "${l.productName ?? "product"}"`}
                          />
                        ) : (
                          <div>
                            <div className="font-medium">{l.product?.name ?? l.productName ?? "—"}</div>
                            <div className="text-xs text-muted-foreground">
                              {[l.product?.sku ?? l.sku, l.packSize, l.batchNumber ? `batch ${l.batchNumber}` : "", l.expiryDate ? `exp ${new Date(l.expiryDate).toLocaleDateString("en-KE")}` : ""]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>{l.reason ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {l.claimedQty} {l.uom ?? ""}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{kes(l.unitPrice)}</TableCell>
                      <TableCell className="text-right tabular-nums">{kes(l.lineValue)}</TableCell>
                      <TableCell className="text-right">
                        {editable ? (
                          <Input
                            type="number"
                            min={0}
                            max={l.claimedQty}
                            step="any"
                            value={input?.receivedQty ?? ""}
                            onChange={(e) => setLine(l.lineId, { receivedQty: e.target.value })}
                            className="h-9 text-right"
                            aria-label={`Received quantity for ${l.productName ?? l.lineId}`}
                          />
                        ) : (
                          <span className="tabular-nums">{l.receivedQty ?? "—"}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {editable ? (
                          <select
                            className={selectClass}
                            value={input?.condition ?? ""}
                            onChange={(e) => setLine(l.lineId, { condition: e.target.value as ReturnCondition | "" })}
                            aria-label={`Condition for ${l.productName ?? l.lineId}`}
                          >
                            <option value="">Choose…</option>
                            {CONDITIONS.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          (CONDITIONS.find((c) => c.value === l.condition)?.label ?? "—")
                        )}
                      </TableCell>
                      {editable && !chosenInvoice ? (
                        <TableCell className="text-right">
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            value={input?.unitPrice ?? ""}
                            onChange={(e) => setLine(l.lineId, { unitPrice: e.target.value })}
                            className="h-9 text-right"
                            aria-label={`Credit unit price for ${l.productName ?? l.lineId}`}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className="min-w-40">
                        {editable ? (
                          <Input value={input?.note ?? ""} onChange={(e) => setLine(l.lineId, { note: e.target.value })} className="h-9" placeholder="Optional" />
                        ) : (
                          (l.verificationNote ?? "")
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {editable ? (
              <div className="space-y-3 px-6 pb-6">
                <div className="space-y-1">
                  <Label>Verification note (optional)</Label>
                  <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the approver should know" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-muted-foreground">Credit estimate: {kes(estimate)}</div>
                  <Button onClick={() => void submit()} disabled={saving}>
                    {saving ? "Saving…" : data.creditNoteApprovalRequired ? "Verify goods & send credit for approval" : "Verify goods & draft credit note"}
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {data.photos?.some((src) => /^https?:\/\//i.test(src)) ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Photos from the field</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              {data.photos.filter((src) => /^https?:\/\//i.test(src)).map((src) => (
                <a key={src} href={src} target="_blank" rel="noreferrer noopener">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="Return evidence" className="h-28 w-28 rounded border object-cover" />
                </a>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </PageShell>
  );
}
