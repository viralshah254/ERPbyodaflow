"use client";

import { useEffect, useState } from "react";
import { fetchNavCounts, type NavCounts } from "@/lib/api/nav-counts";
import { useAuthStore } from "@/stores/auth-store";
import { isApiConfigured } from "@/lib/api/client";
import { subscribeRealtimeInbox, refreshRealtimeConnection } from "@/lib/realtime-client";

const POLL_INTERVAL_MS = 60_000;
/** Live events can arrive in bursts; refresh at most this often because of them. */
const EVENT_REFRESH_GAP_MS = 5_000;

/**
 * One nav-count feed per browser tab, shared by every component that shows counts.
 * Before, the sidebar, the page and the control tower each polled on their own and each
 * reloaded on every live event, even in hidden tabs: 51k calls on 11 Dec 2026.
 */
let counts: NavCounts = {};
const subscribers = new Set<(next: NavCounts) => void>();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let eventTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeRealtime: (() => void) | null = null;
let inFlight = false;
let lastLoadAt = 0;
let staleWhileHidden = false;

function publish(next: NavCounts) {
  counts = next;
  for (const fn of subscribers) fn(next);
}

function load() {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    staleWhileHidden = true;
    return;
  }
  if (inFlight) return;
  inFlight = true;
  lastLoadAt = Date.now();
  fetchNavCounts()
    .then((data) => {
      if (subscribers.size > 0) publish(data);
    })
    .catch(() => {})
    .finally(() => {
      inFlight = false;
    });
}

function loadSoon() {
  if (eventTimer) return;
  const wait = Math.max(0, lastLoadAt + EVENT_REFRESH_GAP_MS - Date.now());
  eventTimer = setTimeout(() => {
    eventTimer = null;
    load();
  }, wait);
}

function onVisibilityChange() {
  if (document.visibilityState === "visible" && staleWhileHidden) {
    staleWhileHidden = false;
    load();
  }
}

function start() {
  load();
  refreshRealtimeConnection();
  pollTimer = setInterval(load, POLL_INTERVAL_MS);
  document.addEventListener("visibilitychange", onVisibilityChange);
  unsubscribeRealtime = subscribeRealtimeInbox((event, payload) => {
    if (event === "odaflow.sync-queue.changed" && typeof payload.pendingCount === "number") {
      publish({ ...counts, "odaflow-sync-queue": payload.pendingCount as number });
      return;
    }
    loadSoon();
  });
}

function stop() {
  if (pollTimer != null) clearInterval(pollTimer);
  if (eventTimer != null) clearTimeout(eventTimer);
  pollTimer = null;
  eventTimer = null;
  staleWhileHidden = false;
  document.removeEventListener("visibilitychange", onVisibilityChange);
  unsubscribeRealtime?.();
  unsubscribeRealtime = null;
  // Signed out or every count display unmounted: never show the last user's counts to the next.
  counts = {};
}

export function useNavCounts(): NavCounts {
  const [value, setValue] = useState<NavCounts>(counts);
  const { isAuthenticated, isLoading } = useAuthStore();

  useEffect(() => {
    if (!isApiConfigured() || isLoading || !isAuthenticated) {
      return;
    }
    subscribers.add(setValue);
    setValue(counts);
    if (subscribers.size === 1) start();
    return () => {
      subscribers.delete(setValue);
      if (subscribers.size === 0) stop();
    };
  }, [isAuthenticated, isLoading]);

  return value;
}
