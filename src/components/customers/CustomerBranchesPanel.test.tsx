import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CustomerBranchesPanel } from "./CustomerBranchesPanel";
import { CustomerOrdersPanel } from "./CustomerHistoryPanels";
import CustomerBranchesPage from "@/app/(dashboard)/sales/customer-branches/page";
import { createPartySiteApi, fetchBranchCustomersApi, fetchPartySiteApi, fetchPartySitesApi, fetchSimilarPartySitesApi, mergePartySiteApi, syncPartySiteToSfaApi, updatePartySiteApi } from "@/lib/api/party-sites";
import { fetchDocumentListPageApi } from "@/lib/api/documents";
import { toast } from "sonner";

vi.mock("@/lib/api/party-sites", () => ({
  fetchPartySitesApi: vi.fn(),
  createPartySiteApi: vi.fn(),
  updatePartySiteApi: vi.fn(),
  syncPartySiteToSfaApi: vi.fn(),
  fetchSimilarPartySitesApi: vi.fn(),
  fetchPartySiteApi: vi.fn(),
  fetchBranchCustomersApi: vi.fn(),
  mergePartySiteApi: vi.fn(),
}));
const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => nav.params,
  usePathname: () => "/sales/customer-branches",
}));
vi.mock("@/lib/api/parties", () => ({ fetchPartiesApi: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/api/documents", () => ({ fetchDocumentListPageApi: vi.fn() }));
vi.mock("@/lib/api/payments", () => ({ fetchArOpenPageApi: vi.fn(), fetchArPaymentsPageApi: vi.fn() }));
vi.mock("@/lib/rbac/use-write-guard", () => ({ useCanWriteSales: () => true }));
vi.mock("@/components/location/LocationPickerField", () => ({ LocationPickerField: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const kmall = { id: "site-km", partyId: "hq", siteType: "BRANCH" as const, name: "Cleanshelf K mall", code: "KM", status: "ACTIVE", partyName: "Cleanshelf", sfa: "in_sfa" as const };
const juja = { id: "site-ju", partyId: "hq", siteType: "BRANCH" as const, name: "Cleanshelf Juja", status: "ACTIVE", partyName: "Cleanshelf", sfa: "not_in_sfa" as const };

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.mocked(fetchPartySitesApi).mockReset().mockResolvedValue({ items: [kmall, juja], nextCursor: null });
  vi.mocked(createPartySiteApi).mockReset();
  vi.mocked(updatePartySiteApi).mockReset();
  vi.mocked(syncPartySiteToSfaApi).mockReset();
  vi.mocked(fetchSimilarPartySitesApi).mockReset().mockResolvedValue({ erp: [], sfa: [], sfaChecked: true });
  vi.mocked(fetchPartySiteApi).mockReset();
  vi.mocked(mergePartySiteApi).mockReset();
  vi.mocked(fetchBranchCustomersApi).mockReset().mockResolvedValue([
    { partyId: "hq", name: "Cleanshelf", supermarket: true, branchCount: 2 },
    { partyId: "duka", name: "Duka Moja", supermarket: false, branchCount: 1 },
  ]);
  nav.params = new URLSearchParams();
  nav.replace.mockReset();
  vi.mocked(fetchDocumentListPageApi).mockReset().mockResolvedValue({ items: [], hasMore: false, nextCursor: null, limit: 25, offset: 0 });
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.warning).mockReset();
  vi.mocked(toast.error).mockReset();
});

it("renames a branch and says SFA now shows the new name", async () => {
  vi.mocked(updatePartySiteApi).mockResolvedValue({ ...kmall, name: "Cleanshelf Kiambu Mall", sfaSync: { synced: true, applies: true, message: "updated" } });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]);
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "  Cleanshelf   Kiambu Mall " } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(updatePartySiteApi).toHaveBeenCalledWith("site-km", expect.objectContaining({ name: "Cleanshelf Kiambu Mall", code: "KM" })));
  expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("SFA now shows it"));
});

it("adds a branch and warns when SFA could not be updated", async () => {
  vi.mocked(createPartySiteApi).mockResolvedValue({ id: "new", sfaSync: { synced: false, applies: true, message: "SFA answered 502." } });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "Cleanshelf Thika" } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(createPartySiteApi).toHaveBeenCalledWith(expect.objectContaining({ partyId: "hq", name: "Cleanshelf Thika", siteType: "BRANCH" })));
  expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("SFA was not updated"));
});

it("shows the existing branch while a new one is typed and edits it instead", async () => {
  vi.mocked(fetchSimilarPartySitesApi).mockResolvedValue({ erp: [kmall], sfa: [], sfaChecked: true });
  vi.mocked(updatePartySiteApi).mockResolvedValue({ ...kmall, sfaSync: { synced: true, applies: true, message: "updated" } });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "cleanshelf kmall" } });
  await waitFor(() => expect(fetchSimilarPartySitesApi).toHaveBeenCalledWith({ partyId: "hq", name: "cleanshelf kmall" }));
  fireEvent.click(await screen.findByRole("button", { name: /Cleanshelf K mall.*In this ERP/ }));
  expect(screen.getByRole("button", { name: "Save branch" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel selection" }));
  expect(screen.getByRole("button", { name: /Cleanshelf K mall.*In this ERP/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Cleanshelf K mall.*In this ERP/ }));
  fireEvent.click(screen.getByRole("button", { name: "Edit this branch" }));
  expect(screen.getByText("Edit branch")).toBeInTheDocument();
  expect(screen.getByLabelText("Branch name")).toHaveValue("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(updatePartySiteApi).toHaveBeenCalledWith("site-km", expect.objectContaining({ name: "Cleanshelf K mall" })));
  expect(createPartySiteApi).not.toHaveBeenCalled();
});

it("adds a branch SFA already has by linking it, not by creating a second one", async () => {
  vi.mocked(fetchSimilarPartySitesApi).mockResolvedValue({
    erp: [],
    sfa: [{ odaflowBranchId: "686a858526b9838cabbefe95", name: "Cleanshelf South B", address: "Mombasa Rd" }],
    sfaChecked: true,
  });
  vi.mocked(createPartySiteApi).mockResolvedValue({ id: "new", sfaSync: { synced: true, applies: true, message: "updated" } });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "sou" } });
  fireEvent.click(await screen.findByRole("button", { name: /Cleanshelf South B.*In SFA/ }));
  fireEvent.click(screen.getByRole("button", { name: "Use this branch" }));
  expect(screen.getByLabelText("Branch name")).toHaveValue("Cleanshelf South B");
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(createPartySiteApi).toHaveBeenCalledWith(expect.objectContaining({
    partyId: "hq",
    name: "Cleanshelf South B",
    odaflowBranchId: "686a858526b9838cabbefe95",
  })));
});

it("says when nothing matches, so saving adds a new branch", async () => {
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "Thi" } });
  expect(await screen.findByText(/matches “Thi”\. Saving adds a new branch/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save branch" })).toBeEnabled();
});

it("opens the existing branch when the server says the name is taken", async () => {
  vi.mocked(createPartySiteApi).mockRejectedValue(Object.assign(new Error("already has a branch"), { status: 409, body: { details: { siteId: "site-km" } } }));
  vi.mocked(fetchPartySiteApi).mockResolvedValue(kmall);
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "K-Mall" } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await screen.findByText("Edit branch");
  expect(screen.getByLabelText("Branch name")).toHaveValue("Cleanshelf K mall");
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("open here to edit instead"));
});

it("offers no deactivate, links each branch to its orders, and sends a missing branch to SFA", async () => {
  vi.mocked(syncPartySiteToSfaApi).mockResolvedValue({ sfaSync: { synced: true, applies: true, message: "created" } });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Cleanshelf K mall");
  expect(screen.queryByRole("button", { name: /deactivate/i })).not.toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "View orders" })[1]).toHaveAttribute("href", "/sales/customers/hq?tab=orders&branch=site-km");
  expect(screen.getByText("Not in SFA")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send to SFA" }));
  await waitFor(() => expect(syncPartySiteToSfaApi).toHaveBeenCalledWith("site-ju", { force: false }));
  expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Cleanshelf Juja sent"));
});

it("hides edits without write access", async () => {
  render(<CustomerBranchesPanel partyId="hq" canWrite={false} />);
  await screen.findByText("Cleanshelf K mall");
  expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send to SFA" })).not.toBeInTheDocument();
});

it("lists customers on the Branches page and shows the chosen customer's branches", async () => {
  const { rerender } = render(<CustomerBranchesPage />);
  fireEvent.click(await screen.findByRole("button", { name: /Cleanshelf/ }));
  expect(nav.replace).toHaveBeenCalledWith("/sales/customer-branches?customer=hq", { scroll: false });
  expect(screen.getByText("Choose a customer")).toBeInTheDocument();
  nav.params = new URLSearchParams("customer=hq");
  rerender(<CustomerBranchesPage />);
  expect(await screen.findByText("Cleanshelf K mall")).toBeInTheDocument();
  expect(fetchPartySitesApi).toHaveBeenLastCalledWith(expect.objectContaining({ partyId: "hq", withDetails: true }));
});

it("searches customers and branch names from the Branches page", async () => {
  render(<CustomerBranchesPage />);
  await screen.findByRole("button", { name: /Duka Moja/ });
  fireEvent.change(screen.getByLabelText("Search customers or branches"), { target: { value: "kmall" } });
  await waitFor(() => expect(fetchBranchCustomersApi).toHaveBeenLastCalledWith("kmall"));
});

it("asks for the customer when a branch is added from the Branches page", async () => {
  render(<CustomerBranchesPage />);
  await screen.findByRole("button", { name: /Cleanshelf/ });
  fireEvent.click(screen.getByRole("button", { name: /Add branch/ }));
  fireEvent.change(screen.getByLabelText("Branch name"), { target: { value: "Naivas Kitale" } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  expect(toast.error).toHaveBeenCalledWith("Choose the customer this branch belongs to.");
  expect(createPartySiteApi).not.toHaveBeenCalled();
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

it("merges a duplicate branch into the one SFA has instead of sending it again", async () => {
  const copy = { ...juja, id: "site-dup", name: "K MALL", duplicateOf: { siteId: "site-km", name: "Cleanshelf K mall", exact: true } };
  vi.mocked(fetchPartySitesApi).mockResolvedValue({ items: [kmall, copy], nextCursor: null });
  vi.mocked(mergePartySiteApi).mockResolvedValue({ fromSiteId: "site-dup", intoSiteId: "site-km", intoName: "Cleanshelf K mall", documents: 4, expectedOrders: 0, loadNotes: 0, movedSfaLink: false });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  await screen.findByText("Same as Cleanshelf K mall");
  expect(screen.queryByRole("button", { name: "Send to SFA" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Different branch/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Merge into Cleanshelf K mall" }));
  fireEvent.click(await screen.findByRole("button", { name: "Merge" }));
  await waitFor(() => expect(mergePartySiteApi).toHaveBeenCalledWith("site-dup", "site-km"));
  expect(toast.success).toHaveBeenCalledWith("K MALL merged into Cleanshelf K mall. 4 documents moved.");
});

it("offers to merge when Send to SFA finds the branch is already there, and lets a close name be sent anyway", async () => {
  const close = { ...juja, duplicateOf: { siteId: "site-km", name: "Cleanshelf K mall", exact: false } };
  vi.mocked(fetchPartySitesApi).mockResolvedValue({ items: [kmall, close], nextCursor: null });
  vi.mocked(syncPartySiteToSfaApi).mockResolvedValue({ sfaSync: { synced: true, applies: true, message: "created" } });
  render(<CustomerBranchesPanel partyId="hq" canWrite />);
  fireEvent.click(await screen.findByRole("button", { name: "Different branch: send to SFA" }));
  await waitFor(() => expect(syncPartySiteToSfaApi).toHaveBeenCalledWith("site-ju", { force: true }));
});

it("opens the add form for the customer when it comes from an order's Ship to", async () => {
  nav.params = new URLSearchParams("customer=hq&add=1&name=Cleanshelf Thika");
  render(<CustomerBranchesPage />);
  expect(await screen.findByLabelText("Branch name")).toHaveValue("Cleanshelf Thika");
  vi.mocked(createPartySiteApi).mockResolvedValue({ id: "new", sfaSync: { synced: true, applies: true, message: "created" } });
  fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
  await waitFor(() => expect(createPartySiteApi).toHaveBeenCalledWith(expect.objectContaining({ partyId: "hq", name: "Cleanshelf Thika" })));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Branch saved. Go back to the order: it is in the Ship to list now."));
});
