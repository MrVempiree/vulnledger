// Minimal ESLint config for the VulnLedger API (ESLint 8, eslintrc format).
// The repo previously shipped no ESLint config at all, so `pnpm lint`
// and the web dev-server's eslint checker both crashed with
// "No ESLint configuration found".
module.exports = {
  root: true,
  parser: "@typescript-eslint/parser",
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
  },
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  env: {
    node: true,
    es2022: true,
  },
  rules: {
    // The codebase uses `any` for Express request/response shapes; the
    // convention is "no any where a type can be inferred", enforced by
    // review rather than by the linter.
    "@typescript-eslint/no-explicit-any": "off",
  },
};
