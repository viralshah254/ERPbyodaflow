import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgingReport } from "./AgingReport";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const row = { partyId: "p 1", partyName: "Acme, Ltd", current: 10, days_1_30: 20, days_31_60: 0, days_61_90: 0, over_90: 1234.5, total: 1264.5 };
const { fetchAr, fetchAp } = vi.hoisted(() => ({ fetchAr: vi.fn(), fetchAp: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ isApiConfigured: () => true }));
vi.mock("@/lib/api/treasury-ops", () => ({ fetchArAgingApi: fetchAr, fetchApAgingApi: fetchAp }));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("AgingReport", () => {
  it.each([
    ["ap", fetchAp, fetchAr, "AP Aging Report", "/ap/suppliers/p%201"],
    ["ar", fetchAr, fetchAp, "AR Aging Report", "/sales/customers/p%201"],
  ] as const)("%s loads its own balances and links to its own party", async (kind, used, unused, title, href) => {
    used.mockResolvedValue({ items: [row], totals: row });
    render(<AgingReport kind={kind} />);
    expect((await screen.findByRole("link", { name: "Acme, Ltd" })).getAttribute("href")).toBe(href);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getAllByText("1,234.50").length).toBeGreaterThan(1);
    expect(unused).not.toHaveBeenCalled();
  });
});
