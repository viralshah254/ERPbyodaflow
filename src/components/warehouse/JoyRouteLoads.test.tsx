import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { JoyLoaderNote, JoyRouteLoads } from "./JoyRouteLoads";

const location = vi.hoisted(() => ({ search: "" }));
const navigation = vi.hoisted(() => ({ push: vi.fn() }));
const access = vi.hoisted(() => ({ write: false }));
const api = vi.hoisted(() => ({
  waiting: [] as Array<{
    warehouseId: string;
    warehouseName: string;
    sourceWarehouseId?: string;
    sourceWarehouseName?: string;
    orderCount: number;
    orders: Array<{
      id: string;
      number: string;
      customerName: string;
      branchName: string;
      salesRepName?: string;
      orderedAt?: string;
      lines: Array<{ lineId: string; productId: string; name: string; quantity: number }>;
    }>;
    products: Array<{ productId: string; sku?: string; name: string; orderedQty: number; availableQty?: number; shortQty?: number; piecesPerCrate?: number | null }>;
    salesReps?: Array<{ id: string; name: string; phone?: string }>;
  }>,
  notes: [] as Array<Record<string, unknown>>,
  trucks: [] as string[],
  allocate: vi.fn(),
  create: vi.fn(),
  documents: vi.fn(),
  transfer: vi.fn(),
  signPost: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => ({ push: navigation.push }),
}));
vi.mock("@/lib/rbac/use-write-guard", () => ({ useHasPermission: () => access.write }));
vi.mock("@/lib/api/joy-dispatch", () => ({
  fetchJoyLoadNotes: async () => ({
    notes: api.notes,
    waiting: api.waiting,
    trucks: api.trucks,
    dispatchWarehouseName: "DISPATCH - DISPATCH WAREHOUSE",
    dispatchWarehouseId: "dispatch-1",
    stores: [{ id: "dispatch-1", name: "DISPATCH - DISPATCH WAREHOUSE" }],
  }),
  fetchJoyLoadNoteDetail: async (id: string) => {
    const note = api.notes.find((row) => row.id === id);
    if (!note) throw new Error("Loading note not found.");
    return { note, dispatchWarehouseName: "DISPATCH - DISPATCH WAREHOUSE", dispatchWarehouseId: "dispatch-1" };
  },
  searchJoyLoadNotes: async (query: { section: string }) => {
    const stage = (note: Record<string, unknown>) =>
      note.departedAt ? "Left" : note.status === "AWAITING_FINANCE" || note.status === "INVOICING" ? "Finance review" : "Invoices & delivery notes";
    const inSection = (note: Record<string, unknown>) =>
      query.section === "all" ||
      (query.section === "finance" ? note.status === "AWAITING_FINANCE" || note.status === "INVOICING"
        : query.section === "left" ? Boolean(note.departedAt) : query.section === "extra" ? false : !note.departedAt);
    const items = api.notes.filter(inSection).map((note) => ({
      id: note.id, number: note.number, date: note.date, createdAt: note.createdAt, truck: note.truck,
      routeName: note.routeWarehouseName, stage: stage(note), status: note.status, orderCount: 1, customers: [],
      salesReps: [], invoiceCount: 0, deliveryNoteCount: 0, extraQty: 0,
    }));
    return {
      view: "notes", section: query.section, sort: "date", dir: "desc", items, page: 1, pageSize: 25, pages: 1, total: items.length,
      counts: { trucks: 0, left: 0, finance: 0, extra: 0, all: items.length }, facets: { salesReps: [], routes: [] }, truncated: false,
    };
  },
  setJoyRouteSourceStore: vi.fn().mockResolvedValue({ moved: 1 }),
  allocateJoyLoad: (...args: unknown[]) => api.allocate(...args),
  createJoyLoadNote: (...args: unknown[]) => api.create(...args),
  createJoyRouteDocuments: (...args: unknown[]) => api.documents(...args),
  saveJoyCrateSizes: vi.fn().mockResolvedValue({ saved: 0 }),
  setJoyLoadCrateSizes: vi.fn().mockResolvedValue({}),
  printJoyLoadNotePdf: vi.fn(),
  setJoyOrderLineQuantity: vi.fn(),
  leaveOutJoyShortStock: vi.fn(),
  transferJoyLoadStock: (...args: unknown[]) => api.transfer(...args),
  signPostJoyLoadInvoices: (...args: unknown[]) => api.signPost(...args),
  cancelJoyLoadNote: vi.fn(),
}));
vi.mock("@/lib/api/documents", () => ({
  documentActionApi: vi.fn().mockResolvedValue({}),
  downloadDocumentPdfApi: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/api/warehouse-transfers", () => ({
  downloadTransferPdf: vi.fn().mockResolvedValue(true),
  printTransferPdf: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/api/invoice-posting", () => ({
  useAccountingOnly: () => false,
}));
vi.mock("@/lib/api/sfa-sales-reps", () => ({
  fetchSfaSalesReps: vi.fn().mockResolvedValue({ reps: [], areas: [] }),
  createSfaSalesRep: vi.fn(),
  updateSfaSalesRepTill: vi.fn(),
}));
afterEach(() => {
  cleanup();
  location.search = "";
  access.write = false;
  api.waiting = [];
  api.notes = [];
  api.allocate.mockReset();
  api.create.mockReset();
  api.documents.mockReset();
  api.transfer.mockReset();
  api.signPost.mockReset();
  api.trucks = [];
  navigation.push.mockReset();
});

it("keeps dispatch steps out of the finance queue", async () => {
  location.search = "step=finance";
  render(<JoyRouteLoads />);
  expect(await screen.findByRole("heading", { name: "Loads awaiting finance" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Choose a truck" })).toBeNull();
  expect(screen.getByRole("link", { name: "Dispatch" })).toHaveAttribute("href", "?step=dispatch");
});

it("puts the sales-order route first without scrolling the app shell", async () => {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  location.search = "warehouse=meru";
  api.waiting = [
    {
      warehouseId: "other",
      warehouseName: "OTHER - OTHER",
      orderCount: 1,
      orders: [{ id: "so-1", number: "500001", customerName: "Shop", branchName: "", lines: [] }],
      products: [{ productId: "p1", sku: "29", name: "JOY SUPER BITES MANDAZI (180 GMS)", orderedQty: 1011 }],
    },
    {
      warehouseId: "meru",
      warehouseName: "MERU - EMBU",
      orderCount: 1,
      orders: [{ id: "so-2", number: "500013", customerName: "Shop", branchName: "", lines: [] }],
      products: [{ productId: "p2", sku: "1", name: "JOY QUEEN CAKES 4PCS (135 GMS)", orderedQty: 12 }],
    },
  ];
  render(<JoyRouteLoads />);
  const headings = await screen.findAllByRole("heading", { level: 3 });
  expect(headings.map((heading) => heading.textContent)).toEqual(["MERU - EMBU", "OTHER"]);
  expect(screen.getByText(/MERU - EMBU is first, from the sales order/)).toBeVisible();
  expect(scroll).not.toHaveBeenCalled();
});

it("lists a finance truck with its note, plate, route, and created time", async () => {
  location.search = "step=finance";
  api.notes = [{
    id: "n1",
    number: "LDN-0006",
    date: "2026-11-17T13:12:00.000Z",
    createdAt: "2026-11-17T13:12:00.000Z",
    loadedAt: "2026-11-17T13:18:00.000Z",
    status: "AWAITING_FINANCE",
    truck: "KBT 749H",
    routeWarehouseId: "meru",
    routeWarehouseName: "MERU - EMBU",
    fulfilmentWarehouseName: "DISPATCH",
    salesOrderIds: ["so-2"],
    lines: [{
      productId: "p2",
      sku: "1",
      name: "JOY QUEEN CAKES 4PCS (135 GMS)",
      unit: "EA",
      orderedQty: 12,
      loadedQty: 12,
      allocations: [{
        salesOrderId: "so-2",
        salesOrderNumber: "500013",
        customerName: "Naivas Embu",
        branchName: "Embu",
        lineId: "l1",
        orderedQty: 12,
        invoiceQty: 12,
      }],
    }],
    results: [],
  }];
  render(<JoyRouteLoads />);
  expect(await screen.findByText("LDN-0006")).toBeVisible();
  expect(screen.getByText("KBT 749H")).toBeVisible();
  expect(screen.getByText("MERU - EMBU")).toBeVisible();
  const created = new Date("2026-11-17T13:12:00.000Z");
  const createdLabel = `${created.toLocaleString(undefined, { day: "numeric", month: "short" })} · ${created.toLocaleString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  expect(screen.getByText(createdLabel)).toBeVisible();
  expect(screen.getByRole("link", { name: "Open pick list" })).toHaveAttribute("href", "/warehouse/route-pick-lists/n1");
  expect(screen.queryByRole("button", { name: "Confirm pick list" })).toBeNull();
});

it("shows the order and customer on the loader note page", async () => {
  api.notes = [{
    id: "n1",
    number: "LDN-0006",
    date: "2026-11-17T13:12:00.000Z",
    createdAt: "2026-11-17T13:12:00.000Z",
    loadedAt: "2026-11-17T13:18:00.000Z",
    status: "AWAITING_FINANCE",
    truck: "KBT 749H",
    routeWarehouseId: "meru",
    routeWarehouseName: "MERU - EMBU",
    fulfilmentWarehouseName: "DISPATCH",
    salesOrderIds: ["so-2"],
    lines: [{
      productId: "p2",
      sku: "1",
      name: "JOY QUEEN CAKES 4PCS (135 GMS)",
      unit: "EA",
      orderedQty: 12,
      loadedQty: 12,
      allocations: [{
        salesOrderId: "so-2",
        salesOrderNumber: "500013",
        customerName: "Naivas Embu",
        branchName: "Embu",
        lineId: "l1",
        orderedQty: 12,
        invoiceQty: 12,
      }],
    }],
    results: [],
  }];
  render(<JoyLoaderNote noteId="n1" />);
  expect(await screen.findByRole("heading", { name: "KBT 749H" })).toBeVisible();
  expect(screen.queryByText("Sales orders")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "JOY QUEEN CAKES 4PCS (135 GMS)" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("link", { name: "500013" })).toHaveAttribute("href", "/docs/sales-order/so-2");
  expect(within(dialog).getByText("Naivas Embu")).toBeVisible();
});

it("shows who ordered a product, and locks the quantity after an invoice", async () => {
  api.notes = [{
    id: "n1",
    number: "LDN-0006",
    date: "2026-12-10T19:43:00.000Z",
    createdAt: "2026-12-10T19:43:00.000Z",
    status: "CONFIRMED",
    truck: "KDS 368F",
    routeWarehouseId: "meru",
    routeWarehouseName: "TR FRIDAY",
    fulfilmentWarehouseName: "DISPATCH",
    salesOrderIds: ["so-56"],
    salesReps: [{ id: "rep-1", name: "PETER NYAMWANGE", phone: "+254790019622" }],
    lines: [{
      productId: "p1",
      sku: "1",
      name: "JOY QUEEN CAKES 4PCS (135 GMS)",
      unit: "EA",
      orderedQty: 56,
      loadedQty: 56,
      allocations: [{
        salesOrderId: "so-56",
        salesOrderNumber: "SO0056",
        customerName: "POWERSTAR EXPRESS LTD",
        salesRepName: "PETER NYAMWANGE",
        lineId: "l1",
        orderedQty: 56,
        invoiceQty: 56,
      }],
    }],
    results: [],
  }];
  access.write = true;
  render(<JoyLoaderNote noteId="n1" />);
  expect(screen.queryByText("Open a sales order to add a forgotten product or change a quantity.")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "JOY QUEEN CAKES 4PCS (135 GMS)" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("POWERSTAR EXPRESS LTD")).toBeVisible();
  expect(within(dialog).getByText("PETER NYAMWANGE")).toBeVisible();
  expect(within(dialog).getByRole("link", { name: "SO0056" })).toHaveAttribute("href", "/docs/sales-order/so-56");
  expect(within(dialog).getByRole("textbox", { name: "Quantity for POWERSTAR EXPRESS LTD" })).toHaveValue("56");
});

it("keeps the quantity read-only once the order has an invoice", async () => {
  access.write = true;
  api.notes = [{
    id: "n1",
    number: "LDN-0006",
    date: "2026-12-10T19:43:00.000Z",
    status: "CONFIRMED",
    truck: "KDS 368F",
    routeWarehouseId: "meru",
    routeWarehouseName: "TR FRIDAY",
    fulfilmentWarehouseName: "DISPATCH",
    salesOrderIds: ["so-56"],
    lines: [{
      productId: "p1",
      sku: "1",
      name: "JOY QUEEN CAKES 4PCS (135 GMS)",
      unit: "EA",
      orderedQty: 56,
      loadedQty: 56,
      allocations: [{
        salesOrderId: "so-56",
        salesOrderNumber: "SO0056",
        customerName: "POWERSTAR EXPRESS LTD",
        salesRepName: "PETER NYAMWANGE",
        lineId: "l1",
        orderedQty: 56,
        invoiceQty: 56,
      }],
    }],
    results: [{ salesOrderId: "so-56", invoiceId: "inv-1", invoiceNumber: "INV-9" }],
  }];
  render(<JoyLoaderNote noteId="n1" />);
  fireEvent.click(await screen.findByRole("button", { name: "JOY QUEEN CAKES 4PCS (135 GMS)" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Invoice INV-9 already exists.")).toBeVisible();
  expect(within(dialog).queryByRole("textbox", { name: "Quantity for POWERSTAR EXPRESS LTD" })).toBeNull();
  expect(within(dialog).getByRole("link", { name: "SO0056" })).toBeVisible();
});

it("opens the customers for a product before the pick list exists", async () => {
  access.write = true;
  api.waiting = [{
    warehouseId: "meru",
    warehouseName: "MERU",
    orderCount: 1,
    orders: [{
      id: "so-9",
      number: "SO0009",
      customerName: "POWERSTAR EXPRESS LTD",
      branchName: "",
      salesRepName: "MARTIN ABONGO OUMA",
      lines: [{ lineId: "l9", productId: "p1", name: "JOY QUEEN CAKES", quantity: 24 }],
    }],
    products: [{ productId: "p1", sku: "1", name: "JOY QUEEN CAKES", orderedQty: 24 }],
  }];
  render(<JoyRouteLoads />);
  fireEvent.click(await screen.findByRole("button", { name: "JOY QUEEN CAKES" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("POWERSTAR EXPRESS LTD")).toBeVisible();
  expect(within(dialog).getByText("MARTIN ABONGO OUMA")).toBeVisible();
  expect(within(dialog).getByRole("link", { name: "SO0009" })).toHaveAttribute("href", "/docs/sales-order/so-9");
  expect(within(dialog).getByRole("textbox", { name: "Quantity for POWERSTAR EXPRESS LTD" })).toHaveValue("24");
});

it("offers a delivery note only beside an invoice and delivery note on a full finance load", async () => {
  access.write = true;
  location.search = "step=finance";
  api.notes = [{
    id: "n1",
    number: "LDN-0005",
    date: "2026-11-13T07:26:00.000Z",
    status: "AWAITING_FINANCE",
    truck: "KCS 190N",
    routeWarehouseId: "kajiado",
    routeWarehouseName: "KAJIADO",
    fulfilmentWarehouseName: "DISPATCH",
    salesOrderIds: ["so-12"],
    lines: [{
      productId: "p2",
      name: "JOY QUEEN CAKES 4PCS (135 GMS)",
      unit: "EA",
      orderedQty: 12,
      loadedQty: 12,
      allocations: [{
        salesOrderId: "so-12",
        salesOrderNumber: "S00012",
        customerName: "NAIVAS LIMITED",
        branchName: "Headquarters",
        lineId: "l1",
        orderedQty: 12,
        invoiceQty: 12,
      }],
    }],
    results: [],
  }];
  api.notes[0].results = [{ salesOrderId: "so-12", deliveryNoteId: "dn-9", deliveryNoteNumber: "DN9" }];
  render(<JoyLoaderNote noteId="n1" />);
  expect(await screen.findByRole("button", { name: "Invoice and delivery note" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Continue delivery note" })).toBeEnabled();
});

const financeLoad = {
  id: "n1",
  number: "LDN-0004",
  date: "2026-11-13T07:20:00.000Z",
  status: "AWAITING_FINANCE",
  truck: "KCT 981Q",
  routeWarehouseId: "town",
  routeWarehouseName: "TOWN",
  fulfilmentWarehouseName: "DISPATCH",
  salesOrderIds: ["so-811"],
  lines: [{
    productId: "p1",
    sku: "1",
    name: "JOY QUEEN CAKES 4PCS (135 GMS)",
    unit: "PACK",
    orderedQty: 50,
    loadedQty: 50,
    allocations: [{
      salesOrderId: "so-811",
      salesOrderNumber: "S00811",
      customerName: "NAIVAS LIMITED",
      branchName: "Headquarters",
      lineId: "l1",
      orderedQty: 50,
      invoiceQty: 50,
    }],
  }],
  results: [],
};

it("opens the delivery note after finance creates one", async () => {
  access.write = true;
  location.search = "step=finance";
  api.notes = [financeLoad];
  api.allocate.mockResolvedValue({
    ...financeLoad,
    status: "INVOICED",
    documentPlan: "delivery_note",
    results: [{ salesOrderId: "so-811", deliveryNoteId: "dn-1", deliveryNoteNumber: "DN1", stockIssued: true }],
  });
  render(<JoyLoaderNote noteId="n1" />);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm pick list" }));
  await waitFor(() => expect(api.allocate).toHaveBeenCalled());
  expect(navigation.push).not.toHaveBeenCalled();
});

it("opens the invoice after finance creates the invoice and delivery note", async () => {
  access.write = true;
  location.search = "step=finance";
  api.notes = [{
    ...financeLoad,
    results: [{ salesOrderId: "so-811", invoiceId: "inv-old", invoiceNumber: "INV0" }],
  }];
  api.allocate.mockResolvedValue({
    ...financeLoad,
    status: "INVOICED",
    documentPlan: "both",
    results: [{
      salesOrderId: "so-811",
      invoiceId: "inv-1",
      invoiceNumber: "INV1",
      deliveryNoteId: "dn-1",
      deliveryNoteNumber: "DN1",
      stockIssued: true,
    }],
  });
  render(<JoyLoaderNote noteId="n1" />);
  fireEvent.click(await screen.findByRole("button", { name: "Continue invoice and delivery note" }));
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/docs/invoice/inv-1"));
});

it("opens dispatch by default and links to Finance Review", async () => {
  location.search = "";
  render(<JoyRouteLoads />);
  expect(await screen.findByRole("heading", { name: "Choose a truck" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Loads awaiting finance" })).toBeNull();
  expect(screen.getByRole("link", { name: /Finance Review/ })).toHaveAttribute("href", "?step=finance");
});

it("starts a route's loader note with the reps on its orders and sends them when the note is created", async () => {
  access.write = true;
  api.trucks = ["KDA 123A"];
  api.waiting = [{
    warehouseId: "meru",
    warehouseName: "MERU - EMBU",
    sourceWarehouseId: "dispatch-1",
    sourceWarehouseName: "DISPATCH - DISPATCH WAREHOUSE",
    orderCount: 1,
    orders: [{ id: "so-2", number: "500013", customerName: "Shop", branchName: "", lines: [] }],
    products: [{ productId: "p2", sku: "1", name: "JOY QUEEN CAKES 4PCS (135 GMS)", orderedQty: 12 }],
    salesReps: [{ id: "sfa-ann", name: "Ann Wanjiku", phone: "+254711000001" }, { id: "sfa-ben", name: "Ben Otieno" }],
  }];
  api.create.mockResolvedValue({ id: "note-1", number: "LN-1", truck: "KDA 123A" });
  const user = userEvent.setup();
  render(<JoyRouteLoads />);
  const reps = await screen.findByRole("list", { name: "Chosen sales reps" });
  expect(reps).toHaveTextContent("Ann Wanjiku");
  fireEvent.click(screen.getByRole("button", { name: "Remove Ben Otieno" }));
  await user.click(document.getElementById("load-truck-meru")!);
  await waitFor(() => expect(screen.getByRole("button", { name: "KDA 123A" })).toBeVisible());
  await user.click(screen.getByRole("button", { name: "KDA 123A" }));
  fireEvent.click(screen.getByRole("button", { name: "Create pick list" }));
  await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
    warehouseId: "meru", truck: "KDA 123A", salesRepIds: ["sfa-ann"],
  })));
});

it("creates the pick list from the orders without any route stock warnings", async () => {
  access.write = true;
  api.trucks = ["KDA 123A"];
  api.waiting = [{
    warehouseId: "meru",
    warehouseName: "MERU - EMBU",
    sourceWarehouseId: "dispatch-1",
    sourceWarehouseName: "DISPATCH - DISPATCH WAREHOUSE",
    orderCount: 1,
    orders: [{ id: "so-2", number: "500013", customerName: "Shop", branchName: "", lines: [] }],
    products: [
      { productId: "p1", sku: "7", name: "JOY MUFFINS CHOCO", orderedQty: 10, availableQty: 4, shortQty: 6 },
      { productId: "p2", sku: "1", name: "JOY QUEEN CAKES", orderedQty: 1 },
    ],
  }];
  api.create.mockResolvedValue({ id: "note-1", number: "LN-1", truck: "KDA 123A" });
  const user = userEvent.setup();
  render(<JoyRouteLoads />);
  expect(await screen.findByText("JOY MUFFINS CHOCO")).toBeVisible();
  expect(screen.queryByText("Transfer 6")).toBeNull();
  expect(screen.queryByText("In store")).toBeNull();
  await user.click(document.getElementById("load-truck-meru")!);
  await user.click(await screen.findByRole("button", { name: "KDA 123A" }));
  const create = screen.getByRole("button", { name: "Create pick list" });
  expect(create).toBeEnabled();
  fireEvent.click(create);
  await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
    warehouseId: "meru",
    truck: "KDA 123A",
    crateSizes: [
      { productId: "p2", piecesPerCrate: null },
      { productId: "p1", piecesPerCrate: null },
    ],
  })));
});

it("lists route products by item code and turns pieces into crates", async () => {
  api.waiting = [{
    warehouseId: "meru",
    warehouseName: "MERU - EMBU",
    orderCount: 1,
    orders: [{ id: "so-2", number: "500013", customerName: "Shop", branchName: "", lines: [] }],
    products: [
      { productId: "p62", sku: "62", name: "JOY ORANGE CAKE", orderedQty: 30, piecesPerCrate: 25 },
      { productId: "p13", sku: "13", name: "JOY LITTLE HEART", orderedQty: 354, piecesPerCrate: 28 },
      { productId: "loose", sku: "", name: "LOOSE CAKE", orderedQty: 9 },
    ],
  }];
  render(<JoyRouteLoads />);
  const table = await screen.findByRole("table", { name: "Products to pick" });
  const allRows = within(table).getAllByRole("row");
  const rows = allRows.slice(1, -1);
  const totalRow = allRows[allRows.length - 1];
  expect(totalRow).toHaveTextContent("Total (3 lines)");
  expect(within(totalRow).getByLabelText("Total crates")).toHaveTextContent("13");
  expect(rows.map((row) => row.textContent)).toEqual([
    expect.stringContaining("JOY LITTLE HEART"),
    expect.stringContaining("JOY ORANGE CAKE"),
    expect.stringContaining("LOOSE CAKE"),
  ]);
  expect(rows[0]).toHaveTextContent("354");
  expect(rows[0]).toHaveTextContent("12");
  expect(rows[0]).toHaveTextContent("18");
  expect(rows[0].textContent).not.toContain("+");
  expect(rows[1]).toHaveTextContent("5");
  expect(rows[1].textContent).not.toContain("+");
  expect(rows[2].textContent).not.toContain("+");
  expect(screen.getByRole("columnheader", { name: "Total" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "Pcs" })).toBeVisible();
});

it("goes from the pick list straight to invoices and lists what to transfer when the route store is short", async () => {
  access.write = true;
  api.documents.mockReset();
  api.documents.mockRejectedValueOnce(new Error("Not enough stock in KAJIADO-SUN - KAJIADO SUN. Transfer these to KAJIADO-SUN - KAJIADO SUN, then try again: JOY HALF DECORATED CAKE (550 GMS): needs 10 EA, has 3."));
  api.notes = [{
    id: "n2",
    number: "LDN-0007",
    date: "2026-11-25T07:00:00.000Z",
    createdAt: "2026-11-25T07:00:00.000Z",
    status: "OPEN",
    truck: "KDA 123A",
    routeWarehouseId: "kajiado",
    routeWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    fulfilmentWarehouseId: "kajiado",
    fulfilmentWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    fulfilmentFromOrder: true,
    salesOrderIds: ["so-3"],
    lines: [
      {
        productId: "cake", sku: "25", name: "JOY HALF DECORATED CAKE (550 GMS)", unit: "EA", orderedQty: 10,
        allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l1", orderedQty: 10, invoiceQty: 10 }],
      },
      {
        productId: "bites", sku: "29", name: "JOY SUPER BITES MANDAZI (180 GMS)", unit: "EA", orderedQty: 4,
        allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l2", orderedQty: 4, invoiceQty: 4 }],
      },
    ],
    stock: [
      { productId: "cake", neededQty: 10, availableQty: 3, shortQty: 7 },
      { productId: "bites", neededQty: 4, availableQty: 4, shortQty: 0 },
    ],
    results: [],
  }];
  render(<JoyLoaderNote noteId="n2" />);
  const create = await screen.findByRole("button", { name: "Create 1 invoice and delivery note" });
  expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
  expect(screen.queryByText("Load truck")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel pick list" })).toBeEnabled();
  fireEvent.click(create);
  const panel = await screen.findByRole("alert");
  expect(panel).toHaveTextContent("Transfer these from DISPATCH - DISPATCH WAREHOUSE into KAJIADO-SUN - KAJIADO SUN");
  expect(panel).toHaveTextContent("JOY HALF DECORATED CAKE (550 GMS)");
  expect(panel).toHaveTextContent("Code 25");
  expect(panel).toHaveTextContent("needs 10 EA · has 3 EA");
  expect(panel).toHaveTextContent("missing 7 EA");
  expect(panel).not.toHaveTextContent("MANDAZI");
  expect(screen.getByRole("button", { name: "Transfer stock" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Transfer these now" })).toBeEnabled();
});

it("links to the route store's purpose when it cannot supply invoices", async () => {
  access.write = true;
  api.documents.mockReset();
  api.documents.mockRejectedValueOnce(new Error("CAREST cannot fulfil a sale or production issue. Set its purpose to Storage, Receiving, Dispatch or Transit."));
  api.notes = [{
    id: "n4",
    number: "LDN-0015",
    date: "2026-11-25T11:29:00.000Z",
    status: "CONFIRMED",
    truck: "KCT 981Q",
    routeWarehouseId: "carest",
    routeWarehouseName: "CAREST",
    fulfilmentWarehouseId: "carest",
    fulfilmentWarehouseName: "CAREST",
    salesOrderIds: ["so-23"],
    lines: [{
      productId: "cake", name: "JOY QUEEN CAKES", unit: "EA", orderedQty: 5, loadedQty: 5,
      allocations: [{ salesOrderId: "so-23", salesOrderNumber: "SO0023", customerName: "NAIVAS LIMITED", lineId: "l1", orderedQty: 5, invoiceQty: 5 }],
    }],
    results: [],
  }];
  render(<JoyLoaderNote noteId="n4" />);
  fireEvent.click(await screen.findByRole("button", { name: "Create 1 invoice and delivery note" }));
  expect(await screen.findByRole("link", { name: /Set the purpose of CAREST/ })).toHaveAttribute("href", "/master/warehouses?edit=carest");
});

it("says the route store's stock is on hold instead of asking for a purpose it already has", async () => {
  access.write = true;
  api.documents.mockReset();
  api.documents.mockRejectedValueOnce(new Error("CAREST cannot fulfil a sale or production issue. Its stock is on hold as Transit. Its purpose is fine. In Masters → Warehouses, under Disposition, choose Release as usable."));
  api.notes = [{
    id: "n4",
    number: "LDN-0015",
    date: "2026-11-25T11:29:00.000Z",
    status: "CONFIRMED",
    truck: "KCT 981Q",
    routeWarehouseId: "carest",
    routeWarehouseName: "CAREST",
    fulfilmentWarehouseId: "carest",
    fulfilmentWarehouseName: "CAREST",
    salesOrderIds: ["so-23"],
    lines: [{
      productId: "cake", name: "JOY QUEEN CAKES", unit: "EA", orderedQty: 5, loadedQty: 5,
      allocations: [{ salesOrderId: "so-23", salesOrderNumber: "SO0023", customerName: "NAIVAS LIMITED", lineId: "l1", orderedQty: 5, invoiceQty: 5 }],
    }],
    results: [],
  }];
  render(<JoyLoaderNote noteId="n4" />);
  fireEvent.click(await screen.findByRole("button", { name: "Create 1 invoice and delivery note" }));
  expect(await screen.findByText("Stock in CAREST is on hold as Transit")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Open Warehouses/ })).toHaveAttribute("href", "/master/warehouses");
  expect(screen.queryByText(/Set the purpose of/)).not.toBeInTheDocument();
});

it("makes every order's invoice, with or without delivery notes, in one step and remembers the choice for the route", async () => {
  access.write = true;
  window.localStorage.clear();
  const order = (id: string, number: string, customer: string) => ({
    salesOrderId: id, salesOrderNumber: number, customerName: customer, lineId: `${id}-l`, orderedQty: 5, invoiceQty: 5,
  });
  api.notes = [{
    id: "n3",
    number: "LDN-0011",
    date: "2026-11-25T07:00:00.000Z",
    createdAt: "2026-11-25T07:00:00.000Z",
    loadedAt: "2026-11-25T09:06:00.000Z",
    status: "CONFIRMED",
    truck: "KCT 981Q",
    routeWarehouseId: "mar",
    routeWarehouseName: "MAR - MARULA STORE",
    fulfilmentWarehouseId: "mar",
    fulfilmentWarehouseName: "MAR - MARULA STORE",
    fulfilmentFromOrder: true,
    salesOrderIds: ["so-32", "so-33"],
    lines: [{
      productId: "cake", sku: "25", name: "JOY HALF DECORATED CAKE (550 GMS)", unit: "EA", orderedQty: 10, loadedQty: 10,
      allocations: [order("so-32", "SO0032", "ANNOINTED"), order("so-33", "SO0033", "MAMA MBOGA")],
    }],
    results: [],
  }];
  api.documents.mockResolvedValue({});
  render(<JoyLoaderNote noteId="n3" />);

  expect(await screen.findByRole("button", { name: "Create 2 invoices and delivery notes" })).toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: "Load progress" })).toHaveTextContent("Invoices & delivery notes");
  fireEvent.click(screen.getByRole("radio", { name: /Invoice only/ }));
  fireEvent.click(screen.getByRole("button", { name: "Create 2 invoices" }));
  await waitFor(() => expect(api.documents).toHaveBeenCalledWith(
    "n3",
    expect.objectContaining({ deliveryNotes: false }),
  ));
  expect(window.localStorage.getItem("odaflow.joy.routeDocuments.mar")).toBe("invoice");

  fireEvent.click(screen.getAllByRole("button", { name: "Create" })[0]!);
  await waitFor(() => expect(api.documents).toHaveBeenLastCalledWith(
    "n3",
    expect.objectContaining({ deliveryNotes: false, salesOrderId: "so-32" }),
  ));
});

it("signs and posts every open invoice on the pick list in one step", async () => {
  access.write = true;
  api.signPost.mockResolvedValueOnce({ posted: 2, skipped: 0, failed: [], note: { id: "n-sign" } });
  api.notes = [{
    id: "n-sign",
    number: "LDN-0099",
    date: "2026-12-13T07:00:00.000Z",
    status: "INVOICED",
    truck: "KDA 123A",
    routeWarehouseId: "kajiado",
    routeWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    fulfilmentWarehouseId: "kajiado",
    fulfilmentWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    salesOrderIds: ["so-1", "so-2"],
    lines: [{
      productId: "cake", sku: "25", name: "JOY HALF DECORATED CAKE", unit: "EA", orderedQty: 10,
      allocations: [
        { salesOrderId: "so-1", salesOrderNumber: "500001", customerName: "Shop A", lineId: "l1", orderedQty: 5, invoiceQty: 5 },
        { salesOrderId: "so-2", salesOrderNumber: "500002", customerName: "Shop B", lineId: "l2", orderedQty: 5, invoiceQty: 5 },
      ],
    }],
    results: [
      { salesOrderId: "so-1", invoiceId: "inv-1", invoiceNumber: "INV-1", stockIssued: true, invoiceStatus: "DRAFT", invoiceDate: "2026-12-13" },
      { salesOrderId: "so-2", invoiceId: "inv-2", invoiceNumber: "INV-2", stockIssued: true, invoiceStatus: "DRAFT", invoiceDate: "2026-12-13" },
    ],
  }];
  render(<JoyLoaderNote noteId="n-sign" />);
  fireEvent.click(await screen.findByRole("button", { name: "Sign and post 2" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Sign and post 2" }));
  await waitFor(() => expect(api.signPost).toHaveBeenCalledWith(
    "n-sign",
    expect.objectContaining({ date: expect.any(String), salesOrderIds: ["so-1", "so-2"] }),
  ));
});

it("transfers pick-list shortfalls from dispatch into the route store", async () => {
  access.write = true;
  const { printTransferPdf } = await import("@/lib/api/warehouse-transfers");
  api.transfer.mockImplementationOnce(async () => {
    api.notes = [{
      id: "n2",
      number: "LDN-0007",
      date: "2026-11-25T07:00:00.000Z",
      status: "CONFIRMED",
      truck: "KDA 123A",
      routeWarehouseId: "kajiado",
      routeWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
      fulfilmentWarehouseId: "kajiado",
      fulfilmentWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
      salesOrderIds: ["so-3"],
      lines: [{
        productId: "cake", sku: "25", name: "JOY HALF DECORATED CAKE (550 GMS)", unit: "EA", orderedQty: 10,
        allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l1", orderedQty: 10, invoiceQty: 10 }],
      }],
      stock: [{ productId: "cake", neededQty: 10, availableQty: 10, shortQty: 0 }],
      results: [],
    }];
    return {
      transfer: { id: "trf-1", number: "TRF-0009", status: "RECEIVED" },
      note: { id: "n2" },
    };
  });
  api.notes = [{
    id: "n2",
    number: "LDN-0007",
    date: "2026-11-25T07:00:00.000Z",
    status: "CONFIRMED",
    truck: "KDA 123A",
    routeWarehouseId: "kajiado",
    routeWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    fulfilmentWarehouseId: "kajiado",
    fulfilmentWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    salesOrderIds: ["so-3"],
    lines: [{
      productId: "cake", sku: "25", name: "JOY HALF DECORATED CAKE (550 GMS)", unit: "EA", orderedQty: 10,
      allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l1", orderedQty: 10, invoiceQty: 10 }],
    }],
    stock: [{ productId: "cake", neededQty: 10, availableQty: 3, shortQty: 7 }],
    results: [],
  }];
  render(<JoyLoaderNote noteId="n2" />);
  fireEvent.click(await screen.findByRole("button", { name: "Transfer stock" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Transfer stock" }));
  await waitFor(() => expect(api.transfer).toHaveBeenCalledWith("n2"));
  const printTransfer = await screen.findByRole("button", { name: "Print transfer" });
  expect(printTransfer).toBeEnabled();
  fireEvent.click(printTransfer);
  await waitFor(() => expect(printTransferPdf).toHaveBeenCalledWith("trf-1", "TRF-0009", expect.any(Function)));
});

it("keeps Print transfer on the pick list after the page is opened again", async () => {
  const { printTransferPdf } = await import("@/lib/api/warehouse-transfers");
  const base = {
    id: "n2", number: "LDN-0007", date: "2026-11-25T07:00:00.000Z", truck: "KDA 123A",
    routeWarehouseId: "kajiado", routeWarehouseName: "KAJIADO SUN", fulfilmentWarehouseId: "kajiado", fulfilmentWarehouseName: "KAJIADO SUN",
    salesOrderIds: ["so-3"],
    lines: [{
      productId: "cake", sku: "25", name: "JOY HALF DECORATED CAKE (550 GMS)", unit: "EA", orderedQty: 10,
      allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l1", orderedQty: 10, invoiceQty: 10 }],
    }],
    results: [], transferDone: true, stockTransfer: { id: "trf-7", number: "TRF-0070" },
  };
  for (const status of ["CONFIRMED", "INVOICED"]) {
    api.notes = [{ ...base, status }];
    render(<JoyLoaderNote noteId="n2" />);
    fireEvent.click(await screen.findByRole("button", { name: "Print transfer" }));
    await waitFor(() => expect(printTransferPdf).toHaveBeenLastCalledWith("trf-7", "TRF-0070", expect.any(Function)));
    cleanup();
  }
});

it("lists every product short in dispatch when transfer cannot move stock", async () => {
  access.write = true;
  api.transfer.mockRejectedValueOnce(
    new Error(
      "Not enough stock in DISPATCH - DISPATCH WAREHOUSE to transfer. Short there: 12 JOY QUEEN CAKES: needs 500 EA, has 410 EA (missing 90 EA); 29 JOY SUPER BITES MANDAZI: needs 100 EA, has 0 EA (missing 100 EA).",
    ),
  );
  api.notes = [{
    id: "n2",
    number: "LDN-0007",
    date: "2026-11-25T07:00:00.000Z",
    status: "CONFIRMED",
    truck: "KDA 123A",
    routeWarehouseId: "kajiado",
    routeWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    fulfilmentWarehouseId: "kajiado",
    fulfilmentWarehouseName: "KAJIADO-SUN - KAJIADO SUN",
    salesOrderIds: ["so-3"],
    lines: [
      {
        productId: "cake", sku: "12", name: "JOY QUEEN CAKES", unit: "EA", orderedQty: 500,
        allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l1", orderedQty: 500, invoiceQty: 500 }],
      },
      {
        productId: "bites", sku: "29", name: "JOY SUPER BITES MANDAZI", unit: "EA", orderedQty: 100,
        allocations: [{ salesOrderId: "so-3", salesOrderNumber: "500020", customerName: "Shop", lineId: "l2", orderedQty: 100, invoiceQty: 100 }],
      },
    ],
    stock: [
      { productId: "cake", neededQty: 500, availableQty: 0, shortQty: 500 },
      { productId: "bites", neededQty: 100, availableQty: 0, shortQty: 100 },
    ],
    results: [],
  }];
  render(<JoyLoaderNote noteId="n2" />);
  fireEvent.click(await screen.findByRole("button", { name: "Transfer stock" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Transfer stock" }));
  const panel = await screen.findByRole("alert");
  expect(panel).toHaveTextContent("Not enough in DISPATCH - DISPATCH WAREHOUSE to transfer");
  expect(panel).toHaveTextContent("Code 12");
  expect(panel).toHaveTextContent("missing 90 EA");
  expect(panel).toHaveTextContent("Code 29");
  expect(panel).toHaveTextContent("missing 100 EA");
});
