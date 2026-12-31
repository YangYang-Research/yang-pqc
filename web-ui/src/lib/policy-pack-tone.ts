import type { CSSProperties } from "react";

type PolicySwatch = { border: string; bg: string; text: string };

const SWATCHES: PolicySwatch[] = [
  { border: "#90caf9", bg: "#e3f2fd", text: "#0d47a1" },
  { border: "#80cbc4", bg: "#e0f2f1", text: "#00695c" },
  { border: "#a5d6a7", bg: "#e8f5e9", text: "#2e7d32" },
  { border: "#fff176", bg: "#fffde7", text: "#f57f17" },
  { border: "#ffcc80", bg: "#fff3e0", text: "#e65100" },
  { border: "#f48fb1", bg: "#fce4ec", text: "#c2185b" },
  { border: "#ce93d8", bg: "#f3e5f5", text: "#6a1b9a" },
  { border: "#b39ddb", bg: "#ede7f6", text: "#4527a0" },
  { border: "#9fa8da", bg: "#e8eaf6", text: "#283593" },
  { border: "#bcaaa4", bg: "#efebe9", text: "#4e342e" },
];

/** Stable accent per pack id (known packs get fixed colors). */
const KNOWN: Record<string, PolicySwatch> = {
  "yyng-default": SWATCHES[0]!,
  "yyng-pqc-compliance": SWATCHES[1]!,
  "yyng-lib-crypto": SWATCHES[2]!,
  "mozilla-intermediate-tls": SWATCHES[8]!,
  "pci-dss-crypto": SWATCHES[5]!,
  "cnsa-2.0": SWATCHES[7]!,
};

function hashPackId(pack: string): number {
  let h = 0;
  for (let i = 0; i < pack.length; i++) {
    h = Math.imul(31, h) + pack.charCodeAt(i);
    h >>>= 0;
  }
  return h;
}

function swatchForPack(pack: string): PolicySwatch {
  const key = pack.trim().toLowerCase();
  if (!key) return { border: "#e0e0e0", bg: "#fafafa", text: "#616161" };
  return KNOWN[key] ?? SWATCHES[hashPackId(key) % SWATCHES.length]!;
}

function badgeStyleFromSwatch(p: PolicySwatch): CSSProperties {
  return {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: p.border,
    backgroundColor: p.bg,
    color: p.text,
  };
}

/** v1 anchor in scan series timeline. */
const SERIES_ROOT_SWATCH: PolicySwatch = {
  border: "#5c6bc0",
  bg: "#e8eaf6",
  text: "#283593",
};

export function policyPackBadgeStyle(pack: string): CSSProperties {
  return badgeStyleFromSwatch(swatchForPack(pack));
}

export function scanSeriesRootBadgeStyle(): CSSProperties {
  return badgeStyleFromSwatch(SERIES_ROOT_SWATCH);
}