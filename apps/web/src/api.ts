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

async function request(path: string, options: RequestInit = {}): Promise<any> {
  const isStateChanging =
    !options.method ||
    ["POST", "PUT", "PATCH", "DELETE"].includes(options.method as string);

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (isStateChanging) {
    const csrfToken = parseCsrfToken(document.cookie);
    if (csrfToken) {
      headers["X-CSRF-TOKEN"] = csrfToken;
    }
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    credentials: "include",
    headers,
    ...options,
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
