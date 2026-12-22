import { relative } from "node:path";
import type { Node as TsNode } from "web-tree-sitter";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { CbomFinding } from "../types.js";
import { internString } from "./intern.js";

const JVM_GET_INSTANCE =
  /\b(javax\.crypto\.)?(Cipher|MessageDigest|Mac|Signature)\.getInstance\s*\(/;

const WEAK_JVM_ALG =
  /SHA-?256|SHA-?1|\bMD5\b|HmacSHA256|HmacSHA1|\/CBC\/|\/ECB\/|\bRSA\b|SHA256withRSA|SHA1withRSA/i;

const STRONG_JVM_ALG = /SHA-?384|HmacSHA384|\/GCM\/|GCM\b|AES\/GCM/i;

const CALL_TYPES = new Set([
  "call",
  "call_expression",
  "method_invocation",
  "invocation_expression",
  "function_call_expression",
]);

function isCommentNode(node: TsNode): boolean {
  return node.isExtra || node.type.includes("comment");
}

/** Content inside first `(` … `)` of a getInstance call (best-effort). */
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
  const m = /^["']([\s\S]*)["']$/.exec(t);
  return m ? m[1] : null;
}

/** Only non-literal / unclassified args — string literals stay on policy rg/ast rules. */
function classifyJvmGetInstance(callText: string): { match: string } | null {
  if (!JVM_GET_INSTANCE.test(callText)) return null;
  const arg = firstArgumentSlice(callText);
  if (arg == null || arg === "") {
    return { match: callText.trim().slice(0, 80) };
  }
  const literal = unquoteString(arg);
  if (literal == null) {
    return { match: callText.trim().slice(0, 80) };
  }
  if (STRONG_JVM_ALG.test(literal) && !WEAK_JVM_ALG.test(literal)) {
    return null;
  }
  if (WEAK_JVM_ALG.test(literal)) {
    return null;
  }
  return { match: literal.slice(0, 80) };
}

function findingFromJvmCall(
  scanRoot: string,
  absFile: string,
  line: number,
  snippet: string,
  match: string,
): CbomFinding | null {
  const relPath = relative(scanRoot, absFile).replaceAll("\\", "/");
  const rel = internString(relPath);
  const ruleId = internString("ast.jvm-crypto-getinstance");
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
    role: internString("mac"),
    location: { path: rel, line, snippet: snippet.trim().slice(0, 200) },
    post_quantum_impact: "grover_weakened",
    nist_status: "transition",
    policy_violations: [internString("yyng.mobile.jvm_getinstance_dynamic")],
    recommended: [
      internString("Avoid dynamic JCA algorithm strings; pin SHA-384 / AES-GCM / ML-DSA"),
    ],
    priority: "P2",
    severity: "high",
    fingerprint: fp,
    notes: internString("dynamic_algorithm"),
  });
}

/** Kotlin/Java: flag `Cipher|MessageDigest|Mac|Signature.getInstance` (incl. non-literal args). */
export function scanJvmCryptoGetInstanceCalls(
  rootNode: TsNode,
  scanRoot: string,
  absFile: string,
  lineOffset: number,
): CbomFinding[] {
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();

  const visit = (node: TsNode): void => {
    if (isCommentNode(node)) return;
    if (CALL_TYPES.has(node.type) && node.text.length <= 500) {
      const verdict = classifyJvmGetInstance(node.text);
      if (verdict) {
        const line = node.startPosition.row + 1 + lineOffset;
        const key = `${line}\0${verdict.match}`;
        if (!seen.has(key)) {
          seen.add(key);
          const finding = findingFromJvmCall(scanRoot, absFile, line, node.text, verdict.match);
          if (finding) findings.push(finding);
        }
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

export function isJvmSourceGrammar(grammarId: string): boolean {
  return grammarId === "kotlin" || grammarId === "java";
}

/** Run JVM getInstance AST even when ripgrep had no policy string hit. */
export function jvmFileNeedsAstPass(text: string, grammarId: string | null): boolean {
  if (!grammarId || !isJvmSourceGrammar(grammarId)) return false;
  return JVM_GET_INSTANCE.test(text);
}