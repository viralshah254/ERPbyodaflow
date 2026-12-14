import * as React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { BatchAllocationBoard } from "./BatchAllocationBoard";
import { allocateArPaymentApi, fetchArOpenItemsApi, fetchBatchPaymentsApi } from "@/lib/api/payments";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: any) => <a href={href}>{children}</a> }));
vi.mock("@/lib/org/useBaseCurrency", () => ({ useBaseCurrency: () => "KES" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/api/payments", () => ({
  allocateArPaymentApi: vi.fn(),
  allocateApPaymentApi: vi.fn(),
  fetchArOpenItemsApi: vi.fn(),
  fetchApReceiptItemsApi: vi.fn(),
  fetchBatchPaymentsApi: vi.fn(),
}));

const line = (id: string, partyId: string, partyName: string, amount: number, openAmount = amount) => ({
  id,
  number: `RCPT-${id}`,
  type: "AR_RECEIPT",
  date: "2026-12-14",
  partyId,
  partyName,
  amount,
  openAmount,
  paymentMethod: "CHEQUE",
  chequeNumber: `CHQ-${id}`,
  allocations: [],
});

const invoice = (id: string, partyId: string, outstanding: number, date = "2026-11-01") => ({
  id,
  number: `INV-${id}`,
  date,
  customerId: partyId,
  customerName: "",
  total: outstanding,
  allocated: 0,
  outstanding,
  status: "OPEN",
  sourceType: "invoice" as const,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchBatchPaymentsApi).mockResolvedValue([
    line("1", "maisha", "MAISHA MART LTD.", 9304),
    line("2", "sayen", "SAYEN INVESTMENTS", 192009),
    { ...line("3", "maisha", "MAISHA MART LTD.", 500), type: "AR_REFUND" },
  ]);
  vi.mocked(fetchArOpenItemsApi).mockImplementation(async (partyId: string) => ({
    invoices: partyId === "maisha" ? [invoice("a", "maisha", 5000), invoice("b", "maisha", 8000, "2026-11-20")] : [invoice("c", "sayen", 200000)],
    creditNotes: [],
  }));
  vi.mocked(allocateArPaymentApi).mockResolvedValue();
});

it("allocates a selected receipt to an invoice, saves it, and moves to the next customer", async () => {
  render(<BatchAllocationBoard batchNumber="RB-1" />);
  expect(await screen.findByText("INV-a")).toBeInTheDocument();
  expect(screen.getByText(/Customer 1 of 2/)).toBeInTheDocument();
  // Refund lines are not allocatable.
  expect(screen.queryByText("RCPT-3")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /RCPT-1/, pressed: false }));
  fireEvent.click(screen.getAllByRole("button", { name: "Apply selected here" })[0]);
  // Invoice A fully cleared (5,000); the receipt stays selected with 4,304 left — apply the rest to B.
  expect(screen.getByRole("button", { name: /RCPT-1/, pressed: true })).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Apply selected here" })).toHaveLength(1);
  fireEvent.click(screen.getAllByRole("button", { name: "Apply selected here" })[0]);

  fireEvent.click(screen.getByRole("button", { name: "Save allocations" }));
  await waitFor(() =>
    expect(allocateArPaymentApi).toHaveBeenCalledWith("1", [
      { documentId: "a", amount: 5000 },
      { documentId: "b", amount: 4304 },
    ])
  );

  fireEvent.click(screen.getByRole("button", { name: "Next customer" }));
  expect(await screen.findByText("INV-c")).toBeInTheDocument();
  expect(screen.getByText(/Customer 2 of 2/)).toBeInTheDocument();
});

it("shows an empty state when the batch has nothing to allocate", async () => {
  vi.mocked(fetchBatchPaymentsApi).mockResolvedValue([]);
  render(<BatchAllocationBoard batchNumber="RB-EMPTY" />);
  expect(await screen.findByText(/No receipts to allocate in batch RB-EMPTY/)).toBeInTheDocument();
});
