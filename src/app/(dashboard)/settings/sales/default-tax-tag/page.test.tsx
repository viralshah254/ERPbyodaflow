import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchTaxConfigsApi: vi.fn(),
  fetchCustomerTaxTagOverridesApi: vi.fn(),
  clearCustomerTaxTagsApi: vi.fn(),
  updateTaxConfigApi: vi.fn(),
}));
vi.mock("@/lib/api/pricing", () => api);
vi.mock("@/components/layout/page-layout", () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import DefaultTaxTagPage from "./page";

afterEach(cleanup);

it("shows the current default and moves only the selected customers onto it", async () => {
  const tag = { taxCodeId: "t", rate: 16, isActive: true };
  api.fetchTaxConfigsApi.mockResolvedValue([
    { ...tag, id: "ex", name: "VAT 16% Exclusive", pricesAreTaxInclusive: false, isDefault: true },
    { ...tag, id: "in", name: "VAT 16% Inclusive", pricesAreTaxInclusive: true, isDefault: false },
  ]);
  api.fetchCustomerTaxTagOverridesApi.mockResolvedValue([
    { customerId: "a", name: "Shop A", code: "A", taxConfigId: "in" },
    { customerId: "b", name: "Shop B", code: "B", taxConfigId: "in" },
  ]);
  api.clearCustomerTaxTagsApi.mockResolvedValue({ cleared: 1 });

  render(<DefaultTaxTagPage />);
  expect(await screen.findByText("16% VAT is added on top of the price.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByLabelText("Select Shop A"));
  fireEvent.click(screen.getByRole("button", { name: "Use the default for selected (1)" }));
  await waitFor(() => expect(api.clearCustomerTaxTagsApi).toHaveBeenCalledWith(["a"]));
  expect(api.updateTaxConfigApi).not.toHaveBeenCalled();
});
