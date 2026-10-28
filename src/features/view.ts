import type { FeatureRequestView, FeatureRequestsView } from "../api/types.js";
import { getBackfill } from "../store/backfill.js";
import { clusterLikes, clusterThreadsSince, clustersOfKindActiveSince } from "../store/clusters.js";
import { getSynth } from "../store/synth.js";
import { threadById } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { BACKFILL_DAYS, FEATURE_CATEGORY_ID, FEATURE_LIMIT, FEATURE_RECENT_DAYS } from "./params.js";

const DAY_MS = 86_400_000;

/** The Feature requests page: every feature cluster active in the backfill window, ranked by repeat asks, likes and recent asks. */
export function buildFeatureRequests(db: Db, forumBase: string, now: Date): FeatureRequestsView {
  const nowMs = now.getTime();
  const sinceIso = new Date(nowMs - BACKFILL_DAYS * DAY_MS).toISOString();
  const recentIso = new Date(nowMs - FEATURE_RECENT_DAYS * DAY_MS).toISOString();
  const rows: FeatureRequestView[] = clustersOfKindActiveSince(db, "feature", sinceIso).map((c) => {
    const s = getSynth(db, c.id);
    const ok = s?.status === "ok" && s.label ? s : null;
    const likes = clusterLikes(db, c.id);
    const recentThreads = clusterThreadsSince(db, c.id, recentIso);
    const score = c.threadCount + likes / 5 + 2 * recentThreads;
    return {
      clusterId: c.id,
      label: ok?.label ?? threadById(db, c.representativeThreadId)?.title ?? "",
      labeled: ok !== null,
      area: c.area,
      threadCount: c.threadCount,
      likes,
      recentThreads,
      lastThreadAt: c.lastThreadAt,
      verdict: (ok?.verdict ?? null) as "covered" | "missing" | null,
      score: Math.round(score * 10) / 10,
    };
  });
  rows.sort((a, b) => b.score - a.score || b.lastThreadAt.localeCompare(a.lastThreadAt));
  const oldest = db.prepare("SELECT min(created_at) AS at FROM threads WHERE category_id = ?").get(FEATURE_CATEGORY_ID) as { at: string | null };
  return {
    generatedAt: now.toISOString(),
    total: rows.length,
    repeated: rows.filter((r) => r.threadCount >= 2).length,
    historyFrom: oldest.at,
    backfillDone: getBackfill(db, FEATURE_CATEGORY_ID).doneAt !== null,
    rows: rows.slice(0, FEATURE_LIMIT),
  };
}
