import { printCliBanner } from "./banner.js";

const DEFAULT_PORT = 9000;

export function webUsage(): void {
  printCliBanner("root");
  console.log(`Usage:
  yang-pqc web [--port <n>] [--debug] [--reset | --clear-data]

Local dashboard for CBOM scan reports (SQLite under yang-pqc-workspace/web/).

Options:
  --reset       Delete web SQLite file before start (full wipe: users, sessions, API keys, projects, scans)
  --clear-data  Remove projects and scans only; keeps users, sessions, and API keys (project_id cleared)
  --port <n>   HTTP listen port (default: ${DEFAULT_PORT})
  --debug       Git checkout only (not published npm): watch/rebuild web-ui, log API requests
  -h, --help   Show this help
`);
}

export function parseWebPort(flags: Map<string, string | boolean | string[]>): number {
  const raw = flags.get("port");
  if (raw === undefined || raw === true) return DEFAULT_PORT;
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n < 1 || n > 65535) {
    throw new Error(`Invalid --port (expected 1–65535, default ${DEFAULT_PORT})`);
  }
  return n;
}