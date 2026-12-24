import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { ensureYangPqcWorkspace, yangPqcGitCacheDir } from "../cli/auto-report.js";

const execFileAsync = promisify(execFile);
const FETCH_TIMEOUT_MS = 120_000;

const GIT_SOURCE_UNSUPPORTED =
  "Unsupported -g/--git source (GitHub: org/repo, github.com URL, git@github.com:org/repo; GitLab: gitlab.com URL or git@gitlab.com:group/project)";

export type GitHost = "github.com" | "gitlab.com";

export interface ParsedGitSource {
  remoteUrl: string;
  ref?: string;
  display: string;
  owner: string;
  repo: string;
  host: GitHost;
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

  const parsed = normalizeGitRemote(urlPart.trim());
  const display = ref ? `${parsed.remoteUrl}#${ref}` : parsed.remoteUrl;
  return { ...parsed, ref, display };
}

function normalizeGitRemote(
  s: string,
): Omit<ParsedGitSource, "ref" | "display"> {
  if (!s) throw new Error("Empty git source");
  if (/^[\w.-]+\/[\w.-]+(?:\.git)?$/i.test(s)) {
    const slug = s.replace(/\.git$/i, "");
    const [owner, repo] = slug.split("/");
    return githubSource(owner!, repo!);
  }
  const github = parseGithubSlug(s);
  if (github) return githubSource(github.owner, github.repo);
  const gitlab = parseGitlabSlug(s);
  if (gitlab) return gitlabSource(gitlab.path);
  throw new Error(GIT_SOURCE_UNSUPPORTED);
}

function githubSource(owner: string, repo: string): Omit<ParsedGitSource, "ref" | "display"> {
  return {
    remoteUrl: `https://github.com/${owner}/${repo}.git`,
    owner,
    repo,
    host: "github.com",
    projectPath: `${owner}/${repo}`,
  };
}

function gitlabSource(path: string): Omit<ParsedGitSource, "ref" | "display"> {
  const parts = path.split("/");
  const repo = parts[parts.length - 1]!;
  const owner = parts.slice(0, -1).join("/");
  return {
    remoteUrl: `https://gitlab.com/${path}.git`,
    owner,
    repo,
    host: "gitlab.com",
    projectPath: path,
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

/** GitHub `owner/repo` from HTTPS or git@ remote. */
export function parseGithubSlug(remoteUrl: string): { owner: string; repo: string } | null {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/?#]+?)(?:\.git)?$/i);
  if (!m) return null;
  return { owner: m[1]!, repo: m[2]! };
}

/** GitLab project path (`group/.../project`) from HTTPS, git@, or `gitlab.com/...`. */
export function parseGitlabSlug(remoteUrl: string): { path: string } | null {
  const s = remoteUrl.trim();
  const m =
    s.match(/^(?:https?:\/\/)?(?:www\.)?gitlab\.com\/(.+)$/i) ??
    s.match(/^git@gitlab\.com:(.+)$/i);
  if (!m) return null;
  let rest = m[1]!.replace(/\/+$/, "");
  const ui = rest.search(/\/-\//);
  if (ui >= 0) rest = rest.slice(0, ui);
  rest = rest.replace(/\.git$/i, "");
  const parts = rest.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  if (!parts.every((p) => /^[\w.-]+$/.test(p))) return null;
  return { path: parts.join("/") };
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
  await rm(extractInto, { recursive: true, force: true });
  mkdirSync(extractInto, { recursive: true });
  await extractZipArchive(zipPath, extractInto);
  const top = readdirSync(extractInto)[0];
  if (!top) throw new Error("Git archive was empty");
  await rm(dir, { recursive: true, force: true });
  await rename(join(extractInto, top), dir);
  await rm(extractInto, { recursive: true, force: true });
}

async function writeAndExtractZip(zipBody: Buffer, dir: string, emptyMsg: string): Promise<string> {
  if (!zipBody.length) throw new Error(emptyMsg);
  const staging = `${dir}.staging`;
  const zipPath = join(staging, "repo.zip");
  await rm(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  writeFileSync(zipPath, zipBody);
  await extractRepoZipToDir(zipPath, dir);
  await rm(staging, { recursive: true, force: true }).catch(() => undefined);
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
  projectPath: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const zipBody = await cliArchive(
    "glab",
    ["api", gitlabArchiveEndpoint(projectPath, ref)],
    "glab api archive failed",
  );
  return writeAndExtractZip(zipBody, dir, "glab api returned empty archive");
}

async function materializeGitlabZip(
  projectPath: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const url = `https://gitlab.com/api/v4/${gitlabArchiveEndpoint(projectPath, ref)}`;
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

/** Fetch GitHub/GitLab tree under `yang-pqc-workspace/git-cache/` via CLI archive or public zip. */
export async function materializeGitScanRoot(source: string, cwd = process.cwd()): Promise<string> {
  ensureYangPqcWorkspace(cwd);
  const parsed = parseGitScanSource(source);
  const dir = gitCacheDir(cwd, parsed.remoteUrl, parsed.ref);

  if (existsSync(dir)) {
    await rm(dir, { recursive: true, force: true });
  }

  if (parsed.host === "gitlab.com") {
    if (await isGlabAvailable()) {
      return materializeGitlabGlab(parsed.projectPath, parsed.ref, dir);
    }
    return materializeGitlabZip(parsed.projectPath, parsed.ref, dir);
  }

  if (await isGhAvailable()) {
    return materializeGithubGh(parsed.owner, parsed.repo, parsed.ref, dir);
  }
  return materializeGithubZip(parsed.owner, parsed.repo, parsed.ref, dir);
}
