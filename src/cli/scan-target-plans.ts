import { basename, extname, resolve } from "node:path";
import { parseGitScanSource } from "../scan/git-clone.js";
import { resolveSshUrls, tlsUrlsOnly } from "../scan/remote-urls.js";
import { reportTargetFromScanInput } from "./auto-report.js";

export interface ScanTargetPlan {
  filesystemScan: boolean;
  root: string;
  gitSource?: string;
  tlsUrls?: string[];
  sshUrls?: string[];
  tlsLogPath?: string;
  auditLocalKeys?: boolean;
  reportUrl: string | null;
  reportTargetSlug: string;
}

/** One filesystem/git target and each remote probe flag is its own scan report. */
export function buildScanTargetPlans(input: {
  scanPath?: string;
  gitSource?: string;
  urlInputs: string[];
  tlsLogPath?: string;
  auditLocalKeys?: boolean;
  cwd?: string;
}): ScanTargetPlan[] {
  const cwd = input.cwd ?? process.cwd();
  const plans: ScanTargetPlan[] = [];

  if (input.gitSource) {
    const { repo } = parseGitScanSource(input.gitSource);
    plans.push({
      filesystemScan: true,
      root: resolve(input.scanPath ?? cwd),
      gitSource: input.gitSource,
      reportUrl: null,
      reportTargetSlug: reportTargetFromScanInput({ gitRepoName: repo }),
    });
  } else if (input.scanPath) {
    const root = resolve(input.scanPath);
    plans.push({
      filesystemScan: true,
      root,
      reportUrl: null,
      reportTargetSlug: reportTargetFromScanInput({ scanRootBasename: basename(root) }),
    });
  }

  for (const raw of input.urlInputs) {
    const url = raw.trim();
    if (!url) continue;
    const tls = tlsUrlsOnly([url]);
    const ssh = resolveSshUrls([url]);
    plans.push({
      filesystemScan: false,
      root: cwd,
      tlsUrls: tls.length ? tls : undefined,
      sshUrls: ssh.length ? ssh : undefined,
      reportUrl: url,
      reportTargetSlug: reportTargetFromScanInput({ tlsUrls: [url] }),
    });
  }

  if (input.tlsLogPath?.trim()) {
    const tlsLogPath = input.tlsLogPath.trim();
    plans.push({
      filesystemScan: false,
      root: cwd,
      tlsLogPath,
      reportUrl: tlsLogPath,
      reportTargetSlug: reportTargetFromScanInput({
        scanRootBasename: basename(tlsLogPath),
      }),
    });
  }

  if (input.auditLocalKeys) {
    plans.push({
      filesystemScan: false,
      root: cwd,
      auditLocalKeys: true,
      reportUrl: "~/.ssh (local audit)",
      reportTargetSlug: reportTargetFromScanInput({ scanRootBasename: "local-ssh" }),
    });
  }

  return plans;
}

export function outputPathForScanTarget(
  outputPath: string,
  targetSlug: string,
  targetCount: number,
): string {
  if (targetCount <= 1) return outputPath;
  const ext = extname(outputPath);
  const base = ext ? outputPath.slice(0, -ext.length) : outputPath;
  return `${base}-${targetSlug}${ext}`;
}