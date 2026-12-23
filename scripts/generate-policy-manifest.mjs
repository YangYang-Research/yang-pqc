#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPolicyManifest,
  POLICY_MANIFEST_FILENAME,
  renderPolicyManifest,
} from "../dist/policy/manifest.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const policyRoot = join(root, "policy");
const manifest = buildPolicyManifest(policyRoot);
const outPath = join(policyRoot, POLICY_MANIFEST_FILENAME);
writeFileSync(outPath, renderPolicyManifest(manifest));
console.log(`Wrote ${outPath} (${manifest.files.length} files)`);