import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Page from "./page";
import { apiRequest } from "@/lib/api/client";
vi.mock("@/stores/auth-store", () => ({
  useAuthStore: (selector: any) => selector({ user: { orgId: "own" } }),
}));
vi.mock("@/lib/rbac/can", () => ({ can: () => true }));
vi.mock("@/components/layout/page-shell", () => ({
  PageShell: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@/components/layout/page-header", () => ({
  PageHeader: ({ title }: any) => <h1>{title}</h1>,
}));
vi.mock("@/lib/api/client", () => ({ apiRequest: vi.fn() }));
const settings = {
  revision: 1,
  mode: "OWN_ACCOUNT",
  fromEmail: "orders@example.test",
  fromName: "Company",
  replyTo: "buyer@example.test",
  webhookKey: "",
  verified: true,
  enabled: true,
  configured: true,
  encryptionConfigured: true,
  dnsName: "_odaflow-email.example.test",
  dnsValue: "odaflow-verification=proof",
};
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  vi.mocked(apiRequest).mockResolvedValue(settings);
});
it("never loads an API key into the form and disables verification while unsaved", async () => {
  render(<Page />);
  await screen.findByText(/Enabled \/ domain verified/);
  const key = screen.getByLabelText(/SendGrid API key/);
  expect(key).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Company sender name"), {
    target: { value: "Changed company" },
  });
  expect(
    screen.getByRole("button", { name: "Verify domain and enable sending" }),
  ).toBeDisabled();
  expect(
    screen.getByText(/Disabled until saved and verified/),
  ).toBeInTheDocument();
});
it("clears the entered key after saving and shows the company-specific DNS record", async () => {
  vi.mocked(apiRequest).mockImplementation(async (_path, options: any) =>
    options?.method === "PUT"
      ? { ...settings, revision: 2, verified: false, enabled: false }
      : settings,
  );
  render(<Page />);
  const key = await screen.findByLabelText(/SendGrid API key/);
  fireEvent.change(key, { target: { value: "SG.synthetic-test-key" } });
  fireEvent.click(screen.getByRole("button", { name: "Save sender settings" }));
  await screen.findByText(/Saved. Verify the domain/);
  expect(key).toHaveValue("");
  expect(
    screen.getByText(/Name: _odaflow-email.example.test/),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/settings/company-email",
      expect.objectContaining({
        method: "PUT",
        body: expect.objectContaining({
          apiKey: "SG.synthetic-test-key",
          revision: 1,
        }),
      }),
    ),
  );
});

const google = { ...settings, mode: "GOOGLE", fromEmail: "accounts@example.test", googleAvailable: true };
it("hides Google unless it is switched on for the company", async () => {
  render(<Page />);
  await screen.findByText(/Enabled \/ domain verified/);
  expect(screen.queryByRole("button", { name: "Connect Google" })).toBeNull();
});
it("finishes the Google sign-in once and removes the code from the address bar", async () => {
  window.history.replaceState(null, "", "/settings/company-email?code=c1&state=s1");
  vi.mocked(apiRequest).mockImplementation(async (path: string) =>
    path.endsWith("/complete") ? google : { ...settings, googleAvailable: true },
  );
  render(<Page />);
  await screen.findByText(/Connected as accounts@example.test/);
  expect(window.location.search).toBe("");
  expect(vi.mocked(apiRequest).mock.calls.filter(([p]) => p.endsWith("/complete"))).toEqual([
    ["/api/settings/company-email/google/complete", { method: "POST", body: { code: "c1", state: "s1" } }],
  ]);
  expect(screen.queryByLabelText(/SendGrid API key/)).toBeNull();
});
it("says sending has stopped when Google access has ended", async () => {
  vi.mocked(apiRequest).mockResolvedValue({ ...google, enabled: false, googleReconnect: true });
  render(<Page />);
  await screen.findByText(/Emails are not being sent/);
  expect(screen.getByRole("button", { name: "Send me a test email" })).toBeDisabled();
});
