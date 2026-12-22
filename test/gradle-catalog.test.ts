import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseGradleVersionCatalog } from "../src/scan/deps/gradle-catalog.js";
import { collectDepsFromManifest } from "../src/scan/deps/ecosystem.js";
import { ScanFileStore } from "../src/scan/file-store.js";

test("parseGradleVersionCatalog resolves version.ref", () => {
  const toml = `
[versions]
bc = "1.79"

[libraries]
bouncycastle = { group = "org.bouncycastle", name = "bcprov-jdk18on", version.ref = "bc" }
nimbus = { module = "com.nimbusds:nimbus-jose-jwt", version = "9.37" }
`;
  const libs = parseGradleVersionCatalog(toml);
  assert.equal(libs.get("bouncycastle")?.name, "org.bouncycastle:bcprov-jdk18on");
  assert.equal(libs.get("bouncycastle")?.version, "1.79");
  assert.equal(libs.get("nimbus")?.version, "9.37");
});

test("build.gradle.kts resolves implementation(libs.*) via catalog", () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-gradle-"));
  mkdirSync(join(dir, "gradle"), { recursive: true });
  writeFileSync(
    join(dir, "gradle", "libs.versions.toml"),
    '[versions]\njwt = "9.37"\n[libraries]\nnimbus-jose = { module = "com.nimbusds:nimbus-jose-jwt", version.ref = "jwt" }\n',
  );
  mkdirSync(join(dir, "app"), { recursive: true });
  writeFileSync(
    join(dir, "app", "build.gradle.kts"),
    'dependencies {\n  implementation(libs.nimbus.jose)\n}\n',
  );
  const store = new ScanFileStore();
  const catalogDeps = collectDepsFromManifest(join(dir, "gradle", "libs.versions.toml"), store);
  assert.ok(catalogDeps.some((d) => d.name === "com.nimbusds:nimbus-jose-jwt"));
  const moduleDeps = collectDepsFromManifest(join(dir, "app", "build.gradle.kts"), store);
  assert.ok(
    moduleDeps.some((d) => d.name === "com.nimbusds:nimbus-jose-jwt" && d.version === "9.37"),
    moduleDeps.map((d) => `${d.name}@${d.version}`).join(", "),
  );
});