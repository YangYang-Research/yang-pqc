import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { ScanFileStore } from "../file-store.js";
import { collectNpmDeps } from "./npm.js";
import { collectGoDeps } from "./go.js";
import { readManifestText } from "./read.js";
import {
  findGradleVersionCatalogPath,
  parseGradleVersionCatalog,
  type GradleCatalogLibrary,
} from "./gradle-catalog.js";

export interface CollectedDep {
  ecosystem: string;
  name: string;
  version: string;
  scope: "direct" | "transitive";
  manifest_path: string;
}

const EXACT_MANIFESTS: Record<string, string> = {
  "package.json": "npm",
  "go.mod": "go",
  "Cargo.toml": "cargo",
  "requirements.txt": "pypi",
  "pyproject.toml": "pypi",
  Pipfile: "pypi",
  "pom.xml": "maven",
  "build.gradle": "gradle",
  "build.gradle.kts": "gradle",
  Gemfile: "gem",
  "composer.json": "composer",
  "packages.config": "nuget",
  "Package.swift": "swift",
  "pubspec.yaml": "pub",
  Podfile: "cocoapods",
  "Podfile.lock": "cocoapods",
  "libs.versions.toml": "gradle",
};

export function ecosystemForManifestName(name: string): string | null {
  if (EXACT_MANIFESTS[name]) return EXACT_MANIFESTS[name];
  if (name.toLowerCase().endsWith(".csproj")) return "nuget";
  return null;
}

export function isDepManifestName(name: string): boolean {
  return ecosystemForManifestName(name) != null;
}

function pushDep(
  out: CollectedDep[],
  ecosystem: string,
  name: string,
  version: string,
  manifest_path: string,
  scope: "direct" | "transitive" = "direct",
): void {
  const n = name.trim();
  if (!n || n === "python" || n.startsWith("-")) return;
  out.push({
    ecosystem,
    name: n,
    version: version.trim() || "*",
    scope,
    manifest_path,
  });
}

function parseCargoToml(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  let section = "";
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) {
      section = sec[1];
      continue;
    }
    if (!/^(dependencies|dev-dependencies|build-dependencies)/.test(section)) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (!m) continue;
    const ver =
      /^"([^"]+)"/.exec(m[2])?.[1] ??
      /version\s*=\s*"([^"]+)"/.exec(m[2])?.[1] ??
      "*";
    pushDep(out, "cargo", m[1], ver, manifest_path);
  }
  return out;
}

function parseCargoLock(text: string, direct: Set<string>): CollectedDep[] {
  const out: CollectedDep[] = [];
  const blocks = text.split("[[package]]").slice(1);
  for (const block of blocks) {
    const name = /^\s*name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const version = /^\s*version\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    if (!name || !version) continue;
    pushDep(out, "cargo", name, version, "Cargo.lock", direct.has(name) ? "direct" : "transitive");
  }
  return out;
}

function parseRequirements(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line || line.startsWith("-")) continue;
    const m = /^([A-Za-z0-9_.-]+)\s*(?:[=<>!~]=?|===)?\s*([^;]+)?/.exec(line);
    if (!m) continue;
    pushDep(out, "pypi", m[1], (m[2] ?? "*").trim(), manifest_path);
  }
  return out;
}

function parsePyproject(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  const proj = /\[project\][\s\S]*?dependencies\s*=\s*\[([\s\S]*?)\]/m.exec(text);
  if (proj) {
    for (const m of proj[1].matchAll(/["']([^"']+)["']/g)) {
      const spec = m[1];
      const name = spec.split(/[<>=!~\[]/)[0].trim();
      pushDep(out, "pypi", name, spec.slice(name.length).trim() || "*", manifest_path);
    }
  }
  let inPoetry = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (line.startsWith("[")) {
      inPoetry = line === "[tool.poetry.dependencies]" || line === "[tool.poetry.dev-dependencies]";
      continue;
    }
    if (!inPoetry) continue;
    const m = /^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/.exec(line);
    if (!m) continue;
    const ver = /^"([^"]+)"/.exec(m[2])?.[1] ?? "*";
    pushDep(out, "pypi", m[1], ver, manifest_path);
  }
  return out;
}

function parsePipfile(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  let inPkgs = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (line.startsWith("[")) {
      inPkgs = line === "[packages]" || line === "[dev-packages]";
      continue;
    }
    if (!inPkgs) continue;
    const m = /^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/.exec(line);
    if (!m) continue;
    const ver = /^"([^"]+)"/.exec(m[2])?.[1] ?? "*";
    pushDep(out, "pypi", m[1], ver, manifest_path);
  }
  return out;
}

function parsePom(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  const blocks = text.match(/<dependency>[\s\S]*?<\/dependency>/g) ?? [];
  for (const block of blocks) {
    const group = /<groupId>\s*([^<]+)\s*<\/groupId>/.exec(block)?.[1]?.trim();
    const artifact = /<artifactId>\s*([^<]+)\s*<\/artifactId>/.exec(block)?.[1]?.trim();
    const version = /<version>\s*([^<]+)\s*<\/version>/.exec(block)?.[1]?.trim() ?? "*";
    if (!artifact) continue;
    const name = group ? `${group}:${artifact}` : artifact;
    pushDep(out, "maven", name, version, manifest_path);
  }
  return out;
}

function gradleCatalogMap(projectDir: string, store?: ScanFileStore): Map<string, GradleCatalogLibrary> {
  const catPath = findGradleVersionCatalogPath(projectDir);
  if (!catPath) return new Map();
  const catText = readManifestText(catPath, store);
  if (catText == null) return new Map();
  return parseGradleVersionCatalog(catText);
}

function parseGradle(
  text: string,
  manifest_path: string,
  catalog: Map<string, GradleCatalogLibrary>,
): CollectedDep[] {
  const out: CollectedDep[] = [];
  const re =
    /(?:implementation|api|compileOnly|runtimeOnly|testImplementation|classpath)\s*[\( ]\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const coord = m[1];
    const parts = coord.split(":");
    const name = parts.length >= 2 ? `${parts[0]}:${parts[1]}` : coord;
    const version = parts[2] ?? "*";
    pushDep(out, "gradle", name, version, manifest_path);
  }
  const libsRe =
    /(?:implementation|api|compileOnly|runtimeOnly|testImplementation|classpath)\s*\(?\s*libs\.([a-zA-Z0-9_.-]+)/g;
  while ((m = libsRe.exec(text)) !== null) {
    const alias = m[1];
    const lib = catalog.get(alias) ?? catalog.get(alias.replace(/\./g, "-"));
    if (lib) pushDep(out, "gradle", lib.name, lib.version, manifest_path);
  }
  return out;
}

function parseGradleVersionCatalogToml(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  for (const lib of parseGradleVersionCatalog(text).values()) {
    pushDep(out, "gradle", lib.name, lib.version, manifest_path);
  }
  return out;
}

function parseGemfile(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = /^gem\s+['"]([^'"]+)['"]\s*(?:,\s*['"]([^'"]+)['"])?/.exec(line);
    if (!m) continue;
    pushDep(out, "gem", m[1], m[2] ?? "*", manifest_path);
  }
  return out;
}

function parseComposer(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  try {
    const doc = JSON.parse(text) as {
      require?: Record<string, string>;
      "require-dev"?: Record<string, string>;
    };
    for (const [name, version] of Object.entries({ ...(doc.require ?? {}), ...(doc["require-dev"] ?? {}) })) {
      if (name === "php" || name.startsWith("ext-")) continue;
      pushDep(out, "composer", name, version, manifest_path);
    }
  } catch {
    return [];
  }
  return out;
}

function parseNuget(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  const re = /PackageReference\s+Include\s*=\s*"([^"]+)"[^>]*?(?:Version\s*=\s*"([^"]+)")?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    pushDep(out, "nuget", m[1], m[2] ?? "*", manifest_path);
  }
  const pkg = /<package\s+id="([^"]+)"\s+version="([^"]+)"/gi;
  while ((m = pkg.exec(text)) !== null) {
    pushDep(out, "nuget", m[1], m[2], manifest_path);
  }
  return out;
}

function parsePodfile(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("pod ")) continue;
    const m = trimmed.match(/^pod\s+['"]([^'"]+)['"]/);
    if (!m) continue;
    const ver =
      trimmed.match(/['"][^'"]+['"]\s*,\s*['"]([^'"]+)['"]/)?.[1] ??
      trimmed.match(/['"][^'"]+['"]\s*,\s*~>\s*['"]?([^'")\s]+)/)?.[1] ??
      "*";
    pushDep(out, "cocoapods", m[1], ver.replace(/^~>\s*/, ""), manifest_path);
  }
  return out;
}

function parsePodfileLock(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  let inPods = false;
  for (const line of text.split("\n")) {
    if (line.trim() === "PODS:") {
      inPods = true;
      continue;
    }
    if (inPods && /^\S/.test(line) && !line.startsWith(" ")) break;
    const m = line.match(/^\s+-\s+([^\s(]+)\s+\(([^)]+)\)/);
    if (m) pushDep(out, "cocoapods", m[1], m[2].trim(), manifest_path);
  }
  return out;
}

function parseSwift(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  const re = /\.package\([^)]*url:\s*"[^"]+\/([^"/]+?)(?:\.git)?"[^)]*from:\s*"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    pushDep(out, "swift", m[1], m[2], manifest_path);
  }
  return out;
}

function parsePubspec(text: string, manifest_path: string): CollectedDep[] {
  const out: CollectedDep[] = [];
  let inDeps = false;
  for (const raw of text.split("\n")) {
    if (/^(dependencies|dev_dependencies)\s*:/.test(raw)) {
      inDeps = true;
      continue;
    }
    if (inDeps && /^\S/.test(raw) && !raw.startsWith(" ")) {
      inDeps = false;
    }
    if (!inDeps) continue;
    const m = /^\s{2}([A-Za-z0-9_]+)\s*:\s*(.*)$/.exec(raw);
    if (!m || m[1] === "sdk" || m[1] === "flutter") continue;
    pushDep(out, "pub", m[1], m[2].replace(/["']/g, "").trim() || "*", manifest_path);
  }
  return out;
}

export function collectDepsFromManifest(absPath: string, store?: ScanFileStore): CollectedDep[] {
  const name = basename(absPath);
  const ecosystem = ecosystemForManifestName(name);
  if (!ecosystem) return [];
  const projectDir = dirname(absPath);

  if (ecosystem === "npm") {
    return collectNpmDeps(projectDir, store).map((d) => ({
      ecosystem: "npm",
      name: d.name,
      version: d.version,
      scope: d.scope,
      manifest_path: d.manifest_path,
    }));
  }
  if (ecosystem === "go") {
    return collectGoDeps(projectDir, store).map((d) => ({
      ecosystem: "go",
      name: d.module,
      version: d.version,
      scope: d.scope,
      manifest_path: d.manifest_path,
    }));
  }

  const text = readManifestText(absPath, store);
  if (text == null) return [];

  if (ecosystem === "cargo") {
    const direct = parseCargoToml(text, "Cargo.toml");
    const lockPath = join(projectDir, "Cargo.lock");
    if (existsSync(lockPath)) {
      const lockText = readManifestText(lockPath, store);
      if (lockText) {
        return parseCargoLock(lockText, new Set(direct.map((d) => d.name)));
      }
    }
    return direct;
  }
  if (name === "requirements.txt") return parseRequirements(text, name);
  if (name === "pyproject.toml") return parsePyproject(text, name);
  if (name === "Pipfile") return parsePipfile(text, name);
  if (name === "pom.xml") return parsePom(text, name);
  if (name === "build.gradle" || name === "build.gradle.kts") {
    return parseGradle(text, name, gradleCatalogMap(projectDir, store));
  }
  if (name === "libs.versions.toml") {
    const manifest_path = absPath.replaceAll("\\", "/").endsWith("gradle/libs.versions.toml")
      ? "gradle/libs.versions.toml"
      : name;
    return parseGradleVersionCatalogToml(text, manifest_path);
  }
  if (name === "Gemfile") return parseGemfile(text, name);
  if (name === "composer.json") return parseComposer(text, name);
  if (ecosystem === "nuget") return parseNuget(text, name);
  if (name === "Package.swift") return parseSwift(text, name);
  if (name === "pubspec.yaml") return parsePubspec(text, name);
  if (name === "Podfile") return parsePodfile(text, name);
  if (name === "Podfile.lock") return parsePodfileLock(text, name);
  return [];
}
