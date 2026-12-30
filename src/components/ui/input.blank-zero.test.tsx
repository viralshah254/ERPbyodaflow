import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { DocumentGlLinesEditor } from "@/components/docs/DocumentGlLinesEditor";
import type { DocumentLine } from "@/components/docs/DocumentLineEditor";
import { Input } from "./input";

vi.mock("@/lib/api/finance", () => ({ fetchFinanceAccountsApi: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/api/documents", () => ({ fetchPurchaseDefaultExpenseAccountApi: vi.fn().mockResolvedValue(null), fetchLastPurchasePricesApi: vi.fn().mockResolvedValue([]) }));

const setFlag = (on: boolean) => useOrgContextStore.setState({ featureFlags: on ? { docLinesQtyFirst: true } : {} });
beforeEach(() => setFlag(true));

function ExpenseLines() {
  const [lines, setLines] = React.useState<DocumentLine[]>([]);
  return <DocumentGlLinesEditor lines={lines} onLinesChange={setLines} currency="KES" taxCodes={[]} lineTaxOptions={[]} linesAreTaxInclusive={false} />;
}

it("blanks a 0 expense price on focus, takes 40 as 40, and shows 0 again when emptied", () => {
  render(<ExpenseLines />);
  fireEvent.click(screen.getByRole("button", { name: /Add expense line/ }));
  const [qty, price] = screen.getAllByRole("spinbutton");
  expect(price).toHaveValue(0);
  fireEvent.focus(price!);
  expect(price).toHaveValue(null);
  fireEvent.change(price!, { target: { value: "40" } });
  expect(price).toHaveValue(40);
  fireEvent.change(price!, { target: { value: "" } });
  expect(price).toHaveValue(null);
  fireEvent.blur(price!);
  expect(price).toHaveValue(0);
  fireEvent.focus(qty!);
  expect(qty).toHaveValue(1);
});

it("keeps a typed 0 so 0.5 can be entered, and never reports a change on focus alone", () => {
  const changed = vi.fn();
  function Field() {
    const [value, setValue] = React.useState("0");
    return <Input inputMode="decimal" aria-label="Qty" value={value} onChange={(e) => { changed(e.target.value); setValue(e.target.value); }} />;
  }
  render(<Field />);
  const field = screen.getByLabelText("Qty");
  fireEvent.focus(field);
  fireEvent.blur(field);
  expect(field).toHaveValue("0");
  expect(changed).not.toHaveBeenCalled();
  fireEvent.focus(field);
  for (const text of ["0", "0.", "0.5"]) {
    fireEvent.change(field, { target: { value: text } });
    expect(field).toHaveValue(text);
  }
});

it("leaves other companies' number fields alone", () => {
  setFlag(false);
  render(<Input type="number" aria-label="Qty" value={0} onChange={() => {}} />);
  fireEvent.focus(screen.getByLabelText("Qty"));
  expect(screen.getByLabelText("Qty")).toHaveValue(0);
});
