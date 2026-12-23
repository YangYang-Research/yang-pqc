import { formatPolicyCount, policyPackCount } from "../policy/manifest.js";
import type { PolicySyncHooks, PolicySyncPhase, PolicySyncResult } from "../policy/sync-from-github.js";
import { formatScanDuration } from "./scan-ui.js";

const DIM = process.stderr.isTTY ? "\x1b[2m" : "";
const BOLD = process.stderr.isTTY ? "\x1b[1m" : "";
const GREEN = process.stderr.isTTY ? "\x1b[32m" : "";
const RED = process.stderr.isTTY ? "\x1b[31m" : "";
const RESET = process.stderr.isTTY ? "\x1b[0m" : "";

const SECTION_INDENT = "  ";

const POLICY_UPDATE_PHASE_ORDER: PolicySyncPhase[] = ["resolve-manifest", "install"];
const POLICY_UPDATE_TOTAL = POLICY_UPDATE_PHASE_ORDER.length;

const PHASE_ACTIVE: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "Loading latest policy.manifest",
  install: "Updating policy files to latest version",
};

const PHASE_DONE: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "Latest policy.manifest loaded",
  install: "Policy files updated",
};

const PHASE_FAILED: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "Latest policy.manifest load failed",
  install: "Policy update failed",
};

const PHASE_SECTION: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "Manifest",
  install: "Update",
};

function err(line = ""): void {
  console.error(line);
}

function stepPrefix(phase: PolicySyncPhase): string {
  const i = POLICY_UPDATE_PHASE_ORDER.indexOf(phase);
  if (i < 0) return "";
  return `${DIM}[${i + 1}/${POLICY_UPDATE_TOTAL}]${RESET} `;
}

export function createPolicyUpdateStepReporter(): {
  hooks: PolicySyncHooks;
  printResult: (result: PolicySyncResult, startedAtMs: number) => void;
  failed: () => boolean;
} {
  let anyFail = false;
  const sectionOpen = new Set<PolicySyncPhase>();

  const openSection = (phase: PolicySyncPhase): void => {
    if (sectionOpen.has(phase)) return;
    sectionOpen.add(phase);
    err();
    err(`${BOLD}${PHASE_SECTION[phase]}${RESET}`);
  };

  const hooks: PolicySyncHooks = {
    onPhaseStart(phase) {
      openSection(phase);
      err(`${SECTION_INDENT}${stepPrefix(phase)}${GREEN}[→]${RESET} ${PHASE_ACTIVE[phase]}...`);
    },
    onPhaseDone(phase, detail) {
      openSection(phase);
      const extra = detail ? ` ${DIM}— ${detail}${RESET}` : "";
      err(`${SECTION_INDENT}${stepPrefix(phase)}${GREEN}[✓]${RESET} ${PHASE_DONE[phase]}${extra}`);
    },
    onPhaseFail(phase, message) {
      anyFail = true;
      openSection(phase);
      const tail = message ? ` ${DIM}— ${message}${RESET}` : "";
      err(`${SECTION_INDENT}${stepPrefix(phase)}${RED}[✗]${RESET} ${PHASE_FAILED[phase]}${tail}`);
    },
  };

  return {
    hooks,
    failed: () => anyFail,
    printResult(result, startedAtMs) {
      const ms = Date.now() - startedAtMs;
      const time = ms > 0 ? ` ${DIM}·${RESET} ${formatScanDuration(ms)}` : "";
      err();
      err(`${BOLD}Result${RESET}`);
      const headline = result.unchanged
        ? `${GREEN}[✓]${RESET} Already up to date`
        : `${GREEN}[✓]${RESET} Update complete`;
      const unit = formatPolicyCount(policyPackCount(result.manifest));
      err(`${SECTION_INDENT}${headline} ${DIM}—${RESET} ${unit}${time}`);
      const shortSha = result.commit.slice(0, 7);
      err(`${SECTION_INDENT}${DIM}Source${RESET}     ${result.repo}@${result.branch} (${shortSha})`);
      err(`${SECTION_INDENT}${DIM}Dest${RESET}       ${result.destDir}`);
      err(`${SECTION_INDENT}${DIM}Active${RESET}     ${result.activePolicyDir}`);
    },
  };
}