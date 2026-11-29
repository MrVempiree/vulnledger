/**
 * @fileoverview Authentication tests.
 *
 * These tests require a running PostgreSQL instance configured via
 * DATABASE_URL. They assert security-critical authentication behavior.
 *
 * The API uses double-submit CSRF protection on every state-changing
 * request, including login, so each test first fetches a token from
 * GET /api/auth/csrf (which sets the csrf_token cookie) and sends it
 * back in the X-CSRF-TOKEN header. A supertest agent is used so cookies
 * (session + CSRF) persist across requests in a flow.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer } from "http";
import { type AddressInfo } from "net";
import Supertest from "supertest";

import { db } from "../src/db.js";
import { users } from "../src/schema.js";
import { hashPassword } from "../src/auth.js";
import { eq } from "drizzle-orm";

let server: ReturnType<typeof createServer>;
// supertest v7: Supertest(url) returns a TestAgent, not SuperTest.
let request: ReturnType<typeof Supertest>;
let agent: ReturnType<typeof Supertest>;

const TEST_EMAIL = "sec-test@example.com";
const TEST_PASSWORD = "Str0ng!Passw0rd";

/** Fetch a fresh CSRF token via the agent (sets the cookie) and return the header. */
async function csrfHeader(): Promise<{ "x-csrf-token": string }> {
  const res = await agent.get("/api/auth/csrf");
  expect(res.status).toBe(200);
  expect(typeof res.body.csrfToken).toBe("string");
  return { "x-csrf-token": res.body.csrfToken as string };
}

beforeAll(async () => {
  const app = (await import("../src/index.js")).default;
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as AddressInfo;
  request = Supertest(`http://localhost:${addr.port}`);
  agent = Supertest.agent(`http://localhost:${addr.port}`);
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

beforeEach(async () => {
  // Ensure a clean test user exists.
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, TEST_EMAIL))
    .limit(1);
  if (!existing) {
    await db.insert(users).values({
      email: TEST_EMAIL,
      passwordHash: await hashPassword(TEST_PASSWORD),
      role: "member",
      disabled: false,
    });
  } else {
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(TEST_PASSWORD), disabled: false })
      .where(eq(users.id, existing.id));
  }
});

describe("Authentication", () => {
  it("rejects invalid password with generic message (no account enumeration)", async () => {
    const headers = await csrfHeader();
    const res = await agent
      .post("/api/auth/login")
      .set(headers)
      .send({
        email: TEST_EMAIL,
        password: "wrong-password",
      });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_credentials");
    // Body should not reveal whether the account exists.
    expect(res.body).not.toHaveProperty("user");
    expect(res.body).not.toHaveProperty("account");
  });

  it("rejects missing account with the same generic message", async () => {
    const headers = await csrfHeader();
    const res = await agent
      .post("/api/auth/login")
      .set(headers)
      .send({
        email: "nonexistent@example.com",
        password: "anything",
      });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_credentials");
  });

  it("logs in successfully with valid credentials", async () => {
    const headers = await csrfHeader();
    const res = await agent
      .post("/api/auth/login")
      .set(headers)
      .send({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });
    expect(res.status).toBe(200);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(TEST_EMAIL);
  });

  it("returns 401 for unauthenticated access to protected routes", async () => {
    const res = await request.get("/api/projects");
    expect(res.status).toBe(401);
  });

  it("session endpoint returns current user after login", async () => {
    const headers = await csrfHeader();
    await agent.post("/api/auth/login").set(headers).send({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });
    const res = await agent.get("/api/auth/session");
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(TEST_EMAIL);
  });

  it("logout destroys the session", async () => {
    const headers = await csrfHeader();
    await agent.post("/api/auth/login").set(headers).send({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });
    const sessionRes = await agent.get("/api/auth/session");
    expect(sessionRes.status).toBe(200);

    // Login issues a fresh CSRF token cookie, so the pre-login token is
    // stale — fetch a new one before the CSRF-protected logout POST.
    const freshHeaders = await csrfHeader();
    const logoutRes = await agent.post("/api/auth/logout").set(freshHeaders);
    expect(logoutRes.status).toBe(200);

    const afterRes = await agent.get("/api/auth/session");
    expect(afterRes.status).toBe(401);
  });
});

describe("Login rate limiting", () => {
  it("rate-limits repeated failed login attempts", async () => {
    const headers = await csrfHeader();
    // 20 failed attempts should trigger rate limiting.
    let lastStatus: number | null = null;
    for (let i = 0; i < 21; i++) {
      const res = await agent
        .post("/api/auth/login")
        .set(headers)
        .send({
          email: TEST_EMAIL,
          password: "wrong",
        });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
