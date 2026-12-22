/** Map source extension → tree-sitter-wasms grammar id. */
const EXT_GRAMMAR: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  go: "go",
  rs: "rust",
  py: "python",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  swift: "swift",
  m: "objc",
  mm: "objc",
  dart: "dart",
  c: "c",
  h: "c",
  cpp: "cpp",
  hpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  cs: "c_sharp",
  rb: "ruby",
  php: "php",
  sh: "bash",
  bash: "bash",
  vue: "vue",
  svelte: "javascript",
};

export function grammarIdForFileName(name: string): string | null {
  const i = name.lastIndexOf(".");
  if (i < 0) return null;
  return EXT_GRAMMAR[name.slice(i + 1).toLowerCase()] ?? null;
}

export function wasmFileForGrammar(grammarId: string): string {
  return `tree-sitter-${grammarId}.wasm`;
}
