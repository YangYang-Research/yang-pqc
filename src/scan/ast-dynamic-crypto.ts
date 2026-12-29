import { relative } from "node:path";
import type { Node as TsNode } from "web-tree-sitter";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { CbomFinding } from "../types.js";
import { DYNAMIC_ALGORITHM_NOTE } from "./dynamic-crypto.js";
import { internString } from "./intern.js";

const CALL_TYPES = new Set([
  "call",
  "call_expression",
  "method_invocation",
  "invocation_expression",
  "function_call_expression",
  "call_expression",
]);

function isCommentNode(node: TsNode): boolean {
  return node.isExtra || node.type.includes("comment");
}

function firstArgumentSlice(callText: string): string | null {
  const open = callText.indexOf("(");
  if (open < 0) return null;
  let depth = 0;
  for (let i = open + 1; i < callText.length; i++) {
    const ch = callText[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      if (depth === 0) return callText.slice(open + 1, i).trim();
      depth--;
    } else if (ch === "," && depth === 0) {
      return callText.slice(open + 1, i).trim();
    }
  }
  return null;
}

function unquoteString(arg: string): string | null {
  const t = arg.trim();
  const m = /^["'`]([\s\S]*)["'`]$/.exec(t);
  return m ? m[1] : null;
}

function nthArgumentSlice(callText: string, index: number): string | null {
  const open = callText.indexOf("(");
  if (open < 0) return null;
  const inner = callText.slice(open + 1);
  let depth = 0;
  let start = 0;
  let idx = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      if (depth === 0) break;
      depth--;
    } else if (ch === "," && depth === 0) {
      if (idx === index) return inner.slice(start, i).trim();
      idx++;
      start = i + 1;
    }
  }
  if (idx === index) {
    const end = inner.lastIndexOf(")");
    const slice = end > start ? inner.slice(start, end) : inner.slice(start);
    return slice.trim();
  }
  return null;
}

function nonLiteralAlgorithmArg(callText: string, probe: DynamicProbe): string | null {
  if (probe.re.source.includes("hmac\\.new") && /\bhmac\.new\s*\(/.test(callText)) {
    const digestArg = nthArgumentSlice(callText, 2);
    if (digestArg == null || digestArg === "") return callText.trim().slice(0, 80);
    if (/^hashlib\.(sha256|sha384|sha512|sha3_)/.test(digestArg.trim())) return null;
    if (unquoteString(digestArg) != null) return null;
    return digestArg.slice(0, 80);
  }
  const arg = firstArgumentSlice(callText);
  if (arg == null || arg === "") return callText.trim().slice(0, 80);
  if (unquoteString(arg) != null) return null;
  return arg.slice(0, 80);
}

type DynamicProbe = { re: RegExp; ruleId: string; role: string };

const JS_PROBES: DynamicProbe[] = [
  { re: /\bcrypto\.createHash\s*\(/, ruleId: "ast.js-crypto-dynamic", role: "hash" },
  { re: /\bcrypto\.createHmac\s*\(/, ruleId: "ast.js-crypto-dynamic", role: "mac" },
  { re: /\bcrypto\.createCipheriv\s*\(/, ruleId: "ast.js-crypto-dynamic", role: "cipher" },
  { re: /\bcrypto\.createDecipheriv\s*\(/, ruleId: "ast.js-crypto-dynamic", role: "cipher" },
  { re: /\.subtle\.digest\s*\(/, ruleId: "ast.js-crypto-dynamic", role: "hash" },
  { re: /\.subtle\.importKey\s*\(/, ruleId: "ast.js-crypto-dynamic", role: "public_key" },
];

const GO_PROBES: DynamicProbe[] = [
  { re: /\bhash\.New\s*\(/, ruleId: "ast.go-crypto-dynamic", role: "hash" },
  { re: /\bcrypto\.Hash\s*\(/, ruleId: "ast.go-crypto-dynamic", role: "hash" },
];

const PYTHON_PROBES: DynamicProbe[] = [
  { re: /\bhashlib\.new\s*\(/, ruleId: "ast.python-hashlib-dynamic", role: "hash" },
  { re: /\bhmac\.new\s*\(/, ruleId: "ast.python-hashlib-dynamic", role: "mac" },
];

const CSHARP_PROBES: DynamicProbe[] = [
  {
    re: /\b(HashAlgorithm|SymmetricAlgorithm|KeyedHashAlgorithm)\.Create\s*\(/,
    ruleId: "ast.csharp-crypto-create-dynamic",
    role: "cipher",
  },
];

function probesForGrammar(grammarId: string): DynamicProbe[] {
  if (grammarId === "javascript" || grammarId === "typescript" || grammarId === "tsx") {
    return JS_PROBES;
  }
  if (grammarId === "go") return GO_PROBES;
  if (grammarId === "python") return PYTHON_PROBES;
  if (grammarId === "c_sharp") return CSHARP_PROBES;
  return [];
}

function grammarWantsDynamicPass(grammarId: string, text: string): boolean {
  return probesForGrammar(grammarId).some((p) => p.re.test(text));
}

function findingFromDynamicCall(
  scanRoot: string,
  absFile: string,
  line: number,
  snippet: string,
  match: string,
  ruleId: string,
  role: string,
): CbomFinding {
  const relPath = relative(scanRoot, absFile).replaceAll("\\", "/");
  const rel = internString(relPath);
  const rid = internString(ruleId);
  const fp = findingFingerprint({
    rule_id: rid,
    source: "code",
    location: { path: rel, line },
    match,
  });
  return openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: rid,
    algorithm: internString(match.slice(0, 80)),
    role: internString(role),
    location: { path: rel, line, snippet: snippet.trim().slice(0, 200) },
    post_quantum_impact: "grover_weakened",
    nist_status: "transition",
    policy_violations: [internString("yyng.ast.dynamic_algorithm")],
    recommended: [internString("Pin algorithm names (SHA-384, AES-GCM, ML-DSA); avoid runtime string selection")],
    priority: "P2",
    severity: "high",
    fingerprint: fp,
    notes: internString(DYNAMIC_ALGORITHM_NOTE),
  });
}

export function scanDynamicCryptoCalls(
  rootNode: TsNode,
  scanRoot: string,
  absFile: string,
  lineOffset: number,
  grammarId: string,
): CbomFinding[] {
  const probes = probesForGrammar(grammarId);
  if (!probes.length) return [];
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();

  const visit = (node: TsNode): void => {
    if (isCommentNode(node)) return;
    if (CALL_TYPES.has(node.type) && node.text.length <= 600) {
      const text = node.text;
      for (const probe of probes) {
        if (!probe.re.test(text)) continue;
        const match = nonLiteralAlgorithmArg(text, probe);
        if (!match) continue;
        const line = node.startPosition.row + 1 + lineOffset;
        const key = `${probe.ruleId}\0${line}\0${match}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push(
          findingFromDynamicCall(scanRoot, absFile, line, text, match, probe.ruleId, probe.role),
        );
        break;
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

export function fileNeedsDynamicAstPass(text: string, grammarId: string | null): boolean {
  if (!grammarId) return false;
  return grammarWantsDynamicPass(grammarId, text);
}