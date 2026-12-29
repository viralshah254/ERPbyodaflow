import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateRangeFilter } from "./date-range-filter";
import { ListTotalsBar } from "./list-totals-bar";

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiRequest }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const kes = (total: number, draft = 0) => [{ currency: "KES", total, draft }];

describe("ListTotalsBar", () => {
  it("asks the server for totals with the list's filters and picks a month", async () => {
    apiRequest.mockResolvedValue({
      totals: { count: 3, cancelledCount: 1, since: null, currencies: kes(300, 50), months: [{ month: "2026-12", count: 2, currencies: kes(200) }, { month: "2026-11", count: 1, currencies: kes(100) }] },
    });
    const onPickMonth = vi.fn();
    render(<ListTotalsBar path="/api/documents/credit-note" params={{ search: "jmart", status: "" }} onPickMonth={onPickMonth} />);
    await screen.findByText(/300/);
    const [path, options] = apiRequest.mock.calls[0]!;
    expect(path).toBe("/api/documents/credit-note");
    expect(options.params.toString()).toBe("totalsOnly=1&limit=1&search=jmart");
    screen.getByText(/1 cancelled or reversed, not counted/);
    screen.getByText(/Includes drafts/);
    fireEvent.click(screen.getByRole("button", { name: /November 2026/ }));
    expect(onPickMonth).toHaveBeenCalledWith({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("shows nothing when the server has no totals yet, and says so when it is too slow", async () => {
    apiRequest.mockResolvedValue({ items: [] });
    const view = render(<ListTotalsBar path="/a" params={{}} />);
    await waitFor(() => expect(view.container.innerHTML).toBe(""));
    apiRequest.mockResolvedValue({ totals: null, reason: "timeout" });
    render(<ListTotalsBar path="/b" params={{}} />);
    await screen.findByText(/shorter date range/);
  });
});

it("quick buttons set both dates and All dates clears them", () => {
  const onChange = vi.fn();
  render(<DateRangeFilter from="2026-01-01" to="2026-01-02" onChange={onChange} label="Bill date" />);
  fireEvent.click(screen.getByRole("button", { name: "All dates" }));
  expect(onChange).toHaveBeenCalledWith({ from: "", to: "" });
  fireEvent.click(screen.getByRole("button", { name: "Last month" }));
  expect(onChange.mock.calls[1]![0].from).toMatch(/^\d{4}-\d{2}-01$/);
});
