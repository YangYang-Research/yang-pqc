# Yang Post-Quantum Cryptography - CBOM / PQC Inventory

Discover cryptographic assets, assess post-quantum readiness, and evaluate security policy compliance across your applications and infrastructure.

[![ci](https://github.com/YangYang-Research/yang-pqc/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/YangYang-Research/yang-pqc/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/@yangyangxresearch/yang-pqc.svg?cacheSeconds=60)](https://www.npmjs.com/package/@yangyangxresearch/yang-pqc) [![license: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

---

## Why teams use it

Shipping crypto is easy to scatter and hard to audit. Yang PQC turns a repository (or a GitHub/GitLab project, or a TLS endpoint) into a **cryptography bill of materials (CBOM)**: what algorithms show up, where they live, and which policy rules they touch. Security and platform teams use it for PQC readiness reviews, release checks, and evidence for auditors — without maintaining a separate spreadsheet of every JWT library and cipher string.

## What you get

| Outcome | Detail |
|--------|--------|
| **Inventory** | One pass over source, config, dependencies, keys, and live TLS |
| **Standards** | Pluggable policy packs (NIST, CNSA, PCI-style rules, Yang compliance baseline, and more) |
| **Artifacts** | JSON CBOM, Markdown summary, CycloneDX 1.6, SARIF 2.1 for downstream tools |
| **Workflow** | Run locally, in CI, or against a remote repo — same policy language everywhere |

## Get started

Node.js 20+.

```bash
npm install -D @yangyangxresearch/yang-pqc
```

Then run **`yang-pqc`** from your project (via `npx` or `package.json` scripts):

```bash
npx yang-pqc scan -p .
npx yang-pqc scan -g org/repo
npx yang-pqc scan -u example.com
npx yang-pqc scan -p . -f sarif -o results.sarif
```

## Policy

Aligned rule sets for NIST, CNSA, PCI, EU, and Yang compliance — so the same inventory can be judged against the standard your organization cares about. Packs are defined in [`policy/packs/`](policy/packs/).

| Policy | Rules | Description |
|--------|------:|-------------|
| `yyng-default` | 95 | Full merge of every pack below (`yyng-pqc-compliance` first, then A→Z) |
| `yyng-pqc-compliance` | 39 | Yang product baseline — JWT, TLS, PEM, and PQC markers |
| `nist-ir8547` | 2 | Light NIST IR 8547 transition overlay |
| `nist-ir8547-full` | 7 | Broader NIST IR 8547 — public key, TLS, and hash posture |
| `nsa-2026-urgent` | 2 | NSA urgent guidance on classical curves and EdDSA |
| `cnsa-2.0` | 8 | CNSA 2.0 algorithms (ML-KEM-1024, ML-DSA-87, AES-256) |
| `nist-sp800-131a` | 8 | NIST SP 800-131A disallowed and deprecated algorithms |
| `bsi-tr-02102` | 6 | BSI TR-02102 hybrid and EU migration posture |
| `eu-pqc-joint-2030` | 4 | EU joint statement on sensitive data by 2030 |
| `pci-dss-crypto` | 5 | PCI-oriented TLS and symmetric crypto restrictions |
| `sp800-208-firmware` | 4 | NIST SP 800-208 stateful hash signatures (LMS/XMSS) for firmware |
| `mozilla-intermediate-tls` | 4 | Mozilla Intermediate TLS configuration hygiene |
| `pqc-inventory-positive` | 6 | Informational markers when post-quantum crypto is present |

## CI integration

How to run CLI for scan and verify in pipelines (GitHub Actions, Jenkins). Details: [INTEGRATION.md](INTEGRATION.md).

## Contribution

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, project rules, and the pull request checklist.

## License

Apache License 2.0 — see [LICENSE](LICENSE).