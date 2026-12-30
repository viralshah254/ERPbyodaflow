import * as React from "react";
import { render } from "@testing-library/react";
import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetch: vi.fn(), confirm: vi.fn() }));
vi.mock("@/lib/api/odaflow-integration", () => ({
  fetchMultichainPreviewApi: api.fetch,
  confirmMultichainLinkApi: api.confirm,
}));
// table-pagination.tsx relies on the build to supply React for JSX.
vi.stubGlobal("React", React);
import { OdaflowMultichainMappingBoard } from "./OdaflowMultichainMappingBoard";

/** Joy's size on 30 Dec 2026, when a full customer dropdown on every row froze the browser. */
const erpParties = Array.from({ length: 3900 }, (_, i) => ({ id: `e${i}`, name: `Customer ${i}`, code: `JSB${i}` }));
const rows = Array.from({ length: 352 }, (_, i) => ({
  status: "unmatched_sfa",
  sfa: { id: `s${i}`, name: `Chain ${i}.`, branchCount: 1 },
}));

describe("OdaflowMultichainMappingBoard", () => {
  beforeEach(() => {
    api.fetch.mockReset().mockResolvedValue({ rows, erpParties });
    api.confirm.mockReset().mockResolvedValue({});
  });

  it("draws one page of rows and no customer options until a dropdown is opened", async () => {
    const { container } = render(<OdaflowMultichainMappingBoard canSave reviewOnly />);
    expect(await screen.findByText("Chain 0.")).toBeTruthy();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(20);
    expect(container.querySelectorAll("*").length).toBeLessThan(1000);
    expect(screen.getByText("Showing 1–20 of 352")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Chain 20.")).toBeTruthy();
  });

  it("finds any supermarket and any customer, then confirms and keeps the table", async () => {
    render(<OdaflowMultichainMappingBoard canSave reviewOnly />);
    await userEvent.type(await screen.findByLabelText("Search supermarkets to match"), "chain 351.");
    const row = screen.getByText("Chain 351.").closest("tr")!;
    await userEvent.click(within(row).getByRole("button", { name: /Select ERP party/ }));
    expect(within(row).getByText(/Showing 200 of 3,900/)).toBeTruthy();
    await userEvent.type(within(row).getByPlaceholderText("Search name or code…"), "JSB3899");
    await userEvent.click(within(row).getByRole("button", { name: "Customer 3899 (JSB3899)" }));
    let finishReload: (value: unknown) => void = () => {};
    api.fetch.mockReturnValueOnce(new Promise((resolve) => (finishReload = resolve)));
    await userEvent.click(within(row).getByRole("button", { name: "Confirm" }));
    expect(api.confirm).toHaveBeenCalledWith({ sfaSupermarketId: "s351", erpPartyId: "e3899" });
    await waitFor(() => expect(api.fetch).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Chain 351.")).toBeTruthy();
    finishReload({ rows: rows.slice(0, 351), erpParties });
    await waitFor(() => expect(screen.queryByText("Chain 351.")).toBeNull());
  });
});
