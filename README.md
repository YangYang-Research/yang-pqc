# @yangyangxresearch/yang-pqc

Repository: [YangYang-Research/yang-pqc](https://github.com/YangYang-Research/yang-pqc)

Post-quantum cryptography inventory (CBOM) scanner for application repos. Produces JSON, Markdown, CycloneDX 1.6, and SARIF 2.1; supports CI snapshot gates for **new** findings only.

## Requirements

- Node.js 20+

Ripgrep ships with the package (`@vscode/ripgrep`). System `rg` on `PATH` is an optional fallback.

## Install

**From npm (after publish)**

```bash
npm install -D @yangyangxresearch/yang-pqc
npx @yangyangxresearch/yang-pqc scan --path .
```

Unscoped `npx yang-pqc` does **not** resolve this package — use `@yangyangxresearch/yang-pqc` or a local clone below.

**From a git clone (before publish)**

```bash
git clone https://github.com/YangYang-Research/yang-pqc.git
cd yang-pqc && npm ci && npm run build
node dist/cli.js scan /path/to/repo
# one-off from any directory:
npx --package /path/to/yang-pqc yang-pqc scan --path .
# or link globally once:
npm link && yang-pqc scan --path .
```

## Invoking the CLI

| Where you run | Command |
|---------------|---------|
| Inside `yang-pqc` (after `npm ci`) | `npx yang-pqc scan …` |
| Any folder (local clone, **not on npm yet**) | `npx --package /path/to/yang-pqc yang-pqc scan …` |
| Machine-wide (once) | `cd yang-pqc && npm link` → `yang-pqc scan …` |
| After `npm publish` | `npx @yangyangxresearch/yang-pqc scan …` |

`npx yang-pqc` from another repo (e.g. `yangyang` monorepo) hits the public npm name and 404s until publish.

## Commands

```bash
# Console summary (full export table UI planned later)
npx @yangyangxresearch/yang-pqc scan --path /path/to/repo --policy yyng-default

# Export JSON to stdout or file
npx @yangyangxresearch/yang-pqc scan --path . -f json

# Write file (extension must match -f)
npx @yangyangxresearch/yang-pqc scan --path . -f json -o cbom.json
npx @yangyangxresearch/yang-pqc scan --path . -f sarif -o results.sarif

# Policy packs
npx @yangyangxresearch/yang-pqc policy --list
npx @yangyangxresearch/yang-pqc policy --show yyng-default
npx @yangyangxresearch/yang-pqc policy --set-policy              # interactive menu (TTY)
npx @yangyangxresearch/yang-pqc policy --set-policy yyng-pqc-compliance

# Snapshot — freeze accepted findings (JSON stores `policy`; verify rescans with that pack)
npx @yangyangxresearch/yang-pqc snapshot -c -p . --policy yyng-default -o .pqc-snapshot.json
npx @yangyangxresearch/yang-pqc verify -p . -s .pqc-snapshot.json

npx @yangyangxresearch/yang-pqc update --yes
```

### Scan flags

| Flag | Description |
|------|-------------|
| `--path` / `-p` | Path to scan (required) |
| `--max-depth` | Directory search depth for ripgrep + config/key walks (default **10**, max **20**) |
| `-f` / `--format` | `json`, `md`, `cyclonedx`, `sarif` (stdout if no `-o`) |
| `-o` / `--output` | Output filename (**requires `-f`**); extension must match format |
| `--policy` | Pack id (`yyng-default` = full merge of every pack under `policy/packs/`) |
| `-e` / `--exclude` | Extra repo-relative exclude (repeatable; `vendor`, `legacy/**`, comma-separated) — **adds** to built-in skips (`node_modules`, `dist`, …) |

Console scan auto-writes a full JSON report to the working directory as `ypqc-YYYYMMDD-HHMMSS.json` and prints up to **60** table rows on a TTY (priority order).

## Policy

User default pack (`policy --set-policy`) is stored in `~/.yang-pqc/config.json` (override with `YANG_PQC_CONFIG`).

YAML under [`policy/`](policy/): edit packs and `dependency-catalog.yaml` — do not hardcode catalog labels in TypeScript.

| Pack id | Standard / intent |
|---------|-------------------|
| `yyng-default` | Merges **all** other packs (`yyng-pqc-compliance` first, then A→Z) |
| `yyng-pqc-compliance` | Yang product crypto compliance rules (JWT, TLS, PEM, PQC markers) |
| `nist-ir8547` | Light NIST IR 8547 overlay |
| `nist-ir8547-full` | Broader IR 8547 transition (PK, TLS, hashes) |
| `nsa-2026-urgent` | NSA urgent classical curves / EdDSA |
| `cnsa-2.0` | CNSA 2.0 param sets (ML-KEM-1024, ML-DSA-87, AES-256) |
| `nist-sp800-131a` | SP 800-131A classical disallowed/deprecated |
| `bsi-tr-02102` | BSI TR-02102 hybrid / EU migration |
| `eu-pqc-joint-2030` | EU joint statement (2030 sensitive data) |
| `pci-dss-crypto` | PCI-style TLS/symmetric bans |
| `sp800-208-firmware` | LMS/XMSS firmware signing |
| `mozilla-intermediate-tls` | Mozilla Intermediate TLS hygiene |
| `pqc-inventory-positive` | Info-only PQC presence markers |

```bash
npx @yangyangxresearch/yang-pqc scan --path . --policy cnsa-2.0
```

**TLS** (`category: tls` in `yyng-pqc-compliance`): deprecated protocols (SSLv3/TLS1.0–1.1), classical cipher/KEX strings, TLS 1.2-only caps, PQ/hybrid OK markers (`X25519MLKEM768`), PEM/X.509 classical cert hints. Config discovery covers YAML/YML, TOML, JSONC, INI/CFG/CONF/CNF, `.env*`, properties, XML, Terraform/HCL, nginx, Dockerfile/Caddyfile, Wrangler (`toml`/`json`/`jsonc`), and config-like JSON (`*config*`, `settings.json`, `appsettings*.json`). Skips lockfiles, `package.json`, `tsconfig*.json`, and `*.i18n.yaml`.

**Mobile (Android / iOS / Flutter):** Source under `android/`, `ios/`, etc. is inventoried like any other tree (skips only standard build/cache dirs). **Code** extensions include **Kotlin** (`.kt`/`.kts`), **Java**, **Swift**, **Objective-C** (`.m`/`.mm`), and **Dart** (Flutter). Policy rules in `yyng-pqc-compliance` add Android JVM crypto (`Cipher.getInstance`, `MessageDigest`, `KeyProperties`, …) and Apple Security/CommonCrypto (`kSecAttrKeyTypeRSA`, `SecKeyAlgorithm`, `CC_MD5`, …) on top of cross-language JWT/TLS/symmetric patterns. **JVM AST:** Kotlin/Java files with `Cipher` / `MessageDigest` / `Mac` / `Signature` `.getInstance(` are parsed even when ripgrep had no string-literal hit; non-literal arguments raise `ast.jvm-crypto-getinstance` (dynamic algorithm). **Deps:** Gradle (`build.gradle` / `.kts`) including `implementation(libs.*)` resolved via **`gradle/libs.versions.toml`** (also indexed as its own manifest), SwiftPM, **CocoaPods**, Flutter `pubspec.yaml`. OS-only APIs (CryptoKit, Keystore without weak literals) may stay silent until source mentions an algorithm or classical constant.

**Dependencies:** Discovery indexes manifests for npm (`package.json`), Go (`go.mod`), Cargo (`Cargo.toml`), PyPI (`requirements.txt`, `pyproject.toml`, `Pipfile`), Maven/Gradle, RubyGems, Composer, NuGet, SwiftPM, CocoaPods, and Pub. Findings match `policy/dependency-catalog.yaml` (classical JWT/crypto deps plus `native_pqc` stacks such as `@noble/post-quantum`, `cloudflare/circl`, `liboqs-python`, `rustls-post-quantum`) and name heuristics (`*jwt*`, `*jose*`, `*golang-jwt*`, `*liboqs*`, `*circl*`, …). `native_pqc` packages do not emit dependency violations.

**AST:** after ripgrep, every inventoried source file with a tree-sitter grammar (TS/JS, Go, Rust, Python, Java, Kotlin, Swift, Objective-C, Dart, C/C++, C#, Ruby, PHP, shell, Vue, Svelte) is parsed; policy patterns match on call and string nodes (comments skipped). Vue/Svelte `<script>` blocks are parsed with the JS/TS grammar.

**Public / private key material:** ripgrep hits PKCS#8/SPKI (`BEGIN PUBLIC KEY`), RSA/EC/DSA PEM, OpenSSH `.pub` / `authorized_keys`, plus a tree walk that parses PEM and `ssh-*` lines (`rsa-classical`, `ecdsa-ecdh-kex`, `asymmetric-pkcs8-pem`, `asymmetric-openssh-pub`, `tls-x509-classical-key`).

## Performance

Scan path is optimized for large monorepos without changing policy semantics:

| Technique | Implementation |
|-----------|----------------|
| Parallel directory walk | `walkFilesParallel` — subtrees via `Promise.all` (config + key material) |
| Bounded read / binary skip | First 512-byte probe + 2 MB cap (`readFileTextBounded`); ripgrep `--max-filesize 2M` |
| Pattern matching | Bundled **ripgrep** with batched `-e` patterns (~96 per process), not one spawn per regex |
| AST scope | tree-sitter on source files that already had a ripgrep hit (batched WASM child, live path per batch) |
| Content hash cache | SHA-384 of file body → reuse parse hits for duplicate vendor trees (per scan) |
| String interning | Hot paths/rule ids/paths deduped in-process |
**Not yet** (roadmap): Tree-sitter incremental reparse, intraprocedural constant propagation, native Hyperscan/Aho-Corasick in-process (rg already multi-pattern), true mmap (Node uses bounded `read` instead).

## Development

```bash
npm ci
npm run build
npm test
```

Dogfood YangYang monorepo (optional):

```bash
chmod +x examples/scan-yangyang.sh
./examples/scan-yangyang.sh
```

## License

MIT