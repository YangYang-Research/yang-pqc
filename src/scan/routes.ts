import { isSourceCodeFileName } from "./code-globs.js";
import { isDepManifestName } from "./deps/ecosystem.js";

export type FileRoute = "code" | "config" | "key" | "dep_manifest" | "doc";

const CONFIG_EXTENSIONS = new Set([
  "yaml",
  "yml",
  "toml",
  "jsonc",
  "ini",
  "cfg",
  "conf",
  "cnf",
  "env",
  "properties",
  "xml",
  "hcl",
  "tf",
  "tfvars",
  "plist",
  "nginx",
]);

const CONFIG_BASENAMES = new Set([
  "dockerfile",
  "containerfile",
  "caddyfile",
  "procfile",
  "makefile",
  "gemfile",
  "vagrantfile",
  "jenkinsfile",
  "nginx.conf",
  "openssl.cnf",
  "haproxy.cfg",
  "sshd_config",
  "ssh_config",
  "httpd.conf",
  "java.security",
]);

const JSON_CONFIG_NAMES = new Set([
  "config.json",
  "settings.json",
  "appsettings.json",
  "composer.json",
  "deno.json",
  "firebase.json",
  "vercel.json",
  "netlify.json",
  "turbo.json",
  "nx.json",
  "angular.json",
  "nest-cli.json",
  "biome.json",
  "openapi.json",
  "swagger.json",
]);

const LOCKFILE_NAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "cargo.lock",
  "composer.lock",
  "poetry.lock",
  "go.sum",
  "gemfile.lock",
]);

const KEY_EXT = /\.(pem|crt|cer|key|pub)$/i;
const KEY_BASENAME = /^(id_rsa|id_ecdsa|id_ed25519|id_dsa|authorized_keys)(\.pub)?$/i;

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  if (i <= 0 || i === name.length - 1) return "";
  return name.slice(i + 1).toLowerCase();
}

function isTsconfigName(name: string): boolean {
  const low = name.toLowerCase();
  return (
    low === "tsconfig.json" ||
    low === "tsconfig.app.json" ||
    (low.startsWith("tsconfig.") && low.endsWith(".json")) ||
    low === "jsconfig.json"
  );
}

function isEnvFileName(name: string): boolean {
  const low = name.toLowerCase();
  return low === ".env" || low.startsWith(".env.") || low.endsWith(".env");
}

function isJsonConfigName(name: string): boolean {
  const low = name.toLowerCase();
  if (!low.endsWith(".json")) return false;
  if (low === "package.json" || LOCKFILE_NAMES.has(low) || isTsconfigName(low)) return false;
  if (JSON_CONFIG_NAMES.has(low)) return true;
  if (low.startsWith("wrangler") && low.endsWith(".json")) return true;
  if (low.startsWith("appsettings.") && low.endsWith(".json")) return true;
  if (low.endsWith("rc.json") || low.includes("config")) return true;
  return false;
}

function isWranglerConfigName(name: string): boolean {
  return /^wrangler(\.[^.]+)?\.(toml|jsonc?)$/i.test(name);
}

export function isConfigFileName(name: string): boolean {
  const low = name.toLowerCase();
  if (LOCKFILE_NAMES.has(low)) return false;
  if (low === "package.json" || isTsconfigName(low)) return false;
  if (low.endsWith(".i18n.yaml") || low.endsWith(".i18n.yml")) return false;
  if (CONFIG_BASENAMES.has(low) || low.startsWith("dockerfile.")) return true;
  if (isEnvFileName(name) || isWranglerConfigName(name) || isJsonConfigName(name)) return true;
  if (low.endsWith(".nginx") || low.endsWith("nginx.conf")) return true;
  return CONFIG_EXTENSIONS.has(extOf(low));
}

export function isKeyMaterialFileName(name: string): boolean {
  return KEY_EXT.test(name) || KEY_BASENAME.test(name);
}

export function isDocFileName(name: string): boolean {
  const low = name.toLowerCase();
  return low.endsWith(".md") || low.endsWith(".mdx");
}

export function routesForFileName(name: string): FileRoute[] {
  const routes: FileRoute[] = [];
  if (isSourceCodeFileName(name)) routes.push("code");
  if (isConfigFileName(name)) routes.push("config");
  if (isKeyMaterialFileName(name)) routes.push("key");
  if (isDepManifestName(name)) routes.push("dep_manifest");
  if (isDocFileName(name)) routes.push("doc");
  return routes;
}
