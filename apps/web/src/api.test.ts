/**
 * @fileoverview Web unit tests.
 *
 * Covers the pure helpers in the API client (no DOM/fetch needed).
 * The API client reads the double-submit CSRF token from
 * `document.cookie`; parsing is extracted into `parseCsrfToken` so it
 * can be tested without a browser.
 */

import { describe, it, expect } from "vitest";
import { buildHeaders, parseCsrfToken } from "./api";

describe("parseCsrfToken", () => {
  it("extracts the token when it is the only cookie", () => {
    expect(parseCsrfToken("csrf_token=abc123")).toBe("abc123");
  });

  it("extracts the token among other cookies", () => {
    expect(
      parseCsrfToken(
        "vulnledger_session=sess-xyz; csrf_token=tok-789; theme=dark",
      ),
    ).toBe("tok-789");
  });

  it("returns undefined when no CSRF cookie is present", () => {
    expect(
      parseCsrfToken("vulnledger_session=sess-xyz; theme=dark"),
    ).toBeUndefined();
  });

  it("returns undefined for an empty cookie string", () => {
    expect(parseCsrfToken("")).toBeUndefined();
  });

  it("does not match a cookie whose name merely contains csrf_token", () => {
    expect(parseCsrfToken("my_csrf_token=decoy")).toBeUndefined();
  });
});

describe("buildHeaders", () => {
  it("keeps the CSRF token alongside caller Content-Type", () => {
    const h = buildHeaders(
      { method: "POST", headers: { "Content-Type": "application/json" } },
      "csrf_token=abc123",
    );
    expect(h["X-CSRF-TOKEN"]).toBe("abc123");
    expect(h["Content-Type"]).toBe("application/json");
  });

  it("does not attach CSRF to GET requests", () => {
    const h = buildHeaders({ method: "GET" }, "csrf_token=abc123");
    expect(h["X-CSRF-TOKEN"]).toBeUndefined();
  });
});
