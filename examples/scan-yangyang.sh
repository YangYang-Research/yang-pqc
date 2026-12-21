#!/usr/bin/env bash
set -euo pipefail
ROOT="${YANGYANG_ROOT:-/Users/lethanhphuc/Github/yangyang}"
CLI="$(dirname "$0")/../dist/cli.js"

common=(scan --path "$ROOT" --policy yyng-default)

node "$CLI" "${common[@]}" -f json -o /tmp/yangyang-pqc-cbom.json
node "$CLI" "${common[@]}" -f md -o /tmp/yangyang-pqc-report.md
node "$CLI" "${common[@]}" -f cyclonedx -o /tmp/yangyang-pqc.cdx.json
node "$CLI" "${common[@]}" -f sarif -o /tmp/yangyang-pqc.sarif

echo "Wrote /tmp/yangyang-pqc-*"