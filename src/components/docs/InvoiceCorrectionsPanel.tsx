"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  createCorrectedInvoiceApi,
  fetchInvoiceCorrectionsApi,
  type InvoiceCorrectionLink,
  type InvoiceCorrectionView,
} from "@/lib/api/documents";
import { formatMoney } from "@/lib/money";

type Props = {
  documentType: "invoice" | "sales-order" | "delivery-note";
  documentId: string;
  currency?: string;
  /** Changes when the document changes, so the panel reloads. */
  refreshKey?: string;
};

const docHref = (type: string, id: string) => `/docs/${type}/${id}`;

/**
 * Invoice history on a sales order, delivery note or invoice: each invoice, the credit notes that cancelled
 * it, and the corrected invoice raised after a full credit. Offers "Create corrected invoice" when allowed.
 */
export function InvoiceCorrectionsPanel({ documentType, documentId, currency = "KES", refreshKey }: Props) {
  const router = useRouter();
  const [items, setItems] = React.useState<InvoiceCorrectionView[] | null>(null);
  const [correctionOf, setCorrectionOf] = React.useState<InvoiceCorrectionLink | undefined>();
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchInvoiceCorrectionsApi(documentType, documentId)
      .then((res) => {
        if (cancelled) return;
        setItems(res.items ?? []);
        setCorrectionOf(res.correctionOf);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [documentType, documentId, refreshKey]);

  const create = async (invoiceId: string) => {
    setBusy(invoiceId);
    try {
      const created = await createCorrectedInvoiceApi(invoiceId);
      toast.success(`Corrected invoice ${created.number} created as a draft. Check the lines, then sign it.`);
      router.push(`/docs/invoice/${created.id}/edit`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the corrected invoice.");
    } finally {
      setBusy(null);
    }
  };

  // Nothing to show: no credit notes, no corrections, and this is not itself a corrected invoice.
  const relevant = (items ?? []).filter((row) => row.creditNotes.length > 0 || row.corrected);
  if (!correctionOf && relevant.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icons.FileClock className="h-4 w-4" />
          Invoice history
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {correctionOf ? (
          <p className="rounded-md border border-sky-500/30 bg-sky-500/5 p-3">
            Corrected invoice for{" "}
            <Link className="font-medium underline" href={docHref("invoice", correctionOf.invoiceId)}>{correctionOf.invoiceNumber}</Link>
            {", credited on "}
            {correctionOf.creditNoteIds.map((id, index) => (
              <React.Fragment key={id}>
                {index > 0 ? ", " : ""}
                <Link className="underline" href={docHref("credit-note", id)}>{correctionOf.creditNoteNumbers[index] ?? id}</Link>
              </React.Fragment>
            ))}
            {correctionOf.deliveryNoteId ? (
              <>
                {". Delivery note "}
                <Link className="underline" href={docHref("delivery-note", correctionOf.deliveryNoteId)}>{correctionOf.deliveryNoteNumber}</Link>
              </>
            ) : null}
            {correctionOf.salesOrderId ? (
              <>
                {", sales order "}
                <Link className="underline" href={docHref("sales-order", correctionOf.salesOrderId)}>{correctionOf.salesOrderNumber}</Link>
              </>
            ) : null}
            .
          </p>
        ) : null}
        {relevant.map((row) => (
          <div key={row.invoiceId} className="space-y-2 rounded-md border p-3" data-testid={`invoice-correction-${row.invoiceNumber}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Link className="font-medium underline" href={docHref("invoice", row.invoiceId)}>{row.invoiceNumber}</Link>
                <span className="text-muted-foreground">
                  {" · "}
                  {formatMoney(row.invoiceTotal, currency)} invoiced, {formatMoney(row.creditedTotal, currency)} credited
                </span>
              </div>
              {row.canCreate ? (
                <Button size="sm" onClick={() => void create(row.invoiceId)} disabled={busy !== null}>
                  {busy === row.invoiceId ? <Icons.Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Icons.FilePlus2 className="mr-1 h-4 w-4" />}
                  Create corrected invoice
                </Button>
              ) : null}
            </div>
            {row.creditNotes.length ? (
              <p className="text-muted-foreground">
                Credit notes:{" "}
                {row.creditNotes.map((credit, index) => (
                  <React.Fragment key={credit.id}>
                    {index > 0 ? ", " : ""}
                    <Link className="underline" href={docHref("credit-note", credit.id)}>{credit.number}</Link>
                    {` (${formatMoney(credit.total, currency)})`}
                  </React.Fragment>
                ))}
              </p>
            ) : null}
            {row.corrected ? (
              <p>
                Invoiced again on{" "}
                <Link className="font-medium underline" href={docHref("invoice", row.corrected.id)}>{row.corrected.number}</Link>
                <span className="text-muted-foreground"> ({row.corrected.status.toLowerCase()})</span>
              </p>
            ) : !row.canCreate && row.reason ? (
              <p className="text-muted-foreground">{row.reason}</p>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
