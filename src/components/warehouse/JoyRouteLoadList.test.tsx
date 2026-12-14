import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { JoyRouteLoadList } from "./JoyRouteLoadList";

const search = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/lib/format/nairobi-datetime", () => ({ todayNairobiYmd: () => "2026-12-14" }));
vi.mock("@/lib/api/joy-dispatch", () => ({ searchJoyLoadNotes: (...args: unknown[]) => search(...args) }));

const page = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  view: "notes", section: "trucks", sort: "date", dir: "desc", items, page: 1, pageSize: 25, pages: 3, total: 60,
  counts: { trucks: 60, finance: 1, extra: 2, all: 65 }, facets: { salesReps: ["ERICK KINYANJUI"], routes: ["LIMURU - LIMURU"] },
  truncated: false, ...extra,
});
const row = {
  id: "n66", number: "LDN-0066", date: "2026-12-14T06:00:00.000Z", createdAt: "2026-12-14T06:56:00.000Z", truck: "KDC 047G",
  routeName: "LIMURU - LIMURU", stage: "Documents done", status: "INVOICED", orderCount: 14,
  customers: ["CLEANSHELF", "EVERGREEN MART", "NAIVAS LIMITED"], salesReps: ["ERICK KINYANJUI"], invoiceCount: 13, deliveryNoteCount: 13, extraQty: 2,
};

afterEach(() => {
  cleanup();
  search.mockReset();
});

it("lists the last 7 days of pick lists with extra stock flagged, and pages on", async () => {
  search.mockImplementation(async (query: { page: number }) => page([row], { page: query.page }));
  render(<JoyRouteLoadList title="Route loads" />);
  expect(await screen.findByRole("link", { name: "LDN-0066" })).toHaveAttribute("href", "/warehouse/route-pick-lists/n66");
  expect(search).toHaveBeenCalledWith(expect.objectContaining({ view: "notes", section: "all", from: "2026-12-08", to: "2026-12-14", page: 1, pageSize: 25 }));
  expect(screen.getByText("2 to account for")).toBeVisible();
  expect(screen.getByRole("cell", { name: "LIMURU" })).toBeVisible();
  expect(screen.getByText("1–25 of 60 pick lists")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: /Next/ }));
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
});

it("searches, sorts by a column, switches stage and shows orders", async () => {
  search.mockResolvedValue(page([row]));
  render(<JoyRouteLoadList title="Route loads" />);
  await screen.findByRole("link", { name: "LDN-0066" });

  await userEvent.type(screen.getByRole("textbox", { name: "Search route loads" }), "DN1310");
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ q: "DN1310", page: 1 })));

  expect(screen.queryByRole("button", { name: "Customers" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Route" }));
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "route", dir: "asc" })));

  await userEvent.click(screen.getByRole("button", { name: "All routes" }));
  await userEvent.type(screen.getByPlaceholderText("Type a route…"), "lim");
  await userEvent.click(screen.getByRole("button", { name: "LIMURU" }));
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ route: "LIMURU - LIMURU" })));

  await userEvent.click(screen.getByRole("button", { name: /Extra to account for/ }));
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ section: "extra" })));

  await userEvent.click(screen.getByRole("button", { name: "Yesterday" }));
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ from: "2026-12-13", to: "2026-12-13" })));

  search.mockResolvedValue(page([{
    noteId: "n66", noteNumber: "LDN-0066", date: row.date, truck: row.truck, routeName: row.routeName, stage: row.stage,
    salesOrderId: "so-440", salesOrderNumber: "JSB/476440", customerName: "NAIVAS LIMITED", shipTo: "NAIVAS LIMURU",
    salesRep: "ERICK KINYANJUI", deliveryNoteId: "dn-1310", deliveryNoteNumber: "DN1310", extraQty: 2,
  }], { view: "orders" }));
  await userEvent.click(screen.getByRole("button", { name: "By order" }));
  expect(await screen.findByText("NAIVAS LIMURU")).toBeVisible();
  expect(screen.getByRole("link", { name: "DN1310" })).toHaveAttribute("href", "/docs/delivery-note/dn-1310");
});

it("starts finance on any date", async () => {
  search.mockResolvedValue(page([]));
  render(<JoyRouteLoadList title="Loads awaiting finance" defaultSection="finance" />);
  await waitFor(() => expect(search).toHaveBeenCalledWith(expect.objectContaining({ section: "finance", from: "", to: "" })));
});

it("remembers the rows per page in this browser", async () => {
  search.mockResolvedValue(page([row]));
  render(<JoyRouteLoadList title="Route loads" />);
  await screen.findByRole("link", { name: "LDN-0066" });
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Rows per page" }), "100");
  await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ pageSize: 100 })));
  expect(window.localStorage.getItem("route-loads.page-size")).toBe("100");

  cleanup();
  search.mockClear();
  window.history.replaceState(null, "", "/warehouse/route-pick-lists");
  render(<JoyRouteLoadList title="Route loads" />);
  await screen.findByRole("link", { name: "LDN-0066" });
  expect(search).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenCalledWith(expect.objectContaining({ pageSize: 100 }));
  window.localStorage.removeItem("route-loads.page-size");
});
