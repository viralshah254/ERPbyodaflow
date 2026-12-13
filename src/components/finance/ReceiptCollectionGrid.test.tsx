import * as React from "react";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptCollectionGrid } from "./ReceiptCollectionGrid";
import { createArPaymentApi, fetchArOpenItemsApi, previewArSettlementApi, createBatchApPaymentApi, fetchApReceiptItemsApi, previewApSettlementApi } from "@/lib/api/payments";
vi.mock("@/lib/org/useBaseCurrency", () => ({ useBaseCurrency: () => "KES" }));
vi.mock("@/lib/api/treasury-ops", () => ({ fetchBankAccountsApi: vi.fn().mockResolvedValue([{ id: "bank", name: "Bank" }]) }));
vi.mock("@/components/ui/searchable-select", () => ({ SearchableSelect: ({ value, onValueChange }: any) => <select aria-label="Bank" value={value} onChange={e => onValueChange(e.target.value)}><option value="" /><option value="bank">Bank</option></select> }));
vi.mock("@/components/ui/async-searchable-select", () => ({
  AsyncSearchableSelect: ({ value, onValueChange, emptyMessage, onArrowDownWhenClosed }: any) => (
    <>
      <select
        aria-label="Supplier"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && onArrowDownWhenClosed) {
            e.preventDefault();
            onArrowDownWhenClosed();
          }
        }}
      >
        <option value="" />
        <option value="supplier">Supplier</option>
      </select>
      <span>{emptyMessage}</span>
    </>
  ),
}));
vi.mock("@/lib/api/payments", () => ({
  createArPaymentApi: vi.fn(), fetchArOpenItemsApi: vi.fn(), previewArSettlementApi: vi.fn(), searchArCustomerOptionsApi: vi.fn(),
  createBatchApPaymentApi: vi.fn(), fetchApReceiptItemsApi: vi.fn(), previewApSettlementApi: vi.fn(), searchApSupplierOptionsApi: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const item = { id: "bill", number: "BILL-1", outstanding: 100, date: "2026-01-01", customerId: "supplier", customerName: "Supplier", total: 100, allocated: 0, status: "OPEN", sourceType: "invoice" as const };
const preview = {
  invoiceLines: [{ invoiceId: "bill", invoiceNumber: "BILL-1", amount: 100, confidence: 0.4, reason: "Oldest invoice" }],
  creditNoteApplications: [],
  cashApplied: 100,
  creditsApplied: 0,
  unapplied: 0,
  flags: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.mocked(fetchApReceiptItemsApi).mockResolvedValue({ invoices: [item], creditNotes: [] });
  vi.mocked(fetchArOpenItemsApi).mockResolvedValue({ invoices: [item], creditNotes: [] });
  vi.mocked(previewApSettlementApi).mockResolvedValue(preview);
  vi.mocked(previewArSettlementApi).mockResolvedValue(preview);
  vi.mocked(createBatchApPaymentApi).mockResolvedValue({ id: "payment", number: "AP-1" });
  vi.mocked(createArPaymentApi).mockResolvedValue({ id: "receipt", number: "AR-1" });
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

async function settleSilentMatch(previewApi: typeof previewApSettlementApi | typeof previewArSettlementApi) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(450);
  });
  await waitFor(() => expect(previewApi).toHaveBeenCalled());
  await act(async () => {
    await Promise.resolve();
  });
}

async function fillPayoutLine() {
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "BANK_TRANSFER" } });
  fireEvent.change(screen.getByLabelText("Reference 1"), { target: { value: "UNRELATED-BANK-REF" } });
  fireEvent.change(screen.getByLabelText("Payment 1"), { target: { value: "100" } });
  await settleSilentMatch(previewApSettlementApi);
}

describe("batch payouts", () => {
  it("posts an unrelated reference with the reviewed invoice allocation", async () => {
    render(<ReceiptCollectionGrid payout />);
    expect(screen.getAllByText("No suppliers found.").length).toBeGreaterThan(0);
    expect(screen.queryByText("No customers found.")).not.toBeInTheDocument();
    await fillPayoutLine();
    fireEvent.click(screen.getByRole("button", { name: "Post payouts" }));
    await waitFor(() =>
      expect(createBatchApPaymentApi).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: "supplier",
          amount: 100,
          bankAccountId: "bank",
          entrySide: "payment",
          reference: "UNRELATED-BANK-REF",
          allocations: [{ documentId: "bill", amount: 100 }],
        })
      )
    );
  });

  it("posts a Deposit line as a bank-in cancel for the same supplier", async () => {
    render(<ReceiptCollectionGrid payout />);
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
    fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
    fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "CASH" } });
    fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "Post payouts" }));
    await waitFor(() =>
      expect(createBatchApPaymentApi).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: "supplier",
          amount: 250,
          entrySide: "deposit",
          allocations: [],
        })
      )
    );
  });

  it("retains failed rows for correction and retry", async () => {
    vi.mocked(createBatchApPaymentApi).mockRejectedValueOnce(new Error("Bill balance changed"));
    render(<ReceiptCollectionGrid payout />);
    await fillPayoutLine();
    fireEvent.click(screen.getByRole("button", { name: "Post payouts" }));
    await screen.findByText("Bill balance changed");
    expect(screen.getByLabelText("Payment 1")).toHaveValue(100);
    fireEvent.click(screen.getByRole("button", { name: "Post payouts" }));
    await waitFor(() => expect(createBatchApPaymentApi).toHaveBeenCalledTimes(2));
    const attempts = vi.mocked(createBatchApPaymentApi).mock.calls;
    expect(attempts[0][0].clientRequestId).toBeTruthy();
    expect(attempts[1][0].clientRequestId).toBe(attempts[0][0].clientRequestId);
  });
});

it("posts M-Pesa deposit without a code and still auto-clears balances", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "MPESA" } });
  fireEvent.change(screen.getByLabelText("Description 1"), { target: { value: "Till receipt" } });
  fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "100" } });
  await settleSilentMatch(previewArSettlementApi);
  fireEvent.click(screen.getByRole("button", { name: "Post receipts" }));
  await waitFor(() =>
    expect(createArPaymentApi).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: "supplier",
        amount: 100,
        entrySide: "deposit",
        paymentMethod: "MPESA",
        memo: "Till receipt",
        allocations: [{ documentId: "bill", amount: 100 }],
      })
    )
  );
  expect(vi.mocked(createArPaymentApi).mock.calls[0][0].mpesaTransactionNo).toBeUndefined();
});

it("posts a Payment line as a bank-out cancel for the same customer", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "CASH" } });
  fireEvent.change(screen.getByLabelText("Payment 1"), { target: { value: "250" } });
  fireEvent.click(screen.getByRole("button", { name: "Post receipts" }));
  await waitFor(() =>
    expect(createArPaymentApi).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: "supplier",
        amount: 250,
        entrySide: "payment",
        allocations: [],
      })
    )
  );
});

it("defaults each line date to today and keeps it editable", () => {
  render(<ReceiptCollectionGrid />);
  const date = screen.getByLabelText("Date 1") as HTMLInputElement;
  expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  fireEvent.change(date, { target: { value: "2026-01-05" } });
  expect(date).toHaveValue("2026-01-05");
});

it("starts with one line and adds another with ArrowDown from Deposit", () => {
  render(<ReceiptCollectionGrid />);
  expect(screen.getAllByLabelText(/^Deposit /)).toHaveLength(1);
  fireEvent.keyDown(screen.getByLabelText("Deposit 1"), { key: "ArrowDown" });
  expect(screen.getAllByLabelText(/^Deposit /)).toHaveLength(2);
});

it("adds a new payout line with ArrowDown without selecting a supplier", () => {
  render(<ReceiptCollectionGrid payout />);
  expect(screen.getAllByLabelText(/^Payment /)).toHaveLength(1);
  fireEvent.keyDown(screen.getByLabelText("Payment 1"), { key: "ArrowDown" });
  expect(screen.getAllByLabelText(/^Payment /)).toHaveLength(2);
});

it("opens the matching hint modal", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.click(screen.getByRole("button", { name: "Matching" }));
  expect(await screen.findByText("Deposit, Payment, and matching")).toBeInTheDocument();
  expect(screen.getByText(/cancel a mistaken deposit/i)).toBeInTheDocument();
});

it("opens the AP matching hint for correcting a wrong supplier payment", async () => {
  render(<ReceiptCollectionGrid payout />);
  fireEvent.click(screen.getByRole("button", { name: "Matching" }));
  expect(await screen.findByText("Deposit, Payment, and matching")).toBeInTheDocument();
  expect(screen.getByText(/cancel a mistaken payment/i)).toBeInTheDocument();
});

it("keeps the draft in localStorage across remounts", async () => {
  const { unmount } = render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getByLabelText("Reference 1"), { target: { value: "CHQ-99" } });
  fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "250" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
  expect(window.localStorage.getItem("erp.collect-receipts.draft.ar")).toBeTruthy();
  unmount();
  render(<ReceiptCollectionGrid />);
  expect(screen.getByLabelText("Bank")).toHaveValue("bank");
  expect(screen.getByLabelText("Reference 1")).toHaveValue("CHQ-99");
  expect(screen.getByLabelText("Deposit 1")).toHaveValue(250);
});
