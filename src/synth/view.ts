import { countAreas, matchesQuery, PAGE_WINDOWS, WINDOW_MS, type ListFilter } from "../api/filters.js";
import type { CitedDocView, DocsGapsView, DocsGapView, SynthView } from "../api/types.js";
import { clusterThreads, clustersOfKindActiveSince } from "../store/clusters.js";
import { getSourceStates } from "../store/sourceState.js";
import { getSynth } from "../store/synth.js";
import type { ClusterKind, ClusterRow, Db, Verdict } from "../store/types.js";
import { SYNTH_MIN_THREADS } from "./params.js";
import { docUrl } from "./retrieve.js";

const DAY_MS = 86_400_000;
const VERDICT_ORDER: Record<Verdict, number> = { missing: 0, stale: 1, covered: 2 };

function cited(db: Db, paths: string[]): CitedDocView[] {
  const title = db.prepare("SELECT title FROM docs WHERE path = ?");
  return paths.flatMap((p) => {
    const r = title.get(p) as { title: string } | undefined;
    return r ? [{ title: r.title, url: docUrl(p) }] : [];
  });
}

function kindOf(db: Db, clusterId: number): ClusterKind {
  const r = db.prepare("SELECT kind FROM clusters WHERE id = ?").get(clusterId) as { kind: ClusterKind } | undefined;
  return r?.kind ?? "issue";
}

/** The cluster's Opus breakdown, or null unless one succeeded. Cited docs no longer in the docs table are skipped. */
export function synthView(db: Db, clusterId: number): SynthView | null {
  const s = getSynth(db, clusterId);
  if (!s || s.status !== "ok" || !s.label || !s.verdict) return null;
  return {
    kind: kindOf(db, clusterId),
    label: s.label,
    summary: s.summary ?? "",
    verdict: s.verdict,
    reason: s.reason ?? "",
    cited: cited(db, s.citedPaths),
    article: s.article,
    reply: s.reply ?? "",
    createdAt: s.attemptedAt,
    threadCountAt: s.threadCountAt,
  };
}

/** The synth label when there is one, else `fallback` (the representative thread's title). */
export function clusterLabel(db: Db, clusterId: number, fallback: string): string {
  const s = getSynth(db, clusterId);
  return s?.status === "ok" && s.label ? s.label : fallback;
}

/** Size × recency: halves every week since the cluster's newest thread. */
function gapScore(c: ClusterRow, nowMs: number): number {
  const days = Math.max(0, (nowMs - Date.parse(c.lastThreadAt)) / DAY_MS);
  return Math.round(c.threadCount * 0.5 ** (days / 7) * 100) / 100;
}

/** The /docs-gaps page: every issue cluster active in the filter's window with a breakdown, missing first, then stale, then covered. */
export function buildDocsGaps(db: Db, now: Date, filter: ListFilter): DocsGapsView {
  const nowMs = now.getTime();
  const sinceIso = new Date(nowMs - WINDOW_MS[filter.window]).toISOString();
  const active = clustersOfKindActiveSince(db, "issue", sinceIso);
  const counts = { missing: 0, stale: 0, covered: 0, pending: 0 };
  const breakdowns: DocsGapView[] = [];
  for (const c of active) {
    const s = synthView(db, c.id);
    if (!s) {
      // Pending ignores q, but the area filter still applies to it.
      if (c.threadCount >= SYNTH_MIN_THREADS && (!filter.area || c.area === filter.area)) counts.pending++;
      continue;
    }
    breakdowns.push({
      clusterId: c.id,
      label: s.label,
      area: c.area,
      threadCount: c.threadCount,
      lastThreadAt: c.lastThreadAt,
      verdict: s.verdict,
      reason: s.reason,
      cited: s.cited,
      hasArticle: !!s.article,
      score: gapScore(c, nowMs),
    });
  }
  const byQuery = breakdowns.filter(
    (g) => !filter.q || matchesQuery(filter.q, [g.label, ...clusterThreads(db, g.clusterId).map((t) => t.title)]),
  );
  const areaCounts = countAreas(byQuery, (g) => g.area);
  const gaps = filter.area ? byQuery.filter((g) => g.area === filter.area) : byQuery;
  for (const g of gaps) counts[g.verdict]++;
  gaps.sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict] || b.score - a.score);
  const latest = db.prepare("SELECT max(attempted_at) AS at FROM cluster_synth WHERE status = 'ok'").get() as { at: string | null };
  const freshness = {
    synthOkAt: getSourceStates(db).find((s) => s.source === "synth")?.lastOkAt ?? null,
    latestBreakdownAt: latest.at,
  };
  return {
    generatedAt: now.toISOString(),
    counts,
    freshness,
    gaps,
    filter,
    windows: PAGE_WINDOWS["docs-gaps"],
    areaCounts,
  };
}
