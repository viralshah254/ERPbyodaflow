/**
 * API client for backend (erp_odaflow_backend).
 * When NEXT_PUBLIC_API_URL is set, requests are sent to the backend.
 *
 * Auth (see docs/COOL_CATCH_API_CONNECT.md):
 * - Production: Authorization: Bearer <firebase-id-token>
 * - Local dev: set NEXT_PUBLIC_ENABLE_DEV_AUTH=1 before using dev headers
 * - Dev: X-Dev-User-Id, X-Current-Branch-Id (set via setApiAuth or NEXT_PUBLIC_DEV_* env)
 */
import { canUseDevHeaders } from "@/lib/runtime-flags";
import { getCurrentFirebaseIdTokenForApi, isFirebaseConfigured } from "@/lib/firebase";
import { odaflowHubLoginUrl } from "@/lib/auth/odaflow-hub";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "";
const ENV_DEV_USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID ?? "";
const ENV_BRANCH_ID = process.env.NEXT_PUBLIC_CURRENT_BRANCH_ID ?? "";
const API_BASE_OVERRIDE_KEY = "odaflow_erp_api_base";
const HANDOFF_AT_KEY = "odaflow_erp_handoff_at";
const HANDOFF_GRACE_MS = 20_000;

export function markErpHandoffSettled(): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(HANDOFF_AT_KEY, String(Date.now()));
}

/** True for a short window after SFA hands the browser to ERP. */
export function erpHandoffGraceActive(): boolean {
  if (typeof window === "undefined") return false;
  const at = Number(sessionStorage.getItem(HANDOFF_AT_KEY) || 0);
  return at > 0 && Date.now() - at < HANDOFF_GRACE_MS;
}

export function setApiBaseOverride(base: string): void {
  if (typeof window === "undefined") return;
  const trimmed = base.replace(/\/$/, "");
  if (!trimmed) {
    sessionStorage.removeItem(API_BASE_OVERRIDE_KEY);
    return;
  }
  sessionStorage.setItem(API_BASE_OVERRIDE_KEY, trimmed);
}

export function getApiBase(): string {
  if (typeof window !== "undefined") {
    const override = sessionStorage.getItem(API_BASE_OVERRIDE_KEY)?.replace(/\/$/, "");
    if (override) return override;
  }
  return API_BASE.replace(/\/$/, "");
}

export function isApiConfigured(): boolean {
  return !!API_BASE;
}

export function requireLiveApi(feature: string): void {
  if (!isApiConfigured()) {
    throw new Error(`${feature} requires a live API connection.`);
  }
}

export type ApiAuthOptions = {
  /** Firebase ID token (production). */
  bearerToken?: string;
  /** Dev only: load user by internal user id. */
  devUserId?: string;
  /** Dev only: load user by Firebase UID. */
  devFirebaseUid?: string;
  /** Optional branch context for branch-scoped data. */
  branchId?: string;
};

let authOptions: ApiAuthOptions = {};

export function getApiBearerToken(): string | undefined {
  return authOptions.bearerToken;
}

/** Set auth options (e.g. from auth store after login). Pass `bearerToken: undefined` to clear the token on logout. */
export function setApiAuth(options: ApiAuthOptions): void {
  if ("bearerToken" in options && options.bearerToken === undefined) {
    const { bearerToken: _removed, ...rest } = authOptions;
    authOptions = { ...rest, ...options };
    delete authOptions.bearerToken;
    return;
  }
  authOptions = { ...authOptions, ...options };
}

/** Get auth headers per COOL_CATCH_API_CONNECT.md. Skip Content-Type so FormData can set its own. */
function getAuthHeaders(includeJsonContentType = false): HeadersInit {
  const headers: Record<string, string> = {
    "Accept": "application/json",
  };
  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }
  if (authOptions.bearerToken) {
    headers["Authorization"] = `Bearer ${authOptions.bearerToken}`;
  }
  const branchId = authOptions.branchId || ENV_BRANCH_ID;
  if (branchId) {
    headers["X-Current-Branch-Id"] = branchId;
  }
  if (headers["Authorization"]) {
    return headers;
  }
  if (!canUseDevHeaders()) {
    return headers;
  }
  const devUserId = authOptions.devUserId || ENV_DEV_USER_ID;
  if (devUserId) {
    headers["X-Dev-User-Id"] = devUserId;
  }
  if (authOptions.devFirebaseUid) {
    headers["X-Dev-Firebase-Uid"] = authOptions.devFirebaseUid;
  }
  return headers;
}

/** Keeps Bearer in sync with Firebase — ID tokens expire ~hourly otherwise API returns 401. */
async function applyFreshFirebaseBearerIfAvailable(forceRefresh = false): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (!isFirebaseConfigured()) return false;
    const tok = await getCurrentFirebaseIdTokenForApi(forceRefresh);
    if (tok) {
      setApiAuth({ bearerToken: tok });
      return true;
    }
  } catch {
    /* Firebase not ready */
  }
  return false;
}

async function waitForFirebaseBearer(forceRefresh: boolean): Promise<boolean> {
  const deadline = Date.now() + (erpHandoffGraceActive() ? 5000 : 0);
  do {
    if (await applyFreshFirebaseBearerIfAvailable(forceRefresh)) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (true);
}

let redirectingForExpiredSession = false;
let authRecoveryDepth = 0;

function redirectToSfaLoginForExpiredSession(): void {
  if (typeof window === "undefined" || redirectingForExpiredSession) return;
  if (erpHandoffGraceActive()) return;
  const path = window.location.pathname;
  if (path.startsWith("/auth/") || path.startsWith("/login")) return;
  redirectingForExpiredSession = true;
  setApiAuth({ bearerToken: undefined });
  const next = `${window.location.pathname}${window.location.search}`;
  window.location.replace(odaflowHubLoginUrl("erp", next));
}

/** 403s that are business rules, not a missing or stale login. */
const NON_SESSION_FORBIDDEN = new Set([
  "COLLECTIONS_HOLD",
  "ORG_INACTIVE",
  "TENANT_SUSPENDED",
  "NOT_ENROLLED",
  "MAKER_CHECKER_VIOLATION",
  "APPROVER_MISMATCH",
  "APPROVAL_BRANCH_FORBIDDEN",
  "NOT_FRANCHISEE",
  "SERVICE_PRINCIPAL_FORBIDDEN",
  "SITE_NETWORK_DENIED",
]);

/**
 * A page load or a write was rejected because the login was missing or not ready.
 * Real permission denials use the same 403 after a confirmed session, so callers retry once first.
 */
function isRecoverableAccessFailure(status: number, data: unknown): boolean {
  if (status === 401) return true;
  if (status !== 403) return false;
  const payload = data as { code?: string; error?: string; message?: string } | null;
  const code = String(payload?.code || "");
  if (NON_SESSION_FORBIDDEN.has(code)) return false;
  if (code === "FORBIDDEN") return true;
  const text = `${payload?.error || ""} ${payload?.message || ""}`.toLowerCase();
  return text.includes("insufficient permission") || text === "forbidden";
}

/**
 * Run an authenticated fetch. On a missing login or an access 403, refresh the
 * session and retry once before the page sees an error.
 * Callers must build headers inside `doFetch` so the retry picks up the new Bearer.
 */
async function withFirebaseAuthRetry(doFetch: () => Promise<Response>): Promise<Response> {
  if (authRecoveryDepth > 0) return doFetch();
  authRecoveryDepth += 1;
  try {
    await applyFreshFirebaseBearerIfAvailable(false);
    let res = await doFetch();
    const firstBody = res.status === 401 || res.status === 403
      ? await res.clone().json().catch(() => ({}))
      : null;
    if (!isRecoverableAccessFailure(res.status, firstBody)) return res;

    const refreshed = await waitForFirebaseBearer(true);
    if (refreshed) {
      const { reloadErpPermissions } = await import("@/lib/auth/restore-erp-session");
      await reloadErpPermissions().catch(() => false);
      res = await doFetch();
      const again = res.status === 401 || res.status === 403
        ? await res.clone().json().catch(() => ({}))
        : null;
      if (!isRecoverableAccessFailure(res.status, again)) return res;
      // Login is present and permissions were reloaded. A remaining 403 is a real denial.
      if (res.status === 403) return res;
    }

    const { restoreErpSessionFromHub } = await import("@/lib/auth/restore-erp-session");
    const restored = await restoreErpSessionFromHub().catch(() => "unavailable" as const);
    if (restored === "restored") {
      res = await doFetch();
      const after = res.status === 401 || res.status === 403
        ? await res.clone().json().catch(() => ({}))
        : null;
      if (!isRecoverableAccessFailure(res.status, after)) return res;
    }
    if (res.status === 401 || restored === "signed-out") {
      redirectToSfaLoginForExpiredSession();
    }
    return res;
  } finally {
    authRecoveryDepth -= 1;
  }
}

function apiUrl(path: string): string {
  const base = getApiBase();
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Authenticated binary GET (e.g. org logo preview). Returns null if not ok or API disabled. */
export async function fetchApiBinary(path: string): Promise<Blob | null> {
  if (!getApiBase()) return null;
  const res = await withFirebaseAuthRetry(() =>
    fetch(apiUrl(path), {
      method: "GET",
      headers: { ...getAuthHeaders(), Accept: "*/*" },
    })
  );
  if (!res.ok) return null;
  return res.blob();
}

/** Authenticated POST with a JSON body that returns a file (e.g. a PDF preview). Throws the server's message on failure. */
export async function postApiBinary(path: string, body: unknown): Promise<Blob> {
  if (!getApiBase()) throw new Error("The API is not configured.");
  const res = await withFirebaseAuthRetry(() =>
    fetch(apiUrl(path), {
      method: "POST",
      headers: { ...getAuthHeaders(), "Content-Type": "application/json", Accept: "*/*" },
      body: JSON.stringify(body),
    })
  );
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new Error(payload?.error || payload?.message || `Request failed (${res.status})`);
  }
  return res.blob();
}

export type DownloadProgressUpdate = {
  phase: "connecting" | "downloading" | "saving";
  loadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
};

export function downloadProgressLabel(update: DownloadProgressUpdate): string {
  if (update.phase === "connecting") return "Preparing PDF…";
  if (update.phase === "saving") return "Saving PDF…";
  if (update.percent != null) return `Downloading PDF… ${update.percent}%`;
  return "Downloading PDF…";
}

/**
 * GET and download as file (PDF, CSV, etc.). On 200, triggers browser download; on 501/404 shows toast.
 * Optional onProgress reports byte counts when Content-Length is available.
 */
export async function downloadFile(
  path: string,
  filename: string,
  onNotAvailable: (message: string) => void,
  onProgress?: (update: DownloadProgressUpdate) => void
): Promise<boolean> {
  if (!getApiBase()) {
    onNotAvailable("API not configured.");
    return false;
  }
  const url = `${getApiBase()}${path.startsWith("/") ? path : `/${path}`}`;
  try {
    onProgress?.({ phase: "connecting", loadedBytes: 0, totalBytes: null, percent: null });
    const res = await withFirebaseAuthRetry(() =>
      fetch(url, {
        method: "GET",
        headers: { ...getAuthHeaders(), Accept: "*/*" },
      })
    );
    if (res.status === 501) {
      onNotAvailable("Export not yet available.");
      return false;
    }
    if (res.status === 404) {
      onNotAvailable("Not found.");
      return false;
    }
    if (res.status !== 200) {
      const data = await res.json().catch(() => ({}));
      onNotAvailable((data as { error?: string }).error ?? `Request failed (${res.status}).`);
      return false;
    }

    const disposition = res.headers.get("Content-Disposition");
    const name = disposition?.match(/filename="?([^";]+)"?/)?.[1] ?? filename;
    const totalBytes = (() => {
      const n = Number(res.headers.get("Content-Length") ?? 0);
      return n > 0 ? n : null;
    })();

    let blob: Blob;
    if (res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loadedBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loadedBytes += value.byteLength;
        onProgress?.({
          phase: "downloading",
          loadedBytes,
          totalBytes,
          percent:
            totalBytes != null && totalBytes > 0
              ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
              : null,
        });
      }
      const mime = res.headers.get("Content-Type") ?? "application/octet-stream";
      blob = new Blob(chunks as BlobPart[], { type: mime });
    } else {
      blob = await res.blob();
    }

    onProgress?.({
      phase: "saving",
      loadedBytes: blob.size,
      totalBytes: totalBytes ?? blob.size,
      percent: 100,
    });

    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    return true;
  } catch (e) {
    onNotAvailable(e instanceof Error ? e.message : "Network error.");
    return false;
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * POST multipart form data and return parsed JSON. Use for imports that need the response.
 */
export async function uploadFormData<T = unknown>(path: string, formData: FormData): Promise<T> {
  if (!getApiBase()) {
    throw new Error("API not configured.");
  }
  const url = `${getApiBase()}${path.startsWith("/") ? path : `/${path}`}`;
  const res = await withFirebaseAuthRetry(() =>
    fetch(url, {
      method: "POST",
      headers: getAuthHeaders(),
      body: formData,
    })
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error ?? `Upload failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

/**
 * POST multipart form data (file upload). Returns JSON body or throws.
 */
export async function uploadFile<T = { jobId?: string; imported?: number; message?: string }>(
  path: string,
  file: File,
  onSuccess: (data: T) => void,
  onError: (message: string) => void,
  formFields?: Record<string, string>
): Promise<void> {
  if (!getApiBase()) {
    onError("API not configured.");
    return;
  }
  const url = `${getApiBase()}${path.startsWith("/") ? path : `/${path}`}`;
  const form = new FormData();
  form.append("file", file);
  Object.entries(formFields ?? {}).forEach(([key, value]) => {
    form.append(key, value);
  });
  try {
    const res = await withFirebaseAuthRetry(() =>
      fetch(url, {
        method: "POST",
        headers: getAuthHeaders(),
        body: form,
      })
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok || res.status === 202) {
      onSuccess(data as T);
      return;
    }
    onError((data as { error?: string }).error ?? `Upload failed (${res.status}).`);
  } catch (e) {
    onError(e instanceof Error ? e.message : "Network error.");
  }
}

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Query params; caller can pass URLSearchParams or Record. */
  params?: Record<string, string> | URLSearchParams;
  /** Override the configured API origin for this call. */
  baseUrl?: string;
};

/**
 * Call Cool Catch / franchise (or any) API. Path must include /api (e.g. /api/franchise/commission/runs).
 * Returns parsed JSON or throws with status and optional error body.
 * Use when NEXT_PUBLIC_API_URL is set; otherwise use mocks.
 */
export async function apiRequest<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { method = "GET", body, params, baseUrl } = options;
  const origin = (baseUrl ?? getApiBase()).replace(/\/$/, "");
  let url = `${origin}${path.startsWith("/") ? path : `/${path}`}`;
  if (params) {
    const search = params instanceof URLSearchParams ? params : new URLSearchParams(params);
    const qs = search.toString();
    if (qs) url += (url.includes("?") ? "&" : "?") + qs;
  }
  const res = await withFirebaseAuthRetry(() =>
    fetch(url, {
      method,
      headers: getAuthHeaders(body != null && method !== "GET"),
      ...(body != null && method !== "GET" ? { body: JSON.stringify(body) } : {}),
    })
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const payload = data as { error?: string; message?: string; reason?: string; code?: string };
    if (typeof window !== "undefined" && payload.code === "COLLECTIONS_HOLD" && !window.location.pathname.startsWith("/collections-hold")) {
      window.location.replace("/collections-hold");
    }
    if (typeof window !== "undefined" && payload.code === "SITE_NETWORK_DENIED" && !window.location.pathname.startsWith("/site-network")) {
      window.location.replace("/site-network");
    }
    const err = new Error(
      payload.error ?? payload.message ?? payload.reason ?? `Request failed (${res.status})`
    ) as Error & { status?: number; body?: unknown; silent?: boolean };
    err.status = res.status;
    err.body = data;
    if (redirectingForExpiredSession) err.silent = true;
    throw err;
  }
  return data as T;
}
