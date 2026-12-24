#!/usr/bin/env python3
"""Scan a list of GitHub repos; write CBOM JSON + rollup summary."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "dist" / "cli.js"
POLICY_DIR = ROOT / "policy"


def scan_repo(repo: str, outdir: Path) -> dict:
    slug = repo.replace("/", "__")
    report = outdir / f"{slug}.json"
    env = {**os.environ, "YANG_PQC_POLICY_DIR": str(POLICY_DIR)}
    t0 = time.time()
    proc = subprocess.run(
        ["node", str(CLI), "scan", "-g", repo, "-f", "json", "-o", str(report)],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
    )
    elapsed = time.time() - t0
    if proc.returncode != 0:
        return {
            "repo": repo,
            "status": "error",
            "error": (proc.stderr or proc.stdout)[-800:],
            "elapsed_s": round(elapsed, 1),
        }
    data = json.loads(report.read_text())
    summary = data.get("summary", {})
    by_p = summary.get("by_priority", {})
    return {
        "repo": repo,
        "status": "ok",
        "report": str(report),
        "upgrade_findings": int(summary.get("total", 0)),
        "P1": int(by_p.get("P1", 0)),
        "P2": int(by_p.get("P2", 0)),
        "P3": int(by_p.get("P3", 0)),
        "by_source": summary.get("by_source", {}),
        "shor_broken": int(summary.get("shor_broken", 0)),
        "elapsed_s": round(elapsed, 1),
        "scanned_at": data.get("scanned_at"),
    }


def main() -> None:
    repos = sys.argv[1:]
    if not repos:
        print("usage: scan-public-batch.py owner/repo ...", file=sys.stderr)
        sys.exit(1)
    batch = os.environ.get("YPQC_BATCH_DIR", "public-scan-batch2-20261224")
    outdir = ROOT / "yang-pqc-workspace" / batch
    outdir.mkdir(parents=True, exist_ok=True)
    rows: list[dict] = []
    for i, repo in enumerate(repos, 1):
        print(f"[{i}/{len(repos)}] {repo}...", flush=True)
        row = scan_repo(repo, outdir)
        rows.append(row)
        if row["status"] == "ok":
            print(f"  upgrade={row['upgrade_findings']} P1={row['P1']} P2={row['P2']} P3={row['P3']}", flush=True)
        else:
            print(f"  ERROR", flush=True)

    totals = {
        "repos": len(repos),
        "ok": sum(1 for r in rows if r["status"] == "ok"),
        "upgrade_findings": sum(r.get("upgrade_findings", 0) for r in rows),
        "P1": sum(r.get("P1", 0) for r in rows),
        "P2": sum(r.get("P2", 0) for r in rows),
        "P3": sum(r.get("P3", 0) for r in rows),
        "shor_broken": sum(r.get("shor_broken", 0) for r in rows),
    }
    payload = {
        "batch": batch,
        "policy_pack": "yyng-default",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "note": "upgrade_findings = policy violations needing crypto/PQC uplift (merged cross-policy)",
        "totals": totals,
        "repos": rows,
    }
    summary_path = outdir / "summary.json"
    summary_path.write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps(totals, indent=2))


if __name__ == "__main__":
    main()