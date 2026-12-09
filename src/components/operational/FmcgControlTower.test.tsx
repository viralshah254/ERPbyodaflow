import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { odaflowHubWebUrl } from "@/lib/auth/odaflow-hub";
import type { FmcgControlTowerSnapshot } from "@/lib/api/fmcg-control-tower";
import { useOrgContextStore } from "@/stores/orgContextStore";

const state = vi.hoisted(() => ({
  tower: vi.fn(),
  api: vi.fn(),
}));

vi.mock("@/lib/api/fmcg-control-tower", () => ({
  fetchFmcgControlTower: (...args: unknown[]) => state.tower(...args),
}));

vi.mock("@/lib/api/documents", () => ({
  fetchDocumentListPageApi: vi.fn().mockResolvedValue({ total: 1, items: [] }),
}));

vi.mock("@/lib/api/client", () => ({
  apiRequest: (...args: unknown[]) => state.api(...args),
  isApiConfigured: () => true,
}));

vi.mock("@/lib/use-nav-counts", () => ({
  useNavCounts: () => ({}),
}));

import { FmcgControlTower } from "./FmcgControlTower";

function snapshot(extra: Partial<FmcgControlTowerSnapshot> = {}): FmcgControlTowerSnapshot {
  return {
    generatedAt: "2026-12-09T08:00:00.000Z",
    range: { from: "2026-11-09", to: "2026-12-09" },
    metrics: {
      salesOrders: 2,
      openSalesOrders: 1,
      postedRevenue: 1000,
      postedInvoices: 1,
      quarantinedLots: 1,
      pendingQcLots: 1,
      expiringLots: 1,
      activeWorkOrders: 2,
      workOrderVariances: 1,
      automationDeadLetters: 1,
      unmatchedBankLines: 1,
      unmatchedBankAmount: 50,
      overdueOpenPeriods: 1,
    },
    exceptions: [],
    ...extra,
  };
}

function renderTower() {
  render(<FmcgControlTower dateFrom="2026-11-09" dateTo="2026-12-09" refreshKey={0} />);
}

beforeEach(() => {
  state.tower.mockReset().mockResolvedValue(snapshot());
  state.api.mockReset();
  useOrgContextStore.setState({ templateId: "fmcg-manufacturer" });
});

afterEach(() => {
  cleanup();
  useOrgContextStore.setState({ templateId: null });
});

describe("FMCG control tower commercial card", () => {
  it.each(["fmcg-manufacturer", "fmcg-bakery", "bakex"])(
    "links %s to Commercial and does not invent a zero count",
    async (templateId) => {
      useOrgContextStore.setState({ templateId });
      renderTower();

      const card = await screen.findByRole("region", { name: "Commercial" });
      expect(within(card).getByText("Open issues could not be loaded.")).toBeInTheDocument();
      expect(within(card).queryByText("0")).not.toBeInTheDocument();
      expect(within(card).getByRole("link", { name: "Commercial" })).toHaveAttribute(
        "href",
        `${odaflowHubWebUrl()}/manufacturer/commercial`,
      );
      expect(state.tower).toHaveBeenCalledWith({ from: "2026-11-09", to: "2026-12-09" });
      expect(state.api).not.toHaveBeenCalled();

      if (templateId === "fmcg-manufacturer") {
        expect(screen.getByText("On the line")).toBeInTheDocument();
        expect(screen.getByText("Work orders released or in progress.")).toBeInTheDocument();
      } else {
        expect(screen.getByText("Batches")).toBeInTheDocument();
        expect(screen.getByText("Production batches currently running.")).toBeInTheDocument();
      }
    },
  );

  it.each(["fmcg-distributor", "retail-multi-store"])(
    "does not show the commercial card for %s",
    async (templateId) => {
      useOrgContextStore.setState({ templateId });
      renderTower();

      await screen.findByRole("heading", { name: "Today on the floor" });
      expect(screen.queryByRole("region", { name: "Commercial" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Commercial" })).not.toBeInTheDocument();
      expect(state.api).not.toHaveBeenCalled();
    },
  );

  it("shows the snapshot integer when commercialOpenIssues arrives", async () => {
    state.tower.mockResolvedValue(snapshot({ commercialOpenIssues: 6 }));
    renderTower();

    const card = await screen.findByRole("region", { name: "Commercial" });
    expect(within(card).getByText("6")).toBeInTheDocument();
    expect(within(card).getByText("Open commercial issues")).toBeInTheDocument();
    expect(within(card).queryByText("Open issues could not be loaded.")).not.toBeInTheDocument();
  });

  it("shows zero only when the snapshot count is zero", async () => {
    state.tower.mockResolvedValue(snapshot({ commercialOpenIssues: 0 }));
    renderTower();

    const card = await screen.findByRole("region", { name: "Commercial" });
    expect(within(card).getByText("0")).toBeInTheDocument();
    expect(within(card).queryByText("Open issues could not be loaded.")).not.toBeInTheDocument();
  });

  it("treats a non-integer snapshot count as missing", async () => {
    state.tower.mockResolvedValue(snapshot({ commercialOpenIssues: 1.5 }));
    renderTower();

    const card = await screen.findByRole("region", { name: "Commercial" });
    expect(within(card).getByText("Open issues could not be loaded.")).toBeInTheDocument();
    expect(within(card).queryByText("1.5")).not.toBeInTheDocument();
  });
});
