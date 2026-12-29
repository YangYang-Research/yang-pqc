/** Project ids: UUID v4 (new) or legacy 32-char hex. */
export const PROJECT_ID_PATTERN =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|[a-f0-9]{32})$/i;

export const SCAN_ID_PATTERN = PROJECT_ID_PATTERN;

export function projectDetailPath(projectId: string): string {
  return `/projects/${projectId}`;
}

export function scanDetailPath(projectId: string, scanId: string): string {
  return `/projects/${projectId}/scan/${scanId}`;
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

export function projectIdFromPathname(pathname: string): string | null {
  const path = normalizePath(pathname);
  const match = path.match(/^\/projects\/([^/]+)$/);
  if (!match) return null;
  const id = match[1]!;
  return PROJECT_ID_PATTERN.test(id) ? id : null;
}

export function scanRouteFromPathname(pathname: string): {
  projectId: string;
  scanId: string;
} | null {
  const path = normalizePath(pathname);
  const match = path.match(/^\/projects\/([^/]+)\/scan\/([^/]+)$/);
  if (!match) return null;
  const projectId = match[1]!;
  const scanId = match[2]!;
  if (!PROJECT_ID_PATTERN.test(projectId) || !SCAN_ID_PATTERN.test(scanId)) {
    return null;
  }
  return { projectId, scanId };
}

/** Project id from `/projects/:id` or `/projects/:id/scan/:scanId`. */
export function projectIdFromRoute(pathname: string): string | null {
  return scanRouteFromPathname(pathname)?.projectId ?? projectIdFromPathname(pathname);
}