import { CIRCLE_CATEGORY, publicTopicUrl } from "../sources/circle.js";
import { SUPPORT_CATEGORY_IDS, categoryName } from "../sources/categories.js";
import { getSourceStates } from "../store/sourceState.js";
import { recentThreads, waitingThreads } from "../store/threads.js";
import { incidentsSince } from "../store/incidents.js";
import { buildBursts } from "../incidents/view.js";
import type { Db, ThreadRecord } from "../store/types.js";
import { buildModules } from "./modules.js";
import type { NowView, ThreadView } from "./types.js";

const HOUR_MS = 3600_000;

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

export function toThreadView(r: ThreadRecord, forumBase: string, now: Date): ThreadView {
  return {
    id: r.id,
    title: r.title,
    url: publicTopicUrl(forumBase, r.slug, r.id, r.categoryId),
    categoryId: r.categoryId,
    category: r.categoryId === CIRCLE_CATEGORY ? "Circle · Ask the community" : categoryName(r.categoryId),
    createdAt: r.createdAt,
    postsCount: r.postsCount,
    hoursWithoutStaff: r.hasStaffReply ? null : round((now.getTime() - Date.parse(r.createdAt)) / HOUR_MS, 1),
    enrichment: r.enrichment,
  };
}

export function buildNow(db: Db, forumBase: string, now: Date): NowView {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const iso = (ms: number) => new Date(ms).toISOString();

  const recent24 = recentThreads(db, { limit: 100000, sinceIso: iso(nowMs - 24 * HOUR_MS) });
  const grokHits = recent24.filter((t) => /grok/i.test(t.title) || t.enrichment?.area === "Grok Bot").length;
  const grokShare24h = recent24.length === 0 ? 0 : round(grokHits / recent24.length, 2);

  const recent2 = recentThreads(db, { limit: 100000, sinceIso: iso(nowMs - 2 * HOUR_MS) });
  const areaCounts = new Map<string, number>();
  for (const t of recent2) {
    if (!t.enrichment) continue;
    areaCounts.set(t.enrichment.area, (areaCounts.get(t.enrichment.area) ?? 0) + 1);
  }
  let topArea2h: NowView["topArea2h"] = null;
  for (const [area, count] of areaCounts) {
    if (
      !topArea2h ||
      count > topArea2h.count ||
      (count === topArea2h.count && area.localeCompare(topArea2h.area) < 0)
    ) {
      topArea2h = { area, count };
    }
  }

  // Only support categories count as "waiting on staff": a showcase or event post isn't owed a reply.
  const waiting = waitingThreads(db, { minHours: 4, nowIso, categoryIds: SUPPORT_CATEGORY_IDS });
  const incidents = incidentsSince(db, iso(nowMs - 48 * HOUR_MS));

  // 48 hourly buckets, oldest first, the last one starting at the current UTC hour.
  const currentHourMs = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const firstBucketMs = currentHourMs - 47 * HOUR_MS;
  const buckets = new Map<string, number>();
  for (let i = 0; i < 48; i++) buckets.set(iso(firstBucketMs + i * HOUR_MS), 0);
  for (const t of recentThreads(db, { limit: 100000, sinceIso: iso(firstBucketMs) })) {
    const key = iso(Math.floor(Date.parse(t.createdAt) / HOUR_MS) * HOUR_MS);
    if (buckets.has(key)) buckets.set(key, buckets.get(key)! + 1);
  }

  return {
    generatedAt: nowIso,
    sources: getSourceStates(db),
    stats: {
      threads24h: recent24.length,
      waiting4h: waiting.length,
      activeIncidents: incidents.filter((i) => i.resolvedAt === null).length,
      grokShare24h,
    },
    topArea2h,
    volume: [...buckets].map(([hour, count]) => ({ hour, count })),
    incidents,
    waiting: waiting.slice(0, 5).map((t) => toThreadView(t, forumBase, now)),
    bursts: buildBursts(db, forumBase, now, iso(nowMs - 48 * HOUR_MS)),
    modules: buildModules(db, forumBase, now),
  };
}
