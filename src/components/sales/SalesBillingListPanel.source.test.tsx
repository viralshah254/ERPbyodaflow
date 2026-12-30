import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { fetchDocumentListPageApi } from "@/lib/api/documents";
import { SalesBillingListPanel } from "./SalesBillingListPanel";

const seen = vi.hoisted(() => ({ totals: [] as Array<{ source?: string }> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api/client", () => ({ isApiConfigured: () => true, apiRequest: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/api/documents", () => ({ fetchDocumentListPageApi: vi.fn(), exportDocumentListApi: vi.fn() }));
vi.mock("@/lib/fmcg/operating-profile", () => ({ useOperatingProfile: () => ({ routeCollectionsEnabled: false }) }));
vi.mock("@/components/ui/list-totals-bar", () => ({ ListTotalsBar: (p: { params: { source?: string } }) => { seen.totals.push(p.params); return null; } }));
vi.mock("@/components/ui/data-table-toolbar", () => ({
  DataTableToolbar: ({ filters }: { filters: Array<{ id: string; label: string; value: string; options: Array<{ label: string; value: string }>; onChange: (v: string) => void }> }) => (
    <>{filters.filter((f) => f.id === "source").map((f) => (
      <select key={f.id} aria-label={f.label} value={f.value} onChange={(e) => f.onChange(e.target.value)}>
        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    ))}</>
  ),
}));

const labels = () => screen.getAllByRole("option").map((o) => o.textContent);
const lastSource = () => vi.mocked(fetchDocumentListPageApi).mock.lastCall?.[1]?.source;

beforeEach(() => {
  vi.stubGlobal("React", React);
  seen.totals = [];
  vi.mocked(fetchDocumentListPageApi).mockReset().mockResolvedValue({ items: [], total: 0, hasMore: false, nextCursor: null } as never);
});

it("offers Tally history to a company that came from Tally, for the list and its totals", async () => {
  useOrgContextStore.setState({ featureFlags: { tallyHistory: true } });
  render(<SalesBillingListPanel type="invoice" />);
  expect(labels()).toEqual(["Live + Tally", "Live only", "Tally history"]);
  for (const [name, source] of [["Live only", "erp"], ["Tally history", "tally"]] as const) {
    fireEvent.change(screen.getByLabelText("Showing"), { target: { value: (screen.getByRole("option", { name }) as HTMLOptionElement).value } });
    await waitFor(() => expect(lastSource()).toBe(source));
    expect(seen.totals.at(-1)?.source).toBe(source);
  }
});

it("keeps the Sage choices for everyone else", async () => {
  useOrgContextStore.setState({ featureFlags: {} });
  render(<SalesBillingListPanel type="invoice" />);
  expect(labels()).toEqual(["Live + Sage", "Live only", "Sage history"]);
  fireEvent.change(screen.getByLabelText("Showing"), { target: { value: "live" } });
  await waitFor(() => expect(lastSource()).toBe("live"));
});
