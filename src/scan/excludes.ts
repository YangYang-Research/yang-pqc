/**
 * Discovery walk skips directory **names** derived from these globs (`SKIP_DIR_NAMES` in `io.ts`).
 * Product paths like `.github/` (workflows) are intentionally not excluded.
 */
export const DEFAULT_EXCLUDE_GLOBS = [
  // Dependencies & package stores
  "**/node_modules/**",
  "**/.pnpm/**",
  "**/.pnpm-store/**",
  "**/.yarn/**",
  "**/.pnp/**",

  // VCS
  "**/.git/**",
  "**/.hg/**",
  "**/.svn/**",
  "**/.bzr/**",

  // IDE / editor / local AI tooling
  "**/.cursor/**",
  "**/.vscode/**",
  "**/.idea/**",
  "**/.agents/**",
  "**/.claude/**",

  // JS / TS / web frameworks (cache & output)
  "**/dist/**",
  "**/build/**",
  "**/.build/**",
  "**/.next/**",
  "**/.nuxt/**",
  "**/.svelte-kit/**",
  "**/.angular/**",
  "**/.expo/**",
  "**/.open-next/**",
  "**/.output/**",
  "**/.turbo/**",
  "**/.nx/**",
  "**/.cache/**",
  "**/.parcel-cache/**",
  "**/.sass-cache/**",
  "**/.vite/**",
  "**/.mf/**",

  // Cloud / deploy local state
  "**/.vercel/**",
  "**/.netlify/**",
  "**/.wrangler/**",
  "**/.cloudflare/**",
  "**/.serverless/**",

  // Python
  "**/.venv/**",
  "**/.tox/**",
  "**/.mypy_cache/**",
  "**/.pytest_cache/**",
  "**/.ruff_cache/**",
  "**/.hypothesis/**",

  // JVM / IaC / misc tooling
  "**/.gradle/**",
  "**/.terraform/**",
  "**/.terragrunt-cache/**",
  "**/.direnv/**",
  "**/.devenv/**",
  "**/.husky/**",
  "**/.storybook/**",

  // Test trees
  "**/coverage/**",
  "**/tests/**",
  "**/Tests/**",
  "**/test/**",
  "**/__tests__/**",

  // Scratch
  "**/.temp/**",
  "**/.tmp/**",
  "**/.state/**",
  "**/.bin/**",
];