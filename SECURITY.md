# Security

Yang PQC is a **local cryptography inventory scanner**. This document explains how to report vulnerabilities **in Yang PQC itself** and how to use the tool responsibly.

## Reporting a vulnerability in Yang PQC

If you find a security issue in this repository or a published npm package (`@yangyangxresearch/yang-pqc`) — for example unsafe path handling, command injection, credential leakage, or a dependency with a clear RCE path into the CLI:

1. **Do not** open a public GitHub issue with exploit details.
2. Report privately:
   - [GitHub Security Advisories](https://github.com/YangYang-Research/yang-pqc/security/advisories/new) (preferred when enabled), or
   - Contact maintainers through the [YangYang-Research](https://github.com/YangYang-Research) organization.
3. Include: affected version or commit, OS and Node version, steps to reproduce, impact, and a minimal proof of concept when possible.

We aim to acknowledge valid reports promptly and coordinate a fix before public disclosure.

### In scope (product)

- CLI and libraries under `src/`, `bin/`, published `dist/`
- Filesystem walk, archive extraction (`-g/--git`), and workspace writes under `yang-pqc-workspace/`
- Live TLS probing (`-u/--url`) as implemented by the tool
- Policy loading and report exporters (JSON, SARIF, CycloneDX) when they can corrupt or exfiltrate data on the operator machine
- Supply-chain issues in **direct** dependencies with a demonstrated exploit path into a normal scan invocation

### Out of scope

- Cryptographic weaknesses or compliance gaps **inside a repository you scan** — those are findings for the repo owner, not bugs in Yang PQC
- False positives or false negatives from policy packs or heuristics
- Scanning systems or repositories **without** permission (misuse, not a product defect)
- Issues in vendored third-party code under a target repo’s `node_modules` or similar, except where Yang PQC’s own handling of that tree is unsafe

## Authorized use

Run Yang PQC only on code, hosts, and TLS endpoints you **own** or are **explicitly authorized** to assess (employer, customer engagement, bug bounty scope, or your own lab).

Fetching GitHub/GitLab archives (`-g/--git`) and TLS probes (`-u/--url`) contact third-party networks. You are responsible for scope, rate limits, and applicable law.

## Operator hygiene

- Do not commit secrets, production baseline JSON if it embeds sensitive paths, or `yang-pqc-workspace/` artifacts into public repos unless intended.
- Use `gh`/`glab`, or existing `git` credentials, with least privilege for private `-g/--git` access.
- Treat scan output like security-sensitive data; restrict who can read SARIF/CBOM exports.

## Related

- [CONTRIBUTING.md](CONTRIBUTING.md)
- [LICENSE](LICENSE) (Apache-2.0)