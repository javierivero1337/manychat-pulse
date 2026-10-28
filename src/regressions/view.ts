import { toThreadView } from "../api/now.js";
import type { RegressionsView, RegressionView } from "../api/types.js";
import { bugsWithVersionSince } from "../store/threads.js";
import type { Db, ThreadRecord } from "../store/types.js";
import { REGRESSION_DAYS, REGRESSION_MIN_PREVIOUS, REGRESSION_MIN_THREADS, REGRESSION_RATIO } from "./params.js";
import { parseVersion } from "./version.js";

const DAY_MS = 86_400_000;
const SAMPLES = 5;
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const days = (ms: number) => Math.max(1, ms / DAY_MS);

/**
 * Bug reports per day for the newest release line of each (area, major), against the line before it, over the last
 * REGRESSION_DAYS. The previous line's rate only counts its reports before the newer line appeared, so users moving
 * to the new version don't make the old one look healthier. Reported threads, not installs.
 */
export function buildRegressions(db: Db, forumBase: string, now: Date): RegressionsView {
  const nowMs = now.getTime();
  const threads = bugsWithVersionSince(db, new Date(nowMs - REGRESSION_DAYS * DAY_MS).toISOString());
  let unparsed = 0;
  // area → major → minor → threads (oldest first, as the query returns them)
  const groups = new Map<string, Map<number, Map<number, ThreadRecord[]>>>();
  for (const t of threads) {
    const e = t.enrichment!;
    const v = parseVersion(e.appVersion!);
    if (!v) {
      unparsed++;
      continue;
    }
    const byMajor = groups.get(e.area) ?? new Map<number, Map<number, ThreadRecord[]>>();
    groups.set(e.area, byMajor);
    const byMinor = byMajor.get(v.major) ?? new Map<number, ThreadRecord[]>();
    byMajor.set(v.major, byMinor);
    byMinor.set(v.minor, [...(byMinor.get(v.minor) ?? []), t]);
  }

  const rows: RegressionView[] = [];
  for (const [area, byMajor] of groups) {
    for (const [major, byMinor] of byMajor) {
      const minors = [...byMinor.keys()].sort((a, b) => b - a);
      const latest = byMinor.get(minors[0]!)!;
      if (latest.length < 2) continue;
      const firstSeenMs = Date.parse(latest[0]!.createdAt);
      const rate = latest.length / days(nowMs - firstSeenMs);
      const prevMinor = minors[1];
      const prev = prevMinor === undefined ? [] : byMinor.get(prevMinor)!.filter((t) => Date.parse(t.createdAt) < firstSeenMs);
      const previousRate = prev.length ? prev.length / days(firstSeenMs - Date.parse(prev[0]!.createdAt)) : null;
      const ratio = previousRate ? round(rate / previousRate, 1) : null;
      rows.push({
        area,
        major,
        line: `${major}.${minors[0]}`,
        previous: prevMinor === undefined ? null : `${major}.${prevMinor}`,
        threads: latest.length,
        previousThreads: prev.length,
        rate: round(rate, 2),
        previousRate: previousRate === null ? null : round(previousRate, 2),
        ratio,
        flagged:
          latest.length >= REGRESSION_MIN_THREADS && prev.length >= REGRESSION_MIN_PREVIOUS && ratio !== null && ratio >= REGRESSION_RATIO,
        firstSeenAt: latest[0]!.createdAt,
        samples: latest.slice(-SAMPLES).reverse().map((t) => toThreadView(t, forumBase, now)),
      });
    }
  }
  rows.sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.threads - a.threads);
  return { generatedAt: now.toISOString(), windowDays: REGRESSION_DAYS, flagged: rows.filter((r) => r.flagged).length, unparsed, rows };
}
