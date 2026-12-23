import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import {
  loadPackMeta,
  loadPolicyPack,
  listPolicyPackIdsForDisplay,
} from "../policy/load.js";
import type { PolicyRule } from "../types.js";
import { formatCliBannerBlock, printCliBanner } from "./banner.js";
import { createPolicyUpdateStepReporter } from "./policy-update-ui.js";
import {
  POLICY_UPSTREAM_BRANCH,
  POLICY_UPSTREAM_REPO,
  syncPolicyFromGitHub,
} from "../policy/sync-from-github.js";
import { defaultPolicyConfigPath, getDefaultPolicyPack, setDefaultPolicyPack } from "./policy-config.js";

export function policyUsage(): void {
  console.log(`${formatCliBannerBlock("policy")}Usage:
  yang-pqc policy [options]

Options:
  --list            List policy packs (rule counts and merge)
  --show <pack>     Rules for one pack
  --set-policy [pack]   Default pack when scan omits --policy (menu if omitted)
  --update          Sync policy via policy.manifest on github.com/${POLICY_UPSTREAM_REPO} (${POLICY_UPSTREAM_BRANCH}; commit-pinned raw URLs)
  --json            Machine-readable output
  -h, --help        Help
`);
}

export async function runPolicyUpdate(json: boolean): Promise<void> {
  const stepReporter = json ? undefined : createPolicyUpdateStepReporter();
  const startedAtMs = Date.now();
  if (!json) printCliBanner("policy", "stderr");

  try {
    const result = await syncPolicyFromGitHub({ hooks: stepReporter?.hooks });
    if (json) {
      console.log(
        JSON.stringify(
          {
            repo: result.repo,
            branch: result.branch,
            commit: result.commit,
            dest: result.destDir,
            file_count: result.files.length,
            files: result.files,
            active_policy_dir: result.activePolicyDir,
            unchanged: result.unchanged,
          },
          null,
          2,
        ),
      );
      return;
    }
    stepReporter!.printResult(result, startedAtMs);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (json) {
      console.log(JSON.stringify({ error: message }, null, 2));
    } else if (!stepReporter?.failed()) {
      console.error(message);
    }
    process.exitCode = 1;
  }
}

function printPolicySetResult(packId: string): void {
  console.log(`Default policy pack: ${packId}`);
  console.log(`Saved: ${defaultPolicyConfigPath()}`);
}

export function runPolicySetDefault(packId: string, json: boolean): void {
  setDefaultPolicyPack(packId);
  if (json) {
    console.log(
      JSON.stringify(
        {
          default_policy_pack: packId,
          config: defaultPolicyConfigPath(),
        },
        null,
        2,
      ),
    );
    return;
  }
  printCliBanner("policy");
  printPolicySetResult(packId);
}

export async function runPolicySetPolicyInteractive(json: boolean): Promise<void> {
  const ids = listPolicyPackIdsForDisplay();
  const current = getDefaultPolicyPack();
  const choices = ids.map((id) => ({
    id,
    rules: loadPolicyPack(id).rules.length,
    current: id === current,
  }));

  if (json) {
    console.log(
      JSON.stringify(
        {
          current_default: current,
          packs: choices,
          hint: "yang-pqc policy --set-policy <pack>",
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
    return;
  }

  if (!input.isTTY) {
    printCliBanner("policy");
    console.error("Pass a pack id in non-interactive mode, e.g. yang-pqc policy --set-policy yyng-default\n");
    for (const c of choices) {
      const mark = c.current ? " *" : "";
      console.error(`  ${c.id}  (${c.rules} rules)${mark}`);
    }
    process.exitCode = 1;
    return;
  }

  printCliBanner("policy");
  console.log(`Current default: ${current}\n`);
  for (let i = 0; i < choices.length; i++) {
    const c = choices[i]!;
    const cur = c.current ? "  ← current" : "";
    console.log(`  ${String(i + 1).padStart(2)}) ${c.id.padEnd(22)} ${String(c.rules).padStart(2)} rules${cur}`);
  }
  console.log("");

  const rl = createInterface({ input, output });
  try {
    const answer = (await rl.question("Number or pack id (Enter to cancel): ")).trim();
    if (!answer) {
      process.exitCode = 1;
      return;
    }
    let packId: string | undefined;
    const n = Number(answer);
    if (Number.isInteger(n) && n >= 1 && n <= choices.length) {
      packId = choices[n - 1]!.id;
    } else if (ids.includes(answer)) {
      packId = answer;
    } else {
      console.error(`Invalid choice: ${answer}`);
      process.exitCode = 1;
      return;
    }
    setDefaultPolicyPack(packId);
    console.log("");
    printPolicySetResult(packId);
  } finally {
    rl.close();
  }
}

export function runPolicyList(json: boolean): void {
  const ids = listPolicyPackIdsForDisplay();
  const rows = ids.map((id) => {
    const { rules } = loadPolicyPack(id);
    const meta = loadPackMeta(id);
    return {
      id,
      version: meta.version,
      includes: meta.includes.map((f) => f.replace(/\.yaml$/, "")),
      rule_count: rules.length,
      is_default_pack: id === getDefaultPolicyPack(),
    };
  });

  if (json) {
    console.log(JSON.stringify({ packs: rows }, null, 2));
    return;
  }

  printCliBanner("policy");

  const tableRows = rows.map((r) => ({
    id: r.id,
    version: String(r.version),
    rules: String(r.rule_count),
    default: r.is_default_pack ? "x" : "",
  }));

  console.log(
    formatAsciiTable(
      [
        { key: "id", header: "id", minWidth: 4 },
        { key: "version", header: "ver", minWidth: 3 },
        { key: "rules", header: "rules", minWidth: 5 },
        { key: "default", header: "default", minWidth: 7 },
      ],
      tableRows,
    ),
  );
}

function formatIncludes(packId: string): string {
  const { includes } = loadPackMeta(packId);
  if (!includes.length) return "—";
  return includes.map((f) => f.replace(/\.yaml$/, "")).join(" + ");
}

export function runPolicyShow(packId: string, json: boolean): void {
  const { packId: id, rules } = loadPolicyPack(packId);
  const includes = formatIncludes(id);

  if (json) {
    console.log(
      JSON.stringify(
        {
          pack: id,
          version: loadPackMeta(id).version,
          includes: loadPackMeta(id).includes,
          rule_count: rules.length,
          rules,
        },
        null,
        2,
      ),
    );
    return;
  }

  printCliBanner("policy");

  console.log(`Pack: ${id}  (${rules.length} rules)`);
  if (includes !== "—") console.log(`Merge: ${includes}`);
  console.log("");

  const sorted = [...rules].sort((a, b) => a.id.localeCompare(b.id));
  const rows = sorted.map((r) => {
    const rec = r.recommend.length ? r.recommend.join(", ") : "—";
    const allow = r.allowlist_tags?.length ? r.allowlist_tags.join(", ") : "";
    return {
      id: r.id,
      priority: r.priority,
      category: r.category,
      post_quantum: r.post_quantum,
      severity: r.severity,
      recommend: rec,
      allowlist: allow || "—",
    };
  });

  console.log(
    formatAsciiTable(
      [
        { key: "id", header: "rule_id", minWidth: 10 },
        { key: "priority", header: "priority", minWidth: 3 },
        { key: "category", header: "category", minWidth: 8 },
        { key: "post_quantum", header: "post_quantum", minWidth: 12 },
        { key: "severity", header: "severity", minWidth: 8 },
        { key: "recommend", header: "recommend", minWidth: 12, maxWidth: 36 },
        { key: "allowlist", header: "allowlist", minWidth: 6, maxWidth: 24 },
      ],
      rows,
    ),
  );
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function formatAsciiTable(
  cols: { key: string; header: string; minWidth: number; maxWidth?: number }[],
  rows: Record<string, string>[],
): string {
  const widths = cols.map((c) => {
    const cellMax = c.maxWidth ?? 80;
    let w = c.header.length;
    for (const row of rows) {
      const cell = clip(String(row[c.key] ?? ""), cellMax);
      w = Math.max(w, cell.length, c.minWidth);
    }
    return Math.min(w, cellMax);
  });

  const pad = (s: string, i: number) => {
    const max = cols[i]!.maxWidth ?? 80;
    return clip(s, max).padEnd(widths[i]!);
  };

  const sep = `+-${widths.map((w) => "-".repeat(w)).join("-+-")}-+`;
  const line = (cells: string[]) =>
    `| ${cells.map((cell, i) => pad(cell, i)).join(" | ")} |`;

  const out: string[] = [sep, line(cols.map((c) => c.header)), sep];
  for (const row of rows) {
    out.push(line(cols.map((c) => String(row[c.key] ?? ""))));
  }
  out.push(sep);
  return out.join("\n");
}