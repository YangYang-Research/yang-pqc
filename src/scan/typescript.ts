import { existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import type { PolicyRule } from "../types.js";
import type { CbomFinding } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";

const JWT_ALG = /\b(HS256|HS384|RS256|ES256)\b/;

function findTsconfig(root: string): string | undefined {
  const candidates = ["tsconfig.json", "tsconfig.app.json"];
  for (const c of candidates) {
    const p = join(root, c);
    if (existsSync(p)) return p;
  }
  return undefined;
}

export function scanTypeScriptAst(root: string, rules: PolicyRule[]): CbomFinding[] {
  const configPath = findTsconfig(root);
  if (!configPath) return [];
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) return [];
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, resolve(root));
  const program = ts.createProgram(parsed.fileNames.slice(0, 500), parsed.options);
  const findings: CbomFinding[] = [];
  const ruleByAlg = rules.filter((r) => r.id.startsWith("jwt-"));

  for (const sf of program.getSourceFiles()) {
    if (sf.fileName.includes("node_modules")) continue;
    const rel = relative(root, sf.fileName).replaceAll("\\", "/");

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const text = node.getText(sf);
        const alg = JWT_ALG.exec(text);
        if (alg) {
          const rule = ruleByAlg.find((r) => r.patterns.some((p) => new RegExp(p).test(alg[1]))) ?? ruleByAlg[0];
          if (!rule) return;
          const start = node.getStart(sf);
          const { line } = sf.getLineAndCharacterOfPosition(start);
          const fp = findingFingerprint({
            rule_id: `tsast.${rule.id}`,
            source: "code",
            location: { path: rel, line: line + 1 },
            match: alg[1],
          });
          findings.push({
            id: findingId(fp),
            source: "code",
            rule_id: `tsast.${rule.id}`,
            algorithm: alg[1],
            role: "jwt",
            location: { path: rel, line: line + 1, snippet: text.slice(0, 120) },
            quantum_impact: rule.quantum,
            nist_status: rule.nist_status,
            policy_violations: rule.policy_violations ?? [],
            recommended: rule.recommend,
            priority: rule.priority,
            severity: rule.severity,
            fingerprint: fp,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return findings;
}