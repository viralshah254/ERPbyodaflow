// @vitest-environment jsdom
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiRequest: api.request }));
vi.mock("@/stores/orgContextStore", () => ({ useOrgContextStore: (pick: (s: unknown) => unknown) => pick({ featureFlags: { automaticEmails: true } }) }));
vi.mock("@/lib/rbac/use-write-guard", () => ({ useCanWriteFinance: () => true }));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/layout/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, LIST_PAGE_SHELL_CLASS: "", LIST_PAGE_BODY_PAGINATED_CLASS: "" }));

let search = "";
const listeners = new Set<() => void>();
const go = (href: string) => { search = href.split("?")[1] ?? ""; listeners.forEach((l) => l()); };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: go }),
  useSearchParams: () => new URLSearchParams(React.useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => search)),
}));

import AutomaticEmailsRoute from "@/app/(dashboard)/ar/automatic-emails/page";

const text = { subject: "Standard {{companyName}}", message: "Dear {{customerName}}" };
const section = { enabled: false, cc: [], text, standardText: text, placeholders: [{ key: "customerName", label: "Customer name" }], picked: 0, waiting: 0, attention: 0 };
let view: any;
let customers: any[];
let history: any[];
const calls = (method: string) => api.request.mock.calls.filter(([, options]) => (options?.method ?? "GET") === method).map(([path, options]) => [path.replace("/api/ar/automatic-emails", ""), options?.body]);

beforeEach(() => {
  search = "";
  view = {
    revision: 3, dailyLimit: null, safeDailyLimit: 400, sentToday: 12, waitingFor: null, hold: null,
    statements: { ...section, cadence: { unit: "DAY", every: 28, startDate: "2027-01-04", time: "08:00" }, coverage: "PERIOD", next: null },
    invoices: { ...section },
    creditNotes: { ...section, day: 31, time: "20:00", nextAt: "2026-12-31T17:00:00Z", customers: { withEmail: 2, withoutEmail: 413 } },
    mailbox: { ready: true, connected: true, email: "us@bakers.ke" },
    customers: { withEmail: 2, withoutEmail: 5 },
  };
  customers = ["One", "Two"].map((name) => ({ id: name.toLowerCase(), name: `Shop ${name}`, emails: [`${name.toLowerCase()}@shop.ke`], picked: false, cadence: null, cc: [], nextDueAt: null, last: null }));
  history = [];
  api.request.mockReset().mockImplementation(async (path: string, options?: { method?: string; body?: any }) => {
    if (path.includes("/customers?")) return { total: customers.length, picked: customers.filter((c) => c.picked).length, items: customers.map((c) => ({ ...c })) };
    if (path.includes("/history?")) return { total: history.length, items: history };
    if (path.endsWith("/customers") && options?.method === "POST") {
      for (const c of customers) if (options.body.all || options.body.partyIds.includes(c.id)) c.picked = options.body.picked;
      view.statements.picked = customers.filter((c) => c.picked).length;
      return { changed: 1 };
    }
    if (path.endsWith("/enabled")) view = { ...view, [options!.body.kind === "STATEMENT" ? "statements" : "invoices"]: { ...view.statements, enabled: options!.body.enabled } };
    return { ...view, statements: { ...view.statements } };
  });
});
afterEach(cleanup);

describe("Automatic emails", () => {
  it("opens the tab search asks for, also when the page is already open", async () => {
    search = "tab=invoices";
    render(<AutomaticEmailsRoute />);
    const selected = (name: RegExp) => screen.getByRole("tab", { name }).getAttribute("aria-selected");
    await screen.findByRole("switch", { name: "Send signed invoices" });
    expect(selected(/Signed invoices/)).toBe("true");
    act(() => go("/ar/automatic-emails?tab=statements"));
    await screen.findByRole("switch", { name: "Send statements" });
    expect(selected(/Statements/)).toBe("true");
  });

  it("starts with nobody picked, and cannot be turned on until someone is", async () => {
    render(<AutomaticEmailsRoute />);
    const one = await screen.findByRole("checkbox", { name: "Pick Shop One" });
    expect(one.getAttribute("aria-checked")).toBe("false");
    const power = () => screen.getByRole("switch", { name: "Send statements" }) as HTMLButtonElement;
    expect(power().disabled).toBe(true);
    fireEvent.click(one);
    expect(one.getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(power().disabled).toBe(false));
    expect(calls("POST")).toEqual([["/customers", { kind: "STATEMENT", picked: true, partyIds: ["one"] }]]);
    fireEvent.click(power());
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(calls("POST").at(-1)).toEqual(["/enabled", { kind: "STATEMENT", enabled: true }]));
  });

  it("asks before picking everyone", async () => {
    render(<AutomaticEmailsRoute />);
    fireEvent.click(await screen.findByRole("button", { name: "Pick all 2" }));
    expect(calls("POST")).toEqual([]);
    fireEvent.click(await screen.findByRole("button", { name: "Pick all" }));
    await waitFor(() => expect(calls("POST")).toEqual([["/customers", { kind: "STATEMENT", picked: true, all: true, search: "" }]]));
  });

  it("saves the schedule, CC and own text", async () => {
    render(<AutomaticEmailsRoute />);
    fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.click(sheet.getByRole("radio", { name: "Every month" }));
    fireEvent.change(sheet.getByLabelText("CC"), { target: { value: "boss@bakers.ke" } });
    fireEvent.change(sheet.getByLabelText("Subject"), { target: { value: "Your statement" } });
    fireEvent.click(sheet.getByRole("button", { name: "Customer name" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls("PUT")).toHaveLength(1));
    expect(calls("PUT")[0]![1]).toMatchObject({
      kind: "STATEMENT", revision: 3, cc: "boss@bakers.ke", cadence: { unit: "MONTH", every: 1, startDate: "2027-01-04", time: "08:00" },
      text: { subject: "Your statement", message: "Dear {{customerName}}{{customerName}}" },
    });
  });

  it("gives one customer their own schedule", async () => {
    customers[0].picked = true;
    render(<AutomaticEmailsRoute />);
    fireEvent.click(await screen.findByRole("button", { name: "Settings for Shop One" }));
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.click(sheet.getByRole("switch", { name: "Own schedule" }));
    fireEvent.click(sheet.getByRole("radio", { name: "Every week" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls("PUT")).toEqual([["/customers/one", { cc: "", cadence: { unit: "DAY", every: 7, startDate: "2027-01-04", time: "08:00" } }]]));
  });

  it("signed invoices have no schedule, and an uncertain one is only sent again after a warning", async () => {
    view.invoices = { ...section, enabled: true, picked: 1, attention: 1 };
    history = [{ id: "x", partyId: "one", customer: "Shop One", dueAt: "2027-01-05T06:00:00Z", from: null, to: null, documentId: "d", documentNumber: "INV-9", status: "UNKNOWN", sentAt: null, toEmails: ["one@shop.ke"], ccEmails: [], reason: "No answer" }];
    render(<AutomaticEmailsRoute />);
    fireEvent.click(await screen.findByRole("tab", { name: /Signed invoices/ }));
    expect(screen.queryByText("Schedule")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show them" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send again" }));
    expect(calls("POST")).toEqual([]);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send again" }));
    await waitFor(() => expect(calls("POST")).toEqual([["/history/x", { action: "resend" }]]));
  });

  it("credit notes are on for everyone with a PIN, with a day and time to choose and customers to turn off", async () => {
    search = "tab=credit-notes";
    view.creditNotes = { ...view.creditNotes, enabled: true, picked: 2 };
    customers.forEach((c) => (c.picked = true));
    render(<AutomaticEmailsRoute />);
    await screen.findByText("Next: Thu 31 Dec 2026, 8:00 pm, to 2 customers.");
    expect(screen.getByText(/413 customers with a KRA PIN have no email address/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Pick Shop One" }));
    await waitFor(() => expect(calls("POST")).toEqual([["/customers", { kind: "CREDIT_NOTE", picked: false, partyIds: ["one"] }]]));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.change(sheet.getByLabelText("Day"), { target: { value: "1" } });
    fireEvent.change(sheet.getByLabelText("Time"), { target: { value: "09:30" } });
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls("PUT")[0]?.[1]).toMatchObject({ kind: "CREDIT_NOTE", day: 1, time: "09:30" }));
  });

  it("points to the mailbox when it is not connected", async () => {
    view.mailbox = { ready: false, connected: false, email: "" };
    render(<AutomaticEmailsRoute />);
    expect((await screen.findByRole("link", { name: "Connect mailbox" })).getAttribute("href")).toBe("/settings/company-email");
  });
});
