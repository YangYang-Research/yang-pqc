/** User-visible scan import version within a project scan series. */
export function scanVersionLabel(version: number): string {
  const v = Number.isFinite(version) && version > 0 ? Math.floor(version) : 1;
  return `v${v}`;
}