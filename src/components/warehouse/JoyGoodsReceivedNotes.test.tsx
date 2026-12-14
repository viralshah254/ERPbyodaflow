import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { JoyGoodsReceivedNote } from "@/lib/api/joy-dispatch";
import { JoyGoodsReceivedNotes } from "./JoyGoodsReceivedNotes";

const upload = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/joy-dispatch", () => ({ uploadJoyGoodsReceivedNote: (...args: unknown[]) => upload(...args) }));
vi.mock("@/lib/api/documents", () => ({ downloadDocumentAttachmentApi: (...args: unknown[]) => download(...args) }));

const kept = (over: Partial<JoyGoodsReceivedNote>): JoyGoodsReceivedNote => ({
  id: "a1", salesOrderId: "so", docType: "delivery-note", docId: "dn", purpose: "FIRST", reference: "4471",
  fileName: "grn.pdf", uploadedAt: "2026-12-14T08:00:00.000Z", ...over,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("uploads a goods received note with its number for the order", async () => {
  const done = vi.fn();
  upload.mockResolvedValue(undefined);
  render(<JoyGoodsReceivedNotes noteId="ln" salesOrderId="so" files={[]} canUpload onUploaded={done} />);
  await userEvent.click(screen.getByRole("button", { name: /upload goods received note/i }));
  await userEvent.type(screen.getByLabelText("Goods received note number"), "4471");
  const file = new File(["%PDF"], "grn.pdf", { type: "application/pdf" });
  await userEvent.upload(screen.getByLabelText("Goods received note file"), file);
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(upload).toHaveBeenCalledWith("ln", { salesOrderId: "so", invoiceId: undefined, reference: "4471", file });
  expect(done).toHaveBeenCalled();
});

it("shows only the files for its document, and downloads them", async () => {
  const files = [kept({}), kept({ id: "a2", docType: "invoice", docId: "inv2", purpose: "SECOND", reference: "4502" })];
  render(<JoyGoodsReceivedNotes noteId="ln" salesOrderId="so" invoiceId="inv2" files={files} canUpload={false} onUploaded={vi.fn()} />);
  expect(screen.queryByText("GRN 4471")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /GRN 4502/ }));
  expect(download).toHaveBeenCalledWith("invoice", "inv2", "a2", "grn.pdf", expect.any(Function));
});
