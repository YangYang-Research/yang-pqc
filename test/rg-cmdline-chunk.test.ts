import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkCodeFilesForRipgrep } from "../src/scan/ripgrep.js";
import type { PatternEntry } from "../src/scan/pattern-index.js";

test("chunkCodeFilesForRipgrep keeps Windows-length Java path batches under cmdline cap", () => {
  const chunk = Array.from({ length: 96 }, (_, i) => ({
    pattern: `algo_${i}_[A-Za-z0-9]{8,}`,
  })) as PatternEntry[];
  const root =
    "C:/Users/dev/work/acme-java-service/module-core/src/main/java/com/acme/platform/security/";
  const files = Array.from({ length: 512 }, (_, i) => `${root}CryptoService${i}.java`);
  const exe = "C:/npm/node_modules/@vscode/ripgrep/bin/rg.exe";
  const batches = chunkCodeFilesForRipgrep(exe, chunk, files);
  assert.ok(batches.length > 1, "512 Java paths must split on Windows cmdline limit");
  assert.equal(batches.flat().length, files.length);
  for (const batch of batches) {
    const args = ["--json", "--line-number", "--no-heading", "--color", "never", "--max-filesize", "2M"];
    for (const { pattern } of chunk) args.push("-e", pattern);
    args.push("--", ...batch);
    const cmdline = [exe, ...args].join(" ");
    assert.ok(cmdline.length <= 24_000, `batch cmdline ${cmdline.length} exceeds 24000`);
  }
});
