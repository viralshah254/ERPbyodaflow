import * as React from "react";
import { render, cleanup } from "@testing-library/react";
import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), create: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/api/documents", () => ({ fetchInvoiceCorrectionsApi: mocks.fetch, createCorrectedInvoiceApi: mocks.create }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { InvoiceCorrectionsPanel } from "./InvoiceCorrectionsPanel";

const credited = {
  invoiceId: "inv", invoiceNumber: "INV353856", invoiceTotal: 4500, creditedTotal: 4500,
  creditNotes: [{ id: "cn", number: "CN1", total: 4500 }], canCreate: true,
};
afterEach(cleanup);
beforeEach(() => {
  mocks.fetch.mockReset();
  mocks.create.mockReset();
  mocks.push.mockReset();
});

describe("invoice history", () => {
  it("raises a corrected invoice for a fully credited invoice and opens it", async () => {
    mocks.fetch.mockResolvedValue({ items: [credited] });
    mocks.create.mockResolvedValue({ id: "inv2", number: "INV2", status: "DRAFT" });
    render(<InvoiceCorrectionsPanel documentType="sales-order" documentId="so" />);
    await userEvent.click(await screen.findByRole("button", { name: /Create corrected invoice/ }));
    expect(mocks.create).toHaveBeenCalledWith("inv");
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/docs/invoice/inv2/edit"));
  });

  it("shows the corrected invoice instead of the button once it exists", async () => {
    mocks.fetch.mockResolvedValue({ items: [{ ...credited, canCreate: false, corrected: { id: "inv2", number: "INV2", status: "DRAFT" } }] });
    render(<InvoiceCorrectionsPanel documentType="invoice" documentId="inv" />);
    expect(await screen.findByText("INV2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Create corrected invoice/ })).toBeNull();
  });

  it("says why an invoice cannot be raised again yet", async () => {
    mocks.fetch.mockResolvedValue({ items: [{ ...credited, creditedTotal: 1000, canCreate: false, reason: "Invoice INV353856 is credited 1000.00 of 4500.00." }] });
    render(<InvoiceCorrectionsPanel documentType="invoice" documentId="inv" />);
    expect(await screen.findByText(/credited 1000.00 of 4500.00/)).toBeTruthy();
  });

  it("stays hidden for an invoice with no credit notes", async () => {
    mocks.fetch.mockResolvedValue({ items: [{ ...credited, creditNotes: [], creditedTotal: 0, canCreate: false }] });
    const { container } = render(<InvoiceCorrectionsPanel documentType="invoice" documentId="inv" />);
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
