import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { cp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { ensureYangPqcWorkspace, yangPqcGitCacheDir } from "../cli/auto-report.js";

const execFileAsync = promisify(execFile);
const FETCH_TIMEOUT_MS = 120_000;

const GIT_SOURCE_UNSUPPORTED =
  "Unsupported -g/--git source (GitHub: org/repo, github.com URL, git@github.com:org/repo; GitLab: any host URL or git@host:group/project)";

export interface ParsedGitSource {
  remoteUrl: string;
  ref?: string;
  display: string;
  owner: string;
  repo: string;
  /** `github.com`, `gitlab.com`, or a self-hosted GitLab host (`host` or `host:port`). */
  host: string;
  protocol: "https" | "http";
  /** Original `git@...` remote when given; otherwise `remoteUrl`. Used by `git clone` fallback. */
  cloneUrl: string;
  /** `owner/repo` on GitHub; full `group/.../project` path on GitLab. */
  projectPath: string;
}

/** GitHub or GitLab remote (+ optional `#ref`). Bare `org/repo` stays GitHub. */
export function parseGitScanSource(raw: string): ParsedGitSource {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Empty git source");

  const hash = trimmed.lastIndexOf("#");
  let ref: string | undefined;
  let urlPart = trimmed;
  if (hash > 0 && hash < trimmed.length - 1) {
    ref = trimmed.slice(hash + 1).trim() || undefined;
    urlPart = trimmed.slice(0, hash);
  }

  const rawRemote = urlPart.trim();
  const parsed = normalizeGitRemote(rawRemote);
  const display = ref ? `${parsed.remoteUrl}#${ref}` : parsed.remoteUrl;
  return { ...parsed, cloneUrl: cloneUrlFor(rawRemote, parsed.remoteUrl), ref, display };
}

function cloneUrlFor(raw: string, remoteUrl: string): string {
  if (/^git@/i.test(raw)) return /\.git$/i.test(raw) ? raw : `${raw}.git`;
  return remoteUrl;
}

function normalizeGitRemote(
  s: string,
): Omit<ParsedGitSource, "ref" | "display" | "cloneUrl"> {
  if (!s) throw new Error("Empty git source");
  if (/^[\w.-]+\/[\w.-]+(?:\.git)?$/i.test(s)) {
    const slug = s.replace(/\.git$/i, "");
    const [owner, repo] = slug.split("/");
    return githubSource(owner!, repo!);
  }
  const github = parseGithubSlug(s);
  if (github) return githubSource(github.owner, github.repo);
  const gitlab = parseGitlabSlug(s);
  if (gitlab) return gitlabSource(gitlab);
  throw new Error(GIT_SOURCE_UNSUPPORTED);
}

function githubSource(owner: string, repo: string): Omit<ParsedGitSource, "ref" | "display" | "cloneUrl"> {
  return {
    remoteUrl: `https://github.com/${owner}/${repo}.git`,
    owner,
    repo,
    host: "github.com",
    protocol: "https",
    projectPath: `${owner}/${repo}`,
  };
}

function gitlabSource(slug: {
  host: string;
  path: string;
  protocol: "https" | "http";
}): Omit<ParsedGitSource, "ref" | "display" | "cloneUrl"> {
  const parts = slug.path.split("/");
  const repo = parts[parts.length - 1]!;
  const owner = parts.slice(0, -1).join("/");
  return {
    remoteUrl: `${slug.protocol}://${slug.host}/${slug.path}.git`,
    owner,
    repo,
    host: slug.host,
    protocol: slug.protocol,
    projectPath: slug.path,
  };
}

function gitCacheDir(cwd: string, remoteUrl: string, ref?: string): string {
  const key = createHash("sha256").update(`${remoteUrl}\0${ref ?? ""}`).digest("hex").slice(0, 16);
  return join(yangPqcGitCacheDir(cwd), key);
}

/** Local checkout path for `-g/--git` (same dir `materializeGitScanRoot` uses). */
export function plannedGitCheckoutPath(source: string, cwd = process.cwd()): string {
  const { remoteUrl, ref } = parseGitScanSource(source);
  return gitCacheDir(cwd, remoteUrl, ref);
}

async function isCliAvailable(bin: string): Promise<boolean> {
  try {
    await execFileAsync(bin, ["--version"]);
    return true;
  } catch {
    return false;
  }
}

export async function isGhAvailable(): Promise<boolean> {
  return isCliAvailable("gh");
}

export async function isGlabAvailable(): Promise<boolean> {
  return isCliAvailable("glab");
}

export async function isGitAvailable(): Promise<boolean> {
  return isCliAvailable("git");
}

/** GitHub `owner/repo` from HTTPS or git@ remote. */
export function parseGithubSlug(remoteUrl: string): { owner: string; repo: string } | null {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/?#]+?)(?:\.git)?$/i);
  if (!m) return null;
  return { owner: m[1]!, repo: m[2]! };
}

function gitlabPathFrom(rest: string): string | null {
  let path = rest.replace(/^\/+/, "").replace(/\/+$/, "");
  const ui = path.search(/\/-\//);
  if (ui >= 0) path = path.slice(0, ui);
  path = path.replace(/\.git$/i, "");
  const parts = path.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  if (!parts.every((p) => /^[\w.-]+$/.test(p))) return null;
  return parts.join("/");
}

function isGithubHost(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, "");
  return h === "github.com" || h === "www.github.com";
}

/** GitLab project on gitlab.com or any self-hosted host (HTTPS, HTTP, git@, or `host/group/project`). */
export function parseGitlabSlug(
  remoteUrl: string,
): { host: string; path: string; protocol: "https" | "http" } | null {
  const s = remoteUrl.trim();
  const ssh = s.match(/^git@([^:/\s]+):(.+)$/i);
  if (ssh) {
    const host = ssh[1]!.toLowerCase();
    if (isGithubHost(host)) return null;
    const path = gitlabPathFrom(ssh[2]!);
    return path ? { host, path, protocol: "https" } : null;
  }

  let urlStr = s;
  let protocol: "https" | "http" = "https";
  if (/^https?:\/\//i.test(s)) {
    protocol = /^http:\/\//i.test(s) ? "http" : "https";
  } else if (/^[\w.-]+(?::\d+)?\//.test(s)) {
    urlStr = `https://${s}`;
  } else {
    return null;
  }

  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = u.host.toLowerCase().replace(/^www\./, "");
  if (!host || isGithubHost(host)) return null;
  const path = gitlabPathFrom(u.pathname);
  return path ? { host, path, protocol } : null;
}

async function githubDefaultBranch(owner: string, repo: string): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "yang-pqc-scan" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${owner}/${repo}`);
  }
  const data = (await res.json()) as { default_branch?: string };
  return data.default_branch ?? "main";
}

const RM_OPTS = { recursive: true, force: true, maxRetries: 8, retryDelay: 50 } as const;
const RENAME_RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES", "ENOTEMPTY", "EEXIST"]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Move a finished checkout into the cache dir. Windows rename fails if dest exists or files are locked. */
export async function replaceCheckoutDir(from: string, to: string): Promise<void> {
  await rm(to, RM_OPTS);
  let lastErr: unknown;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (err) {
      lastErr = err;
      const code = (err as NodeJS.ErrnoException).code;
      if (!code || !RENAME_RETRY_CODES.has(code)) throw err;
      await sleep(50 * (attempt + 1));
      await rm(to, RM_OPTS).catch(() => undefined);
    }
  }
  try {
    await rm(to, RM_OPTS);
    await cp(from, to, { recursive: true });
    await rm(from, RM_OPTS);
  } catch (err) {
    throw lastErr ?? err;
  }
}

async function extractZipArchive(zipPath: string, into: string): Promise<void> {
  mkdirSync(into, { recursive: true });
  try {
    await execFileAsync("tar", ["-xf", zipPath, "-C", into]);
    return;
  } catch {
  }
  try {
    await execFileAsync("unzip", ["-q", "-o", zipPath, "-d", into]);
    return;
  } catch {
  }
  throw new Error("Cannot extract zip (ensure tar or unzip is on PATH)");
}

async function extractRepoZipToDir(zipPath: string, dir: string): Promise<void> {
  const extractInto = `${dir}.extract-tmp`;
  await rm(extractInto, RM_OPTS);
  mkdirSync(extractInto, { recursive: true });
  await extractZipArchive(zipPath, extractInto);
  const top = readdirSync(extractInto)[0];
  if (!top) throw new Error("Git archive was empty");
  await replaceCheckoutDir(join(extractInto, top), dir);
  await rm(extractInto, RM_OPTS);
}

async function writeAndExtractZip(zipBody: Buffer, dir: string, emptyMsg: string): Promise<string> {
  if (!zipBody.length) throw new Error(emptyMsg);
  const staging = `${dir}.staging`;
  const zipPath = join(staging, "repo.zip");
  await rm(staging, RM_OPTS);
  mkdirSync(staging, { recursive: true });
  writeFileSync(zipPath, zipBody);
  await extractRepoZipToDir(zipPath, dir);
  await rm(staging, RM_OPTS).catch(() => undefined);
  return dir;
}

async function cliArchive(
  bin: string,
  args: string[],
  failMsg: string,
): Promise<Buffer> {
  try {
    const { stdout } = await execFileAsync(bin, args, {
      encoding: "buffer",
      maxBuffer: 256 * 1024 * 1024,
    });
    return stdout;
  } catch (err: unknown) {
    const e = err as { stderr?: string | Buffer; message?: string };
    const stderr = e.stderr ? String(e.stderr).trim() : "";
    throw new Error(stderr || e.message || failMsg);
  }
}

async function materializeGithubGh(
  owner: string,
  repo: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const refSeg = ref ?? "HEAD";
  const endpoint = `repos/${owner}/${repo}/zipball/${encodeURIComponent(refSeg)}`;
  const zipBody = await cliArchive("gh", ["api", endpoint], "gh api zipball failed");
  return writeAndExtractZip(zipBody, dir, "gh api returned empty zipball");
}

async function materializeGithubZip(
  owner: string,
  repo: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const branch = ref ?? (await githubDefaultBranch(owner, repo));
  const url = `https://github.com/${owner}/${repo}/archive/refs/heads/${encodeURIComponent(branch)}.zip`;
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(
      `GitHub public zip failed (${res.status}). Install gh for private repos, or check branch "${branch}".`,
    );
  }
  return writeAndExtractZip(Buffer.from(await res.arrayBuffer()), dir, "GitHub archive was empty");
}

function gitlabArchiveEndpoint(projectPath: string, ref: string | undefined): string {
  const id = encodeURIComponent(projectPath);
  const qs = ref ? `?sha=${encodeURIComponent(ref)}` : "";
  return `projects/${id}/repository/archive.zip${qs}`;
}

async function materializeGitlabGlab(
  host: string,
  projectPath: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const args = ["api"];
  if (host !== "gitlab.com") args.push("--hostname", host);
  args.push(gitlabArchiveEndpoint(projectPath, ref));
  const zipBody = await cliArchive("glab", args, "glab api archive failed");
  return writeAndExtractZip(zipBody, dir, "glab api returned empty archive");
}

async function materializeGitlabZip(
  protocol: "https" | "http",
  host: string,
  projectPath: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const url = `${protocol}://${host}/api/v4/${gitlabArchiveEndpoint(projectPath, ref)}`;
  const res = await fetch(url, {
    redirect: "follow",
    // Node fetch defaults to Sec-Fetch-Mode: cors; GitLab treats that as hotlinking (406).
    mode: "same-origin",
    headers: { "User-Agent": "yang-pqc-scan" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(
      `GitLab public archive failed (${res.status}). Install glab for private repos, or check ref "${ref ?? "HEAD"}".`,
    );
  }
  return writeAndExtractZip(Buffer.from(await res.arrayBuffer()), dir, "GitLab archive was empty");
}

async function gitExec(args: string[]): Promise<void> {
  try {
    await execFileAsync("git", args, {
      timeout: FETCH_TIMEOUT_MS,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
  } catch (err: unknown) {
    const e = err as { stderr?: string | Buffer; message?: string };
    const stderr = e.stderr ? String(e.stderr).trim() : "";
    throw new Error(stderr || e.message || "git clone failed");
  }
}

async function materializeGitClone(cloneUrl: string, ref: string | undefined, dir: string): Promise<string> {
  const staging = `${dir}.staging`;
  await rm(staging, RM_OPTS);
  const cloneArgs = ["clone", "--depth", "1"];
  if (ref) cloneArgs.push("--branch", ref);
  cloneArgs.push("--", cloneUrl, staging);
  try {
    await gitExec(cloneArgs);
  } catch (err) {
    if (!ref) throw err;
    await rm(staging, RM_OPTS);
    await gitExec(["clone", "--depth", "1", "--", cloneUrl, staging]);
    await gitExec(["-C", staging, "fetch", "--depth", "1", "origin", ref]);
    await gitExec(["-C", staging, "checkout", "--detach", "FETCH_HEAD"]);
  }
  await replaceCheckoutDir(staging, dir);
  return dir;
}

/** Fetch GitHub/GitLab tree: gh/glab if present, else git clone, else public zip. */
export async function materializeGitScanRoot(source: string, cwd = process.cwd()): Promise<string> {
  ensureYangPqcWorkspace(cwd);
  const parsed = parseGitScanSource(source);
  const dir = gitCacheDir(cwd, parsed.remoteUrl, parsed.ref);

  if (existsSync(dir)) {
    await rm(dir, RM_OPTS);
  }

  const github = parsed.host === "github.com";
  if (github ? await isGhAvailable() : await isGlabAvailable()) {
    return github
      ? materializeGithubGh(parsed.owner, parsed.repo, parsed.ref, dir)
      : materializeGitlabGlab(parsed.host, parsed.projectPath, parsed.ref, dir);
  }
  if (await isGitAvailable()) {
    return materializeGitClone(parsed.cloneUrl, parsed.ref, dir);
  }
  return github
    ? materializeGithubZip(parsed.owner, parsed.repo, parsed.ref, dir)
    : materializeGitlabZip(parsed.protocol, parsed.host, parsed.projectPath, parsed.ref, dir);
}
