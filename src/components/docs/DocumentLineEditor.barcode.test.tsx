import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DocumentLineEditor, resetLineEditorFetchCache, type DocumentLine } from "./DocumentLineEditor";
import { fetchProductsApi, fetchProductsPageApi } from "@/lib/api/products";
import { fetchDocumentProductDataApi } from "@/lib/api/product-master";
import { setProductsCache } from "@/lib/data/products.repo";
import { useOrgContextStore } from "@/stores/orgContextStore";

vi.mock("@/lib/api/products", () => ({ fetchProductsPageApi: vi.fn(), fetchProductApi: vi.fn().mockResolvedValue(null), fetchProductsApi: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ isApiConfigured: () => true }));
vi.mock("@/lib/api/pricing", () => ({ fetchPriceListsForUi: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/api/product-master", () => ({ fetchProductVariantsApi: vi.fn().mockResolvedValue([]), fetchDocumentProductDataApi: vi.fn() }));

const mint = { id: "mint", code: "61640004580262", sku: "SKU-001", barcode: "6164000458026", name: "AFRICA MINT 100GM", size: "100g", unit: "PCS", baseUom: "PCS", productType: "FINISHED", status: "ACTIVE" };
const label = { id: "label", code: "LABELSALT400G", sku: "SKU-159", name: "LABEL SALT", size: "LABELSALT", unit: "KG", baseUom: "KG", productType: "RAW", status: "ACTIVE" };

function PurchaseForm({ price = 0 }: { price?: number }) {
  const [lines, setLines] = React.useState<DocumentLine[]>([]);
  return (
    <DocumentLineEditor currency="KES" fmcgOrg useCostPricing mode="purchasing" productFilter="purchasable" lines={lines} onLinesChange={setLines}
      packagingByProductId={{}}
      lastPurchasePricesByProductId={price ? { mint: [{ key: "mint", unit: "PCS", priceExclusive: price, priceInclusive: price, sameSupplier: true, documentType: "bill" }] } : undefined} />
  );
}
const search = () => screen.getByRole("combobox", { name: "Search products to add" });
const setFlag = (on: boolean) => useOrgContextStore.setState({ featureFlags: on ? { docLinesQtyFirst: true } : {} });

beforeEach(() => {
  resetLineEditorFetchCache();
  setProductsCache([]);
  setFlag(true);
  vi.mocked(fetchProductsPageApi).mockReset().mockResolvedValue({ items: [mint, label], hasMore: false, nextCursor: null } as never);
  vi.mocked(fetchProductsApi).mockReset().mockImplementation(async (o) => (String(o?.search).toLowerCase().includes("mint") || o?.search === mint.barcode ? [mint] : [label]) as never);
  vi.mocked(fetchDocumentProductDataApi).mockReset().mockImplementation(async (ids) =>
    Object.fromEntries(ids.map((id) => [id, { pricing: [], packaging: id === "mint" ? [{ uom: "CARTON", unitsPer: 24, baseUom: "PCS" }] : [] }])) as never);
});

it("searches in place, shows the barcode once with unit and packs, and has no Browse", async () => {
  render(<PurchaseForm />);
  await waitFor(() => expect(search()).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Browse" })).toBeNull();
  fireEvent.change(search(), { target: { value: "africamint" } });
  const row = await screen.findByRole("option", { name: /AFRICA MINT/ });
  await waitFor(() => expect(row).toHaveTextContent("PCS · CARTON = 24 PCS · Finished product"));
  expect(row.textContent?.split("6164000458026").length).toBe(2);
  expect(row).not.toHaveTextContent(mint.code);
  expect(row).not.toHaveTextContent("SKU-001");
  expect(row).not.toHaveTextContent("100g");
});

it("goes product, quantity, cost when unknown, then the next product with Enter", async () => {
  render(<PurchaseForm />);
  await waitFor(() => expect(search()).toBeEnabled());
  // Empty box: Enter adds nothing.
  fireEvent.keyDown(search(), { key: "Enter" });
  expect(screen.queryByLabelText(/^Quantity for/)).toBeNull();

  // Enter before the server answers waits for the answer.
  fireEvent.change(search(), { target: { value: mint.barcode } });
  fireEvent.keyDown(search(), { key: "Enter" });
  const qty = await screen.findByLabelText("Quantity for AFRICA MINT 100GM");
  await waitFor(() => expect(qty).toHaveFocus());
  expect(screen.getByText(mint.barcode)).toBeInTheDocument();
  fireEvent.change(qty, { target: { value: "2000" } });
  fireEvent.keyDown(qty, { key: "Enter" });
  const cost = screen.getByLabelText("Cost for AFRICA MINT 100GM");
  expect(cost).toHaveFocus();
  fireEvent.change(cost, { target: { value: "35" } });
  fireEvent.keyDown(cost, { key: "Enter" });
  expect(search()).toHaveFocus();
  expect(search()).toHaveValue("");

  fireEvent.change(search(), { target: { value: "label" } });
  fireEvent.keyDown(search(), { key: "Enter" });
  const second = await screen.findByLabelText("Quantity for LABEL SALT");
  expect(screen.getByText("SKU-159")).toBeInTheDocument();
  await waitFor(() => expect(second).toHaveFocus());
  // From the first line's cost, Enter goes to the second line's quantity.
  fireEvent.keyDown(cost, { key: "Enter" });
  expect(second).toHaveFocus();
});

it("skips the cost when the last purchase cost is known", async () => {
  render(<PurchaseForm price={35} />);
  await waitFor(() => expect(search()).toBeEnabled());
  fireEvent.change(search(), { target: { value: "mint" } });
  fireEvent.keyDown(search(), { key: "Enter" });
  const qty = await screen.findByLabelText("Quantity for AFRICA MINT 100GM");
  await waitFor(() => expect(qty).toHaveFocus());
  fireEvent.keyDown(qty, { key: "Enter" });
  expect(search()).toHaveFocus();
});

it("leaves companies without the flag on Browse and product codes", async () => {
  setFlag(false);
  render(<PurchaseForm />);
  await waitFor(() => expect(search()).toBeEnabled());
  expect(screen.getByRole("button", { name: "Browse" })).toBeInTheDocument();
  fireEvent.change(search(), { target: { value: "mint" } });
  const row = await screen.findByRole("option", { name: /AFRICA MINT/ });
  expect(row).toHaveTextContent(mint.code);
  await new Promise((r) => setTimeout(r, 300));
  expect(fetchProductsApi).toHaveBeenLastCalledWith(expect.objectContaining({ purchasable: true, limit: 30 }));
  expect(fetchDocumentProductDataApi).not.toHaveBeenCalled();
});

it("blanks a 0 cost or quantity on focus and puts 0 back when left empty", async () => {
  render(<PurchaseForm />);
  await waitFor(() => expect(search()).toBeEnabled());
  fireEvent.change(search(), { target: { value: "mint" } });
  fireEvent.keyDown(search(), { key: "Enter" });
  const qty = await screen.findByLabelText("Quantity for AFRICA MINT 100GM");
  const cost = screen.getByLabelText("Cost for AFRICA MINT 100GM");
  for (const field of [cost, qty]) {
    fireEvent.focus(field);
    if (field === qty) {
      expect(field).toHaveValue("1");
      fireEvent.change(field, { target: { value: "0" } });
      fireEvent.blur(field);
      fireEvent.focus(field);
    }
    expect(field).toHaveValue("");
    fireEvent.blur(field);
    expect(field).toHaveValue("0");
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "40" } });
    fireEvent.blur(field);
    expect(field).toHaveValue("40");
    // A real value stays on focus.
    fireEvent.focus(field);
    expect(field).toHaveValue("40");
    fireEvent.blur(field);
  }
});

it("finds finished goods on a purchase order, which the purchasable list leaves out", async () => {
  vi.mocked(fetchProductsPageApi).mockResolvedValue({ items: [label], hasMore: false, nextCursor: null } as never);
  vi.mocked(fetchProductsApi).mockImplementation(async (o) => (typeof o === "object" && o.purchasable ? [] : [mint]) as never);
  render(<PurchaseForm />);
  await waitFor(() => expect(search()).toBeEnabled());
  fireEvent.change(search(), { target: { value: "africa mint 100g" } });
  expect(await screen.findByRole("option", { name: /AFRICA MINT 100GM/ })).toBeInTheDocument();
  expect(fetchProductsApi).toHaveBeenLastCalledWith(expect.objectContaining({ status: "ACTIVE", search: "africa mint 100g" }));
});
