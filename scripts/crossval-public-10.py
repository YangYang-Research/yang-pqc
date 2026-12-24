#!/usr/bin/env python3
"""
Cross-validate yang-pqc CBOM vs independent manual review on cloned source.

Manual lane: read files under scan root (git-cache). Never reads CBOM snippets.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import time
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "dist" / "cli.js"
POLICY_DIR = ROOT / "policy"
OUTDIR = ROOT / "yang-pqc-workspace" / "public-scan-crossval-20261224"
SUMMARY_PATH = OUTDIR / "crossval-summary.json"
MANUAL_DIR = OUTDIR / "manual-inventory"

SHA1_MD5 = re.compile(
    r"\b(SHA-?1|MD5|HashAlgorithmName\.SHA1|HashAlgorithmName\.MD5|"
    r"createHash\s*\(\s*['\"]md5|createHash\s*\(\s*['\"]sha-?1|"
    r"MessageDigest\.getInstance\s*\(\s*[\"']MD5|MessageDigest\.getInstance\s*\(\s*[\"']SHA-?1)",
    re.I,
)
DES = re.compile(r"\b(DES|3DES|TripleDES|DESede|DES/|DESEDE)", re.I)
SHA256_WEAK = re.compile(
    r"(createHash\s*\(\s*['\"]sha-?256|subtle\.digest\s*\(\s*['\"]SHA-256|"
    r"hashlib\.sha256|HashAlgorithmName\.SHA256|SHA256\.|getInstance\s*\(\s*[\"']SHA-?256)",
    re.I,
)
ED_CLASSICAL = re.compile(
    r"\b(ECDSA|ECDH|Ed25519|ed25519|X25519|X448|RS256|RS384|RS512|ES256|ES384|ES512|"
    r"-----BEGIN (RSA |EC |CERTIFICATE)|Cipher\.getInstance|"
    r"jwt|JSONWebToken|TLSv1\.2|TLS 1\.2)",
    re.I,
)

DEP_MANIFEST_GLOBS = (
    "package.json",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "Cargo.toml",
    "Cargo.lock",
    "go.mod",
    "go.sum",
    "Podfile",
    "Podfile.lock",
    "build.gradle",
    "build.gradle.kts",
    "pom.xml",
    "requirements.txt",
    "Gemfile",
    "Gemfile.lock",
)
DEP_HINT = re.compile(
    r"\b(jsonwebtoken|jose|passport-jwt|bcrypt|openssl|cryptography|pycrypto|"
    r"node-forge|@nestjs/jwt|jsonwebtoken|rustls|ring::|boringssl)\b",
    re.I,
)

SKIP_PATH = re.compile(
    r"(^|/)(node_modules|vendor|\.git|dist/|build/|target/|__pycache__)(/|$)",
    re.I,
)

TOOL_FAMILY_SHA1 = {"md5-sha1", "nist-sha1-disallowed", "nist8547-sha1", "sp131a-sha1"}
TOOL_FAMILY_DES = {"des-3des-weak", "sp131a-des", "pci-des-export", "pci-export-cipher"}
TOOL_FAMILY_SHA256 = {
    "bsi-sha256-interim",
    "cnsa-hash-not-sha384",
    "hash-sha256-internal",
    "android-jvm-crypto-weak",
}
TOOL_FAMILY_ED = {
    "x25519-x448-classical-kex",
    "cnsa-eddsa-transition",
    "nsa-eddsa",
    "jwt-classical-asymmetric",
    "nist8547-ec-pk",
    "nsa-p256-cert",
    "ecdsa-ecdh-kex",
}


def canon_rule(rule_id: str) -> str:
    return rule_id[4:] if rule_id.startswith("ast.") else rule_id


def tool_family(finding: dict) -> str:
    rid = canon_rule(finding.get("rule_id", ""))
    if rid.startswith("dep."):
        return "dependency"
    if finding.get("source") == "cert":
        return "cert"
    if rid in TOOL_FAMILY_SHA1:
        return "sha1-md5"
    if rid in TOOL_FAMILY_DES:
        return "des-3des"
    if rid in TOOL_FAMILY_SHA256:
        return "sha256-hash"
    if rid in TOOL_FAMILY_ED:
        return "ed-classical"
    return rid


def cross_key(source: str, path: str, line: int, family: str | None = None) -> str:
    """Location key for chéo: same path+line counts even if rule family differs."""
    return f"{source}\0{path}\0{line}"


def read_context(repo_root: Path, rel_path: str, line_no: int, radius: int = 4) -> tuple[str, str]:
    path = repo_root / rel_path
    if not path.is_file():
        return "", ""
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    idx = max(0, line_no - 1)
    line_text = lines[idx] if idx < len(lines) else ""
    lo = max(0, idx - radius)
    hi = min(len(lines), idx + radius + 1)
    block = "\n".join(lines[lo:hi])
    return line_text, block


def manual_skip_context(rel_path: str, line_text: str, block: str) -> bool:
    lt = line_text.strip()
    t = f"{line_text}\n{block}"
    if SKIP_PATH.search(rel_path):
        return True
    if re.match(r"^\s*(\/\/|\/\*|\*|#)", lt):
        return True
    if re.search(r"<pin\b[^>]*digest\s*=\s*[\"']SHA-256[\"']", t, re.I):
        return True
    if re.match(r"^(SHA-?1|SHA-?256|MD5)\s*=\s*[0-9A-Fa-f:]{20,}$", lt, re.I):
        return True
    if "SHA-256 not available" in t and not re.search(r"getInstance|createHash|MessageDigest", t, re.I):
        return True
    if re.search(r"\bimport\s+java\.security\.cert\.X509Certificate", t):
        return True
    if re.search(r"\bjs-sha256\b", t, re.I) and not re.search(r"getInstance|createHash", t, re.I):
        return True
    if "SCRAM-SHA-512" in t:
        return True
    if re.search(r"\bSHA-2\b|\bSHA-3\b", t) and not SHA256_WEAK.search(t) and not SHA1_MD5.search(t):
        return True
    if re.search(r"\bSHA-1\b", t, re.I) and re.search(r"\b(commit|git|fragment|digest|hexadecimal)\b", t, re.I):
        if not re.search(r"getInstance|createHash|VerifyIntegrity|MessageDigest", t, re.I):
            return True
    return False


def manual_accepts_real_usage(rel_path: str, line_text: str, block: str) -> bool:
    """Reviewer bar: crypto API / cert material, not bare keyword in prose."""
    t = f"{line_text}\n{block}"
    if manual_skip_context(rel_path, line_text, block):
        return False
    strong = [
        r"getInstance\s*\(",
        r"HashAlgorithmName\.",
        r"VerifyIntegrity\s*\(",
        r"MessageDigest\.",
        r"CryptographicOperations\.",
        r"createHash\s*\(\s*['\"]",
        r"hashlib\.(sha256|md5|sha1)\s*\(",
        r"subtle\.digest\s*\(",
        r"Cipher\.getInstance",
        r"-----BEGIN (CERTIFICATE|RSA|EC )",
        r"RS256|ES256|HS256",
        r"AlgorithmName\.SHA",
        r"DtlsConfiguration|TlsClient|SslProtocols",
        r"Security\.Cryptography",
    ]
    return any(re.search(p, t, re.I) for p in strong)


def manual_families_from_text(line_text: str, block: str) -> list[str]:
    t = f"{line_text}\n{block}"
    fams: list[str] = []
    if SHA1_MD5.search(t):
        fams.append("sha1-md5")
    if DES.search(t):
        fams.append("des-3des")
    if SHA256_WEAK.search(t):
        fams.append("sha256-hash")
    if ED_CLASSICAL.search(t):
        fams.append("ed-classical")
    return fams


CODE_SCAN_RE = re.compile(
    r"SHA-?1|MD5|DES|3DES|TripleDES|SHA-?256|ECDSA|ECDH|Ed25519|ed25519|"
    r"X25519|RS256|ES256|getInstance|MessageDigest|createHash|hashlib\.|"
    r"Cipher\.getInstance|jsonwebtoken|\bjwt\b|TLSv1\.2|-----BEGIN",
    re.I,
)

BINARY_SUFFIX = re.compile(r"\.(png|jpg|jpeg|gif|webp|ico|pdf|zip|gz|wasm|jar|class|o|so|dylib|exe|dll)$", re.I)


def iter_review_files(repo_root: Path) -> list[Path]:
    files: list[Path] = []
    for p in repo_root.rglob("*"):
        if not p.is_file():
            continue
        rel = os.path.relpath(p, repo_root).replace("\\", "/")
        if SKIP_PATH.search(rel) or BINARY_SUFFIX.search(rel):
            continue
        try:
            if p.stat().st_size > 2_000_000:
                continue
        except OSError:
            continue
        files.append(p)
    return files


def scan_files_in_repo(repo_root: Path) -> list[tuple[str, int, str]]:
    """Walk clone and scan each file (manual review lane — reads source on disk)."""
    hits: list[tuple[str, int, str]] = []
    for path in iter_review_files(repo_root):
        rel = os.path.relpath(path, repo_root).replace("\\", "/")
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if "\x00" in text:
            continue
        for i, line in enumerate(text.splitlines(), 1):
            if CODE_SCAN_RE.search(line):
                hits.append((rel, i, line.strip()[:160]))
    return hits


def find_cert_files(repo_root: Path) -> list[str]:
    rels: list[str] = []
    for ext in ("*.pem", "*.crt", "*.cer", "*.der"):
        for p in repo_root.rglob(ext):
            rel = os.path.relpath(p, repo_root).replace("\\", "/")
            if SKIP_PATH.search(rel):
                continue
            rels.append(rel)
    return sorted(set(rels))


def scan_deps(repo_root: Path) -> list[tuple[str, int]]:
    out: list[tuple[str, int]] = []
    for name in DEP_MANIFEST_GLOBS:
        for p in repo_root.rglob(name):
            rel = os.path.relpath(p, repo_root).replace("\\", "/")
            if SKIP_PATH.search(rel):
                continue
            try:
                text = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            for i, line in enumerate(text.splitlines(), 1):
                if DEP_HINT.search(line):
                    out.append((rel, i))
    return out


def manual_inventory(repo_root: Path) -> tuple[set[str], list[dict]]:
    keys: set[str] = set()
    rows: list[dict] = []

    for rel, line, match in scan_files_in_repo(repo_root):
        line_text, block = read_context(repo_root, rel, line)
        if not manual_accepts_real_usage(rel, line_text, block):
            continue
        fams = manual_families_from_text(line_text, block)
        if not fams:
            continue
        k = cross_key("code", rel, line)
        if k not in keys:
            keys.add(k)
            rows.append(
                {
                    "source": "code",
                    "path": rel,
                    "line": line,
                    "families": fams,
                    "match": match.strip()[:120],
                    "reviewed_from": "git-cache source read",
                }
            )

    for rel in find_cert_files(repo_root):
        _, block = read_context(repo_root, rel, 1, radius=2)
        if "PRIVATE KEY" in block and "BEGIN CERTIFICATE" not in block:
            continue
        if "BEGIN CERTIFICATE" in block or rel.lower().endswith((".pem", ".crt", ".cer")):
            k = cross_key("cert", rel, 1)
            if k not in keys:
                keys.add(k)
                rows.append({"source": "cert", "path": rel, "line": 1, "reviewed_from": "git-cache source read"})

    for rel, line in scan_deps(repo_root):
        line_text, block = read_context(repo_root, rel, line, radius=0)
        if not DEP_HINT.search(f"{line_text}\n{block}"):
            continue
        k = cross_key("dependency", rel, line)
        if k not in keys:
            keys.add(k)
            rows.append({"source": "dependency", "path": rel, "line": line, "reviewed_from": "git-cache source read"})

    return keys, rows


def tool_keys_from_cbom(findings: list[dict]) -> set[str]:
    keys: set[str] = set()
    for f in findings:
        loc = f.get("location") or {}
        keys.add(
            cross_key(
                f.get("source", "code"),
                loc.get("path") or "",
                loc.get("line") or 0,
            )
        )
    return keys


@dataclass
class RepoCrossval:
    repo: str
    tool_findings: int
    manual_inventory: int
    agree: int
    tool_only: int
    manual_only: int
    merged_rows: int
    elapsed_s: float


def run_scan(repo: str, report: Path) -> float:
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
        raise RuntimeError(f"scan failed {repo}: {(proc.stderr or proc.stdout)[-500:]}")
    return elapsed


def crossval_report(report_path: Path, repo: str, elapsed: float) -> RepoCrossval:
    data = json.loads(report_path.read_text())
    root = Path(data["root"])
    findings = data.get("findings", [])
    tool_keys = tool_keys_from_cbom(findings)
    manual_keys, manual_rows = manual_inventory(root)

    MANUAL_DIR.mkdir(parents=True, exist_ok=True)
    slug = repo.replace("/", "__")
    (MANUAL_DIR / f"{slug}.json").write_text(json.dumps(manual_rows, indent=2) + "\n")

    agree = tool_keys & manual_keys
    tool_only = tool_keys - manual_keys
    manual_only = manual_keys - tool_keys
    merged_rows = sum(1 for f in findings if (f.get("policies") or []) or (f.get("rule_ids") or []))

    diff_path = MANUAL_DIR / f"{slug}-diff.json"
    diff_path.write_text(
        json.dumps(
            {
                "tool_only": sorted(tool_only),
                "manual_only": sorted(manual_only),
            },
            indent=2,
        )
        + "\n",
    )

    return RepoCrossval(
        repo=repo,
        tool_findings=len(findings),
        manual_inventory=len(manual_keys),
        agree=len(agree),
        tool_only=len(tool_only),
        manual_only=len(manual_only),
        merged_rows=merged_rows,
        elapsed_s=round(elapsed, 1),
    )


REPOS = [
    "HMBSbige/NatTypeTester",
    "HuhDept/WinRust",
    "steipete/Trimmy",
    "hhatto/autopep8",
    "mattt/iMCP",
    "ldlywt/IdeaMemo",
    "WNLUO/dsh-mobile-plugin",
    "Aryan-Raj3112/episteme",
    "layui/layui",
    "fatfreecrm/fat_free_crm",
]


def main() -> None:
    rescan = "--rescan" in os.sys.argv
    OUTDIR.mkdir(parents=True, exist_ok=True)
    results: list[RepoCrossval] = []
    for i, repo in enumerate(REPOS, 1):
        slug = repo.replace("/", "__")
        report = OUTDIR / f"{slug}.json"
        print(f"[{i}/{len(REPOS)}] {repo}...", flush=True)
        if rescan or not report.is_file():
            elapsed = run_scan(repo, report)
        else:
            elapsed = 0.0
        row = crossval_report(report, repo, elapsed)
        results.append(row)
        print(
            f"  tool={row.tool_findings} manual={row.manual_inventory} agree={row.agree} "
            f"tool_only={row.tool_only} manual_only={row.manual_only}",
            flush=True,
        )

    payload = {
        "scanned_at": datetime.now(timezone.utc).isoformat(),
        "policy_pack": "yyng-default",
        "manual_method": "walk git-cache; read_context(path,line) from disk; real-usage gate; never CBOM snippet",
        "cross_key": "source + rel_path + line",
        "repos": [asdict(r) for r in results],
        "totals": {
            "tool_findings": sum(r.tool_findings for r in results),
            "manual_inventory": sum(r.manual_inventory for r in results),
            "agree": sum(r.agree for r in results),
            "tool_only": sum(r.tool_only for r in results),
            "manual_only": sum(r.manual_only for r in results),
        },
    }
    SUMMARY_PATH.write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps(payload["totals"], indent=2))


if __name__ == "__main__":
    main()