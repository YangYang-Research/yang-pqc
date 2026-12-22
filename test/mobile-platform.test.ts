import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isSourceCodeFileName } from "../src/scan/code-globs.js";
import { collectDepsFromManifest } from "../src/scan/deps/ecosystem.js";
import { buildScanInventory } from "../src/scan/inventory.js";
import { ScanFileStore } from "../src/scan/file-store.js";
import { scanWithRipgrep } from "../src/scan/ripgrep.js";
import { relative } from "node:path";
import { loadPolicyPack } from "../src/policy/load.js";
import { grammarIdForFileName as grammarFromAst } from "../src/scan/ast-grammars.js";

test("mobile source extensions are code + AST grammars", () => {
  for (const name of ["App.kt", "MainActivity.java", "Token.swift", "Auth.m", "Bridge.mm", "main.dart"]) {
    assert.ok(isSourceCodeFileName(name), name);
    assert.ok(grammarFromAst(name), name);
  }
});

test("CocoaPods Podfile and lock are dep manifests", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-mobile-deps-"));
  writeFileSync(
    join(dir, "Podfile"),
    "platform :ios, '15.0'\npod 'JWTDecode', '~> 3.0'\npod \"Alamofire\", \"5.8\"\n",
  );
  writeFileSync(
    join(dir, "Podfile.lock"),
    "PODS:\n  - JWTDecode (3.0.1)\n  - Alamofire (5.8.1)\n\nSPEC CHECKSUMS:\n",
  );
  const store = new ScanFileStore();
  const fromPod = collectDepsFromManifest(join(dir, "Podfile"), store);
  const fromLock = collectDepsFromManifest(join(dir, "Podfile.lock"), store);
  assert.ok(fromPod.some((d) => d.name === "JWTDecode" && d.ecosystem === "cocoapods"));
  assert.ok(fromLock.some((d) => d.name === "JWTDecode" && d.version === "3.0.1"));
});

test("ripgrep hits Android and iOS crypto APIs in sample tree", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-mobile-src-"));
  const android = join(dir, "android", "src");
  const ios = join(dir, "ios");
  mkdirSync(android, { recursive: true });
  mkdirSync(ios, { recursive: true });
  writeFileSync(
    join(android, "Crypto.kt"),
    'import javax.crypto.Cipher\nfun weak() { Cipher.getInstance("AES/CBC/PKCS5Padding") }\n',
  );
  writeFileSync(
    join(ios, "Keys.swift"),
    'import Security\nlet t = kSecAttrKeyTypeRSA\n',
  );
  writeFileSync(
    join(ios, "Legacy.m"),
    '#import <CommonCrypto/CommonCrypto.h>\nCC_MD5(data, len, out);\n',
  );

  const inventory = await buildScanInventory(dir, 6);
  const relPaths = inventory.codePaths.map((p) =>
    relative(inventory.scanRoot, p).replaceAll("\\", "/"),
  );
  assert.ok(relPaths.some((p) => p.endsWith("Crypto.kt")));
  assert.ok(relPaths.some((p) => p.endsWith("Keys.swift")));
  assert.ok(relPaths.some((p) => p.endsWith("Legacy.m")));

  const { rules } = loadPolicyPack("yyng-pqc-compliance");
  const findings = await scanWithRipgrep(dir, rules, inventory.codePaths, {});
  const ruleIds = new Set(findings.map((f) => f.rule_id));
  assert.ok(ruleIds.has("android-jvm-crypto-weak") || findings.some((f) => /CBC/i.test(f.location.snippet ?? "")), "android crypto");
  assert.ok(
    findings.some((f) => f.rule_id === "ios-security-classical" || /kSecAttrKeyTypeRSA/.test(f.location.snippet ?? "")),
    "ios security",
  );
});