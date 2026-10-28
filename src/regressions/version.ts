const SEMVER = /^v?(\d+)\.(\d+)(?:\.\d+)?(?:[-+ ].*)?$/;

/** `3.27.12` → {3, 27}. Date builds (`2026.10.22-…`) and anything else → null. */
export function parseVersion(v: string): { major: number; minor: number } | null {
  const m = SEMVER.exec(v.trim());
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  if (major >= 1000) return null;
  return { major, minor };
}

/** The release line a version belongs to, e.g. `"3.27"`. */
export function lineOf(v: string): string | null {
  const p = parseVersion(v);
  return p ? `${p.major}.${p.minor}` : null;
}
