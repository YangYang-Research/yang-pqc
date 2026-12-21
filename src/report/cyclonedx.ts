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
        ],
      });
    }
  }

  return {
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    version: 1,
    metadata: {
      timestamp: result.scanned_at,
      tools: [{ name: result.tool.name, version: result.tool.version }],
      component: {
        type: "application",
        name: "pqc-crypto-inventory",
        description: "Post-quantum cryptography inventory (not full OS SBOM)",
      },
    },
    components,
  };
}