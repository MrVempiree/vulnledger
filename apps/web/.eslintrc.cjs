// Minimal ESLint config for the VulnLedger web UI (ESLint 8, eslintrc format).
// The repo previously shipped no ESLint config at all, so `pnpm lint`
// and the vite-plugin-checker eslint check both crashed with
// "No ESLint configuration found".
module.exports = {
  root: true,
  parser: "@typescript-eslint/parser",
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    ecmaFeatures: { jsx: true },
  },
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  env: {
    browser: true,
    es2022: true,
  },
  rules: {
    // The codebase uses `any` for API payload shapes; the convention is
    // "no any where a type can be inferred", enforced by review rather
    // than by the linter.
    "@typescript-eslint/no-explicit-any": "off",
    // React 17+ JSX transform: React is not in scope in .tsx files.
    "no-unused-vars": "off",
  },
};
