import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetchPage: vi.fn(), apply: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/manufacturing/mrp",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/layout/page-shell", () => ({
  LIST_PAGE_SHELL_CLASS: "",
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/layout/page-header", () => ({
  PageHeader: ({ actions }: { actions?: React.ReactNode }) => <div>{actions}</div>,
}));
vi.mock("@/lib/rbac/use-write-guard", async (original) => ({ ...(await original<object>()), useCanWriteManufacturing: () => true }));
vi.mock("@/lib/api/manufacturing", async (original) => ({ ...(await original<object>()), fetchManufacturingMrpPage: mocks.fetchPage, applyManufacturingMrp: mocks.apply }));

vi.stubGlobal("React", React);
import { useOrgContextStore } from "@/stores/orgContextStore";
import MrpPage from "./page";

async function open(flag: boolean) {
  const row = { id: "b1:wo", type: "WORK_ORDER", productId: "p1", productName: "Curry jar", requiredQty: 7000, onHandQty: 1200, incomingQty: 0, shortageQty: 5800, minimumQty: flag ? 7000 : undefined, reason: "Stock is below the minimum level." };
  const buy = { ...row, id: "buy:p2", type: "PURCHASE", productId: "p2", productName: "Red cap" };
  mocks.fetchPage.mockResolvedValue({ suggestions: [row, buy], items: [row, buy], summary: { workOrderSuggestions: 1, purchaseSuggestions: 0, totalShortageQty: 5800 }, totalCount: 1, limit: 25, offset: 0, hasMore: false, nextCursor: null });
  useOrgContextStore.setState({ templateId: "fmcg-manufacturer", featureFlags: { minimumStockPlanning: flag } } as never);
  render(<MrpPage />);
  await screen.findAllByText("Curry jar");
}

describe("MRP to minimum stock", () => {
  afterEach(cleanup);

  it("shows the minimum and raises one row at a time", async () => {
    await open(true);
    expect(screen.getAllByText("Minimum").length).toBeGreaterThan(0);
    expect(screen.getAllByText("5,800").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Raise work order" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Raise work order drafts" })).toBeNull();
  });

  it("generates work orders for the ticked items only", async () => {
    mocks.apply.mockResolvedValue({ applied: true, created: [{ id: "w1", number: "WO1", productId: "p1" }] });
    await open(true);
    expect(screen.queryByRole("button", { name: /Generate/ })).toBeNull();
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[1]!);
    fireEvent.click(await screen.findByRole("button", { name: "Generate 1 work order" }));
    await waitFor(() => expect(mocks.apply).toHaveBeenCalledWith(["b1:wo"], undefined));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Generate/ })).toBeNull());
  });

  it("is unchanged without the flag", async () => {
    await open(false);
    expect(screen.queryByText("Minimum")).toBeNull();
    expect(screen.getByRole("button", { name: "Raise work order drafts" })).toBeTruthy();
  });
});
