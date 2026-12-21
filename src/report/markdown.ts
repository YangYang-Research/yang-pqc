import type { ScanResult } from "../types.js";

export function renderMarkdown(result: ScanResult): string {
  const s = result.summary;
  const lines: string[] = [
    "# Báo cáo CBOM PQC",
    "",
    `- **Công cụ:** ${result.tool.name} v${result.tool.version}`,
    `- **Thời điểm:** ${result.scanned_at}`,
    `- **Thư mục:** \`${result.root}\``,
    `- **Policy:** ${result.policy_pack}`,
    "",
    "## Tóm tắt",
    "",
    `| Chỉ số | Giá trị |`,
    `|--------|---------|`,
    `| Tổng finding | ${s.total} |`,
    `| P1 | ${s.by_priority.P1} |`,
    `| P2 | ${s.by_priority.P2} |`,
    `| P3 | ${s.by_priority.P3} |`,
    `| Shor (bất đối xứng) | ${s.shor_broken} |`,
    `| Code | ${s.by_source.code} |`,
    `| Dependency | ${s.by_source.dependency} |`,
    `| Config | ${s.by_source.config} |`,
    `| Cert | ${s.by_source.cert} |`,
    "",
  ];

  const p1 = result.findings.filter((f) => f.priority === "P1").slice(0, 50);
  if (p1.length) {
    lines.push("## Ưu tiên P1 (mẫu)", "");
    for (const f of p1) {
      const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
      const pkg = f.package ? ` (${f.package.name}@${f.package.version})` : "";
      lines.push(`- **${f.rule_id}** — ${loc}${pkg} → ${f.recommended.join(", ") || "—"}`);
    }
    lines.push("");
  }

  const deps = result.findings.filter((f) => f.source === "dependency").slice(0, 30);
  if (deps.length) {
    lines.push("## Dependency", "");
    for (const f of deps) {
      const pkg = f.package!;
      lines.push(
        `- \`${pkg.name}@${pkg.version}\` (${pkg.scope}) — ${f.pqc_posture ?? "?"} → ${f.recommended.join(", ")}`,
      );
    }
    lines.push("");
  }

  lines.push("## Phụ lục", "", "| rule | source | location | recommend |", "|------|--------|----------|-----------|");
  for (const f of result.findings) {
    const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
    lines.push(`| ${f.rule_id} | ${f.source} | ${loc} | ${f.recommended.join("; ")} |`);
  }
  return `${lines.join("\n")}\n`;
}