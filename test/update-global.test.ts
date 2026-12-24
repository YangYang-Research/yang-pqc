import assert from "node:assert/strict";
import { test } from "node:test";
import { isGlobalNpmInstall } from "../src/cli/update.js";

test("isGlobalNpmInstall matches Windows file URL against backslash npm root", () => {
  const url =
    "file:///C:/Users/me/AppData/Roaming/npm/node_modules/@yangyangxresearch/yang-pqc/dist/cli/update.js";
  assert.equal(
    isGlobalNpmInstall(url, "C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules"),
    true,
  );
  assert.equal(
    isGlobalNpmInstall(url, "c:/Users/me/AppData/Roaming/npm/node_modules"),
    true,
  );
});

test("isGlobalNpmInstall matches Unix global root and rejects local node_modules", () => {
  const globalUrl =
    "file:///usr/local/lib/node_modules/@yangyangxresearch/yang-pqc/dist/cli/update.js";
  assert.equal(isGlobalNpmInstall(globalUrl, "/usr/local/lib/node_modules"), true);

  const localUrl =
    "file:///Users/me/proj/node_modules/@yangyangxresearch/yang-pqc/dist/cli/update.js";
  assert.equal(isGlobalNpmInstall(localUrl, "/usr/local/lib/node_modules"), false);
  assert.equal(
    isGlobalNpmInstall(
      "file:///C:/proj/node_modules/@yangyangxresearch/yang-pqc/dist/cli/update.js",
      "C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules",
    ),
    false,
  );
});
