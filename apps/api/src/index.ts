/**
 * @fileoverview VulnLedger API entry point.
 *
 * Creates the Express application, applies security middleware, mounts
 * versioned routes, and starts the HTTP server when DATABASE_URL is present.
 * Fails closed if required production secrets are missing.
 */

import "dotenv/config.js";
import express, { Router, type Express } from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { pathToFileURL } from "node:url";

import { pool } from "./db.js";
import { SESSION_COOKIE_SECURE } from "./config.js";
import { authRoutes } from "./routes/auth.js";
import { projectRoutes } from "./routes/projects.js";
import { findingRoutes } from "./routes/findings.js";
import { importRoutes } from "./routes/import.js";
import { exportRoutes } from "./routes/export.js";
import { auditRoutes } from "./routes/audit.js";
import { notFoundHandler, errorHandler } from "./middleware/error.js";

const PGSession = connectPgSimple(session);

const app: Express = express();
const PORT = process.env.PORT || 3000;

// Trust proxy only when behind a known reverse proxy in production.
app.set("trust proxy", process.env.TRUST_PROXY === "true");

// Security headers (helmet). Content-Security-Policy is intentionally
// permissive here because the frontend is served separately (Vite dev /
// or a static host); tighten further if the API ever serves HTML directly.
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(helmet.referrerPolicy({ policy: "strict-origin-when-cross-origin" }));

// CORS to explicit trusted origins only (no wildcard).
const allowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["content-type", "x-csrf-token"],
  }),
);

// Body parsing with a bounded limit to mitigate oversized requests.
app.use(express.json({ limit: "2mb" }));

// Parse cookies: the CSRF middleware reads req.cookies, which is only
// populated when cookie-parser runs. Without this every state-changing
// request would fail CSRF validation.
app.use(cookieParser());

// Fail closed when the session secret is missing — checked BEFORE the
// session middleware is created, so no session is ever signed with a
// fallback secret. The server refuses to start without SESSION_SECRET.
if (!process.env.SESSION_SECRET) {
  console.error(
    "[api] FATAL: SESSION_SECRET is not set. Refusing to start without a session secret.",
  );
  process.exit(1);
}
const sessionSecret = process.env.SESSION_SECRET;

// Server-side sessions stored in PostgreSQL.
app.use(
  session({
    store: new PGSession({
      pool,
      tableName: "sessions",
      createTableIfMissing: false,
    }),
    name: process.env.SESSION_COOKIE_NAME || "vulnledger_session",
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: SESSION_COOKIE_SECURE,
      maxAge: 4 * 60 * 60 * 1000, // 4 hours
    },
    rolling: true,
  }),
);

// CSRF protection for state-changing requests (after session so cookies work).
import { csrfProtection } from "./middleware/csrf.js";
app.use(csrfProtection);

// Rate limiting.
import { loginRateLimit, writeRateLimit } from "./middleware/rate-limit.js";
app.use("/api/auth/login", loginRateLimit);
// writeRateLimit applies only to state-changing requests; reads pass through.
app.use("/api/", (req, res, next) => {
  if (
    req.method === "GET" ||
    req.method === "HEAD" ||
    req.method === "OPTIONS"
  ) {
    return next();
  }
  return writeRateLimit(req, res, next);
});

// Routes. Each route module exports a registration function that wires
// handlers onto a Router — it is NOT itself a Router/middleware, so each
// one gets a fresh Router instance here. (Mounting the registration
// function directly with app.use() used to call it with (req, res, next),
// which threw on every request because req has no .post/.get.)
const authRouter = Router();
authRoutes(authRouter);
app.use("/api/auth", authRouter);

const projectRouter = Router();
projectRoutes(projectRouter);
app.use("/api/projects", projectRouter);

const findingRouter = Router();
findingRoutes(findingRouter);
app.use("/api/findings", findingRouter);

const importRouter = Router();
importRoutes(importRouter);
app.use("/api/import", importRouter);

const exportRouter = Router();
exportRoutes(exportRouter);
app.use("/api/export", exportRouter);

const auditRouter = Router();
auditRoutes(auditRouter);
app.use("/api/audit", auditRouter);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use(notFoundHandler);
app.use(errorHandler);

// Export the app for tests (supertest) and for embedding. Only bind a
// port when this file is the entry point (tsx src/index.ts / node dist):
// importing the module in tests used to start a second server on PORT,
// which collided across test files (EADDRINUSE) and hid the real app.
export default app;

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  app.listen(PORT, () => {
    console.log(`[api] listening on http://localhost:${PORT}`);
  });
}
