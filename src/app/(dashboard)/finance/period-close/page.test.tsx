import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import Page from "./page";
import { closeFinancePeriodApi, fetchCloseChecklistApi, fetchFinancePeriodsApi, fetchInvoiceCogsExceptionsApi } from "@/lib/api/finance";

vi.mock("@/lib/api/finance", () => ({
  closeFinancePeriodApi: vi.fn(), fetchCloseChecklistApi: vi.fn(), fetchFinancePeriodsApi: vi.fn(),
  fetchInvoiceCogsExceptionsApi: vi.fn(), retryInvoiceCogsApi: vi.fn(), formatFinancePeriodLoadError: () => "failed",
}));
vi.mock("@/components/layout/page-layout", () => ({ PageLayout: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/components/finance/ReturnToBanner", () => ({ ReturnToBanner: () => null }));

const period = (year: string, n: number, startDate: string, endDate: string) => ({ id: `${year}-${n}`, fiscalYear: year, periodNumber: n, startDate, endDate, status: "OPEN" as const });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchFinancePeriodsApi).mockResolvedValue([
    period("2099", 12, "2099-11-30T21:00:00.000Z", "2099-12-31T20:59:59.999Z"),
    period("2026", 5, "2026-04-30T21:00:00.000Z", "2026-05-31T20:59:59.999Z"),
  ]);
  vi.mocked(fetchCloseChecklistApi).mockResolvedValue({ items: [{ key: "bills", label: "Bills", count: 0, severity: "error", action: "/x" }] } as never);
  vi.mocked(fetchInvoiceCogsExceptionsApi).mockResolvedValue([]);
});

it("offers the oldest open period and closes it only after confirmation", async () => {
  render(<Page />);
  const button = await screen.findByRole("button", { name: /Close period 2026 · P5/ });
  await waitFor(() => expect(button).toBeEnabled());
  expect(fetchCloseChecklistApi).toHaveBeenCalledWith("2026-5");
  fireEvent.click(button);
  expect(closeFinancePeriodApi).not.toHaveBeenCalled();
  expect(await screen.findByRole("dialog")).toHaveTextContent("Close period 2026 · P5?");
  fireEvent.click(screen.getByRole("button", { name: "Close period" }));
  await waitFor(() => expect(closeFinancePeriodApi).toHaveBeenCalledWith("2026-5"));
});

it("does not close when the confirmation is cancelled", async () => {
  render(<Page />);
  const button = await screen.findByRole("button", { name: /Close period 2026 · P5/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(closeFinancePeriodApi).not.toHaveBeenCalled();
});

it("keeps closing blocked while the checklist has not loaded", async () => {
  vi.mocked(fetchCloseChecklistApi).mockReturnValue(new Promise(() => {}));
  render(<Page />);
  expect(await screen.findByRole("button", { name: /Close period 2026 · P5/ })).toBeDisabled();
});
