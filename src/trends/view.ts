import type { TrendAreaView, TrendClusterView, TrendStatus, TrendsView } from "../api/types.js";
import { BACKFILL_TARGETS, FEATURE_CATEGORY_ID } from "../features/params.js";
import { SUPPORT_CATEGORY_IDS } from "../sources/categories.js";
import { getBackfill } from "../store/backfill.js";
import { clusterThreadsSince, clustersOfKindActiveSince } from "../store/clusters.js";
import { supportThreadsSince, threadById } from "../store/threads.js";
import type { Db, ThreadRecord } from "../store/types.js";
import { clusterLabel } from "../synth/view.js";
import {
  TREND_DAYS, TREND_FALL, TREND_MIN, TREND_QUIET, TREND_RISE, TREND_SHEET_CLUSTERS, TREND_TOP_CLUSTERS,
} from "./params.js";

const DAY_MS = 86_400_000;
const DAILY_DAYS = 14;

/** Sort order: new and rising, then steady, then falling. */
const rank = (s: TrendStatus) => (s === "new" || s === "rising" ? 0 : s === "steady" ? 1 : 2);

function statusOf(thisWeek: number, lastWeek: number): TrendStatus {
  if (lastWeek === 0 && thisWeek >= TREND_MIN) return "new";
  if (lastWeek > 0 && thisWeek >= TREND_MIN && thisWeek >= TREND_RISE * lastWeek) return "rising";
  if (lastWeek >= TREND_MIN && thisWeek <= TREND_FALL * lastWeek) return "falling";
  return "steady";
}

/**
 * Support threads per area this week against last week, with the area's issue clusters active this week. Areas quiet in
 * both weeks are listed by name only.
 */
export function buildTrends(db: Db, now: Date): TrendsView {
  const nowMs = now.getTime();
  const isoDaysAgo = (d: number) => new Date(nowMs - d * DAY_MS).toISOString();
  const weekStartMs = nowMs - TREND_DAYS * DAY_MS;
  const threads = supportThreadsSince(db, { sinceIso: isoDaysAgo(2 * TREND_DAYS), categoryIds: SUPPORT_CATEGORY_IDS });

  // area → threads (oldest first, as the query returns them)
  const byArea = new Map<string, ThreadRecord[]>();
  for (const t of threads) {
    const area = t.enrichment!.area;
    const list = byArea.get(area);
    if (list) list.push(t);
    else byArea.set(area, [t]);
  }

  const days: string[] = [];
  for (let i = DAILY_DAYS - 1; i >= 0; i--) days.push(new Date(nowMs - i * DAY_MS).toISOString().slice(0, 10));

  const rows: TrendAreaView[] = [];
  const quiet: string[] = [];
  const weekIso = isoDaysAgo(TREND_DAYS);
  const activeIssues = clustersOfKindActiveSince(db, "issue", weekIso);

  for (const [area, list] of byArea) {
    const thisWeek = list.filter((t) => Date.parse(t.createdAt) >= weekStartMs).length;
    const lastWeek = list.length - thisWeek;
    if (thisWeek < TREND_QUIET && lastWeek < TREND_QUIET) {
      quiet.push(area);
      continue;
    }

    const counts = new Map<string, number>();
    for (const t of list) {
      const day = new Date(Date.parse(t.createdAt)).toISOString().slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }

    const clusters: TrendClusterView[] = activeIssues
      .filter((c) => c.area === area)
      .map((c) => ({
        clusterId: c.id,
        label: clusterLabel(db, c.id, threadById(db, c.representativeThreadId)?.title ?? ""),
        thisWeek: clusterThreadsSince(db, c.id, weekIso),
      }))
      .filter((c) => c.thisWeek > 0)
      .sort((a, b) => b.thisWeek - a.thisWeek)
      .slice(0, TREND_SHEET_CLUSTERS);

    rows.push({
      area,
      status: statusOf(thisWeek, lastWeek),
      thisWeek,
      lastWeek,
      changePct: lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null,
      daily: days.map((day) => ({ day, count: counts.get(day) ?? 0 })),
      clusters: clusters.slice(0, TREND_TOP_CLUSTERS),
      moreClusters: clusters.slice(TREND_TOP_CLUSTERS),
    });
  }

  rows.sort((a, b) =>
    rank(a.status) - rank(b.status) || (a.status === "falling" ? b.lastWeek - a.lastWeek : b.thisWeek - a.thisWeek),
  );
  quiet.sort();

  // Until the support backfill has reached two weeks back, last week is partial: say from when the comparison runs.
  const backfilled = BACKFILL_TARGETS.filter((t) => t.categoryId !== FEATURE_CATEGORY_ID).every(
    (t) => getBackfill(db, t.categoryId).doneAt !== null,
  );
  const cats = SUPPORT_CATEGORY_IDS.map(() => "?").join(",");
  const oldest = db
    .prepare(`SELECT min(created_at) AS at FROM threads WHERE category_id IN (${cats}) AND created_at >= ?`)
    .get(...SUPPORT_CATEGORY_IDS, backfilled ? "" : isoDaysAgo(2 * TREND_DAYS)) as { at: string | null };

  return { generatedAt: now.toISOString(), historyFrom: oldest.at, rows, quiet };
}
