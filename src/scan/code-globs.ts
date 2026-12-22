/**
 * Step 1 (ripgrep / code route) — source code only.
 */
export const SOURCE_CODE_EXTENSIONS = new Set(
  [
    "ts",
    "tsx",
    "js",
    "jsx",
    "mjs",
    "cjs",
    "go",
    "rs",
    "py",
    "java",
    "kt",
    "kts",
    "swift",
    "m",
    "mm",
    "dart",
    "c",
    "h",
    "cpp",
    "hpp",
    "cc",
    "cxx",
    "cs",
    "rb",
    "php",
    "sh",
    "bash",
    "vue",
    "svelte",
  ].map((e) => e.toLowerCase()),
);

export const SOURCE_CODE_SCAN_GLOB =
  `**/*.{${[...SOURCE_CODE_EXTENSIONS].join(",")}}`;

export function isSourceCodeFileName(name: string): boolean {
  const i = name.lastIndexOf(".");
  if (i < 0) return false;
  return SOURCE_CODE_EXTENSIONS.has(name.slice(i + 1).toLowerCase());
}