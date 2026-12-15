import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DocumentGlLinesEditor } from "./DocumentGlLinesEditor";
import type { DocumentLine } from "./DocumentLineEditor";

vi.mock("@/lib/api/finance", () => ({
  fetchFinanceAccountsApi: vi.fn(async () => [
    { id: "rep", code: "4610>025", name: "REPAIRS KDM 271L", type: "EXPENSE" },
    { id: "hdr", code: "4610", name: "Repairs & Maint.", type: "EXPENSE", posts: false },
  ]),
}));

function Harness() {
  const [lines, setLines] = React.useState<DocumentLine[]>([]);
  const onChange = React.useCallback(
    (next: DocumentLine[] | ((prev: DocumentLine[]) => DocumentLine[])) => setLines((prev) => (typeof next === "function" ? next(prev) : next)),
    []
  );
  return (
    <>
      <DocumentGlLinesEditor
        lines={lines}
        onLinesChange={onChange}
        currency="KES"
        taxCodes={[{ id: "vat16", code: "VAT16", name: "VAT 16%", rate: 16 }]}
        lineTaxOptions={[]}
        defaultLineTaxCodeId="vat16"
        linesAreTaxInclusive={false}
      />
      <output data-testid="total">{lines.reduce((s, l) => s + l.amount, 0)}</output>
    </>
  );
}

describe("DocumentGlLinesEditor", () => {
  it("adds an expense line and prices it with VAT", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /add expense line/i }));
    const [, price] = screen.getAllByRole("spinbutton");
    fireEvent.change(price!, { target: { value: "1000" } });
    expect(screen.getByTestId("total").textContent).toBe("1160");
    expect(screen.getByText(/Expense lines total/)).toBeTruthy();
  });
});
