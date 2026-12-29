import * as React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GeneralPaymentBatchPage } from "./GeneralPaymentBatchPage";
import { createGeneralPaymentApi, fetchGeneralPaymentsApi, suggestExpenseAccountsApi } from "@/lib/api/payments";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/rbac/use-write-guard", () => ({ useCanWriteFinance: () => true }));
vi.mock("@/stores/auth-store", () => ({ useAuthStore: (pick: (s: unknown) => unknown) => pick({ org: { orgId: "o1" } }) }));
vi.mock("@/components/layout/page-shell", () => ({ LIST_PAGE_SHELL_CLASS: "", PageShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: ({ title, titleAddon }: any) => <header>{title}{titleAddon}</header> }));
vi.mock("@/lib/api/finance", () => ({ fetchFinanceAccountsApi: vi.fn().mockResolvedValue([{ id: "fuel", code: "5100", name: "Fuel", type: "EXPENSE" }, { id: "svc", code: "5200", name: "Services", type: "EXPENSE" }]) }));
vi.mock("@/lib/api/treasury-ops", () => ({
  fetchBankAccountsApi: vi.fn().mockResolvedValue([
    { id: "petty", name: "Petty Cash", bank: "", accountNumber: "", currency: "KES", active: true, glAccountId: "1010" },
    { id: "till", name: "M-Pesa Till", bank: "", accountNumber: "", currency: "KES", active: true, glAccountId: "1015" },
  ]),
}));
vi.mock("@/lib/api/payments", () => ({ createGeneralPaymentApi: vi.fn(), suggestExpenseAccountsApi: vi.fn().mockResolvedValue([]), fetchGeneralPaymentsApi: vi.fn().mockResolvedValue([{ payeeName: "Shell", ledgerAccountId: "fuel" }]) }));
vi.mock("@/lib/api/lookups", () => ({ fetchRouteOptions: vi.fn().mockResolvedValue([{ id: "town", label: "TOWN", code: "TOWN" }]) }));
vi.mock("@/components/ui/searchable-select", () => ({
  SearchableSelect: ({ value, onValueChange, options }: any) => (
    <select aria-label="Paid from" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {options.map((o: any) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  ),
}));
vi.mock("@/components/ui/async-searchable-select", () => ({
  AsyncSearchableSelect: ({ value, onValueChange, searchPlaceholder }: any) => searchPlaceholder === "Search routes" ? (
    <select aria-label="Route" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" /><option value="town">TOWN</option>
    </select>
  ) : (
    <select aria-label="Paid for" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" /><option value="fuel">Fuel</option><option value="svc">Services</option>
    </select>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function open(bank: string) {
  render(<GeneralPaymentBatchPage />);
  await screen.findByRole("option", { name: "Petty Cash" });
  type("Paid from", bank);
}

function fill(n: number, payee: string, account: string, amount: string) {
  type(`Paid to ${n}`, payee);
  fireEvent.change(screen.getAllByLabelText("Paid for")[n - 1]!, { target: { value: account } });
  type(`Amount ${n}`, amount);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(createGeneralPaymentApi).mockResolvedValue({ id: "p", number: "GP-0001" });
});

describe("general payments grid", () => {
  it("posts several lines, M-Pesa without a code, then opens the list", async () => {
    await open("till");
    expect(screen.getByLabelText("Method 1")).toHaveValue("MPESA");
    fill(1, "Plumber", "svc", "500");
    fireEvent.keyDown(screen.getByLabelText("Amount 1"), { key: "Enter" });
    fill(2, "Rider", "svc", "200");
    expect(screen.getByLabelText("Method 2")).toHaveValue("MPESA");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/ap/general-payments"));
    const sent = vi.mocked(createGeneralPaymentApi).mock.calls.map(([body]) => body);
    expect(sent).toMatchObject([
      { payeeName: "Plumber", amount: 500, bankAccountId: "till", paymentMethod: "MPESA", ledgerAccountId: "svc" },
      { payeeName: "Rider", amount: 200 },
    ]);
    expect(sent[0]!.mpesaTransactionNo).toBeUndefined();
    expect(sent[0]!.clientRequestId).not.toBe(sent[1]!.clientRequestId);
    expect(JSON.parse(window.localStorage.getItem("erp.gp.grid.o1")!).rows).toMatchObject([{ payeeName: "", amount: "" }]);
  });

  it("marks a cheque with no number and posts nothing", async () => {
    await open("petty");
    fill(1, "Landlord", "svc", "900");
    type("Method 1", "CHEQUE");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the cheque number.");
    expect(createGeneralPaymentApi).not.toHaveBeenCalled();
  });

  it("keeps only the failed line, with the same request key on retry", async () => {
    vi.mocked(createGeneralPaymentApi).mockResolvedValueOnce({ id: "p", number: "GP-0001" }).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await open("petty");
    fill(1, "A", "svc", "10");
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fill(2, "B", "svc", "20");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach the server");
    expect(screen.getByLabelText("Paid to 1")).toHaveValue("B");
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const keys = vi.mocked(createGeneralPaymentApi).mock.calls.map(([body]) => body.clientRequestId);
    expect(keys).toHaveLength(3);
    expect(keys[2]).toBe(keys[1]);
  });

  it("brings back the account a payee was last paid for, and warns about a repeated line", async () => {
    await open("petty");
    type("Paid to 1", "shell");
    fireEvent.blur(screen.getByLabelText("Paid to 1"));
    await waitFor(() => expect(screen.getByLabelText("Paid for")).toHaveValue("fuel"));
    type("Amount 1", "100");
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fill(2, "Shell", "fuel", "100");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    expect(await screen.findByText(/Line 2 looks the same as line 1/)).toBeInTheDocument();
  });

  it("brings back an earlier day, posts the adjusted amount and route as new payments for today", async () => {
    const earlier = (patch: object) => ({ id: "old", date: "2026-01-05", status: "POSTED", payeeName: "KIBET", ledgerAccountId: "svc", memo: "BREAKFAST", amount: 300, paymentMethod: "CASH", bankAccountId: "petty", ...patch });
    const all = [earlier({ id: "2", memo: "PARKING", amount: 1000, routeWarehouseId: "town", routeName: "TOWN" }), earlier({ id: "1" }), earlier({ id: "3", bankAccountId: "till", bankAccountName: "M-Pesa Till" })];
    vi.mocked(fetchGeneralPaymentsApi).mockImplementation(async (params) => (params?.dateFrom && params.dateFrom !== "2026-01-05" ? [] : all) as never);
    render(<GeneralPaymentBatchPage />);
    await screen.findByRole("option", { name: "Petty Cash" });
    await waitFor(() => expect(screen.getByLabelText("Repeat payments from")).toHaveValue("2026-01-05"));
    fireEvent.click(screen.getByRole("button", { name: "Bring back payments" }));
    expect(await screen.findByLabelText("Description 2")).toHaveValue("PARKING");
    expect(screen.getByLabelText("Paid from")).toHaveValue("petty");
    expect(screen.queryByLabelText("Description 3")).toBeNull();
    // Pressing it again adds nothing.
    fireEvent.click(await screen.findByRole("button", { name: "Bring back payments" }));
    await screen.findByRole("button", { name: "Bring back payments" });
    expect(screen.queryByLabelText("Description 3")).toBeNull();
    type("Amount 2", "1200");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const sent = vi.mocked(createGeneralPaymentApi).mock.calls.map(([body]) => body);
    expect(sent).toMatchObject([{ memo: "BREAKFAST", amount: 300 }, { memo: "PARKING", amount: 1200, routeWarehouseId: "town" }]);
    expect(sent[0]!.date > "2026-01-05").toBe(true);
    expect(sent[0]!.routeWarehouseId).toBeUndefined();
  });

  it("fills the lines from an Excel list and remembers the list and choices", async () => {
    vi.mocked(fetchGeneralPaymentsApi).mockResolvedValue([]);
    const XLSX = await import("xlsx");
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Route", "Salesman", "Description", "Credit"], ["TOWN", "KIBET", "LABOUR", 300], ["", "", "FUEL", 1000]]), "inv");
    const bytes = XLSX.write(book, { type: "array", bookType: "biff8" }) as ArrayBuffer;
    const file = Object.assign(new File([bytes], "expenses.xls"), { arrayBuffer: async () => bytes });
    await open("petty");
    fireEvent.change(screen.getByLabelText("Excel expense list"), { target: { files: [file] } });
    // Everything comes in at once, with the unknown account marked.
    expect(await screen.findByLabelText("Description 2")).toHaveValue("FUEL");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Choose what the payment is for.");
    fireEvent.click(screen.getByRole("button", { name: "Use last Excel" }));
    expect(await screen.findByText("1 to choose")).toBeInTheDocument();
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getAllByLabelText("Paid for")[1]).toHaveValue("fuel");
    expect(dialog.getByLabelText("Route")).toHaveValue("town");
    fireEvent.change(dialog.getAllByLabelText("Paid for")[0]!, { target: { value: "svc" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add 2 lines" }));
    expect(await screen.findByLabelText("Description 2")).toHaveValue("FUEL");
    expect(screen.getByLabelText("Paid to 2")).toHaveValue("KIBET");
    // It replaced the first upload.
    expect(screen.queryByLabelText("Paid to 3")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(createGeneralPaymentApi).not.toHaveBeenCalled();
    const kept = JSON.parse(window.localStorage.getItem("erp.gp.excel.o1")!);
    expect(kept).toMatchObject({ file: { fileName: "expenses.xls" }, choices: { accounts: { labour: "svc" } } });
  });

  it("fills the grid straight from Sheet1 when the books know every account", async () => {
    vi.mocked(fetchGeneralPaymentsApi).mockResolvedValue([]);
    vi.mocked(suggestExpenseAccountsApi).mockResolvedValue([{ description: "LABOUR", ledgerAccountId: "svc" }]);
    const XLSX = await import("xlsx");
    const book = XLSX.utils.book_new();
    const week = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
    const head = ["Day", "Route", "Salesman", "Description", "Credit"];
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([head, ...week.map((day) => [day, "", "OLD", "LABOUR", 1])]), "inv");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([head, ...week.map((day) => [day, "TOWN", "JAMES", "LABOUR", 500])]), "Sheet1");
    const bytes = XLSX.write(book, { type: "array", bookType: "biff8" }) as ArrayBuffer;
    await open("petty");
    fireEvent.change(screen.getByLabelText("Excel expense list"), { target: { files: [Object.assign(new File([bytes], "e.xls"), { arrayBuffer: async () => bytes })] } });
    await waitFor(() => expect(screen.getByLabelText("Paid to 1")).toHaveValue("JAMES"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Amount 1")).toHaveValue(500);
    expect(screen.getAllByLabelText("Paid for")[0]).toHaveValue("svc");
    expect(screen.getAllByLabelText("Route")[6]).toHaveValue("town");
    // Every day of the list, each on its own date.
    expect(screen.getAllByLabelText(/^Date \d/).map((input) => new Date((input as HTMLInputElement).value).getUTCDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it("warns before posting a payment that is already posted that day", async () => {
    const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    vi.mocked(fetchGeneralPaymentsApi).mockResolvedValue([{ id: "1", number: "GP-1", date: day, status: "POSTED", payeeName: "A", ledgerAccountId: "svc", memo: "", amount: 9, currency: "KES" }]);
    await open("petty");
    fill(1, "A", "svc", "10");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    expect(await screen.findByText(/1 line looks already posted/)).toBeInTheDocument();
  });

  it("posts up to today and keeps later days waiting", async () => {
    await open("petty");
    fill(1, "A", "svc", "10");
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fill(2, "B", "svc", "20");
    type("Date 2", "2099-01-05");
    type("Amount 2", "");
    fireEvent.click(screen.getByRole("button", { name: "Post payments" }));
    expect(await screen.findByText(/1 line is dated after today.*1 of them still needs details/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post all 2" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Post 1 up to today" }));
    await waitFor(() => expect(screen.getByLabelText("Paid to 1")).toHaveValue("B"));
    expect(vi.mocked(createGeneralPaymentApi).mock.calls.map(([body]) => body.payeeName)).toEqual(["A"]);
    expect(push).not.toHaveBeenCalled();
  });
});
