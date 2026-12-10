import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ permissions: [] as string[], templateId: null as string | null }));
vi.mock("@/stores/auth-store", () => ({ useAuthStore: (selector: (value: typeof state) => unknown) => selector(state) }));
vi.mock("@/stores/orgContextStore", () => ({
  useOrgContextStore: (selector: (value: { templateId: string | null }) => unknown) => selector({ templateId: state.templateId }),
}));
import { OperationalFlowNav } from "./OperationalFlowNav";
afterEach(cleanup);
describe("cross-module workflow navigation", () => {
  it("shows the handoff without linking into unauthorized finance modules", () => {
    state.permissions = ["purchase.read"];
    state.templateId = null;
    render(<OperationalFlowNav flow="purchasing" current="Orders" />);
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Supplier bills" })).not.toBeInTheDocument();
    expect(screen.getByText("Supplier bills")).toBeInTheDocument();
  });
  it("links permitted finance and production work to their actual screens", () => {
    state.permissions = ["*"];
    state.templateId = "fmcg-manufacturer";
    render(<OperationalFlowNav flow="manufacturing" current="Daily plan" />);
    expect(screen.getByRole("link", { name: "Daily plan" })).toHaveAttribute("href", "/manufacturing/production-plan");
    expect(screen.getByRole("link", { name: "Quality" })).toHaveAttribute("href", "/manufacturing/quality");
  });
  it("hides production Quality for bakery orgs that release stock on complete", () => {
    state.permissions = ["*"];
    state.templateId = "fmcg-bakery";
    render(<OperationalFlowNav flow="manufacturing" current="Work orders" />);
    expect(screen.queryByRole("link", { name: "Quality" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Work orders" })).toHaveAttribute("href", "/manufacturing/work-orders");
  });
});
