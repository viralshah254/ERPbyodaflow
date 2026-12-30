import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CustomerFormSheet } from "./CustomerFormSheet";
import { fetchPartyByIdApi, fetchPartyContactsApi, syncPartyContactsApi, updatePartyApi } from "@/lib/api/parties";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";

vi.mock("@/lib/api/parties", () => ({
  fetchPartyByIdApi: vi.fn(),
  fetchPartyContactsApi: vi.fn(),
  fetchSalesRepsApi: vi.fn().mockResolvedValue([]),
  updatePartyApi: vi.fn().mockResolvedValue({}),
  syncPartyContactsApi: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/api/payment-terms", () => ({ fetchPaymentTermsApi: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/api/pricing", () => ({
  fetchPriceListOptions: vi.fn().mockResolvedValue([]),
  fetchTaxConfigsApi: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/components/location/LocationPickerField", () => ({ LocationPickerField: () => null }));
vi.mock("@/components/parties/KraTaxPinField", () => ({ KraTaxPinField: () => null }));

it.each([
  ["fmcg-manufacturer", "Heet Top Foods customer fixture"],
  ["seafood-distributor", "Seafood customer fixture"],
])("edits multiple contacts and saves billing choices on %s", async (template, name) => {
  vi.clearAllMocks();
  vi.mocked(fetchPartyByIdApi).mockResolvedValue({ id: "customer", name, roles: ["customer"] } as never);
  vi.mocked(fetchPartyContactsApi).mockResolvedValue([
    { id: "ap", partyId: "customer", name: "Accounts Payable", role: "Finance lead", email: "ap@example.test", isPrimary: true, isActive: true, billingEmail: true },
  ]);
  render(<CustomerFormSheet open onOpenChange={vi.fn()} customerId="customer" fmcg={isFmcgOrg(template)} />);
  expect(await screen.findByRole("combobox", { name: /designation/i })).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: /designation/i })).toHaveTextContent("Finance lead");
  expect(screen.getByRole("checkbox", { name: "Use for billing emails" })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Add contact" }));
  fireEvent.click(screen.getAllByRole("combobox", { name: /designation/i })[1]);
  fireEvent.change(screen.getByPlaceholderText("Search or add designation…"), { target: { value: "Buyer" } });
  fireEvent.click(await screen.findByRole("button", { name: "Buyer" }));
  fireEvent.change(screen.getAllByPlaceholderText("email@example.com")[1], { target: { value: "billing@example.test" } });
  fireEvent.click(screen.getAllByRole("checkbox", { name: "Use for billing emails" })[1]);
  fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
  await waitFor(() => expect(syncPartyContactsApi).toHaveBeenCalledWith("customer", [
    expect.objectContaining({ id: "ap", role: "Finance lead", billingEmail: true }),
    expect.objectContaining({ role: "Buyer", email: "billing@example.test", billingEmail: true }),
  ]));
});

it("clears the customer's own email when the contact's email is removed", async () => {
  vi.clearAllMocks();
  vi.mocked(fetchPartyByIdApi).mockResolvedValue({
    id: "customer", name: "Shop", roles: ["customer"], phone: "254700000001", email: "old@example.test", contactPersonLastName: "Old",
  } as never);
  vi.mocked(fetchPartyContactsApi).mockResolvedValue([
    { id: "c", partyId: "customer", name: "Jane", phone: "254700000001", email: "old@example.test", isPrimary: true, isActive: true },
  ]);
  render(<CustomerFormSheet open onOpenChange={vi.fn()} customerId="customer" fmcg={false} />);
  fireEvent.change(await screen.findByDisplayValue("old@example.test"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
  await waitFor(() => expect(updatePartyApi).toHaveBeenCalledWith("customer", expect.objectContaining({
    email: "", contactPersonFirstName: "Jane", contactPersonLastName: "",
  })));
});
