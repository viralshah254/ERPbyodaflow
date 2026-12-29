// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  approvePayRunApi: vi.fn(),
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

beforeEach(() => { Object.values(api).forEach((fn) => fn.mockReset()); });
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
