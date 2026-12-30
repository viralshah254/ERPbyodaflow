import * as React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearErpScreenLock,
  isScreenLocked,
  unlockErpAfterSignIn,
  writeLastActivity,
} from "@/lib/auth/screen-lock";
import { useAuthStore } from "@/stores/auth-store";
import { ScreenLockGate } from "./screen-lock-gate";

let pathname = "/dashboard";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/lib/api/lock-password", () => ({ saveLockPassword: vi.fn(), verifyLockPassword: vi.fn() }));
vi.mock("@/lib/auth/sign-out-erp", () => ({ signOutOfErp: vi.fn() }));

const USER_ID = "user-1";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

function signInIdleUser() {
  writeLastActivity(USER_ID, Date.now() - 60 * 60 * 1000);
  useAuthStore.setState({
    user: { userId: USER_ID, lockPasswordSet: true, lockIdleMinutes: 20 },
  } as unknown as Parameters<typeof useAuthStore.setState>[0]);
}

describe("ScreenLockGate", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("localStorage", memoryStorage());
    pathname = "/dashboard";
    signInIdleUser();
  });
  afterEach(() => {
    cleanup();
    useAuthStore.setState({ user: null });
    vi.unstubAllGlobals();
  });

  it("locks an idle session", () => {
    render(<ScreenLockGate />);
    expect(screen.getByText("ERP locked")).toBeTruthy();
    expect(isScreenLocked(USER_ID)).toBe(true);
  });

  it("unlocks this tab when a new sign-in completes", () => {
    render(<ScreenLockGate />);
    act(() => unlockErpAfterSignIn(USER_ID));
    expect(screen.queryByText("ERP locked")).toBeNull();
  });

  it("stays locked when another user signs in", () => {
    render(<ScreenLockGate />);
    act(() => unlockErpAfterSignIn("user-2"));
    expect(screen.getByText("ERP locked")).toBeTruthy();
  });

  it("does not reveal the ERP while signing out", () => {
    render(<ScreenLockGate />);
    act(() => clearErpScreenLock(USER_ID));
    expect(screen.getByText("ERP locked")).toBeTruthy();
  });

  it("waits during the handoff, then locks if the handoff did not finish", () => {
    pathname = "/auth/handoff";
    const view = render(<ScreenLockGate />);
    expect(screen.queryByText("ERP locked")).toBeNull();
    pathname = "/dashboard";
    view.rerender(<ScreenLockGate />);
    expect(screen.getByText("ERP locked")).toBeTruthy();
  });
});
