# VulnLedger

Self-hostable vulnerability findings management platform for small development teams and security learners.

VulnLedger is a **defensive findings management platform**, not a scanner. It helps teams import findings from existing security tools, prioritize them, assign remediation work, track status changes, and export sanitized reports. Version 1 does not scan third-party systems, crawl URLs, run exploit payloads, or automatically verify vulnerabilities.

## Problem

Findings from scanners and bug-bounty reports end up scattered across
spreadsheets and chat threads, where duplicates pile up, ownership is
unclear and status goes stale. VulnLedger gives a small team one
self-hosted place to import those findings, deduplicate them, assign
remediation, track status with an audit trail, and export a sanitized
report — without sending vulnerability data to a third-party SaaS.

## What's in v1

- Local/self-hosted setup with PostgreSQL
- Secure login (email + password, argon2id hashing) and server-side authorization
- Projects and project membership
- Findings create, read, update, list, filter, paginate, and status transitions
- Documented JSON import format with preview/validation before commit
- Deterministic, tested duplicate handling
- Sanitized JSON and CSV exports (CSV formula injection protected)
- Audit events for important changes
- Functional React UI connected to the real API
- Automated unit and integration tests (Vitest), run in CI on every push and pull request to `main` (see [Continuous integration](#continuous-integration)). Web suite: **7 tests, 7 passing** (verified 13 Dec 2026). API suite: **12 tests** (needs PostgreSQL; see [Limitations](#limitations)).

## Example (illustrative demo)

VulnLedger is a **defensive findings management platform, not a
scanner** — it does not scan anything. The demo is the workflow it was
built for: take findings another tool already produced, import them
safely, triage them, and export a sanitized report.

The walkthrough below is **illustrative** — it describes a local run
using the bundled example fixture, not a hosted instance or real
customer data. Follow the [Quick start](#quick-start) first (install,
configure `.env`, apply the migration, create the first administrator),
then start both processes:

```bash
pnpm --filter api dev   # API on http://localhost:3000
pnpm --filter web dev   # UI on http://localhost:5173
```

Then:

1. **Log in** with the administrator account you created. There is no
   built-in/default password; passwords are hashed with argon2id and
   authorization is enforced server-side.
2. **Create a project** as an administrator via the API
   (`POST /api/projects`), open it in the UI, and use **Import
   findings** to import the bundled example file,
   `fixtures/example-import.json`. It contains two sample findings — a
   reflected XSS (CWE-79, high) and a SQL injection (CWE-89, critical).
   The import shows a **preview/validation step before anything is
   committed**, and duplicate findings are handled deterministically,
   so importing the same file twice does not silently double your
   backlog.
3. **Triage**: filter and paginate the findings list, open a finding,
   and move it through its status transitions as remediation work is
   assigned. Important changes are recorded as audit events.
4. **Export** the project as sanitized JSON or CSV via the API
   (`GET /api/export/<projectId>?format=json` or `?format=csv`). The
   CSV export is protected against spreadsheet formula injection, so a
   finding title starting with `=` cannot execute as a formula when a
   teammate opens the file.

That loop — import with preview, dedupe, triage with an audit trail,
export a sanitized report — is the whole point of v1.
Version 1 does not scan third-party systems, crawl URLs, run exploit
payloads, or automatically verify vulnerabilities.

## Repository structure

```
vulnledger/
  apps/api/        Express + TypeScript backend
  apps/web/        React + TypeScript + Vite frontend
  packages/contracts/  Shared Zod schemas / TypeScript types
  db/              Drizzle schema + SQL migrations
  docs/            Architecture, threat model, security design, incident response, import format
  fixtures/        Example JSON import fixtures
```

## Install

See [Quick start](#quick-start) below: install dependencies with
pnpm, copy `.env.example` to `.env`, apply the database migration and
create the first administrator. There is no hosted version and no
built-in/default password.

## Quick start

### Prerequisites

- Node.js >= 22
- pnpm >= 12
- PostgreSQL >= 16 (local or remote)

### 1. Install

```bash
pnpm install
```

### 2. Configure

Copy `.env.example` to `.env` and fill in real values:

```bash
cp .env.example .env
# edit .env with your DATABASE_URL, SESSION_SECRET, etc.
```

There is **no built-in/default password**. Generate secrets:

```bash
# session secret
openssl rand -base64 32

# CSRF secret
openssl rand -base64 32
```

### 3. Set up the database

```bash
psql "$DATABASE_URL" -f db/migrations/0001_initial.sql
```

### 4. Create the first administrator

```bash
pnpm --filter api admin:create
```

You will be prompted for an email and password (minimum 12 characters). The password is hashed with argon2id and never stored plaintext.

### 5. Run the API

```bash
pnpm --filter api dev
```

The API listens on `http://localhost:3000`.

### 6. Run the UI (separate terminal)

```bash
pnpm --filter web dev
```

The UI runs on `http://localhost:5173` and proxies `/api` to the backend.

## Continuous integration

CI is enabled and runs on every push and pull request to `main` via
[`.github/workflows/ci.yml`](.github/workflows/ci.yml).

It runs format check, lint, typecheck, unit/integration tests, a production build, a dependency audit, and a secret scan on every push and pull request to `main`. See [`docs/github-actions-ci.md`](docs/github-actions-ci.md) for details and notes on the `TEST_DATABASE_URL` secret.

## Security

See [`SECURITY.md`](SECURITY.md) for the vulnerability reporting policy and supported versions.

See [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) for the documented threat model.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, testing, branch/PR expectations, and coding conventions.

## Tests

```bash
pnpm test          # API suite (Vitest; needs PostgreSQL, see Limitations)
pnpm --filter web test   # web suite
```

Web suite: **7 tests, 7 passing** (verified 13 Dec 2026). API suite:
**12 tests**, verified against a local PostgreSQL 16 test database
(migrations applied, 12/12 passing); see `CONTRIBUTING.md` for the
test-database setup. CI runs format check, lint, typecheck, tests, a
production build, a dependency audit and a secret scan on every push
and pull request to `main`.
## Limitations

- Docker / Docker Compose: `docker-compose.yml` is provided for local database setup but has not been executed in this environment (Docker not available).
- PostgreSQL: a real PostgreSQL connection string is required to run the API. API integration tests were verified 2026-11-29 against a local PostgreSQL 16 test database (migrations applied, 12/12 tests passing); see `CONTRIBUTING.md` for the test-database setup.
- Playwright E2E tests are not yet written — there is no end-to-end browser coverage yet (see `docs/FINAL_ENGINEERING_REPORT.md`). Do not quote E2E coverage until a Playwright suite lands and runs.

## Responsible use

VulnLedger stores vulnerability data, so treat a deployment like the
sensitive system it is: self-host it on infrastructure you control,
generate strong `SESSION_SECRET`/CSRF secrets (see Quick start), keep
the database and `.env` out of version control, and only import
findings you are authorised to hold. It is a defensive management
tool — it does not scan, crawl or verify third-party systems, and
nothing in it should be used to test systems without permission.

## License

MIT — see [`LICENSE`](LICENSE).

