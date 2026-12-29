import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Language, Parser, type Node as TsNode } from "web-tree-sitter";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { CbomFinding, PolicyRule } from "../types.js";
import { grammarIdForFileName, wasmFileForGrammar } from "./ast-grammars.js";
import {
  isJvmSourceGrammar,
  jvmFileNeedsAstPass,
  scanJvmCryptoGetInstanceCalls,
} from "./ast-jvm-crypto.js";
import { fileNeedsDynamicAstPass, scanDynamicCryptoCalls } from "./ast-dynamic-crypto.js";
import { buildPatternIndex, rulesMatchingLine, textMatchesPrefilter } from "./pattern-index.js";
import { internString } from "./intern.js";
import { isAllowlistedMatch } from "./allowlist-context.js";
import { hasClassicalPkCryptoUsage, isClassicalPkInventoryRule } from "./crypto-usage-gate.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanFileStore } from "./file-store.js";
import type { ScanPathProgress } from "./progress.js";

const require = createRequire(import.meta.url);

/** Child stdin payload cap — also drives live progress between batches. */
const AST_JOBS_PER_WORKER = 64;

export interface ScanAstOptions {
  /** When set, only these repo-relative code paths are parsed (skips loose text prefilter). */
  codePathsWithRgHits?: Set<string>;
}

const CALL_TYPES = new Set([
  "call",
  "call_expression",
  "method_invocation",
  "invocation_expression",
  "function_call_expression",
  "macro_invocation",
  "new_expression",
  "command",
]);

const STRING_TYPES = new Set([
  "string",
  "string_literal",
  "interpreted_string_literal",
  "raw_string_literal",
  "string_content",
  "string_fragment",
  "template_string",
  "encapsed_string",
  "heredoc_body",
  "char_literal",
  "line_string_literal",
  "line_str_text",
  "multi_line_string_literal",
]);

const SCRIPT_BLOCK = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

export interface AstScanJob {
  absFile: string;
  grammarId: string;
  text: string;
  lineOffset: number;
}

let initPromise: Promise<void> | null = null;
const languageCache = new Map<string, Language | null>();

function packageDir(pkg: string): string {
  return dirname(require.resolve(`${pkg}/package.json`));
}

async function ensureParserReady(): Promise<void> {
  if (!initPromise) {
    const wasmPath = require.resolve("web-tree-sitter/tree-sitter.wasm");
    const wasmDir = dirname(wasmPath);
    initPromise = Parser.init({
      locateFile: (file: string) => join(wasmDir, file),
    });
  }
  await initPromise;
}

async function languageForGrammar(grammarId: string): Promise<Language | null> {
  if (languageCache.has(grammarId)) return languageCache.get(grammarId) ?? null;
  const wasmPath = join(packageDir("tree-sitter-wasms"), "out", wasmFileForGrammar(grammarId));
  try {
    const lang = await Language.load(wasmPath);
    languageCache.set(grammarId, lang);
    return lang;
  } catch {
    languageCache.set(grammarId, null);
    return null;
  }
}

function isCommentNode(node: TsNode): boolean {
  return node.isExtra || node.type.includes("comment");
}

function isStringType(type: string): boolean {
  if (STRING_TYPES.has(type)) return true;
  if (type.includes("string")) return true;
  return type.endsWith("str_text");
}

function isInteresting(node: TsNode): boolean {
  return CALL_TYPES.has(node.type) || isStringType(node.type);
}

function matchFromRule(text: string, rule: PolicyRule): string {
  for (const pattern of rule.patterns) {
    const re = new RegExp(pattern, "i");
    const m = re.exec(text);
    if (m) return m[0];
  }
  return text.trim().slice(0, 80);
}

function findingFromAst(
  rule: PolicyRule,
  scanRoot: string,
  absFile: string,
  line: number,
  snippet: string,
  match: string,
): CbomFinding | null {
  const relPath = relative(scanRoot, absFile).replaceAll("\\", "/");
  const rel = internString(relPath);
  const trimmed = snippet.trim().slice(0, 200);
  if (isAllowlistedMatch(rule, { path: relPath, line: snippet, snippet: trimmed })) return null;
  if (isClassicalPkInventoryRule(rule.id) && !hasClassicalPkCryptoUsage(snippet)) return null;
  const ruleId = internString(`ast.${rule.id}`);
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "code",
    location: { path: rel, line },
    match,
  });
  return openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: ruleId,
    algorithm: internString(match.slice(0, 80)),
    role: internString(rule.category),
    location: { path: rel, line, snippet: snippet.trim().slice(0, 200) },
    post_quantum_impact: rule.post_quantum,
    nist_status: rule.nist_status,
    policy_violations: rule.policy_violations ?? [],
    recommended: rule.recommend,
    priority: rule.priority,
    severity: rule.severity,
    fingerprint: fp,
  });
}

function scanTree(
  rootNode: TsNode,
  entries: ReturnType<typeof buildPatternIndex>["entries"],
  scanRoot: string,
  absFile: string,
  lineOffset: number,
): CbomFinding[] {
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();

  const visit = (node: TsNode): void => {
    if (isCommentNode(node)) return;
    if (isInteresting(node) && node.text.length <= 4000) {
      const matched = rulesMatchingLine(node.text, entries);
      for (const rule of matched) {
        const match = matchFromRule(node.text, rule);
        const line = node.startPosition.row + 1 + lineOffset;
        const key = `${rule.id}\0${line}\0${match}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const finding = findingFromAst(rule, scanRoot, absFile, line, node.text, match);
        if (finding) findings.push(finding);
      }
    }
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child) visit(child);
    }
  };

  visit(rootNode);
  return findings;
}

function newlineCount(text: string, end: number): number {
  let n = 0;
  for (let i = 0; i < end; i++) {
    if (text.charCodeAt(i) === 10) n++;
  }
  return n;
}

function grammarForScriptAttrs(attrs: string): string {
  if (/\blang\s*=\s*['"]tsx['"]/i.test(attrs)) return "tsx";
  if (/\blang\s*=\s*['"]ts['"]/i.test(attrs)) return "typescript";
  return "javascript";
}

function jobsForFile(absFile: string, text: string): AstScanJob[] {
  const name = absFile.split(/[/\\]/).pop() ?? "";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  if (ext === "vue" || ext === "svelte") {
    const jobs: AstScanJob[] = [];
    SCRIPT_BLOCK.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = SCRIPT_BLOCK.exec(text))) {
      const body = m[2] ?? "";
      if (!body.trim()) continue;
      const bodyStart = m.index + m[0].indexOf(body);
      jobs.push({
        absFile,
        grammarId: grammarForScriptAttrs(m[1] ?? ""),
        text: body,
        lineOffset: newlineCount(text, bodyStart),
      });
    }
    return jobs;
  }
  const grammarId = grammarIdForFileName(name);
  if (!grammarId) return [];
  return [{ absFile, grammarId, text, lineOffset: 0 }];
}

/** Parse prepared AST jobs. Used by the WASM worker. */
export async function scanAstJobs(
  scanRoot: string,
  rules: PolicyRule[],
  jobs: AstScanJob[],
): Promise<CbomFinding[]> {
  await ensureParserReady();
  const absRoot = resolve(scanRoot);
  const { entries } = buildPatternIndex(rules);
  const parser = new Parser();
  const findings: CbomFinding[] = [];

  for (const job of jobs) {
    const lang = await languageForGrammar(job.grammarId);
    if (!lang) continue;
    try {
      parser.setLanguage(lang);
      const tree = parser.parse(job.text);
      if (!tree) continue;
      findings.push(...scanTree(tree.rootNode, entries, absRoot, job.absFile, job.lineOffset));
      if (isJvmSourceGrammar(job.grammarId)) {
        findings.push(...scanJvmCryptoGetInstanceCalls(tree.rootNode, absRoot, job.absFile, job.lineOffset));
      }
      if (fileNeedsDynamicAstPass(job.text, job.grammarId)) {
        findings.push(
          ...scanDynamicCryptoCalls(
            tree.rootNode,
            absRoot,
            job.absFile,
            job.lineOffset,
            job.grammarId,
          ),
        );
      }
      tree.delete();
    } catch {
      continue;
    }
  }

  parser.delete();
  return findings;
}

function astChildPath(): string {
  const self = fileURLToPath(import.meta.url);
  return self.endsWith(".ts")
    ? fileURLToPath(new URL("./ast-thread.ts", import.meta.url))
    : fileURLToPath(new URL("./ast-thread.js", import.meta.url));
}

function astChildArgs(): string[] {
  const args = ["--liftoff-only"];
  if (fileURLToPath(import.meta.url).endsWith(".ts")) args.push("--import", "tsx");
  args.push(astChildPath());
  return args;
}

function runAstWorker(
  scanRoot: string,
  rules: PolicyRule[],
  jobs: AstScanJob[],
): Promise<CbomFinding[]> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, astChildArgs(), {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      const out = Buffer.concat(stdout).toString("utf8").trim();
      if (!out) {
        reject(new Error(Buffer.concat(stderr).toString("utf8").trim() || `AST worker exited ${code}`));
        return;
      }
      try {
        const msg = JSON.parse(out) as { ok: boolean; findings?: CbomFinding[]; message?: string };
        if (msg.ok) resolvePromise(msg.findings ?? []);
        else reject(new Error(msg.message || "AST worker failed"));
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
    child.stdin.end(JSON.stringify({ scanRoot, rules, jobs }));
  });
}

/** Parse inventoried source files with tree-sitter and match policy on call/string nodes. */
export async function scanAst(
  inventory: ScanInventory,
  rules: PolicyRule[],
  store: ScanFileStore,
  onPath?: ScanPathProgress,
  opts?: ScanAstOptions,
): Promise<CbomFinding[]> {
  const scanRoot = resolve(inventory.scanRoot);
  const rgPaths = opts?.codePathsWithRgHits;
  const prefilterLiterals = rgPaths ? null : buildPatternIndex(rules).prefilterLiterals;
  const jobs: AstScanJob[] = [];

  for (const absFile of inventory.codePaths) {
    const name = absFile.split(/[/\\]/).pop() ?? "";
    if (!grammarIdForFileName(name)) continue;
    const read = store.getText(absFile);
    if (!read.ok) continue;
    const rel = relative(scanRoot, absFile).replaceAll("\\", "/");
    const grammarId = grammarIdForFileName(name);
    if (
      rgPaths &&
      !rgPaths.has(rel) &&
      !jvmFileNeedsAstPass(read.text, grammarId) &&
      !fileNeedsDynamicAstPass(read.text, grammarId)
    ) {
      continue;
    }
    if (prefilterLiterals && !textMatchesPrefilter(read.text, prefilterLiterals)) continue;
    jobs.push(...jobsForFile(absFile, read.text));
  }

  if (!jobs.length) return [];

  const findings: CbomFinding[] = [];
  const batchTotal = Math.ceil(jobs.length / AST_JOBS_PER_WORKER);
  for (let off = 0; off < jobs.length; off += AST_JOBS_PER_WORKER) {
    const batch = jobs.slice(off, off + AST_JOBS_PER_WORKER);
    const batchNo = Math.floor(off / AST_JOBS_PER_WORKER) + 1;
    const rel = relative(scanRoot, batch[0]!.absFile).replaceAll("\\", "/");
    onPath?.(batchTotal > 1 ? `${rel} [ast ${batchNo}/${batchTotal}]` : rel);
    findings.push(...(await runAstWorker(scanRoot, rules, batch)));
  }
  return findings;
}

export function astSupportedCodeCount(codePaths: string[]): number {
  let n = 0;
  for (const p of codePaths) {
    const name = p.split(/[/\\]/).pop() ?? "";
    if (grammarIdForFileName(name)) n++;
  }
  return n;
}
