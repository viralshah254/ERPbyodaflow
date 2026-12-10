import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { JoyOrderShipToField, JoyOrderWarehouseField } from "./JoyOrderAssignmentFields";

const update = vi.hoisted(() => vi.fn());
const sites = vi.hoisted(() => vi.fn());
const createSite = vi.hoisted(() => vi.fn());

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
  createPartySiteApi: createSite,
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
  }: {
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
    }, [loadOptions]);
    return (
      <div>
        <select aria-label={placeholder} id={id} disabled={disabled} value={value ?? ""} onChange={(event) => onValueChange(event.target.value)}>
          <option value="">Choose</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        {onCreateNew ? <button type="button" onClick={() => onCreateNew("Westlands shop")}>Save typed address</button> : null}
      </div>
    );
  },
}));

beforeEach(() => {
  update.mockReset();
  sites.mockReset();
  createSite.mockReset();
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

it("lists warehouses and saves the pick store", async () => {
  const onSaved = vi.fn();
  render(
    <JoyOrderWarehouseField documentId="so-1" sourceWarehouseId="" canEdit onSaved={onSaved} />,
  );
  const select = await screen.findByLabelText("Select a warehouse");
  await waitFor(() => expect(screen.getByRole("option", { name: "FG - Finished goods" })).toBeInTheDocument());
  expect(screen.getByRole("option", { name: "DISPATCH" })).toBeInTheDocument();
  fireEvent.change(select, { target: { value: "fg" } });
  await waitFor(() => expect(update).toHaveBeenCalledWith("so-1", { sourceWarehouseId: "fg" }));
  expect(onSaved).toHaveBeenCalled();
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
    deliveryAddress: "Kimbo\nKimbo stage",
  }));

  fireEvent.change(screen.getByLabelText("Delivery address"), { target: { value: "Gate B, behind the stage" } });
  fireEvent.click(screen.getByRole("button", { name: "Save address" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("so-1", { deliveryAddress: "Gate B, behind the stage" }));
});

it("saves a typed address as a branch on the customer", async () => {
  createSite.mockResolvedValue({ id: "site-2" });
  sites.mockImplementation(async (params?: { search?: string }) => {
    if (params?.search === "Westlands shop") return { items: [], nextCursor: null };
    return {
      items: [{
        id: "site-1",
        partyId: "cust",
        siteType: "BRANCH",
        name: "Kimbo",
        address: { line1: "Kimbo stage" },
        status: "ACTIVE",
      }],
      nextCursor: null,
    };
  });
  render(
    <JoyOrderShipToField documentId="so-1" partyId="cust" deliveryAddress="" canEdit onSaved={vi.fn()} />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Save typed address" }));
  await waitFor(() => expect(createSite).toHaveBeenCalledWith(expect.objectContaining({
    partyId: "cust",
    siteType: "BRANCH",
    name: "Westlands shop",
  })));
  await waitFor(() => expect(update).toHaveBeenCalledWith("so-1", {
    shipToSiteId: "site-2",
    deliveryAddress: "Westlands shop",
  }));
});
