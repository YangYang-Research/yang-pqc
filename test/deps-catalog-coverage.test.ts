import assert from "node:assert/strict";
import { test } from "node:test";
import { loadDependencyCatalog } from "../src/policy/load.js";

function matchPattern(name: string, pattern: string): boolean {
  const re = new RegExp(`^${pattern.replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
  return re.test(name);
}

function matchesCatalogOrPattern(
  catalog: ReturnType<typeof loadDependencyCatalog>,
  ecosystem: string,
  name: string,
): boolean {
  if (catalog.packages.some((p) => p.ecosystem === ecosystem && p.name === name)) return true;
  return catalog.name_patterns.some((p) => matchPattern(name, p.pattern));
}

test("dependency catalog covers common JWT stacks by ecosystem", () => {
  const catalog = loadDependencyCatalog();
  const cases: { ecosystem: string; name: string }[] = [
    { ecosystem: "npm", name: "jose" },
    { ecosystem: "npm", name: "@nestjs/jwt" },
    { ecosystem: "go", name: "github.com/golang-jwt/jwt/v5" },
    { ecosystem: "go", name: "github.com/go-jose/go-jose/v4" },
    { ecosystem: "pypi", name: "PyJWT" },
    { ecosystem: "pypi", name: "python-jose" },
    { ecosystem: "maven", name: "com.nimbusds:nimbus-jose-jwt" },
    { ecosystem: "nuget", name: "System.IdentityModel.Tokens.Jwt" },
    { ecosystem: "composer", name: "lcobucci/jwt" },
    { ecosystem: "gem", name: "json-jwt" },
    { ecosystem: "cargo", name: "jsonwebtoken" },
  ];
  for (const { ecosystem, name } of cases) {
    assert.ok(matchesCatalogOrPattern(catalog, ecosystem, name), `${ecosystem} ${name}`);
  }
});

test("name_patterns match module path variants", () => {
  const catalog = loadDependencyCatalog();
  assert.ok(
    catalog.name_patterns.some((p) => matchPattern("github.com/golang-jwt/jwt/v4", p.pattern)),
  );
  assert.ok(catalog.name_patterns.some((p) => matchPattern("org.bouncycastle:bcprov-jdk18on", p.pattern)));
});

test("dependency catalog lists PQC-native packages per ecosystem", () => {
  const catalog = loadDependencyCatalog();
  const native = (eco: string, name: string) =>
    catalog.packages.some((p) => p.ecosystem === eco && p.name === name && p.pqc_posture === "native_pqc");
  assert.ok(native("go", "github.com/cloudflare/circl"));
  assert.ok(native("pypi", "liboqs-python"));
  assert.ok(native("cargo", "rustls-post-quantum"));
  assert.ok(native("npm", "@noble/post-quantum"));
});