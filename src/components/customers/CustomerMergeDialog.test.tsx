import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CustomerMergeDialog } from "./CustomerMergeDialog";
import { searchPartyLookupOptionsApi } from "@/lib/api/parties";
import { fetchPartyMergeApi, fetchPartyMergePreviewApi, mergePartyApi, type PartyMergeStatus } from "@/lib/api/party-merge";
import { toast } from "sonner";

vi.mock("@/lib/api/parties", () => ({ searchPartyLookupOptionsApi: vi.fn() }));
vi.mock("@/lib/api/party-merge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/party-merge")>()),
  fetchPartyMergePreviewApi: vi.fn(),
  fetchPartyMergeApi: vi.fn(),
  mergePartyApi: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));

const rymatt = { id: "rymatt", name: "RYMATT HOLDINGS LTD", code: "JSB3016" };
const status = (over: Partial<PartyMergeStatus>): PartyMergeStatus => ({
  mergeId: "m1", status: "RUNNING", fromPartyId: "rymatt", intoPartyId: "raymatt", fromName: "RYMATT HOLDINGS LTD",
  intoName: "RAYMATT NDOIZI", moved: {}, total: 0, sfaStillHasBoth: false, step: null, stepIndex: null, stepCount: null, error: null,
  ...over,
});

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.mocked(searchPartyLookupOptionsApi).mockReset().mockResolvedValue([
    { id: "rymatt", label: "RYMATT HOLDINGS LTD" },
    { id: "raymatt", label: "RAYMATT NDOIZI", code: "JSB3956" },
  ]);
  vi.mocked(fetchPartyMergePreviewApi).mockReset().mockResolvedValue({
    from: { id: "rymatt", name: "RYMATT HOLDINGS LTD", code: "JSB3016", counts: { documents: 12, payments: 1, sfaLinks: 1, sfaEntityLinks: 1, assets: 2 } },
    into: { id: "raymatt", name: "RAYMATT NDOIZI", code: "JSB3956", counts: {}, removed: false },
  });
  vi.mocked(mergePartyApi).mockReset().mockResolvedValue(status({}));
  vi.mocked(fetchPartyMergeApi).mockReset()
    .mockResolvedValueOnce(status({ total: 4_000, stepIndex: 11, stepCount: 38 }))
    .mockResolvedValue(status({ status: "DONE", total: 1_250_013, moved: { postingLines: 1_250_000 }, sfaStillHasBoth: true }));
});

it("picks the customer to keep, shows what moves, and merges", async () => {
  const onMerged = vi.fn();
  const onOpenChange = vi.fn();
  render(<CustomerMergeDialog open customer={rymatt} onOpenChange={onOpenChange} onMerged={onMerged} pollMs={10} />);

  fireEvent.change(screen.getByLabelText("Customer to keep"), { target: { value: "raymatt" } });
  // The duplicate itself is not offered as the customer to keep.
  const option = await screen.findByRole("option", { name: /RAYMATT NDOIZI/ });
  expect(screen.queryByRole("option", { name: /RYMATT HOLDINGS LTD/ })).toBeNull();
  fireEvent.click(option);

  expect(await screen.findByText("12 orders, invoices and credit notes")).toBeTruthy();
  expect(screen.getByText("1 payment")).toBeTruthy();
  expect(screen.getByText("2 SFA links")).toBeTruthy();
  expect(screen.getByText("2 other records")).toBeTruthy();
  expect(fetchPartyMergePreviewApi).toHaveBeenCalledWith("rymatt", "raymatt");

  // Told before clicking: it cannot be undone and a long history takes a while.
  expect(screen.getByText("This cannot be undone.")).toBeTruthy();
  expect(screen.getByText(/can take several minutes/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Merge into RAYMATT NDOIZI" }));
  await waitFor(() => expect(mergePartyApi).toHaveBeenCalledWith("rymatt", "raymatt"));
  expect(await screen.findByText(/Please wait/)).toBeTruthy();
  expect(await screen.findByText("4,000 records moved so far (step 11 of 38).")).toBeTruthy();
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("RYMATT HOLDINGS LTD merged into RAYMATT NDOIZI. 1,250,013 records moved."));
  expect(onMerged).toHaveBeenCalledTimes(2);
  expect(toast.message).toHaveBeenCalledWith(expect.stringContaining("Merge them in SFA too"));
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("offers to try again when the merge stopped", async () => {
  vi.mocked(fetchPartyMergeApi).mockReset().mockResolvedValue(status({ status: "FAILED", total: 2_000, error: "Connection lost." }));
  render(<CustomerMergeDialog open customer={rymatt} onOpenChange={vi.fn()} pollMs={10} />);
  fireEvent.change(screen.getByLabelText("Customer to keep"), { target: { value: "raymatt" } });
  fireEvent.click(await screen.findByRole("option", { name: /RAYMATT NDOIZI/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Merge into RAYMATT NDOIZI" }));
  expect(await screen.findByText("The merge stopped before it finished.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(mergePartyApi).toHaveBeenCalledTimes(2));
});

it("shows the server's reason when the merge is refused", async () => {
  vi.mocked(mergePartyApi).mockRejectedValue(new Error("RAYMATT NDOIZI was removed. Choose another customer to keep."));
  render(<CustomerMergeDialog open customer={rymatt} onOpenChange={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Customer to keep"), { target: { value: "raymatt" } });
  fireEvent.click(await screen.findByRole("option", { name: /RAYMATT NDOIZI/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Merge into RAYMATT NDOIZI" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("RAYMATT NDOIZI was removed. Choose another customer to keep."));
});
