#!/usr/bin/env python3
"""Cross-compare yang-pqc scan CBOM vs AI manual review reports."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "yang-pqc-workspace" / "ai-review-20261224"
AI_REPORTS = BASE / "reports"
import os

SCAN_DIR = BASE / os.environ.get("YPQC_SCAN_DIR", "scan-cbom-v2")
OUT = BASE / "crossval-tool-vs-ai.json"


def norm_path(p: str) -> str:
    return p.replace("\\", "/").lstrip("./")


def ai_items(report: dict) -> list[tuple[str, int]]:
    items: list[tuple[str, int]] = []
    for it in report.get("upgrade_items") or []:
        path = norm_path(it.get("path") or it.get("file") or "")
        line = int(it.get("line") or 0)
        if path:
            items.append((path, line))
    if not items and report.get("samples"):
        for s in report["samples"]:
            path = norm_path(s.get("path") or s.get("file") or "")
            line = int(s.get("line") or 0)
            if path and line:
                items.append((path, line))
    # dedupe
    return sorted(set(items))


def tool_items(findings: list[dict]) -> list[tuple[str, int]]:
    out: list[tuple[str, int]] = []
    for f in findings:
        loc = f.get("location") or {}
        path = norm_path(loc.get("path") or "")
        line = int(loc.get("line") or 0)
        if path:
            out.append((path, line))
    return sorted(set(out))


def main() -> None:
    repos: list[dict] = []
    for ai_path in sorted(AI_REPORTS.glob("*.json")):
        slug = ai_path.stem
        repo = slug.replace("__", "/")
        ai = json.loads(ai_path.read_text())
        ai_count = int(ai.get("upgrade_count") or len(ai.get("upgrade_items") or []))
        ai_locs = set(ai_items(ai))

        scan_path = SCAN_DIR / f"{slug}.json"
        if not scan_path.is_file():
            repos.append({"repo": repo, "status": "scan_missing", "ai_upgrade_count": ai_count})
            continue
        cbom = json.loads(scan_path.read_text())
        findings = cbom.get("findings", [])
        summary = cbom.get("summary", {})
        tool_count = int(summary.get("total", len(findings)))
        tool_locs = set(tool_items(findings))

        # compare on path:line where AI listed concrete lines
        overlap = tool_locs & ai_locs if ai_locs else set()
        tool_only = tool_locs - ai_locs if ai_locs else tool_locs
        ai_only = ai_locs - tool_locs if ai_locs else set()

        by_p = summary.get("by_priority", {})
        repos.append(
            {
                "repo": repo,
                "status": "ok",
                "ai_upgrade_count": ai_count,
                "tool_findings": tool_count,
                "delta_tool_minus_ai": tool_count - ai_count,
                "tool_P1": int(by_p.get("P1", 0)),
                "tool_P2": int(by_p.get("P2", 0)),
                "ai_critical": ai.get("critical") or (ai.get("severity") or {}).get("critical"),
                "line_overlap": len(overlap),
                "line_tool_only": len(tool_only),
                "line_ai_only": len(ai_only),
                "ai_line_inventory_size": len(ai_locs),
                "tool_line_inventory_size": len(tool_locs),
            }
        )

    totals = {
        "ai_upgrade_count": sum(r.get("ai_upgrade_count", 0) for r in repos if r.get("status") == "ok"),
        "tool_findings": sum(r.get("tool_findings", 0) for r in repos if r.get("status") == "ok"),
        "line_overlap": sum(r.get("line_overlap", 0) for r in repos if r.get("status") == "ok"),
    }
    totals["delta_tool_minus_ai"] = totals["tool_findings"] - totals["ai_upgrade_count"]

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "policy_pack": "yyng-default",
        "scan_dir": str(SCAN_DIR),
        "ai_reports": str(AI_REPORTS),
        "note": "ai_upgrade_count = AI review điểm; tool_findings = CBOM sau merge; line_* chỉ khi AI JSON có upgrade_items/samples path:line",
        "totals": totals,
        "repos": repos,
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps(payload["totals"], indent=2))


if __name__ == "__main__":
    main()