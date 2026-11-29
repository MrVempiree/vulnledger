import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["node_modules", "dist", "build"],
    // Test files share one PostgreSQL test database and run against the
    // same tables, so they must NOT run in parallel: one file's
    // beforeEach truncate would wipe the other file's rows mid-run.
    pool: "forks",
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    // argon2id (64 MiB, 3 passes) is deliberately slow; the rate-limit
    // test alone performs 21 password verifications. 60 s keeps the
    // suite green on throttled CI runners without weakening assertions.
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
