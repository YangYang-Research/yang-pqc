/** First 1-based line in a manifest that declares `packageName` (npm/go-style). */
export function findDependencyDeclarationLine(
  manifestText: string,
  manifestBasename: string,
  packageName: string,
): number | null {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lines = manifestText.split("\n");
  const patterns: RegExp[] = [];
  if (manifestBasename === "package.json") {
    patterns.push(new RegExp(`"${escaped}"\\s*:`));
  } else if (manifestBasename === "package-lock.json") {
    patterns.push(new RegExp(`"node_modules/${escaped}"\\s*:`));
    patterns.push(new RegExp(`"name"\\s*:\\s*"${escaped}"`));
  } else if (manifestBasename === "pnpm-lock.yaml" || manifestBasename === "yarn.lock") {
    patterns.push(new RegExp(`^\\s*${escaped}@`));
    patterns.push(new RegExp(`"${escaped}"`));
  } else if (manifestBasename === "go.mod") {
    patterns.push(new RegExp(`\\s${escaped}\\s`));
    patterns.push(new RegExp(`\\s${escaped}/`));
  } else if (manifestBasename === "Cargo.toml") {
    patterns.push(new RegExp(`^${escaped}\\s*=`));
    patterns.push(new RegExp(`"${escaped}"\\s*=`));
  } else {
    patterns.push(new RegExp(escaped));
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (patterns.some((re) => re.test(line))) return i + 1;
  }
  return null;
}

export function formatDependencyAlgorithm(
  cryptoRole: string | undefined,
  knownAlgorithms: string[] | undefined,
  posture: string,
): string {
  const role = cryptoRole ?? "dependency";
  const algs = knownAlgorithms?.length ? knownAlgorithms.join(", ") : "";
  const suffix = posture && posture !== "unknown" ? ` · ${posture}` : "";
  return algs ? `${role}: ${algs}${suffix}` : `${role}${suffix}`;
}

function normalizeDepRole(cryptoRole: string | undefined): string {
  const r = (cryptoRole ?? "unspecified").trim().toLowerCase();
  return r.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "unspecified";
}

function normalizeDepPosture(posture: string): string {
  const p = posture.trim().toLowerCase();
  if (p === "classical_only" || p === "hybrid_capable" || p === "unknown") return p;
  return "unknown";
}

/** Broad policy keys from catalog posture + crypto role (not per-package names). */
export function dependencyPolicyViolations(
  posture: string,
  cryptoRole: string | undefined,
  confidence: "catalog" | "heuristic",
): string[] {
  const role = normalizeDepRole(cryptoRole);
  if (confidence === "heuristic") {
    return [`yyng.deps.heuristic.${role}`];
  }
  const p = normalizeDepPosture(posture);
  return [`yyng.deps.${p}.${role}`];
}