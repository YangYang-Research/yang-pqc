import { execFile, spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { packageRoot } from "../paths.js";

const execFileAsync = promisify(execFile);

function webUiDir(): string {
  return join(packageRoot(), "web-ui");
}

function pipeChildLogs(child: ChildProcess, log: (msg: string) => void): void {
  const lines = (chunk: Buffer) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      const t = line.trim();
      if (t) log(t);
    }
  };
  child.stdout?.on("data", lines);
  child.stderr?.on("data", lines);
}

export async function runWebUiBuildOnce(): Promise<void> {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  await execFileAsync(npm, ["run", "build"], {
    cwd: webUiDir(),
    env: process.env,
    maxBuffer: 16 * 1024 * 1024,
  });
}

export function startWebUiWatch(log: (msg: string) => void): () => void {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const child = spawn(npm, ["run", "build:watch"], {
    cwd: webUiDir(),
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  pipeChildLogs(child, (line) => log(`[ui] ${line}`));
  return () => {
    if (!child.killed) child.kill("SIGTERM");
  };
}

/** Fresh build on startup, then `vite build --watch` into dist/web-ui. */
export async function startWebDebugUi(log: (msg: string) => void): Promise<() => void> {
  log("building web-ui…");
  await runWebUiBuildOnce();
  log("web-ui build done — hard-refresh browser (Cmd+Shift+R)");
  log("watching web-ui for changes (vite build --watch)");
  return startWebUiWatch(log);
}