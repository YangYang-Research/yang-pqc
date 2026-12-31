#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SQLITE_WARNING_FLAG = "--disable-warning=ExperimentalWarning";

function wantsWebSubcommand(argv) {
  if (argv.length === 0) return false;
  if (argv[0] === "web") return true;
  if (argv[0] === "help" && argv[1] === "web") return true;
  return false;
}

function sqliteWarningSuppressed() {
  return (
    process.env.YANG_PQC_SUPPRESS_SQLITE_WARNING === "1" ||
    process.execArgv.includes(SQLITE_WARNING_FLAG)
  );
}

const argv = process.argv.slice(2);
if (wantsWebSubcommand(argv) && !sqliteWarningSuppressed()) {
  const entry = fileURLToPath(import.meta.url);
  const child = spawnSync(
    process.execPath,
    [SQLITE_WARNING_FLAG, entry, ...process.argv.slice(2)],
    {
      stdio: "inherit",
      env: { ...process.env, YANG_PQC_SUPPRESS_SQLITE_WARNING: "1" },
    },
  );
  if (child.error) {
    console.error(child.error.message);
    process.exit(1);
  }
  process.exit(child.status ?? (child.signal ? 1 : 0));
}

await import("../dist/cli.js");