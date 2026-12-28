import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DocumentCreateWizard } from "./DocumentCreateWizard";
import { fetchDocumentDetailApi } from "@/lib/api/documents";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/org/useFinancialSettings", () => ({ useFinancialSettings: () => ({ settings: { baseCurrency: "KES", enabledCurrencies: ["KES"] } }) }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<typeof import("@/lib/api/client")>()), isApiConfigured: () => true, apiRequest: vi.fn().mockResolvedValue({ items: [] }) }));
vi.mock("@/lib/api/documents", async (original) => ({ ...(await original<typeof import("@/lib/api/documents")>()), fetchDocumentDetailApi: vi.fn() }));

const details: Record<string, unknown> = {
  "purchase-order:po-1": { id: "po-1", number: "PO22629", date: "2026-12-16", status: "RECEIVED", lines: [] },
  "grn:grn-1": { id: "grn-1", number: "GRV22365", date: "2026-12-18", lines: [], sourceDocument: { id: "po-1", typeKey: "purchase-order", number: "PO22629" } },
  "grn:grn-2": { id: "grn-2", number: "GRV22366", date: "2026-12-18", lines: [] },
};
beforeEach(() => {
  vi.mocked(fetchDocumentDetailApi).mockImplementation(async (type, id) => (details[`${type}:${id}`] ?? null) as never);
});
const dateInput = () => document.querySelector<HTMLInputElement>('input[type="date"][name="date"]')!;

it("starts a bill on its purchase order's date", async () => {
  render(<DocumentCreateWizard type="bill" initialPoId="po-1" />);
  await waitFor(() => expect(dateInput().value).toBe("2026-12-16"));
});

it("uses the purchase order's date for a bill from a receipt, or the receipt's without an order", async () => {
  const { unmount } = render(<DocumentCreateWizard type="bill" initialGrnId="grn-1" />);
  await waitFor(() => expect(dateInput().value).toBe("2026-12-16"));
  unmount();
  render(<DocumentCreateWizard type="bill" initialGrnId="grn-2" />);
  await waitFor(() => expect(dateInput().value).toBe("2026-12-18"));
});

it("keeps a date the user already typed", async () => {
  let open!: (value: unknown) => void;
  vi.mocked(fetchDocumentDetailApi).mockImplementation(() => new Promise((resolve) => { open = resolve as never; }));
  render(<DocumentCreateWizard type="bill" initialPoId="po-1" />);
  await waitFor(() => expect(dateInput()).toBeTruthy());
  fireEvent.change(dateInput(), { target: { value: "2026-12-20" } });
  await act(async () => open(details["purchase-order:po-1"]));
  expect(dateInput().value).toBe("2026-12-20");
});
