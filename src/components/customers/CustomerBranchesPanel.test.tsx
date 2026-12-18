import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CustomerBranchesPanel } from "./CustomerBranchesPanel";
import { CustomerOrdersPanel } from "./CustomerHistoryPanels";
import { createPartySiteApi, fetchPartySitesApi, updatePartySiteApi } from "@/lib/api/party-sites";
import { fetchDocumentListPageApi } from "@/lib/api/documents";
import { toast } from "sonner";

vi.mock("@/lib/api/party-sites", () => ({ fetchPartySitesApi: vi.fn(), createPartySiteApi: vi.fn(), updatePartySiteApi: vi.fn() }));
vi.mock("@/lib/api/documents", () => ({ fetchDocumentListPageApi: vi.fn() }));
vi.mock("@/lib/api/payments", () => ({ fetchArOpenPageApi: vi.fn(), fetchArPaymentsPageApi: vi.fn() }));
vi.mock("@/components/location/LocationPickerField", () => ({ LocationPickerField: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const kmall = { id: "site-km", partyId: "hq", siteType: "BRANCH" as const, name: "Cleanshelf K mall", code: "KM", status: "ACTIVE" };
const ruaka = { id: "site-ru", partyId: "hq", siteType: "BRANCH" as const, name: "Cleanshelf Ruaka", status: "INACTIVE" };

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.mocked(fetchPartySitesApi).mockReset().mockResolvedValue({ items: [ruaka, kmall], nextCursor: null });
  vi.mocked(createPartySiteApi).mockReset();
  vi.mocked(updatePartySiteApi).mockReset();
  vi.mocked(fetchDocumentListPageApi).mockReset().mockResolvedValue({ items: [], hasMore: false, nextCursor: null, limit: 25, offset: 0 });
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.warning).mockReset();
});

it("renames a branch and says SFA now shows the new name", async () => {
  vi.mocked(updatePartySiteApi).mockResolvedValue({ ...kmall, name: "Cleanshelf Kiambu Mall", sfaSync: { synced: true, applies: true, message: "updated" } });
  render(<CustomerBranchesPanel partyId="hq" canWrite onViewOrders={vi.fn()} />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "  Cleanshelf   Kiambu Mall " } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(updatePartySiteApi).toHaveBeenCalledWith("site-km", expect.objectContaining({ name: "Cleanshelf Kiambu Mall", code: "KM" })));
  expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("SFA now shows it"));
});

it("adds a branch and warns when SFA could not be updated", async () => {
  vi.mocked(createPartySiteApi).mockResolvedValue({ id: "new", sfaSync: { synced: false, applies: true, message: "SFA answered 502." } });
  render(<CustomerBranchesPanel partyId="hq" canWrite onViewOrders={vi.fn()} />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "Cleanshelf Juja" } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(createPartySiteApi).toHaveBeenCalledWith(expect.objectContaining({ partyId: "hq", name: "Cleanshelf Juja", siteType: "BRANCH" })));
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("SFA was not updated"));
});

it("refuses a second branch with the same name", async () => {
  render(<CustomerBranchesPanel partyId="hq" canWrite onViewOrders={vi.fn()} />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "cleanshelf k MALL" } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("already has a branch"));
  expect(createPartySiteApi).not.toHaveBeenCalled();
});

it("lists active branches first, hides edits without write access, and opens orders for a branch", async () => {
  const onViewOrders = vi.fn();
  render(<CustomerBranchesPanel partyId="hq" canWrite={false} onViewOrders={onViewOrders} />);
  const names = await screen.findAllByText(/^Cleanshelf /);
  expect(names.map((n) => n.textContent)).toEqual(["Cleanshelf K mall", "Cleanshelf Ruaka"]);
  expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: "View orders" })[0]);
  expect(onViewOrders).toHaveBeenCalledWith("site-km");
});

it("filters the customer's orders and deliveries to one branch", async () => {
  const onChange = vi.fn();
  const { rerender } = render(<CustomerOrdersPanel partyId="hq" onShipToSiteChange={onChange} />);
  const select = await screen.findByLabelText("Branch");
  await screen.findByRole("option", { name: "Cleanshelf K mall" });
  fireEvent.change(select, { target: { value: "site-km" } });
  expect(onChange).toHaveBeenCalledWith("site-km");
  rerender(<CustomerOrdersPanel partyId="hq" shipToSiteId="site-km" onShipToSiteChange={onChange} />);
  await waitFor(() => {
    expect(fetchDocumentListPageApi).toHaveBeenCalledWith("sales-order", expect.objectContaining({ partyId: "hq", shipToSiteId: "site-km" }));
    expect(fetchDocumentListPageApi).toHaveBeenCalledWith("delivery-note", expect.objectContaining({ partyId: "hq", shipToSiteId: "site-km" }));
  });
});
