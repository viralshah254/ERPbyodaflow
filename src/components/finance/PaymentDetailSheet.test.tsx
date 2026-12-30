// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PaymentDetail } from "@/lib/api/payment-detail";

const api = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), can: true }));
vi.mock("@/lib/api/payment-detail", () => ({ fetchPaymentDetailApi: api.load, savePaymentDetailApi: api.save }));
vi.mock("@/lib/api/treasury-ops", () => ({ fetchBankAccountsApi: async () => [{ id: "b1", name: "KCB" }] }));
vi.mock("@/lib/api/parties", () => ({ fetchPartiesApi: async () => [] }));
vi.mock("@/lib/rbac/use-write-guard", () => ({ useHasPermission: () => api.can }));
import { PaymentDetailSheet } from "./PaymentDetailSheet";

const detail: PaymentDetail = {
  id: "p1", number: "4485", date: "2026-12-23", status: "POSTED", partyId: "c1", partyName: "Zenith", amount: 317251, currency: "KES",
  paymentMethod: "CHEQUE", chequeNumber: "ULN1", bankAccountId: "b1", bankAccountName: "KCB", updatedAt: "u1", fromTally: false, editable: true,
  allocations: [{ documentId: "d1", documentNumber: "CS11024", amount: 317250.78 }],
};
beforeEach(() => { api.can = true; api.save.mockReset().mockResolvedValue(detail); api.load.mockReset().mockResolvedValue(detail); });
afterEach(cleanup);
const open = async (onSaved = vi.fn()) => {
  render(<PaymentDetailSheet side="AR" paymentId="p1" onClose={vi.fn()} onSaved={onSaved} />);
  await screen.findByLabelText("Date");
  return onSaved;
};
const input = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;

it("shows what was keyed and sends only what changed", async () => {
  const onSaved = await open();
  expect(input("Cheque number").value).toBe("ULN1");
  expect(screen.getByText("CS11024")).toBeTruthy();
  const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(input("Method"), { target: { value: "MPESA" } });
  fireEvent.change(input("M-Pesa code"), { target: { value: "ULN1" } });
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(api.save).toHaveBeenCalledWith("AR", "p1", { updatedAt: "u1", paymentMethod: "MPESA", mpesaTransactionNo: "ULN1" });
});

it("locks the book fields on a Tally entry and keeps the details open", async () => {
  api.load.mockResolvedValue({ ...detail, fromTally: true, lockedReason: "This receipt came from Tally." });
  await open();
  expect(screen.getByText(/came from Tally/)).toBeTruthy();
  expect([input("Date").disabled, input(/Amount/).disabled, input("Bank account").disabled]).toEqual([true, true, true]);
  expect([input("Method").disabled, input("Notes").disabled]).toEqual([false, false]);
});

it("is read-only without permission, and keeps the form when a save is refused", async () => {
  api.can = false;
  await open();
  expect(input("Notes").disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  cleanup();
  api.can = true;
  api.save.mockRejectedValue(new Error("Open it again."));
  const onSaved = await open();
  fireEvent.change(input("Notes"), { target: { value: "x" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Open it again.");
  expect(onSaved).not.toHaveBeenCalled();
  expect(input("Notes").value).toBe("x");
});
