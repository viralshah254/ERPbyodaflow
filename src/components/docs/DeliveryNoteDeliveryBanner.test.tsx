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
vi.mock("@/lib/api/documents", () => ({ downloadDocumentAttachmentApi: vi.fn() }));

const waiting = { onRoute: true, noteId: "ln", pickListNumber: "LDN-0066", salesOrderId: "so", deliveryNoteFirst: true, deliveryNoteNumber: "DN1310" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("asks whether a Naivas edit is the goods received note or a correction", async () => {
  state.mockResolvedValue(waiting);
  const onKind = vi.fn();
  render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" onKind={onKind} />);
  await userEvent.click(await screen.findByRole("radio", { name: /correction: the truck has not left yet/i }));
  expect(onKind).toHaveBeenCalledWith("CORRECTION");

  mark.mockResolvedValue({ ...waiting, deliveredAt: "2026-12-14T08:00:00.000Z", deliveredByName: "Lucy" });
  await userEvent.click(screen.getByRole("radio", { name: /goods received note back/i }));
  expect(mark).toHaveBeenCalledWith("dn");
  expect(await screen.findByText(/by Lucy/)).toBeTruthy();
  expect(onKind).toHaveBeenLastCalledWith(undefined);
});

it("says nothing for a customer who is invoiced first", async () => {
  state.mockResolvedValue({ ...waiting, deliveryNoteFirst: false });
  const { container } = render(<DeliveryNoteDeliveryBanner deliveryNoteId="dn" />);
  await vi.waitFor(() => expect(state).toHaveBeenCalled());
  expect(container.textContent).toBe("");
});
