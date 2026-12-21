import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectDepsFromManifest, ecosystemForManifestName } from "../src/scan/deps/ecosystem.js";

test("ecosystemForManifestName maps common manifests", () => {
  assert.equal(ecosystemForManifestName("package.json"), "npm");
  assert.equal(ecosystemForManifestName("go.mod"), "go");
  assert.equal(ecosystemForManifestName("Cargo.toml"), "cargo");
  assert.equal(ecosystemForManifestName("requirements.txt"), "pypi");
  assert.equal(ecosystemForManifestName("pyproject.toml"), "pypi");
  assert.equal(ecosystemForManifestName("pom.xml"), "maven");
  assert.equal(ecosystemForManifestName("App.csproj"), "nuget");
});

test("collectDepsFromManifest parses Cargo.toml and requirements.txt", () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-deps-"));
  const cargo = join(dir, "Cargo.toml");
  writeFileSync(
    cargo,
    `[package]\nname = "demo"\n\n[dependencies]\njsonwebtoken = "9.3"\nring = { version = "0.17" }\n`,
  );
  const cargoDeps = collectDepsFromManifest(cargo);
  assert.ok(cargoDeps.some((d) => d.ecosystem === "cargo" && d.name === "jsonwebtoken"));
  assert.ok(cargoDeps.some((d) => d.name === "ring"));

  const req = join(dir, "requirements.txt");
  writeFileSync(req, "PyJWT==2.8.0\ncryptography>=42\n");
  const pyDeps = collectDepsFromManifest(req);
  assert.ok(pyDeps.some((d) => d.ecosystem === "pypi" && d.name === "PyJWT"));
});
