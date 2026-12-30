// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  approvePayRunApi: vi.fn(),
  fetchErpPayrollCapabilitiesApi: vi.fn(),
  undoPayRunApi: vi.fn(),
  releaseErpPayrollApi: vi.fn(),
  fetchPayRunDetailApi: vi.fn(),
  postPayRunJournalApi: vi.fn(),
  recordHrPayrollSignatureApi: vi.fn(),
  submitPayRunForApprovalApi: vi.fn(),
}));
vi.mock("@/lib/api/payroll", () => api);
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "hr:1" }) }));
vi.mock("@/stores/auth-store", () => ({
  useAuthStore: (pick: (state: unknown) => unknown) =>
    pick({ permissions: ["finance.approve", "finance.write", "finance.post_journal"], user: { userId: "approver" } }),
}));
vi.mock("@/components/copilot/ExplainThis", () => ({ ExplainThis: () => null }));
vi.mock("@/components/layout/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/layout/page-header", () => ({ PageHeader: ({ actions }: { actions?: React.ReactNode }) => <div>{actions}</div> }));

import PayRunDetailPage from "./page";

const run = {
  id: "hr:1", number: "HR-1", month: "2026-11", status: "DRAFT", currency: "KES",
  totalGross: 100, totalDeductions: 10, totalNet: 90, createdBy: "hr-integration",
};
const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const show = (patch: Record<string, unknown>) => api.fetchPayRunDetailApi.mockResolvedValue({ run: { ...run, ...patch }, lines: [] });

beforeEach(() => { Object.values(api).forEach((fn) => fn.mockReset()); api.fetchErpPayrollCapabilitiesApi.mockResolvedValue({ undo: true }); });
afterEach(cleanup);

it("holds approval until HR signs, then shows the signature", async () => {
  show({});
  render(<PayRunDetailPage />);
  await waitFor(() => expect(button(/^approve$/i).disabled).toBe(true));
  expect(screen.getByText(/sign before this pay run can be approved/i)).toBeTruthy();

  api.recordHrPayrollSignatureApi.mockResolvedValue(undefined);
  show({ hrSignature: "Jane HR", hrSignedAt: "2026-12-29T09:00:00.000Z" });
  fireEvent.change(screen.getByLabelText(/hr signature/i), { target: { value: "Jane HR" } });
  fireEvent.click(button(/sign pay run/i));
  await screen.findByText(/signed by jane hr on/i);
  expect(button(/^approve$/i).disabled).toBe(false);
  expect(screen.queryByRole("button", { name: /sign pay run/i })).toBeNull();
});

it("keeps posting off for a run that was approved without a signature", async () => {
  show({ status: "APPROVED" });
  render(<PayRunDetailPage />);
  await screen.findByText(/approved without an hr signature/i);
  expect(button(/post payroll journal/i).disabled).toBe(true);
  expect(button(/sign pay run/i)).toBeTruthy();
});

it("asks for no HR signature on payroll made in the ERP", async () => {
  show({ payrollOrigin: "ERP", createdBy: "preparer" });
  render(<PayRunDetailPage />);
  await waitFor(() => expect(button(/^approve$/i).disabled).toBe(false));
  expect(screen.queryByRole("button", { name: /sign pay run/i })).toBeNull();
});

it("undoes a posted run with a reason, then shows it as undone", async () => {
  show({ status: "PROCESSED", hrSignature: "Jane HR" });
  render(<PayRunDetailPage />);
  fireEvent.click(await screen.findByRole("button", { name: /undo run/i }));
  expect(screen.getByText(/reversing journal/i)).toBeTruthy();
  const confirm = () => screen.getAllByRole("button", { name: /^undo run$/i }).at(-1) as HTMLButtonElement;
  expect(confirm().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: "Wrong salary" } });
  api.undoPayRunApi.mockResolvedValue(undefined);
  show({ status: "CANCELLED", cancelReason: "Wrong salary" });
  fireEvent.click(confirm());
  await screen.findByText(/undone.*wrong salary/i);
  expect(api.undoPayRunApi).toHaveBeenCalledWith("hr:1", "Wrong salary");
  expect(screen.queryByRole("button", { name: /undo run|sign pay run/i })).toBeNull();
});

it("hides undo once paid, or when the backend does not support it", async () => {
  show({ status: "PROCESSED", hrSignature: "Jane HR", paymentRef: "EFT-1" });
  const paid = render(<PayRunDetailPage />);
  await screen.findByText(/signed by jane hr/i);
  expect(screen.queryByRole("button", { name: /undo run/i })).toBeNull();
  paid.unmount();
  api.fetchErpPayrollCapabilitiesApi.mockResolvedValue({});
  show({ hrSignature: "Jane HR" });
  render(<PayRunDetailPage />);
  await screen.findByText(/signed by jane hr/i);
  expect(screen.queryByRole("button", { name: /undo run/i })).toBeNull();
});
