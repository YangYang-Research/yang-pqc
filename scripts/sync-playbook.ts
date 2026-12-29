#!/usr/bin/env node
/**
 * Regenerate policy/playbook.yaml so every yyng-default rule (+ synthetic probe rules) has an entry.
 * Preserves manually authored entries when re-run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { bundledPolicyDir } from "../src/paths.js";
import { loadPolicyPack } from "../src/policy/load.js";
import type { PlaybookRef } from "../src/types.js";
import { mergePlaybookCatalog } from "../src/policy/playbook-templates.js";

const policyRoot = bundledPolicyDir();
const playbookPath = join(policyRoot, "playbook.yaml");

const prev = parse(readFileSync(playbookPath, "utf8")) as {
  version?: number;
  entries?: Record<string, PlaybookRef>;
};

process.env.YANG_PQC_POLICY_DIR = policyRoot;
const { rules } = loadPolicyPack("yyng-default");
const entries = mergePlaybookCatalog(rules, prev.entries ?? {});

const doc = {
  version: 1,
  entries,
};

writeFileSync(playbookPath, stringify(doc, { lineWidth: 120, sortKeys: false }));
console.log(`Wrote ${Object.keys(entries).length} playbook entries to ${playbookPath}`);