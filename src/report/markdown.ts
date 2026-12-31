import type { ScanResult } from "../types.js";

function formatTargetMd(result: ScanResult): string[] {
  const { path, url } = result.target;
  const out: string[] = [];
  if (path) out.push(`- **Target path:** \`${path}\``);
  if (url) out.push(`- **Target url:** \`${url}\``);
  if (!out.length) out.push(`- **Target:** —`);
  return out;
}

export function renderMarkdown(result: ScanResult): string {
  const s = result.summary;
  const lines: string[] = [
    "# PQC CBOM Report",
    "",
    `- **Tool:** ${result.tool.name} v${result.tool.version}`,
    `- **Scanned at:** ${result.scanned_at}`,
    `- **Duration:** ${result.duration_ms}ms`,
    ...formatTargetMd(result),
    `- **Policy:** ${result.policy_pack}`,
    "",
    "## Summary",
    "",
    `| Metric | Value |`,
    `|--------|-------|`,
    `| Total findings | ${s.total} |`,
    `| P1 (critical) | ${s.by_priority.P1} |`,
    `| P2 (high) | ${s.by_priority.P2} |`,
    `| P3 (medium) | ${s.by_priority.P3} |`,
    `| P4 (low) | ${s.by_priority.P4} |`,
    `| P5 (compliant) | ${s.by_priority.P5} |`,
    `| Post-quantum asymmetric (shor_broken) | ${s.shor_broken} |`,
    `| Code | ${s.by_source.code} |`,
    `| Dependency | ${s.by_source.dependency} |`,
    `| Config | ${s.by_source.config} |`,
    `| Cert | ${s.by_source.cert} |`,
    "",
  ];

  const p1 = result.findings.filter((f) => f.priority === "P1").slice(0, 50);
  if (p1.length) {
    lines.push("## P1 priority (sample)", "");
    for (const f of p1) {
      const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
      const pkg = f.package ? ` (${f.package.name}@${f.package.version})` : "";
      lines.push(`- **${f.rule_id}** — ${loc}${pkg} → ${f.recommended.join(", ") || "—"}`);
    }
    lines.push("");
  }

  const deps = result.findings.filter((f) => f.source === "dependency").slice(0, 30);
  if (deps.length) {
    lines.push("## Dependencies", "");
    for (const f of deps) {
      const pkg = f.package!;
      lines.push(
        `- \`${pkg.name}@${pkg.version}\` (${pkg.scope}) — ${f.pqc_posture ?? "?"} → ${f.recommended.join(", ")}`,
      );
    }
    lines.push("");
  }

  lines.push(
    "## Appendix",
    "",
    "| rule | source | location | recommend |",
    "|------|--------|----------|-----------|",
  );
  for (const f of result.findings) {
    const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
    lines.push(`| ${f.rule_id} | ${f.source} | ${loc} | ${f.recommended.join("; ")} |`);
  }
  return `${lines.join("\n")}\n`;
}