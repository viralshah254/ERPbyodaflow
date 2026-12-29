import * as React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WithholdingPage } from "./WithholdingPage";
import { matchWithholdingApi, postWithholdingApi } from "@/lib/api/vat-withholding";
import { readWithholdingFile } from "@/lib/finance/withholding-sheet";

vi.mock("@/lib/rbac/use-write-guard", () => ({ useHasPermission: () => true }));
vi.mock("@/stores/auth-store", () => ({ useAuthStore: (pick: (s: unknown) => unknown) => pick({ org: { orgId: "o1" } }) }));
vi.mock("@/components/layout/page-shell", () => ({ LIST_PAGE_SHELL_CLASS: "", PageShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: ({ title, titleAddon, actions }: any) => <header>{title}{titleAddon}{actions}</header> }));
vi.mock("./WithholdingPostedList", () => ({ WithholdingPostedList: () => <p>Posted list</p> }));
vi.mock("@/lib/api/finance", () => ({ fetchFinanceAccountsApi: vi.fn().mockResolvedValue([{ id: "vat", code: "9600", name: "VAT control", type: "LIABILITY" }]) }));
vi.mock("@/lib/api/payments", () => ({ searchArCustomerOptionsApi: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/api/vat-withholding", () => ({
  fetchWithholdingAccountApi: vi.fn().mockResolvedValue({ code: "1420", name: "VAT withheld by customers" }),
  matchWithholdingApi: vi.fn(),
  postWithholdingApi: vi.fn(),
  searchWithholdingInvoicesApi: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/finance/withholding-sheet", async (original) => ({ ...(await original<object>()), readWithholdingFile: vi.fn() }));
vi.mock("@/components/ui/searchable-select", () => ({ SearchableSelect: ({ value }: any) => <output aria-label="Account">{value}</output> }));
vi.mock("@/components/ui/async-searchable-select", () => ({
  AsyncSearchableSelect: ({ value, selectedOption, placeholder, onOptionSelect }: any) => (
    <button type="button" onClick={() => onOptionSelect({ id: "kas-a", label: "KASMART TOWN" })}>{value ? selectedOption?.label : placeholder}</button>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const row = (certificateNo: string, withholderName: string, amount: number) => ({ certificateNo, withholderPin: "P051111111A", withholderName, invoiceNo: "x", certificateDate: "2026-10-01", amount });
const invoice = { id: "i1", number: "INV1", date: "2026-09-01", total: 11600, open: 200, expected: 200 };
const extra = { cuAnchors: ["order"], samePin: {}, customers: [{ id: "solo", name: "GIFT MART" }], earlierCredits: [], postingDate: "2026-12-29" };

async function upload() {
  render(<WithholdingPage />);
  await waitFor(() => expect(screen.getByText("Upload the withholding certificates from iTax")).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText("KRA withholding Excel file"), { target: { files: [new File(["x"], "JOY OCTOBER 2026.xlsx")] } });
  await screen.findByText("Post withholding");
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(readWithholdingFile).mockResolvedValue({ rows: [row("A", "GIFT", 200), row("B", "KASMART", 50), row("C", "KASMART", 70)], skipped: [] });
  vi.mocked(matchWithholdingApi).mockResolvedValue({ ...extra, matches: [
    { certificateNo: "A", partyId: "solo", invoice, matchedBy: "NUMBER", posted: false },
    { certificateNo: "B", posted: false },
    { certificateNo: "C", posted: false },
  ] });
  vi.mocked(postWithholdingApi).mockResolvedValue({ posted: 1, amount: 200, applied: 200, skipped: [] });
});

describe("KRA withholding upload", () => {
  it("fills customers, offers one choice for the whole withholder, and posts per customer", async () => {
    await upload();
    expect(screen.getByText("INV1")).toBeInTheDocument();
    expect(screen.getAllByText("Choose customer").length).toBeGreaterThan(1);

    vi.mocked(matchWithholdingApi).mockImplementation(async (rows) => ({ ...extra, matches: rows.map((r) => ({ certificateNo: r.certificateNo, partyId: r.partyId, posted: false })) }));
    fireEvent.click(within(document.querySelector<HTMLElement>('[data-certificate="B"]')!).getByRole("button", { name: "Choose customer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use KASMART TOWN for it" }));
    await waitFor(() => expect(screen.getAllByText("KASMART TOWN")).toHaveLength(2));
    // The invoice already used by another line is not offered again.
    expect(vi.mocked(matchWithholdingApi).mock.calls[1]!.slice(1)).toEqual([["i1"], ["order"]]);
    await waitFor(() => expect(screen.queryByText("Looking…")).not.toBeInTheDocument());

    fireEvent.click(screen.getByText("Post withholding"));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    await screen.findByText("Posted list");
    const sent = vi.mocked(postWithholdingApi).mock.calls.map(([body]) => body);
    expect(sent).toMatchObject([
      { partyId: "solo", postingDate: "2026-12-29", rows: [{ certificateNo: "A", documentId: "i1" }] },
      { partyId: "kas-a", rows: [{ certificateNo: "B" }, { certificateNo: "C" }] },
    ]);
    expect(sent[0]!.accountId).toBeUndefined();
  });

  it("keeps lines without a customer, and shows why a customer did not post", async () => {
    vi.mocked(postWithholdingApi).mockRejectedValue(new Error("The posting date falls in closed period 2026-10"));
    await upload();
    fireEvent.click(screen.getByText("Post withholding"));
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    expect((await screen.findAllByText(/closed period/)).length).toBeGreaterThan(0);
    expect(document.querySelectorAll("[data-certificate]")).toHaveLength(3);
  });

  it("warns when Sage already credited the month", async () => {
    vi.mocked(matchWithholdingApi).mockResolvedValue({ ...extra, matches: [], earlierCredits: [{ month: "2026-08", customers: 105, amount: 2145605 }] });
    await upload();
    expect(screen.getByRole("alert")).toHaveTextContent("August 2026");
  });
});
