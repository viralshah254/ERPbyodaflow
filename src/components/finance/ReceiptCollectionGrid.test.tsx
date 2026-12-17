import * as React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptCollectionGrid, descriptionForMethod } from "./ReceiptCollectionGrid";
import { postPaymentBatchApi } from "@/lib/api/payments";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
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
  PAYMENT_BATCH_CHUNK: 25,
  postPaymentBatchApi: vi.fn(),
  searchArCustomerOptionsApi: vi.fn(),
  searchApSupplierOptionsApi: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(postPaymentBatchApi).mockImplementation(async (payout, lines) =>
    lines.map((_, index) => ({ ok: true as const, id: `p${index}`, number: `${payout ? "AP" : "AR"}-${index + 1}` }))
  );
});

/** Every line sent to the server, in order, across all batch requests for one side. */
function postedLines(payout: boolean) {
  return vi.mocked(postPaymentBatchApi).mock.calls.filter(([side]) => side === payout).flatMap(([, lines]) => lines);
}

afterEach(() => {
  window.localStorage.clear();
});

function fillPayoutLine() {
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "BANK_TRANSFER" } });
  fireEvent.change(screen.getByLabelText("Reference 1"), { target: { value: "UNRELATED-BANK-REF" } });
  fireEvent.change(screen.getByLabelText("Payment 1"), { target: { value: "100" } });
}

async function confirmPost(button: string, choice: "Post only" | "Post & allocate" = "Post only") {
  fireEvent.click(screen.getByRole("button", { name: button }));
  fireEvent.click(await screen.findByRole("button", { name: choice }));
}

describe("batch payouts", () => {
  it("posts on account with the batch number and no automatic allocation", async () => {
    render(<ReceiptCollectionGrid payout />);
    expect(screen.getAllByText("No suppliers found.").length).toBeGreaterThan(0);
    expect(screen.queryByText("No customers found.")).not.toBeInTheDocument();
    fillPayoutLine();
    fireEvent.change(screen.getByLabelText("Batch number"), { target: { value: "SLIP-77" } });
    await confirmPost("Post payouts");
    await waitFor(() =>
      expect(postedLines(true)).toEqual([
        expect.objectContaining({
          customerId: "supplier",
          amount: 100,
          bankAccountId: "bank",
          batchNumber: "SLIP-77",
          entrySide: "payment",
          reference: "UNRELATED-BANK-REF",
          allocations: [],
          creditNoteApplications: [],
        }),
      ])
    );
  });

  it("posts a Deposit line as a bank-in cancel for the same supplier", async () => {
    render(<ReceiptCollectionGrid payout />);
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
    fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
    fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "CASH" } });
    fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "250" } });
    await confirmPost("Post payouts");
    await waitFor(() =>
      expect(postedLines(true)).toEqual([
        expect.objectContaining({ customerId: "supplier", amount: 250, entrySide: "deposit", allocations: [] }),
      ])
    );
  });

  it("retains failed rows for correction and retries with the same request id", async () => {
    vi.mocked(postPaymentBatchApi).mockResolvedValueOnce([{ ok: false, error: "Bill balance changed" }]);
    render(<ReceiptCollectionGrid payout />);
    fillPayoutLine();
    await confirmPost("Post payouts");
    await screen.findByText("Bill balance changed");
    expect(screen.getByLabelText("Payment 1")).toHaveValue(100);
    await confirmPost("Post payouts");
    await waitFor(() => expect(postPaymentBatchApi).toHaveBeenCalledTimes(2));
    const [first, second] = postedLines(true);
    expect(first.clientRequestId).toBeTruthy();
    expect(second.clientRequestId).toBe(first.clientRequestId);
    expect(second.batchNumber).toBe(first.batchNumber);
  });

  it("keeps the lines of a request that never came back, so posting again retries them", async () => {
    vi.mocked(postPaymentBatchApi).mockRejectedValueOnce(new Error("Network error"));
    render(<ReceiptCollectionGrid payout />);
    fillPayoutLine();
    await confirmPost("Post payouts");
    await screen.findByText("Network error");
    expect(screen.getByLabelText("Payment 1")).toHaveValue(100);
  });
});

describe("posting many lines", () => {
  function fillLines(count: number) {
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
    for (let n = 1; n <= count; n++) {
      if (n > 1) fireEvent.keyDown(screen.getByLabelText(`Deposit ${n - 1}`), { key: "ArrowDown" });
      fireEvent.change(screen.getAllByLabelText("Supplier")[n - 1], { target: { value: "supplier" } });
      fireEvent.change(screen.getByLabelText(`Method ${n}`), { target: { value: "CASH" } });
      fireEvent.change(screen.getByLabelText(`Deposit ${n}`), { target: { value: String(100 + n) } });
    }
  }

  it("sends 60 receipts in 3 requests of at most 25, in grid order", async () => {
    render(<ReceiptCollectionGrid />);
    fillLines(60);
    await confirmPost("Post receipts");
    await waitFor(() => expect(postPaymentBatchApi).toHaveBeenCalledTimes(3));
    expect(vi.mocked(postPaymentBatchApi).mock.calls.map(([, lines]) => lines.length)).toEqual([25, 25, 10]);
    expect(postedLines(false).map((line) => line.amount)).toEqual(Array.from({ length: 60 }, (_, i) => 101 + i));
  }, 30_000);

  it("leaves only the line that failed in the grid, with its reason", async () => {
    vi.mocked(postPaymentBatchApi).mockImplementationOnce(async (_payout, lines) =>
      lines.map((line, index) =>
        index === 1 ? { ok: false as const, error: "Customer not found" } : { ok: true as const, id: line.clientRequestId ?? "", number: "AR-1" }
      )
    );
    render(<ReceiptCollectionGrid />);
    fillLines(3);
    await confirmPost("Post receipts");
    await screen.findByText("Customer not found");
    expect(screen.getAllByLabelText(/^Deposit /).map((input) => (input as HTMLInputElement).value)).toEqual(["102", ""]);
  });
});

it("posts M-Pesa deposit without a code, on account, under an auto batch number", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "MPESA" } });
  fireEvent.change(screen.getByLabelText("Description 1"), { target: { value: "Till receipt" } });
  fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "100" } });
  await confirmPost("Post receipts");
  await waitFor(() =>
    expect(postedLines(false)).toEqual([
      expect.objectContaining({
        customerId: "supplier",
        amount: 100,
        entrySide: "deposit",
        paymentMethod: "MPESA",
        memo: "Till receipt",
        allocations: [],
        batchNumber: expect.stringMatching(/^RB-\d{8}-[A-Z0-9]{4}$/),
      }),
    ])
  );
  expect(postedLines(false)[0].mpesaTransactionNo).toBeUndefined();
});

it("posts a Payment line as a bank-out cancel for the same customer", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "CASH" } });
  fireEvent.change(screen.getByLabelText("Payment 1"), { target: { value: "250" } });
  await confirmPost("Post receipts");
  await waitFor(() =>
    expect(postedLines(false)).toEqual([
      expect.objectContaining({ customerId: "supplier", amount: 250, entrySide: "payment", allocations: [] }),
    ])
  );
});

it("asks to allocate on post and opens the batch allocation board", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getByLabelText("Batch number"), { target: { value: "B 12" } });
  fireEvent.change(screen.getAllByLabelText("Supplier")[0], { target: { value: "supplier" } });
  fireEvent.change(screen.getByLabelText("Reference 1"), { target: { value: "076229" } });
  fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "9304" } });
  fireEvent.click(screen.getByRole("button", { name: "Post receipts" }));
  expect(await screen.findByText(/allocate this batch to invoices now/i)).toBeInTheDocument();
  expect(postPaymentBatchApi).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Post & allocate" }));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/ar/receipts/allocate?batch=B%2012"));
});

it("shows line problems instead of opening the post modal", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "Post receipts" }));
  expect(await screen.findByText("Select a customer.")).toBeInTheDocument();
  expect(screen.queryByText(/allocate this batch/i)).not.toBeInTheDocument();
});

it("defaults each line date to today and keeps it editable", () => {
  render(<ReceiptCollectionGrid />);
  const date = screen.getByLabelText("Date 1") as HTMLInputElement;
  expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  fireEvent.change(date, { target: { value: "2026-01-05" } });
  expect(date).toHaveValue("2026-01-05");
});

it("ArrowDown on the last line adds a line and keeps focus in the same column", async () => {
  render(<ReceiptCollectionGrid />);
  expect(screen.getAllByLabelText(/^Deposit /)).toHaveLength(1);
  fireEvent.keyDown(screen.getByLabelText("Reference 1"), { key: "ArrowDown" });
  expect(screen.getAllByLabelText(/^Deposit /)).toHaveLength(2);
  await waitFor(() => expect(screen.getByLabelText("Reference 2")).toHaveFocus());

  fireEvent.keyDown(screen.getByLabelText("Date 2"), { key: "Enter" });
  await waitFor(() => expect(screen.getByLabelText("Date 3")).toHaveFocus());

  fireEvent.keyDown(screen.getByLabelText("Deposit 3"), { key: "ArrowUp" });
  await waitFor(() => expect(screen.getByLabelText("Deposit 2")).toHaveFocus());
  expect(screen.getAllByLabelText(/^Deposit /)).toHaveLength(3);
});

it("ArrowDown from the party picker keeps focus on the party column", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.keyDown(screen.getAllByLabelText("Supplier")[0], { key: "ArrowDown" });
  await waitFor(() => expect(screen.getAllByLabelText("Supplier")[1]).toHaveFocus());
});

it("adds a new payout line with ArrowDown without selecting a supplier", () => {
  render(<ReceiptCollectionGrid payout />);
  expect(screen.getAllByLabelText(/^Payment /)).toHaveLength(1);
  fireEvent.keyDown(screen.getByLabelText("Payment 1"), { key: "ArrowDown" });
  expect(screen.getAllByLabelText(/^Payment /)).toHaveLength(2);
});

it("opens the how-it-works modal", async () => {
  render(<ReceiptCollectionGrid />);
  fireEvent.click(screen.getByRole("button", { name: "How it works" }));
  expect(await screen.findByText("Deposit, Payment, and allocation")).toBeInTheDocument();
  expect(screen.getByText(/cancel a mistaken deposit/i)).toBeInTheDocument();
});

it("opens the AP hint for correcting a wrong supplier payment", async () => {
  render(<ReceiptCollectionGrid payout />);
  fireEvent.click(screen.getByRole("button", { name: "How it works" }));
  expect(await screen.findByText("Deposit, Payment, and allocation")).toBeInTheDocument();
  expect(screen.getByText(/cancel a mistaken payment/i)).toBeInTheDocument();
});

it("keeps the draft, including the batch number, in localStorage across remounts", async () => {
  const { unmount } = render(<ReceiptCollectionGrid />);
  fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "bank" } });
  fireEvent.change(screen.getByLabelText("Batch number"), { target: { value: "SLIP-9" } });
  fireEvent.change(screen.getByLabelText("Reference 1"), { target: { value: "CHQ-99" } });
  fireEvent.change(screen.getByLabelText("Deposit 1"), { target: { value: "250" } });
  await waitFor(() => expect(window.localStorage.getItem("erp.collect-receipts.draft.ar")).toContain("SLIP-9"));
  unmount();
  render(<ReceiptCollectionGrid />);
  expect(screen.getByLabelText("Bank")).toHaveValue("bank");
  expect(screen.getByLabelText("Batch number")).toHaveValue("SLIP-9");
  expect(screen.getByLabelText("Reference 1")).toHaveValue("CHQ-99");
  expect(screen.getByLabelText("Deposit 1")).toHaveValue(250);
});

// jsdom has no PointerEvent, so pointer coordinates would be dropped without this.
if (typeof window.PointerEvent === "undefined") {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = TestPointerEvent;
}

it("resizes a column by dragging its header edge and remembers the width", () => {
  const { unmount } = render(<ReceiptCollectionGrid />);
  const handle = screen.getByRole("separator", { name: "Resize Account column" });
  expect(handle).toHaveAttribute("aria-valuenow", "280");
  handle.setPointerCapture = vi.fn();
  fireEvent.pointerDown(handle, { button: 0, clientX: 100, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientX: 220, pointerId: 1 });
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(handle).toHaveAttribute("aria-valuenow", "400");
  expect(screen.getByRole("button", { name: "Reset columns" })).toBeInTheDocument();
  unmount();
  render(<ReceiptCollectionGrid />);
  const restored = screen.getByRole("separator", { name: "Resize Account column" });
  expect(restored).toHaveAttribute("aria-valuenow", "400");
  fireEvent.doubleClick(restored);
  expect(restored).toHaveAttribute("aria-valuenow", "280");
});

it("leaves focus where it is after a customer is chosen", () => {
  render(<ReceiptCollectionGrid />);
  const picker = screen.getAllByLabelText("Supplier")[0];
  picker.focus();
  fireEvent.change(picker, { target: { value: "supplier" } });
  expect(screen.getByLabelText("Deposit 1")).not.toHaveFocus();
});

describe("M-Pesa description", () => {
  it("fills TILL - RECEIPT when M-Pesa is chosen, and the user can still change it", () => {
    render(<ReceiptCollectionGrid />);
    fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "MPESA" } });
    expect(screen.getByLabelText("Description 1")).toHaveValue("TILL - RECEIPT");
    fireEvent.change(screen.getByLabelText("Description 1"), { target: { value: "Paybill" } });
    expect(screen.getByLabelText("Description 1")).toHaveValue("Paybill");
  });

  it("starts each new M-Pesa line with TILL - RECEIPT", async () => {
    render(<ReceiptCollectionGrid />);
    fireEvent.change(screen.getByLabelText("Method 1"), { target: { value: "MPESA" } });
    fireEvent.keyDown(screen.getByLabelText("Deposit 1"), { key: "ArrowDown" });
    expect(await screen.findByLabelText("Description 2")).toHaveValue("TILL - RECEIPT");
  });

  it("keeps typed text, and clears only the automatic TILL - RECEIPT when leaving M-Pesa", () => {
    expect(descriptionForMethod("", "CHEQUE", "MPESA")).toBe("TILL - RECEIPT");
    expect(descriptionForMethod("Shop float", "CHEQUE", "MPESA")).toBe("Shop float");
    expect(descriptionForMethod("TILL - RECEIPT", "MPESA", "CASH")).toBe("");
    expect(descriptionForMethod("TILL", "MPESA", "CASH")).toBe("TILL");
    expect(descriptionForMethod("Paybill 247", "MPESA", "CASH")).toBe("Paybill 247");
    expect(descriptionForMethod("", "CHEQUE", "CASH")).toBe("");
  });
});
