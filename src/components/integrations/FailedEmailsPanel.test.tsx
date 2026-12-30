import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { FailedEmailsPanel } from "./FailedEmailsPanel";
import { fetchFailedEmail, fetchFailedEmails, retryFailedEmail, type FailedEmail } from "@/lib/api/odaflow-integration";

vi.mock("@/lib/api/odaflow-integration", () => ({
  fetchFailedEmail: vi.fn(),
  fetchFailedEmails: vi.fn(),
  retryFailedEmail: vi.fn(),
}));

const email: FailedEmail = {
  id: "d1", receivedAt: "2026-12-29T05:31:00.000Z", subject: "LPO from Othaya", fileName: "1214256.pdf",
  source: "email", poNumber: "1214256", customerName: "Magunas", branchName: "Othaya", state: "failed",
  reason: "A quantity on the order was not accepted.",
};
const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.useFakeTimers();
  vi.mocked(fetchFailedEmails).mockReset().mockResolvedValue({ items: [email], total: 1 });
  vi.mocked(retryFailedEmail).mockReset().mockResolvedValue({ ...email, state: "sending", reason: null });
  vi.mocked(fetchFailedEmail).mockReset();
});
afterEach(() => vi.useRealTimers());

it("shows why an email failed and follows a retry until the order is sent", async () => {
  vi.mocked(fetchFailedEmail)
    .mockRejectedValueOnce(new Error("Network error."))
    .mockResolvedValueOnce({ ...email, state: "sending", reason: null })
    .mockResolvedValueOnce({ ...email, state: "sent", reason: null });
  render(<FailedEmailsPanel />);
  await flush();
  expect(screen.getByText("A quantity on the order was not accepted.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry 1214256" }));
  await flush();
  expect(screen.getByText("Reading the file again…")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry 1214256" })).not.toBeInTheDocument();
  await flush(15_000);
  expect(screen.getByText(/Sent\. Look for it in/)).toBeInTheDocument();
  expect(retryFailedEmail).toHaveBeenCalledTimes(1);
});

it("lets the user retry again after another failure", async () => {
  vi.mocked(fetchFailedEmail).mockResolvedValue({ ...email, reason: "The photo could not be read." });
  render(<FailedEmailsPanel />);
  await flush();
  fireEvent.click(screen.getByRole("button", { name: "Retry 1214256" }));
  await flush(5_000);
  expect(screen.getByText("The photo could not be read.")).toBeInTheDocument();
  expect(screen.getByText(/It failed again/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Retry 1214256" })).toBeInTheDocument();
});

it("shows the server's message when a retry is refused", async () => {
  vi.mocked(retryFailedEmail).mockRejectedValue(new Error("The email reader is not answering."));
  render(<FailedEmailsPanel />);
  await flush();
  fireEvent.click(screen.getByRole("button", { name: "Retry 1214256" }));
  await flush();
  expect(screen.getByText("The email reader is not answering.")).toBeInTheDocument();
  expect(fetchFailedEmail).not.toHaveBeenCalled();
});

it("keeps a failed load distinct from an empty list", async () => {
  vi.mocked(fetchFailedEmails).mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ items: [], total: 0 });
  render(<FailedEmailsPanel />);
  await flush();
  expect(screen.getByRole("alert")).toHaveTextContent("Unavailable");
  expect(screen.queryByText("No failed emails")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await flush();
  expect(screen.getByText("No failed emails")).toBeInTheDocument();
});
