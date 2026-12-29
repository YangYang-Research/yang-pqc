import type { ScanResult } from "../types.js";

export function renderCycloneDx(result: ScanResult): object {
  const components: object[] = [];
  const seen = new Set<string>();

  for (const f of result.findings) {
    if (f.package) {
      const purl = `pkg:${f.package.ecosystem}/${f.package.name}@${f.package.version}`;
      if (!seen.has(purl)) {
        seen.add(purl);
        components.push({
          type: "library",
          name: f.package.name,
          version: f.package.version,
          purl,
          properties: [
            { name: "yang:pqc:posture", value: f.pqc_posture ?? "unknown" },
            { name: "yang:pqc:priority", value: f.priority },
          ],
        });
      }
    } else {
      components.push({
        type: "cryptographic-asset",
        name: `${f.rule_id}:${f.location.path}`,
        properties: [
          { name: "yang:pqc:post_quantum_impact", value: f.post_quantum_impact },
          { name: "yang:pqc:recommended", value: f.recommended.join(",") },
          { name: "yang:pqc:priority", value: f.priority },
          { name: "yang:pqc:location", value: f.location.path },
          ...(f.pqc_label ? [{ name: "yang:pqc:label", value: f.pqc_label }] : []),
          ...(f.source_scope ? [{ name: "yang:pqc:source_scope", value: f.source_scope }] : []),
          ...(f.compliance_tier ? [{ name: "yang:pqc:compliance_tier", value: f.compliance_tier }] : []),
          ...(f.compliance_posture
            ? [{ name: "yang:pqc:compliance_posture", value: f.compliance_posture }]
            : []),
          ...(f.key_profile
            ? [{ name: "yang:pqc:key_label", value: f.key_profile.label }]
            : []),
        ],
      });
    }
  }

  return {
    bomFormat: "CycloneDX",
    specVersion: "1.7",
    version: 1,
    metadata: {
      timestamp: result.scanned_at,
      tools: [{ name: result.tool.name, version: result.tool.version }],
      component: {
        type: "application",
        name: "pqc-crypto-inventory",
        description: "Post-quantum cryptography inventory (not full OS SBOM)",
        ...(result.summary.quantum_readiness_score != null
          ? {
              properties: [
                {
                  name: "yang:pqc:quantum_readiness_score",
                  value: String(result.summary.quantum_readiness_score),
                },
              ],
            }
          : {}),
      },
    },
    components,
  };
}