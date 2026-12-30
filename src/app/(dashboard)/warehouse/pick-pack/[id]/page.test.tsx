import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchPickPackTask: vi.fn(),
  fetchProductsPageApi: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "t1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/warehouse/pick-pack/t1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/layout/page-shell", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/warehouse/warehouse-product-picker", () => ({
  WarehouseProductPicker: () => null,
  formatProductPickerLabel: () => "",
  productPickerAvailability: () => undefined,
}));
vi.mock("@/lib/inventory/stock-correction", () => ({
  useStockCorrectionAccess: () => ({ controlled: false }),
}));
vi.mock("@/lib/rbac/use-write-guard", async (original) => ({
  ...(await original<object>()),
  useCanWriteInventory: () => true,
}));
vi.mock("@/lib/api/lookups", async (original) => ({
  ...(await original<object>()),
  fetchWarehouseOptions: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/api/products", async (original) => ({
  ...(await original<object>()),
  fetchProductsPageApi: mocks.fetchProductsPageApi,
}));
vi.mock("@/lib/api/warehouse-execution", async (original) => ({
  ...(await original<object>()),
  fetchPickPackTask: mocks.fetchPickPackTask,
  fetchPickPackTasks: vi.fn().mockResolvedValue([]),
}));

import { useOrgContextStore } from "@/stores/orgContextStore";
import PickPackDetailPage from "./page";

const line = {
  id: "l1",
  productId: "p1",
  productName: "Toffee 100g",
  sku: "SKU-1",
  barcode: "6160000000001",
  quantity: 20,
  pickedQty: 0,
  onHandWarehouse: 100,
};

async function open(flag: boolean) {
  useOrgContextStore.setState({
    templateId: "fmcg-manufacturer",
    industryCategory: "FMCG",
    featureFlags: { packWrongScanList: flag },
  } as never);
  render(<PickPackDetailPage />);
  await screen.findByLabelText("Scan pack");
}

function scan(value: string) {
  const input = screen.getByLabelText("Scan pack") as HTMLInputElement;
  act(() => input.focus());
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: "Enter" });
}

const area = () => screen.queryByRole("region", { name: "Wrong items scanned" });
const packed = () => (document.querySelector("[data-pack-qty]") as HTMLInputElement).value;

describe("pick & pack wrong scans", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    mocks.fetchPickPackTask.mockResolvedValue({
      id: "t1",
      reference: "PP-1",
      status: "PENDING",
      warehouse: "Main",
      warehouseId: "w1",
      lines: [line],
    });
    mocks.fetchProductsPageApi.mockResolvedValue({
      items: [{ id: "p9", sku: "SKU-9", name: "Cardamom 100g", barcode: "6169999999999" }],
      hasMore: false,
      nextCursor: null,
    });
  });
  afterEach(cleanup);

  it("keeps a wrong scan listed after later good scans, until it is taken out", async () => {
    await open(true);
    scan("6169999999999 6");
    scan("6160000000001 5");
    expect(area()).toHaveTextContent("Wrong items scanned (1)");
    await waitFor(() => expect(area()).toHaveTextContent("Cardamom 100g"));
    expect(area()).toHaveTextContent("6 pcs");
    expect(packed()).toBe("5");
    fireEvent.click(screen.getByRole("button", { name: "Taken out Cardamom 100g" }));
    expect(area()).toBeNull();
    expect(packed()).toBe("5");
  });

  it("names the product when the scanner restarted the read", async () => {
    mocks.fetchProductsPageApi.mockResolvedValue({
      items: [{ id: "p8", sku: "SKU-8", name: "Mixed Spices 100g", barcode: "6161105840756" }],
      hasMore: false,
      nextCursor: null,
    });
    await open(true);
    scan("616116161105840756 12");
    await waitFor(() => expect(area()).toHaveTextContent("Mixed Spices 100g"));
    expect(area()).toHaveTextContent("6161105840756 · Not on this order");
  });

  it("undo after a wrong scan removes that scan, not the good one before it", async () => {
    await open(true);
    scan("6160000000001 5");
    scan("6169999999999 6");
    fireEvent.click(screen.getByRole("button", { name: "Undo last scan" }));
    expect(area()).toBeNull();
    expect(packed()).toBe("5");
  });

  it("lists scans above the ordered quantity under the order's product", async () => {
    await open(true);
    scan("6160000000001 24");
    expect(area()).toHaveTextContent("Toffee 100g");
    expect(area()).toHaveTextContent("More than ordered");
    expect(packed()).toBe("0");
  });

  it("is off for organisations without the flag", async () => {
    await open(false);
    scan("6169999999999 6");
    expect(screen.getByText("Not on this order")).toBeInTheDocument();
    expect(area()).toBeNull();
  });
});
