import assert from "node:assert/strict";
import test from "node:test";
import { isConfigFileName, routesForFileName } from "../src/scan/routes.js";

test("config route covers common config types", () => {
  for (const name of [
    "wrangler.toml",
    "wrangler.jsonc",
    "wrangler.http-probe.jsonc",
    "docker-compose.yml",
    "openapi.yaml",
    "application.yml",
    "Cargo.toml",
    ".env",
    ".env.example",
    "openssl.cnf",
    "nginx.conf",
    "Dockerfile",
    "Caddyfile",
    "settings.json",
    "appsettings.Production.json",
    "server.xml",
  ]) {
    assert.equal(isConfigFileName(name), true, name);
  }
});

test("config route skips manifests, locks, locale, and tsconfig", () => {
  for (const name of [
    "package.json",
    "package-lock.json",
    "pnpm-lock.yaml",
    "tsconfig.json",
    "tsconfig.client.json",
    "README.i18n.yaml",
    "auth.ts",
  ]) {
    assert.equal(isConfigFileName(name), false, name);
  }
  assert.deepEqual(routesForFileName("package.json"), ["dep_manifest"]);
  assert.ok(routesForFileName("Cargo.toml").includes("dep_manifest"));
  assert.ok(routesForFileName("requirements.txt").includes("dep_manifest"));
  assert.ok(routesForFileName("pom.xml").includes("dep_manifest"));
  assert.deepEqual(routesForFileName("tsconfig.json"), []);
  assert.deepEqual(routesForFileName("tsconfig.app.json"), []);
});

test("markdown routes to doc scan only", () => {
  assert.deepEqual(routesForFileName("README.md"), ["doc"]);
  assert.deepEqual(routesForFileName("notes.mdx"), ["doc"]);
  assert.equal(isConfigFileName("README.md"), false);
});
