/** Cap interactive findings table rows so terminal scrollback keeps banner + scan phases visible. */

const TTY_DEFAULT_MAX = 60;

export function defaultFindingsTableMaxRows(): number {
  if (!process.stderr.isTTY) return Number.POSITIVE_INFINITY;
  return TTY_DEFAULT_MAX;
}