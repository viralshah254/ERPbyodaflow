import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CreditNoteEditor } from "./CreditNoteEditor";
import type { DocumentDetailRecord } from "@/lib/types/documents";

vi.mock("@/components/docs/DocumentLineProductDescription", () => ({
  DocumentLineProductDescription: ({ line }: { line: { description: string } }) => <span>{line.description}</span>,
}));

vi.mock("@/lib/api/lookups", () => ({
  fetchWarehouseOptions: vi.fn().mockResolvedValue([
    { id: "dmg", label: "DMG - Damaged", purpose: "STORAGE", stockDisposition: "DAMAGED" },
    { id: "main", label: "MAIN - Main", purpose: "STORAGE", stockDisposition: "USABLE" },
  ]),
}));

vi.mock("@/lib/api/returns-policy", () => ({
  fetchReturnsPolicyApi: vi.fn().mockResolvedValue({
    defaultAction: "BACK_ON_SALE",
    perishableShelfLifeDays: 0,
    byCategory: {},
    reasons: [
      { code: "DAMAGED", label: "Damages", damaged: true, action: "NEVER_RESELL", active: true },
      { code: "NOT_ORDERED", label: "Not ordered", action: "BACK_ON_SALE", active: true },
      { code: "OVERSTOCKED", label: "Overstocked", action: "BACK_ON_SALE", active: true },
    ],
    returnsAllowancePercent: 0,
    configured: true,
  }),
}));

it("reviews partial and full credit in one draft before enabling save", async () => {
  const onSave = vi.fn();
  const document: DocumentDetailRecord = {
    id: "credit", type: "credit-note", number: "CN1", date: "2026-11-12", currency: "KES", status: "DRAFT",
    stockAccountingVersion: 1, companyAverageCosting: true,
    sourceDocument: { id: "invoice", typeKey: "invoice", number: "INV1", status: "POSTED", date: "2026-11-11" },
    lines: [{ id: "line", description: "Cookies", qty: 6, amount: 69.6, tax: 9.6, unit: "PCS", creditCapacity: { credited: 4, reserved: 0, available: 6 } }],
    attachments: [], comments: [], approvalHistory: [], auditHistory: [],
  };
  function Draft() {
    const [quantities, setQuantities] = React.useState<Record<string, string>>({});
    const [effect, setEffect] = React.useState<DocumentDetailRecord["adjustmentEffect"]>();
    const [warehouse, setWarehouse] = React.useState("");
    const [returnReason, setReturnReason] = React.useState("");
    return <CreditNoteEditor document={document} partyName="Customer" quantities={quantities}
      onQuantity={(id, value) => setQuantities({ [id]: value })} effect={effect ?? ""} onEffect={setEffect}
      warehouse={warehouse} onWarehouse={setWarehouse} returnReason={returnReason} onReturnReason={setReturnReason}
      editable busy={false} dirty onSave={onSave}
      formatAmount={(value) => `KES ${value.toFixed(2)}`} fmcgOrg={false} />;
  }
  render(<Draft />);
  expect(screen.getByRole("link", { name: "INV1" })).toHaveAttribute("href", "/docs/invoice/invoice");
  const save = screen.getByRole("button", { name: "Save credit draft" });
  const quantity = screen.getByRole("spinbutton", { name: "Quantity to credit for Cookies" });
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: /price correction/i }));
  fireEvent.change(quantity, { target: { value: "3" } });
  expect(screen.getByText("VAT KES 4.80")).toBeInTheDocument();
  fireEvent.change(quantity, { target: { value: "7" } });
  expect(save).toBeDisabled();
  fireEvent.change(quantity, { target: { value: "6" } });
  expect(screen.getByText("VAT KES 9.60")).toBeInTheDocument();
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledOnce();

  await waitFor(() => expect(screen.getByRole("radio", { name: /damages/i })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("radio", { name: /damages/i }));
  await waitFor(() => expect(screen.getByLabelText("Destination warehouse")).toHaveValue("dmg"));
  expect(save).not.toBeDisabled();
});

it("lets a draft credit change its date in place", () => {
  const onDate = vi.fn();
  const document: DocumentDetailRecord = {
    id: "credit", type: "credit-note", number: "CN2", date: "2026-12-10", currency: "KES", status: "DRAFT",
    sourceDocument: { id: "invoice", typeKey: "invoice", number: "INV2", status: "POSTED", date: "2026-12-09" },
    lines: [], attachments: [], comments: [], approvalHistory: [], auditHistory: [],
  };
  render(<CreditNoteEditor document={document} partyName="Customer" quantities={{}} onQuantity={() => {}}
    effect="" onEffect={() => {}} warehouse="" onWarehouse={() => {}} returnReason="" onReturnReason={() => {}}
    editable busy={false} dirty={false} onSave={() => {}} formatAmount={(value) => String(value)} fmcgOrg={false}
    onDate={onDate} />);
  const date = screen.getByLabelText("Credit date");
  expect(date).toHaveValue("2026-12-10");
  fireEvent.change(date, { target: { value: "2026-12-15" } });
  expect(onDate).toHaveBeenCalledWith("2026-12-15");
});
