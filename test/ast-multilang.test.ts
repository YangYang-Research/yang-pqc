import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPolicyPack } from "../src/policy/load.js";
import { buildScanInventory } from "../src/scan/inventory.js";
import { ScanFileStore } from "../src/scan/file-store.js";
import { astSupportedCodeCount, scanAst } from "../src/scan/ast.js";

function astHit(findings: Awaited<ReturnType<typeof scanAst>>, path: string): boolean {
  return findings.some(
    (f) =>
      f.location.path === path &&
      f.rule_id.startsWith("ast.") &&
      /HS256/i.test(f.algorithm ?? f.location.snippet ?? ""),
  );
}

test("AST scan finds JWT alg across source languages and skips comments", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-ast-"));
  writeFileSync(
    join(dir, "token.py"),
    '# jwt.encode({"sub": "u"}, "secret", algorithm="HS256")\nimport jwt\njwt.encode({"sub": "u"}, "secret", algorithm="HS256")\n',
  );
  writeFileSync(
    join(dir, "token.go"),
    'package main\nfunc sign() { token.SignedString([]byte("HS256")) }\n',
  );
  writeFileSync(
    join(dir, "token.ts"),
    'const alg = "HS256";\nexport function sign() { return alg; }\n',
  );
  writeFileSync(
    join(dir, "Token.java"),
    'class Token { String alg() { return "HS256"; } }\n',
  );
  writeFileSync(join(dir, "token.rs"), 'fn alg() -> &\'static str { "HS256" }\n');
  writeFileSync(join(dir, "token.rb"), 'def alg; "HS256"; end\n');
  writeFileSync(join(dir, "token.php"), '<?php function alg() { return "HS256"; }\n');
  writeFileSync(join(dir, "token.cs"), 'class Token { string Alg() { return "HS256"; } }\n');
  writeFileSync(join(dir, "token.kt"), 'fun alg(): String { return "HS256" }\n');
  writeFileSync(join(dir, "token.swift"), 'func alg() -> String { return "HS256" }\n');
  writeFileSync(join(dir, "token.m"), 'NSString *alg() { return @"HS256"; }\n');
  writeFileSync(join(dir, "token.dart"), 'String alg() => "HS256";\n');
  writeFileSync(join(dir, "token.c"), 'const char *alg(void) { return "HS256"; }\n');
  writeFileSync(join(dir, "token.cpp"), 'const char *alg() { return "HS256"; }\n');
  writeFileSync(join(dir, "token.js"), 'export const alg = "HS256";\n');
  writeFileSync(join(dir, "token.sh"), 'ALG="HS256"\necho "$ALG"\n');
  writeFileSync(
    join(dir, "token.vue"),
    '<template><div /></template>\n<script>\nexport default { data() { return { alg: "HS256" } } }\n</script>\n',
  );
  writeFileSync(
    join(dir, "token.svelte"),
    '<script lang="ts">\nconst alg = "HS256";\n</script>\n',
  );

  const inventory = await buildScanInventory(dir, 4);
  assert.equal(astSupportedCodeCount(inventory.codePaths), inventory.codePaths.length);

  const { rules } = loadPolicyPack("yyng-default");
  const findings = await scanAst(inventory, rules, new ScanFileStore());

  for (const path of [
    "token.py",
    "token.go",
    "token.ts",
    "Token.java",
    "token.rs",
    "token.rb",
    "token.php",
    "token.cs",
    "token.kt",
    "token.swift",
    "token.m",
    "token.dart",
    "token.c",
    "token.cpp",
    "token.js",
    "token.sh",
    "token.vue",
    "token.svelte",
  ]) {
    assert.ok(astHit(findings, path), `expected AST HS256 hit in ${path}`);
  }

  const pyCommentHits = findings.filter(
    (f) => f.location.path === "token.py" && (f.location.line ?? 0) === 1,
  );
  assert.equal(pyCommentHits.length, 0, "comment-only HS256 must not produce AST finding");
});
