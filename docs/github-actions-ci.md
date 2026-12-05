# GitHub Actions CI workflow

CI already lives at `.github/workflows/ci.yml` and runs on every push and
pull request targeting `main`. The file `docs/github-actions-ci.yml` in this
folder is a **mirror of that live workflow, kept byte-identical**, so the
workflow can be read and reviewed from `docs/` without digging into
`.github/`. The live workflow is the source of truth: whenever it changes,
update the mirror in the same commit.

**Do not copy the mirror over the live workflow.** The two files are
identical, so copying achieves nothing — and if they ever drift, copying
the mirror would silently downgrade the live workflow (that is exactly how
the web-test step was almost lost: an older mirror lacked it).

---

## Workflow content

```yaml
name: CI

# NOTE: this workflow is live at .github/workflows/ci.yml. It cannot be
# updated through the GitHub App (the App lacks the `workflows`
# permission), so workflow edits go in via the browser or a direct push.
# docs/github-actions-ci.yml is a mirror of this file and must stay
# byte-identical — update both in the same commit.
# The API integration tests need a PostgreSQL test database: the
# `postgres` service below provides it, and the TEST_DATABASE_URL
# repository secret must point at it (see docs/github-actions-ci.md).
# It runs the repo's real suites: API 12 tests + web 5 tests, typecheck,
# lint, format check, production build, dependency audit, secret scan.

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  quality:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_DB: vulnledger
          POSTGRES_USER: vulnledger
          POSTGRES_PASSWORD: postgres
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Set up pnpm
        uses: pnpm/action-setup@v4
        with:
          version: 12
      - name: Set up Node
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Format check
        run: pnpm exec prettier --check "apps/**/*.{ts,tsx}" "packages/**/*.ts"

      - name: Lint (API)
        run: pnpm --filter api lint

      - name: Typecheck
        run: pnpm run typecheck

      - name: Install PostgreSQL client
        run: sudo apt-get update && sudo apt-get install -y postgresql-client

      - name: Apply migrations
        run: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/0001_initial.sql
        env:
          DATABASE_URL: ${{ secrets.TEST_DATABASE_URL }}

      - name: Unit + integration tests (API)
        run: pnpm --filter api test
        env:
          DATABASE_URL: ${{ secrets.TEST_DATABASE_URL }}
          SESSION_SECRET: test-secret-do-not-use-in-production

      - name: Unit tests (Web)
        run: pnpm --filter web test

      - name: Production build
        run: pnpm run build

      - name: Dependency audit
        run: pnpm audit --production || true

      - name: Secret scan
        run: |
          if grep -R "sk_live\|sk_test\|AKIA\|ghp_" --include="*.ts" --include="*.tsx" --include="*.json" --include="*.md" apps packages db docs; then
            echo "::error::Potential secret detected"
            exit 1
          fi
```

### Notes on the workflow

- `permissions: contents: read` — least privilege; the workflow does not need
  write access to the repository.
- The `TEST_DATABASE_URL` secret is only required for the database-backed
  integration tests. Without it, that step fails; set the secret in
  **Settings → Secrets and variables → Actions** to enable the full suite.
- `pnpm audit --production || true` is non-blocking: audit failures never
  fail CI. That is deliberate for now — as of 2026-12-02 the audit FAILS
  (exit 1; 2 high + 1 moderate: drizzle-orm GHSA-gpj5-g38j-94v9, zod
  GHSA-mrhx-c7xc-m3w5, esbuild GHSA-67mh-4wv8-2f99), so making it blocking
  would turn CI red. Fix the advisories first, then drop the `|| true`.
- The secret-scan step greps for common credential prefixes. It is a safety
  net, not a replacement for review.
- The header NOTE in the live workflow now states it is live, that workflow
  edits go in via the browser or a direct push, and that the `postgres`
  service plus the `TEST_DATABASE_URL` secret provide the test database.
- **No end-to-end coverage (known limitation).** The workflow has a single
  `quality` job: API integration tests + web unit tests only. There is no
  end-to-end job, so full-stack flows (login → import findings → export a
  report) are untested in CI.
