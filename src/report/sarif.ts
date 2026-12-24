import type { ScanResult } from "../types.js";
import type { CbomFinding } from "../types.js";
import { sarifLevel } from "../severity.js";

function level(f: CbomFinding): string {
  if (f.priority === "P1" && (f.severity === "critical" || f.severity === "high")) return "error";
  return sarifLevel(f.severity);
}

export function renderSarif(result: ScanResult): object {
  const rules = new Map<string, object>();
  for (const f of result.findings) {
    if (!rules.has(f.rule_id)) {
      rules.set(f.rule_id, {
        id: f.rule_id,
        shortDescription: { text: f.rule_id },
        helpUri: "https://yyng.icu/",
      });
    }
  }

  const results = result.findings.map((f) => {
    const message =
      f.package != null
        ? `${f.package.name}@${f.package.version}: ${f.recommended.join(", ")}`
        : `${f.algorithm ?? f.rule_id}: ${f.recommended.join(", ")}`;
    return {
      ruleId: f.rule_id,
      level: level(f),
      message: { text: message },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: f.location.path },
            region: f.location.line ? { startLine: f.location.line } : undefined,
          },
        },
      ],
      properties: {
        post_quantum_impact: f.post_quantum_impact,
        priority: f.priority,
        source: f.source,
        policies: f.policies,
        rule_ids: f.rule_ids,
      },
    };
  });

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: result.tool.name,
            version: result.tool.version,
            informationUri: "https://github.com/YangYang-Research/yang-pqc",
            rules: [...rules.values()],
          },
        },
        results,
      },
    ],
  };
}