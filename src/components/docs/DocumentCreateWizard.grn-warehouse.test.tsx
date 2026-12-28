import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DocumentCreateWizard } from "./DocumentCreateWizard";
import { mainWarehouseId } from "@/lib/api/lookups";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/org/useFinancialSettings", () => ({ useFinancialSettings: () => ({ settings: { baseCurrency: "KES", enabledCurrencies: ["KES"] } }) }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<typeof import("@/lib/api/client")>()), isApiConfigured: () => true, apiRequest: vi.fn().mockResolvedValue({ items: [] }) }));
vi.mock("@/lib/api/lookups", async (original) => ({
  ...(await original<typeof import("@/lib/api/lookups")>()),
  fetchBranchOptions: vi.fn().mockResolvedValue([{ id: "hq", label: "HQ - Headquarters", isDefault: true }]),
  fetchWarehouseOptions: vi.fn().mockResolvedValue([
    { id: "rm", label: "RM - Raw Materials Store", branchId: "hq" },
    { id: "main", label: "MAIN - MAIN WAREHOUSE", branchId: "hq" },
  ]),
}));
vi.mock("@/lib/api/documents", async (original) => ({
  ...(await original<typeof import("@/lib/api/documents")>()),
  fetchDocumentDetailApi: vi.fn(async (_type: string, id: string) => ({
    id, number: "PO1", date: "2026-12-16", status: "APPROVED", branchId: "hq", lines: [], ...(id === "po-rm" ? { warehouseId: "rm" } : {}),
  })),
}));

it("starts a goods receipt in the main store", async () => {
  render(<DocumentCreateWizard type="grn" />);
  expect(await screen.findByText("MAIN - MAIN WAREHOUSE")).toBeInTheDocument();
});

it("keeps the main store after linking an order that names no store", async () => {
  render(<DocumentCreateWizard type="grn" initialPoId="po-1" />);
  await waitFor(() => expect(screen.getAllByText(/PO1/).length).toBeGreaterThan(0));
  expect(await screen.findByText("MAIN - MAIN WAREHOUSE")).toBeInTheDocument();
});

it("uses the order's own store when it has one", async () => {
  render(<DocumentCreateWizard type="grn" initialPoId="po-rm" />);
  expect(await screen.findByText("RM - Raw Materials Store")).toBeInTheDocument();
  expect(screen.queryByText("MAIN - MAIN WAREHOUSE")).not.toBeInTheDocument();
});

it("keeps another store the user picks", async () => {
  render(<DocumentCreateWizard type="grn" />);
  fireEvent.click(await screen.findByText("MAIN - MAIN WAREHOUSE"));
  fireEvent.click(await screen.findByText("RM - Raw Materials Store"));
  await waitFor(() => expect(screen.queryByText("MAIN - MAIN WAREHOUSE")).not.toBeInTheDocument());
  expect(screen.getByText("RM - Raw Materials Store")).toBeInTheDocument();
});

it("never picks another branch's main store", () => {
  const stores = [{ id: "a", label: "MAIN - Main", branchId: "nairobi" }, { id: "b", label: "MAINT - Maintenance", branchId: "mombasa" }];
  expect(mainWarehouseId(stores, "nairobi")).toBe("a");
  expect(mainWarehouseId(stores, "mombasa")).toBeUndefined();
});
