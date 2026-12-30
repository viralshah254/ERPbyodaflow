import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetchPage: vi.fn() }));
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
vi.mock("@/lib/api/manufacturing", async (original) => ({ ...(await original<object>()), fetchManufacturingMrpPage: mocks.fetchPage }));

vi.stubGlobal("React", React);
import { useOrgContextStore } from "@/stores/orgContextStore";
import MrpPage from "./page";

async function open(flag: boolean) {
  const row = { id: "b1:wo", type: "WORK_ORDER", productId: "p1", productName: "Curry jar", requiredQty: 7000, onHandQty: 1200, incomingQty: 0, shortageQty: 5800, minimumQty: flag ? 7000 : undefined, reason: "Stock is below the minimum level." };
  mocks.fetchPage.mockResolvedValue({ suggestions: [row], items: [row], summary: { workOrderSuggestions: 1, purchaseSuggestions: 0, totalShortageQty: 5800 }, totalCount: 1, limit: 25, offset: 0, hasMore: false, nextCursor: null });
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

  it("is unchanged without the flag", async () => {
    await open(false);
    expect(screen.queryByText("Minimum")).toBeNull();
    expect(screen.getByRole("button", { name: "Raise work order drafts" })).toBeTruthy();
  });
});
