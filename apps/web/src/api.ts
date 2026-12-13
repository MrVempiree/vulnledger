/**
 * @fileoverview VulnLedger API client.
 *
 * Thin fetch wrapper that:
 * - Sends credentials (cookies) with every request
 * - Attaches the CSRF token on state-changing methods
 * - Parses JSON responses and throws structured errors on non-ok status
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

interface ApiError extends Error {
  status: number;
  body?: any;
}

/** Pure helper (exported for tests): read the CSRF token from a cookie header string. */
export function parseCsrfToken(cookieHeader: string): string | undefined {
  return cookieHeader
    .split("; ")
    .find((row) => row.startsWith("csrf_token="))
    ?.split("=")[1];
}

/**
 * Pure helper (exported for tests): merge caller headers with the CSRF
 * token for state-changing methods. The merged object must be the one
 * passed to fetch — spreading `options` after it would let
 * `options.headers` (Content-Type) overwrite it and drop X-CSRF-TOKEN.
 */
export function buildHeaders(
  options: RequestInit,
  cookieHeader: string,
): Record<string, string> {
  const method = (options.method || "GET").toUpperCase();
  const isStateChanging = ["POST", "PUT", "PATCH", "DELETE"].includes(method);

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (isStateChanging) {
    const csrfToken = parseCsrfToken(cookieHeader);
    if (csrfToken) {
      headers["X-CSRF-TOKEN"] = csrfToken;
    }
  }

  return headers;
}

async function request(path: string, options: RequestInit = {}): Promise<any> {
  const headers = buildHeaders(options, document.cookie);

  const res = await fetch(`${BASE_URL}${path}`, {
    credentials: "include",
    ...options,
    headers, // merged headers last: CSRF token survives
  });

  const contentType = res.headers.get("content-type") || "";
  const body = contentType.includes("application/json")
    ? await res.json().catch(() => null)
    : await res.text();

  if (!res.ok) {
    const err = new Error(
      body?.error || `Request failed with status ${res.status}`,
    ) as ApiError;
    err.status = res.status;
    err.body = body;
    throw err;
  }

  return body;
}

export const api = {
  get: (path: string) => request(path),
  // Fetch a CSRF token cookie before the first state-changing request
  // (notably login: no token exists yet for a fresh visitor).
  getCsrfToken: () => request("/auth/csrf"),
  post: (path: string, body?: any) =>
    request(path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  patch: (path: string, body?: any) =>
    request(path, {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  delete: (path: string) => request(path, { method: "DELETE" }),
};
