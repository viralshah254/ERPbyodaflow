import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { JoyOrderShipToField } from "./JoyOrderAssignmentFields";

const update = vi.hoisted(() => vi.fn());
const sites = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/joy-route-orders", () => ({ updateJoySalesOrderAssignment: update }));
vi.mock("@/lib/api/lookups", () => ({
  fetchWarehouseOptions: vi.fn(async () => [
    { id: "dispatch-store", label: "DISPATCH - Dispatch" },
    { id: "fg", label: "FG - Finished goods" },
    { id: "c4", label: "C4 - C4 FRI" },
  ]),
}));
vi.mock("@/lib/api/parties", () => ({
  fetchPartyByIdApi: vi.fn(async () => ({ id: "cust", address: { line1: "Head office, Thika" } })),
}));
vi.mock("@/lib/api/party-sites", () => ({
  fetchPartySitesApi: sites,
  fetchPartySiteApi: vi.fn(),
  newBranchHref: (partyId: string, name?: string) => `/sales/customer-branches?customer=${partyId}&add=1&name=${name ?? ""}`,
}));
vi.mock("@/components/ui/async-searchable-select", () => ({
  AsyncSearchableSelect: ({
    id,
    value,
    onValueChange,
    loadOptions,
    placeholder,
    disabled,
    onCreateNew,
    reloadToken,
  }: {
    reloadToken?: string;
    id?: string;
    value?: string;
    placeholder: string;
    disabled?: boolean;
    onValueChange: (id: string) => void;
    onCreateNew?: (query: string) => void;
    loadOptions?: (query: string) => Promise<Array<{ id: string; label: string }> | { options: Array<{ id: string; label: string }> }>;
  }) => {
    const [options, setOptions] = React.useState<Array<{ id: string; label: string }>>([]);
    React.useEffect(() => {
      let live = true;
      void Promise.resolve(loadOptions?.("")).then((result) => {
        if (!live || !result) return;
        setOptions(Array.isArray(result) ? result : result.options);
      });
      return () => { live = false; };
    }, [loadOptions, reloadToken]);
    return (
      <div>
        <select aria-label={placeholder} id={id} disabled={disabled} value={value ?? ""} onChange={(event) => onValueChange(event.target.value)}>
          <option value="">Choose</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        {onCreateNew ? <button type="button" onClick={() => onCreateNew("Westlands shop")}>Save new branch</button> : null}
      </div>
    );
  },
}));

beforeEach(() => {
  update.mockReset();
  sites.mockReset();
  update.mockImplementation(async (_id: string, body: { sourceWarehouseId?: string; shipToSiteId?: string; deliveryAddress?: string }) => body);
  sites.mockResolvedValue({
    items: [{
      id: "site-1",
      partyId: "cust",
      siteType: "BRANCH",
      name: "Kimbo",
      address: { line1: "Kimbo stage" },
      status: "ACTIVE",
    }],
    nextCursor: null,
  });
});

it("lists the customer branches and saves a typed delivery address", async () => {
  const onSaved = vi.fn();
  render(
    <JoyOrderShipToField
      documentId="so-1"
      partyId="cust"
      deliveryAddress="Old shop"
      canEdit
      onSaved={onSaved}
    />,
  );
  await waitFor(() => expect(screen.getByRole("option", { name: "Kimbo" })).toBeInTheDocument());
  expect(screen.getByRole("option", { name: "Customer address" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Select a branch"), { target: { value: "site-1" } });
  await waitFor(() => expect(update).toHaveBeenCalledWith("so-1", {
    shipToSiteId: "site-1",
    deliveryAddress: "Kimbo",
  }));

  fireEvent.change(screen.getByLabelText("Delivery address"), { target: { value: "Gate B, behind the stage" } });
  fireEvent.click(screen.getByRole("button", { name: "Save address" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("so-1", { deliveryAddress: "Gate B, behind the stage" }));
});

it("Save new branch opens the Branches page for this customer in a new tab, and the list reloads on return", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  render(
    <JoyOrderShipToField documentId="so-1" partyId="cust" deliveryAddress="" canEdit onSaved={vi.fn()} />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Save new branch" }));
  expect(open).toHaveBeenCalledWith("/sales/customer-branches?customer=cust&add=1&name=Westlands shop", "_blank", "noopener");
  expect(update).not.toHaveBeenCalled();

  const loadsBefore = sites.mock.calls.length;
  window.dispatchEvent(new Event("focus"));
  await waitFor(() => expect(sites.mock.calls.length).toBeGreaterThan(loadsBefore));
  open.mockRestore();
});
