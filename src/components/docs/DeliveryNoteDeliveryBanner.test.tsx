import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { DeliveryNoteDeliveryBanner } from "./DeliveryNoteDeliveryBanner";

const state = vi.hoisted(() => vi.fn());
const mark = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api/joy-dispatch", () => ({
  fetchJoyDeliveryNoteDelivery: (...args: unknown[]) => state(...args),
  markJoyDeliveryNoteDelivered: (...args: unknown[]) => mark(...args),
  uploadJoyGoodsReceivedNote: vi.fn(),
}));
const undo = vi.hoisted(() => vi.fn());
const restore = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/joy-delivery-undo", () => ({
  undoJoyDeliveryNoteDelivered: (...args: unknown[]) => undo(...args),
  restoreJoyDeliveryNoteAsDelivered: (...args: unknown[]) => restore(...args),
}));
vi.mock("@/lib/api/documents", () => ({ downloadDocumentAttachmentApi: vi.fn() }));

const waiting = { onRoute: true, noteId: "ln", pickListNumber: "LDN-0066", salesOrderId: "so", deliveryNoteFirst: true, deliveryNoteNumber: "DN1310" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("keeps Naivas edits normal until Create, then offers the goods received note", async () => {
  state.mockResolvedValue(waiting);
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" onKind={vi.fn()} />);
  expect(await screen.findByText(/use\s+Create on pick list/i)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /goods received note back/i })).toBeNull();
});

it("marks the delivery note delivered when the goods received note is back", async () => {
  state.mockResolvedValue({ ...waiting, stockIssued: true });
  const onKind = vi.fn();
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" onKind={onKind} />);
  mark.mockResolvedValue({ ...waiting, stockIssued: true, deliveredAt: "2026-12-14T08:00:00.000Z", deliveredByName: "Lucy" });
  await userEvent.click(await screen.findByRole("button", { name: /goods received note back/i }));
  expect(mark).toHaveBeenCalledWith("dn");
  expect(await screen.findByText(/by Lucy/)).toBeTruthy();
  expect(onKind).toHaveBeenLastCalledWith(undefined);
});

it("points to a credit note once the invoice is signed", async () => {
  state.mockResolvedValue({ ...waiting, stockIssued: true, invoiceNumber: "INV354172", invoiceLocked: true });
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  expect(await screen.findByText(/make a credit note on INV354172 to the route store/i)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /goods received note back/i })).toBeNull();
});

it("undoes delivered pressed by mistake", async () => {
  state.mockResolvedValue({ ...waiting, stockIssued: true, deliveredAt: "2026-12-15T07:05:06.000Z", deliveredByName: "Valentine" });
  undo.mockResolvedValue({ ...waiting, stockIssued: true });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  await userEvent.click(await screen.findByRole("button", { name: "Undo delivered" }));
  expect(undo).toHaveBeenCalledWith("dn");
  expect(await screen.findByRole("button", { name: /goods received note back/i })).toBeTruthy();
});

it("puts a wrong goods received note edit back to the delivery note as delivered, only before an invoice", async () => {
  const delivered = { ...waiting, stockIssued: true, deliveredAt: "2026-12-21T09:28:37.000Z", deliveredByName: "Lucy" };
  state.mockResolvedValue({ ...delivered, changedSinceDelivered: true });
  restore.mockResolvedValue({ ...delivered, changedSinceDelivered: false });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const onDocumentChanged = vi.fn();
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" onDocumentChanged={onDocumentChanged} />);
  await userEvent.click(await screen.findByRole("button", { name: /back to the delivery note as delivered/i }));
  expect(restore).toHaveBeenCalledWith("dn");
  expect(onDocumentChanged).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /back to the delivery note as delivered/i })).toBeNull();

  cleanup();
  state.mockResolvedValue({ ...delivered, changedSinceDelivered: true, invoiceNumber: "INV1" });
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  expect(await screen.findByRole("button", { name: "Undo delivered" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /back to the delivery note as delivered/i })).toBeNull();
});

it("after Transfer stock, offers no goods received choice and no undo: the delivery note went with the goods", async () => {
  state.mockResolvedValue({ ...waiting, stockIssued: true, stockTransferred: true });
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  expect(await screen.findByText(/went with the goods/i)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /goods received note back/i })).toBeNull();
  cleanup();
  state.mockResolvedValue({ ...waiting, stockIssued: true, stockTransferred: true, deliveredAt: "2026-12-21T09:28:37.000Z" });
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  expect(await screen.findByText(/^Delivered/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Undo delivered" })).toBeNull();
});

it("says nothing for a customer who is invoiced first", async () => {
  state.mockResolvedValue({ ...waiting, deliveryNoteFirst: false });
  const { container } = render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  await vi.waitFor(() => expect(state).toHaveBeenCalled());
  expect(container.textContent).toBe("");
});
