import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), convert: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: api.push }) }));
vi.mock("@/lib/api/documents", () => ({ fetchDocumentListPageApi: api.list, fetchDocumentDetailApi: api.detail, convertDocumentApi: api.convert }));
vi.mock("@/lib/api/parties", () => ({ searchPartyLookupPageApi: vi.fn() }));
vi.mock("@/lib/api/lookups", () => ({
  fetchWarehouseOptions: async () => [
    { id: "fg", label: "FG - Finished goods", purpose: "STORAGE", stockDisposition: "USABLE" },
    { id: "rtn", label: "RTN - Returns", purpose: "STORAGE", stockDisposition: "DAMAGED" },
  ],
}));
vi.mock("@/lib/api/returns-policy", () => ({
  fetchReturnsPolicyApi: async () => ({
    reasons: [
      { code: "DAMAGED", label: "Damages", damaged: true, action: "NEVER_RESELL", active: true },
      { code: "ROUTE_ACCOUNT", label: "Account for it on the pick list", active: true },
    ],
  }),
}));
vi.mock("@/components/ui/async-searchable-select", () => ({
  AsyncSearchableSelect: ({ onOptionSelect }: { onOptionSelect: (o: { id: string; label: string }) => void }) => (
    <button type="button" onClick={() => onOptionSelect({ id: "naivas", label: "Naivas" })}>Pick Naivas</button>
  ),
}));
import { CustomerCreditForm } from "./CustomerCreditForm";

beforeEach(() => {
  vi.clearAllMocks();
  api.list.mockResolvedValue({ items: [{ id: "inv", number: "84500", party: "Naivas", date: "2026-12-30", total: 1332.28, currency: "KES" }], hasMore: false });
  api.detail.mockResolvedValue({
    id: "inv", number: "84500", status: "POSTED", currency: "KES",
    lines: [{ id: "l1", productId: "salt", description: "Pink salt", qty: 12, unit: "PCS", amount: 791.52, creditCapacity: { credited: 2, reserved: 0, available: 10 } }],
  });
  api.convert.mockResolvedValue({ id: "cn1" });
});
afterEach(cleanup);

const create = () => screen.getByRole("button", { name: "Create draft credit note" });
async function pickInvoice() {
  render(<CustomerCreditForm />);
  fireEvent.click(screen.getByRole("button", { name: "Pick Naivas" }));
  fireEvent.click(await screen.findByRole("button", { name: /84500/ }));
  await screen.findByLabelText("Quantity Pink salt");
}

describe("CustomerCreditForm", () => {
  it("lists the chosen customer's posted invoices and says what is still missing", async () => {
    render(<CustomerCreditForm />);
    expect(create()).toBeDisabled();
    expect(screen.getByText("To continue, choose the customer and invoice.")).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pick Naivas" }));
    fireEvent.click(await screen.findByRole("button", { name: /84500/ }));
    expect(api.list).toHaveBeenCalledWith("invoice", expect.objectContaining({ partyId: "naivas", status: "POSTED" }));
    expect(await screen.findByText("To continue, enter a quantity, choose the reason.")).toBeInTheDocument();
  });

  it("returns goods: suggests the store for the reason and creates the draft from the invoice", async () => {
    await pickInvoice();
    fireEvent.change(screen.getByLabelText("Quantity Pink salt"), { target: { value: "3" } });
    await screen.findByRole("option", { name: "Damages" });
    expect(screen.queryByRole("option", { name: "Account for it on the pick list" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "DAMAGED" } });
    expect(screen.getByLabelText("Store the goods go to")).toHaveValue("rtn");
    expect(screen.getByText(/197\.88 before VAT/)).toBeInTheDocument();
    fireEvent.click(create());
    await waitFor(() => expect(api.push).toHaveBeenCalledWith("/docs/credit-note/cn1"));
    expect(api.convert).toHaveBeenCalledWith("invoice", "inv", expect.objectContaining({
      targetType: "credit-note", adjustmentEffect: "PHYSICAL_RETURN", returnReason: "DAMAGED", warehouseId: "rtn",
      lines: [{ sourceLineId: "l1", quantity: 3 }],
    }));
  });

  it("credits a price correction without a store", async () => {
    await pickInvoice();
    fireEvent.click(screen.getByRole("button", { name: "Credit everything" }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "PRICE_ONLY" } });
    expect(screen.queryByLabelText("Store the goods go to")).toBeNull();
    fireEvent.click(create());
    await waitFor(() => expect(api.convert).toHaveBeenCalled());
    const payload = api.convert.mock.calls[0]![2];
    expect(payload).toMatchObject({ adjustmentEffect: "PRICE_DECREASE", lines: [{ sourceLineId: "l1", quantity: 10 }] });
    expect(payload).not.toHaveProperty("warehouseId");
  });

  it("stops a quantity above what is left, and shows the server's message", async () => {
    await pickInvoice();
    await screen.findByRole("option", { name: "Damages" });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "DAMAGED" } });
    fireEvent.change(screen.getByLabelText("Quantity Pink salt"), { target: { value: "11" } });
    expect(create()).toBeDisabled();
    expect(screen.getByText("To continue, check the quantity of Pink salt.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Quantity Pink salt"), { target: { value: "1" } });
    api.convert.mockRejectedValue(new Error("Not allowed"));
    fireEvent.click(create());
    expect(await screen.findByRole("alert")).toHaveTextContent("Not allowed");
    expect(create()).toBeEnabled();
  });
});
