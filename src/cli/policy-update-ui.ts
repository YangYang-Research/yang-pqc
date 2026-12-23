import { formatScanDuration } from "./scan-ui.js";
import type { PolicySyncHooks, PolicySyncPhase, PolicySyncResult } from "../policy/sync-from-github.js";

const DIM = process.stderr.isTTY ? "\x1b[2m" : "";
const BOLD = process.stderr.isTTY ? "\x1b[1m" : "";
const GREEN = process.stderr.isTTY ? "\x1b[32m" : "";
const RED = process.stderr.isTTY ? "\x1b[31m" : "";
const RESET = process.stderr.isTTY ? "\x1b[0m" : "";

const SECTION_INDENT = "  ";

const POLICY_UPDATE_PHASE_ORDER: PolicySyncPhase[] = ["resolve-manifest", "install"];
const POLICY_UPDATE_TOTAL = POLICY_UPDATE_PHASE_ORDER.length;

const PHASE_ACTIVE: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "Loading policy.manifest from GitHub",
  install: "Installing policy files locally",
};

const PHASE_DONE: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "policy.manifest loaded",
  install: "Policy files installed",
};

const PHASE_FAILED: Record<PolicySyncPhase, string> = {
  "resolve-manifest": "policy.manifest load failed",
  install: "Policy install failed",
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

  const hooks: PolicySyncHooks = {
    onPhaseStart(phase) {
      err(`${SECTION_INDENT}${stepPrefix(phase)}${GREEN}[→]${RESET} ${PHASE_ACTIVE[phase]}...`);
    },
    onPhaseDone(phase, detail) {
      const extra = detail ? ` ${DIM}— ${detail}${RESET}` : "";
      err(`${SECTION_INDENT}${stepPrefix(phase)}${GREEN}[✓]${RESET} ${PHASE_DONE[phase]}${extra}`);
    },
    onPhaseFail(phase, message) {
      anyFail = true;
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
      err(
        `${SECTION_INDENT}${GREEN}[✓]${RESET} Update complete ${DIM}—${RESET} ${result.files.length} file${result.files.length === 1 ? "" : "s"}${time}`,
      );
      err(`${SECTION_INDENT}${DIM}Source${RESET}     ${result.repo}@${result.branch}`);
      err(`${SECTION_INDENT}${DIM}Dest${RESET}       ${result.destDir}`);
      err(`${SECTION_INDENT}${DIM}Active${RESET}     ${result.activePolicyDir}`);
    },
  };
}