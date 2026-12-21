import type { PolicyRule } from "../types.js";
import { scanAstJobs, type AstScanJob } from "./ast.js";

interface AstWorkerInput {
  scanRoot: string;
  rules: PolicyRule[];
  jobs: AstScanJob[];
}

const chunks: Buffer[] = [];
process.stdin.on("data", (chunk: Buffer) => {
  chunks.push(chunk);
});
process.stdin.on("end", () => {
  void (async () => {
    try {
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8")) as AstWorkerInput;
      const findings = await scanAstJobs(input.scanRoot, input.rules, input.jobs);
      process.stdout.write(JSON.stringify({ ok: true, findings }));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      process.stdout.write(JSON.stringify({ ok: false, message }));
      process.exitCode = 1;
    }
  })();
});
