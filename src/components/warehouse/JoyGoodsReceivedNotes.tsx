"use client";

import * as React from "react";
import { toast } from "sonner";
import { FileText, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadDocumentAttachmentApi } from "@/lib/api/documents";
import { uploadJoyGoodsReceivedNote, type JoyGoodsReceivedNote } from "@/lib/api/joy-dispatch";

/**
 * Goods received notes for one order on a pick list (Naivas). Optional, for the record: the first one goes
 * with the delivery note edit that produces the invoice, a later one with the second invoice (invoiceId).
 */
export function JoyGoodsReceivedNotes({
  noteId,
  salesOrderId,
  invoiceId,
  files,
  canUpload,
  onUploaded,
  uploadLabel = "Upload goods received note",
}: {
  noteId: string;
  salesOrderId: string;
  invoiceId?: string;
  files: JoyGoodsReceivedNote[];
  canUpload: boolean;
  onUploaded: () => Promise<void> | void;
  uploadLabel?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [reference, setReference] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const shown = files.filter((row) => row.salesOrderId === salesOrderId && (invoiceId ? row.docId === invoiceId : row.purpose === "FIRST"));

  async function save() {
    if (!file) return;
    setBusy(true);
    try {
      await uploadJoyGoodsReceivedNote(noteId, { salesOrderId, invoiceId, reference, file });
      toast.success("Goods received note kept.");
      setOpen(false);
      setReference("");
      setFile(null);
      await onUploaded();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload the goods received note");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {shown.map((row) => (
        <button
          key={row.id}
          type="button"
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          title={[row.fileName, row.uploadedByName, new Date(row.uploadedAt).toLocaleString()].filter(Boolean).join(" · ")}
          onClick={() => downloadDocumentAttachmentApi(row.docType, row.docId, row.id, row.fileName, (message) => toast.error(message))}
        >
          <FileText className="h-3.5 w-3.5" />
          {row.reference ? `GRN ${row.reference}` : "Goods received note"}
        </button>
      ))}
      {canUpload && !open ? (
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => setOpen(true)}>
          <Upload className="h-3.5 w-3.5" />
          {shown.length ? "Add another" : uploadLabel}
        </Button>
      ) : null}
      {open ? (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <Input
            className="h-7 w-32 text-xs"
            placeholder="GRN number"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            aria-label="Goods received note number"
          />
          <Input
            className="h-7 w-52 text-xs"
            type="file"
            accept="image/*,application/pdf"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            aria-label="Goods received note file"
          />
          <Button size="sm" className="h-7 px-2 text-xs" disabled={!file || busy} onClick={save}>
            {busy ? "Uploading…" : "Save"}
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </span>
      ) : null}
    </span>
  );
}
