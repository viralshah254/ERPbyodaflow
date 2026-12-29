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
  await screen.findByRole("heading", { name: "accounts@example.test" });
  expect(screen.getByText("Connected")).toBeInTheDocument();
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
  expect(screen.queryByRole("button", { name: "Send test" })).toBeNull();
  expect(screen.getByRole("button", { name: "Connect Google again" })).toBeEnabled();
});

const none = { ...settings, configured: false, verified: false, enabled: false, fromEmail: "", fromName: "", replyTo: "", passwordAvailable: true, googleAvailable: true };
const typeAddress = async (address: string) => {
  fireEvent.change(await screen.findByLabelText(/Which email address/), { target: { value: address } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
};
it("goes from an address to a connected mailbox with only the password to type", async () => {
  const connected = { ...none, mode: "PASSWORD", enabled: true, verified: true, fromEmail: "accounts@bakers.example", fromName: "Bakers", replyTo: "accounts@bakers.example", sentFolder: "Sent" };
  vi.mocked(apiRequest).mockImplementation(async (path: string) =>
    path.endsWith("/lookup") ? { email: "accounts@bakers.example", provider: "other", smtpHost: "mail.bakers.example", smtpPort: 465 } : path.endsWith("/connect") ? connected : none,
  );
  render(<Page />);
  await typeAddress("accounts@bakers.example");
  await screen.findByText("Mail server found: mail.bakers.example");
  const password = screen.getByLabelText("Mailbox password");
  expect(password).toHaveAttribute("type", "password");
  fireEvent.change(password, { target: { value: "pw" } });
  fireEvent.click(screen.getByRole("button", { name: "Connect mailbox" }));
  await screen.findByRole("heading", { name: "accounts@bakers.example" });
  expect(screen.getByText(/kept in this mailbox's Sent folder/)).toBeInTheDocument();
  expect(apiRequest).toHaveBeenCalledWith("/api/settings/company-email/mailbox/connect", {
    method: "POST",
    body: { email: "accounts@bakers.example", password: "pw", fromName: "", smtpHost: "mail.bakers.example", smtpPort: 465 },
  });
});
it("offers Google sign-in instead of a password for a Google address", async () => {
  vi.mocked(apiRequest).mockImplementation(async (path: string) => (path.endsWith("/lookup") ? { email: "a@gmail.com", provider: "google" } : none));
  render(<Page />);
  await typeAddress("a@gmail.com");
  await screen.findByRole("button", { name: "Connect Google" });
  expect(screen.queryByLabelText("Mailbox password")).toBeNull();
});
it("keeps the typed password on screen and shows why it was refused", async () => {
  vi.mocked(apiRequest).mockImplementation(async (path: string) => {
    if (path.endsWith("/lookup")) return { email: "a@bakers.example", provider: "other" };
    if (path.endsWith("/connect")) throw new Error("The mail server did not accept this email address and password.");
    return none;
  });
  render(<Page />);
  await typeAddress("a@bakers.example");
  fireEvent.change(await screen.findByLabelText("Outgoing (SMTP) server"), { target: { value: "mail.bakers.example" } });
  fireEvent.change(screen.getByLabelText("Mailbox password"), { target: { value: "wrong" } });
  fireEvent.click(screen.getByRole("button", { name: "Connect mailbox" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("did not accept");
  expect(screen.getByLabelText("Mailbox password")).toHaveValue("wrong");
});
it("sends the test email to the address that is typed", async () => {
  vi.mocked(apiRequest).mockImplementation(async (path: string, options?: any) => (path.endsWith("/test") ? { sent: true, to: options.body.to } : google));
  render(<Page />);
  const send = await screen.findByRole("button", { name: "Send test" });
  expect(send).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Send a test email to"), { target: { value: " owner@inbox.example " } });
  fireEvent.click(send);
  expect(await screen.findByRole("status")).toHaveTextContent("Test email sent to owner@inbox.example");
  expect(apiRequest).toHaveBeenCalledWith("/api/settings/company-email/mailbox/test", { method: "POST", body: { to: "owner@inbox.example" } });
});
