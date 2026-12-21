import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { JoyLoadNote } from "@/lib/api/joy-dispatch";
import { JoyTruckSurplusPanel } from "./JoyTruckSurplusPanel";

const account = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/joy-dispatch", () => ({
  accountForJoyLoadSurplus: (...args: unknown[]) => account(...args),
  fetchJoySurplusStores: async () => ({ returnStores: [{ id: "dispatch", name: "DISPATCH" }], damagedStores: [], defaultReturnStoreId: "dispatch" }),
}));

/** LDN-0066: Naivas mandazi cut from 100 to 98 on DN1310 after loading. */
const note = (accounting: JoyLoadNote["accounting"]) => ({
  id: "n66", number: "LDN-0066", truck: "KDR 709U", routeWarehouseId: "route", routeWarehouseName: "LIMURU", status: "INVOICED",
  salesReps: [{ id: "erick", name: "ERICK KINYANJUI NDUNGU" }],
  lines: [{
    productId: "mandazi", sku: "29", name: "JOY SUPER BITES MANDAZI (180 GMS)", orderedQty: 98, loadedQty: 100,
    allocations: [
      { salesOrderId: "so-n", salesOrderNumber: "JSB/476440", customerName: "NAIVAS LIMITED", shipTo: "NAIVAS LIMURU", lineId: "l", orderedQty: 98, invoiceQty: 98, truckCutQty: 2 },
    ],
  }],
  surplusLines: [{ productId: "mandazi", name: "JOY SUPER BITES MANDAZI (180 GMS)", loadedQty: 100, onDocumentsQty: 98, accountedQty: 0, outstandingQty: 2 }],
  surplus: [],
  accounting,
}) as unknown as JoyLoadNote;

afterEach(() => {
  cleanup();
  account.mockReset();
});

it("shows the extra but waits until every order has its signed invoice", () => {
  render(<JoyTruckSurplusPanel canEdit onChanged={async () => {}} note={note({
    ready: false,
    waiting: [{ salesOrderId: "so-q", salesOrderNumber: "JSB/476397", customerName: "QUICKMART", needs: "SIGNED_INVOICE" }],
  })} />);
  expect(screen.getByText(/Accounting starts when every invoice is signed/)).toBeVisible();
  expect(screen.getByText("QUICKMART")).toBeVisible();
  expect(screen.getByText(/2\s+extra/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Account for it" })).toBeNull();
});

it("shows nothing while an order still has no invoice or delivery note: the documents are still being made", () => {
  const { container } = render(<JoyTruckSurplusPanel canEdit onChanged={async () => {}} note={note({
    ready: false,
    waiting: [{ salesOrderId: "so-n", salesOrderNumber: "JSB/476399", customerName: "NAIVAS LIMITED", needs: "DOCUMENTS" }],
  })} />);
  expect(container).toBeEmptyDOMElement();
});

it("invoices the customer a second time for what their goods received note shows they took", async () => {
  account.mockResolvedValue({});
  render(<JoyTruckSurplusPanel canEdit onChanged={async () => {}} note={note({ ready: true, waiting: [] })} />);
  await userEvent.click(screen.getByRole("button", { name: "Account for it" }));
  await userEvent.clear(await screen.findByLabelText("Came back good"));
  await userEvent.type(screen.getByLabelText("Customer took it"), "2");
  expect(screen.getByLabelText("Second invoice to")).toHaveTextContent("NAIVAS LIMITED");
  await userEvent.click(screen.getByRole("button", { name: /Record 2/ }));
  expect(account).toHaveBeenCalledWith("n66", {
    productId: "mandazi",
    reason: undefined,
    entries: [{ outcome: "CUSTOMER_BILLED", quantity: 2, salesOrderId: "so-n" }],
  });
});

it("asks whether the second invoice uses the order's delivery note again or gets a new one, before it is made", async () => {
  account.mockResolvedValue({});
  const withDeliveryNote = {
    ...note({ ready: true, waiting: [] }),
    results: [{ salesOrderId: "so-n", deliveryNoteId: "dn", deliveryNoteNumber: "DN1310", invoiceId: "inv", invoiceNumber: "INV1" }],
  } as unknown as JoyLoadNote;
  render(<JoyTruckSurplusPanel canEdit onChanged={async () => {}} note={withDeliveryNote} />);
  await userEvent.click(screen.getByRole("button", { name: "Account for it" }));
  await userEvent.clear(await screen.findByLabelText("Came back good"));
  await userEvent.type(screen.getByLabelText("Customer took it"), "2");

  expect(screen.getByRole("group", { name: "Delivery note for the second invoice" })).toBeVisible();
  expect(screen.getByRole("button", { name: /Record 2/ })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent(/uses DN1310 again or gets a new delivery note/);
  expect(screen.getByLabelText(/Use DN1310 again/)).not.toBeChecked();

  await userEvent.click(screen.getByLabelText(/Make a new delivery note/));
  await userEvent.click(screen.getByRole("button", { name: /Record 2/ }));
  expect(account).toHaveBeenCalledWith("n66", {
    productId: "mandazi",
    reason: undefined,
    entries: [{ outcome: "CUSTOMER_BILLED", quantity: 2, salesOrderId: "so-n", deliveryNote: "NEW" }],
  });
});
