#!/usr/bin/env bash
set -euo pipefail
ROOT="${YANGYANG_ROOT:-/Users/lethanhphuc/Github/yangyang}"
EXCLUDE="yang-deepseek-harness/**"

node "$(dirname "$0")/../dist/cli.js" scan "$ROOT" \
  --policy default \
  --exclude "$EXCLUDE" \
  -o /tmp/yangyang-pqc-cbom.json \
  --report /tmp/yangyang-pqc-report.md \
  --cyclonedx /tmp/yangyang-pqc.cdx.json \
  --sarif /tmp/yangyang-pqc.sarif

echo "Wrote /tmp/yangyang-pqc-*"