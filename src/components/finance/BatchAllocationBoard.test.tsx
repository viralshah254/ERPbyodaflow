import * as React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { BatchAllocationBoard } from "./BatchAllocationBoard";
import { commitAllocationsApi, fetchAllocationLedgerApi, fetchBatchPaymentsApi, type AllocationLedger } from "@/lib/api/payments";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, href, onClick }: any) => <a href={href} onClick={onClick}>{children}</a> }));
vi.mock("@/lib/org/useBaseCurrency", () => ({ useBaseCurrency: () => "KES" }));
vi.mock("@/lib/format/nairobi-datetime", () => ({ todayNairobiYmd: () => "2026-12-16" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/api/payments", () => ({
  fetchBatchPaymentsApi: vi.fn(),
  fetchAllocationLedgerApi: vi.fn(),
  commitAllocationsApi: vi.fn(),
  searchArCustomerOptionsApi: vi.fn(async () => []),
  searchApSupplierOptionsApi: vi.fn(async () => []),
}));

const line = (id: string, partyId: string, partyName: string, amount: number) => ({
  id,
  number: `RCPT-${id}`,
  type: "AR_RECEIPT",
  date: "2026-12-14",
  partyId,
  partyName,
  amount,
  openAmount: amount,
  allocations: [],
});

const item = (
  id: string,
  code: string,
  balanceType: "DEBIT" | "CREDIT",
  originalAmount: number,
  openAmount = originalAmount,
  extra: Partial<AllocationLedger["items"][number]> = {}
): AllocationLedger["items"][number] => ({
  id,
  sourceType: code === "INV" ? "invoice" : code === "CASH" ? "payment" : "OPENING_BALANCE",
  sourceId: id,
  code,
  balanceType,
  date: "2026-12-01",
  reference: id.toUpperCase(),
  reference2: "",
  description: code === "INV" ? "Sales invoice" : "Receipt",
  originalAmount,
  openAmount,
  status: openAmount === 0 ? "CLOSED" : "OPEN",
  sage: false,
  allocatable: true,
  ...extra,
});

const maisha: AllocationLedger = {
  side: "AR",
  party: { id: "maisha", name: "MAISHA MART LTD." },
  items: [
    item("inv-old", "INV", "DEBIT", 5000),
    item("inv-paid", "INV", "DEBIT", 700, 0),
    item("inv-new", "INV", "DEBIT", 8000),
    item("sage-row", "OB-D", "DEBIT", 900, 0, { sage: true, description: "Journal / opening · Sage" }),
    item("rcpt-old", "CASH", "CREDIT", 700, 0),
    item("rcpt-1", "CASH", "CREDIT", 9304, 9304, { batchNumber: "RB-1" }),
  ],
  links: [{ id: "link-1", payerItemId: "rcpt-old", documentItemId: "inv-paid", amount: 700, date: "2026-12-02", sourceType: "payment_allocation", reversible: true }],
  truncated: false,
};

const row = (text: string, pane: string) => {
  const grid = screen.getByRole("region", { name: pane });
  return within(grid)
    .getAllByRole("row")
    .find((node) => node.textContent?.includes(text))!;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchBatchPaymentsApi).mockResolvedValue([
    line("1", "maisha", "MAISHA MART LTD.", 9304),
    line("2", "sayen", "SAYEN INVESTMENTS", 192009),
    { ...line("3", "maisha", "MAISHA MART LTD.", 500), type: "AR_REFUND" },
  ]);
  vi.mocked(fetchAllocationLedgerApi).mockImplementation(async (_side, partyId) =>
    partyId === "maisha"
      ? maisha
      : { ...maisha, party: { id: "sayen", name: "SAYEN INVESTMENTS" }, items: [item("inv-c", "INV", "DEBIT", 200000)], links: [] }
  );
  vi.mocked(commitAllocationsApi).mockResolvedValue({ allocated: 1, unallocated: 1 });
});

it("shows the whole ledger, settled and Sage rows included, with saved allocations as child lines", async () => {
  render(<BatchAllocationBoard batchNumber="RB-1" />);
  expect(await screen.findByText("INV-OLD")).toBeInTheDocument();
  expect(row("INV-PAID", "Invoices and debits")).toBeDefined();
  expect(screen.getByText("Journal / opening · Sage")).toBeInTheDocument();
  // The old receipt sits under the invoice it paid, and the invoice under the receipt.
  expect(row("RCPT-OLD", "Invoices and debits")).toHaveAttribute("data-link-state", "saved");
  expect(row("INV-PAID", "Receipts and credits")).toHaveAttribute("data-link-state", "saved");
  // Nothing was allocated on its own: the batch receipt is fully open.
  expect(row("RCPT-1", "Receipts and credits").textContent).toContain("-9,304.00");

  fireEvent.click(screen.getByLabelText("Show fully allocated"));
  expect(screen.queryAllByText("INV-PAID")).toHaveLength(0);
});

it("allocates to the invoice the user picks, unallocates a saved line, and saves both at once", async () => {
  render(<BatchAllocationBoard batchNumber="RB-1" />);
  await screen.findByText("INV-NEW");

  // Pick the newer invoice, not the oldest.
  fireEvent.click(row("RCPT-1", "Receipts and credits"));
  fireEvent.click(row("INV-NEW", "Invoices and debits"));
  fireEvent.click(screen.getByRole("button", { name: /^Allocate$/ }));
  expect(row("INV-NEW", "Invoices and debits").textContent).not.toContain("8,000.00 ");
  expect(screen.getByText(/Unsaved: 1 to allocate \(8,000.00\)/)).toBeInTheDocument();
  expect(row("INV-OLD", "Invoices and debits").textContent).toContain("5,000.00");

  // Unallocate the old saved line.
  fireEvent.click(row("RCPT-OLD", "Invoices and debits"));
  fireEvent.click(screen.getByRole("button", { name: /Unallocate item/ }));
  expect(row("RCPT-OLD", "Invoices and debits")).toHaveAttribute("data-link-state", "undo");

  fireEvent.click(screen.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(commitAllocationsApi).toHaveBeenCalledWith("AR", {
      partyId: "maisha",
      unallocate: ["link-1"],
      allocate: [{ payerItemId: "rcpt-1", documentItemId: "inv-new", amount: 8000 }],
    })
  );
  // Reloads the ledger after saving.
  await waitFor(() => expect(fetchAllocationLedgerApi).toHaveBeenCalledTimes(2));
});

it("prompts for the amount when Prompt is on", async () => {
  render(<BatchAllocationBoard batchNumber="RB-1" />);
  await screen.findByText("INV-OLD");
  fireEvent.click(screen.getByLabelText("Prompt for amount"));
  fireEvent.click(row("RCPT-1", "Receipts and credits"));
  fireEvent.doubleClick(row("INV-OLD", "Invoices and debits"));
  const input = screen.getByRole("spinbutton", { name: "Amount to allocate" });
  expect(input).toHaveValue(5000);
  fireEvent.change(input, { target: { value: "1200" } });
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Allocate" }));
  expect(screen.getByText(/Unsaved: 1 to allocate \(1,200.00\)/)).toBeInTheDocument();
});

it("unallocate all marks every saved allocation and drops unsaved ones", async () => {
  render(<BatchAllocationBoard batchNumber="RB-1" />);
  await screen.findByText("INV-OLD");
  fireEvent.click(screen.getByRole("button", { name: /Unallocate all/ }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Unallocate all" }));
  expect(row("RCPT-OLD", "Invoices and debits")).toHaveAttribute("data-link-state", "undo");
  expect(screen.getByText(/Unsaved: 0 to allocate \(0.00\), 1 to unallocate \(700.00\)/)).toBeInTheDocument();
});

it("switches customer and keeps the batch's parties only", async () => {
  render(<BatchAllocationBoard batchNumber="RB-1" />);
  await screen.findByText("INV-OLD");
  expect(screen.getByText(/Customer 1 of 2/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next customer" }));
  expect(await screen.findByText("INV-C")).toBeInTheDocument();
  expect(screen.getByText(/Customer 2 of 2/)).toBeInTheDocument();
});

it("shows an empty state when the batch has nothing to allocate", async () => {
  vi.mocked(fetchBatchPaymentsApi).mockResolvedValue([]);
  render(<BatchAllocationBoard batchNumber="RB-EMPTY" />);
  expect(await screen.findByText(/No receipts to allocate in batch RB-EMPTY/)).toBeInTheDocument();
});

it("opens one customer's account without a batch (from AR payments or the statement)", async () => {
  render(<BatchAllocationBoard batchNumber="" partyId="maisha" onPartyChange={vi.fn()} />);
  expect(await screen.findByText("INV-OLD")).toBeInTheDocument();
  expect(fetchBatchPaymentsApi).not.toHaveBeenCalled();
  expect(fetchAllocationLedgerApi).toHaveBeenCalledWith("AR", "maisha");
  fireEvent.click(row("RCPT-1", "Receipts and credits"));
  fireEvent.click(row("INV-OLD", "Invoices and debits"));
  fireEvent.click(screen.getByRole("button", { name: /^Allocate$/ }));
  fireEvent.click(screen.getByRole("button", { name: /Save/ }));
  await waitFor(() =>
    expect(commitAllocationsApi).toHaveBeenCalledWith("AR", {
      partyId: "maisha",
      unallocate: [],
      allocate: [{ payerItemId: "rcpt-1", documentItemId: "inv-old", amount: 5000 }],
    })
  );
});

it("asks for a customer when opened with none", async () => {
  render(<BatchAllocationBoard batchNumber="" />);
  expect(screen.getByText(/Select a customer above/)).toBeInTheDocument();
  expect(fetchAllocationLedgerApi).not.toHaveBeenCalled();
});
