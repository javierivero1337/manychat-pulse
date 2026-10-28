import { parseTopicDetail, parseTopicList } from "../sources/forum.js";
import type { Fetcher } from "../sources/fetcher.js";
import { backfillMissingDetail, getBackfill, setBackfill } from "../store/backfill.js";
import { markError, markOk } from "../store/sourceState.js";
import { upsertPosts, upsertThread } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { BACKFILL_DAYS, BACKFILL_DETAILS, FEATURE_CATEGORY_ID } from "./params.js";

const DAY_MS = 86_400_000;
/** Threads newer than this are the live forum poll's detail backlog, not the backfill's. */
const LIVE_BACKLOG_DAYS = 7;

/**
 * One backfill step for the Feature requests category: read the next list page (ordered by creation, newest first)
 * until it reaches past BACKFILL_DAYS, then fetch details for older threads that have none. Resumable: the page
 * cursor lives in `backfill_state`. A failed list page keeps the cursor and marks `backfill` errored.
 */
export async function backfillStep(
  db: Db,
  fetch: Fetcher,
  base: string,
  now: Date,
): Promise<{ listed: number; fetched: number; done: boolean }> {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const cutoffMs = nowMs - BACKFILL_DAYS * DAY_MS;
  let { nextPage, doneAt } = getBackfill(db, FEATURE_CATEGORY_ID);
  let listed = 0;

  if (!doneAt) {
    let json: unknown;
    try {
      const res = await fetch(`${base}/c/${FEATURE_CATEGORY_ID}.json?order=created&page=${nextPage}`);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      json = JSON.parse(res.text);
    } catch (err) {
      markError(db, "backfill", err instanceof Error ? err.message : String(err), nowIso);
      return { listed: 0, fetched: 0, done: false };
    }
    const topics = parseTopicList(json).filter((t) => t.categoryId === FEATURE_CATEGORY_ID);
    for (const t of topics) {
      if (Date.parse(t.createdAt) >= cutoffMs) upsertThread(db, { ...t, fetchedAt: nowIso });
    }
    listed = topics.length;
    const more = !!(json as { topic_list?: { more_topics_url?: string } })?.topic_list?.more_topics_url;
    const oldest = topics.length ? Math.min(...topics.map((t) => Date.parse(t.createdAt))) : -Infinity;
    if (!more || oldest < cutoffMs) doneAt = nowIso;
    else nextPage++;
    setBackfill(db, FEATURE_CATEGORY_ID, nextPage, doneAt);
  }

  const ids = backfillMissingDetail(
    db,
    FEATURE_CATEGORY_ID,
    new Date(cutoffMs).toISOString(),
    new Date(nowMs - LIVE_BACKLOG_DAYS * DAY_MS).toISOString(),
    BACKFILL_DETAILS,
  );
  let fetched = 0;
  for (const id of ids) {
    try {
      const res = await fetch(`${base}/t/${id}.json`);
      if (res.status !== 200) continue;
      const { thread, posts } = parseTopicDetail(JSON.parse(res.text));
      upsertThread(db, thread);
      upsertPosts(db, posts);
      fetched++;
    } catch {
      // one bad detail must not stop the rest; it stays missing and is retried next run
    }
  }

  markOk(db, "backfill", nowIso);
  return { listed, fetched, done: doneAt !== null };
}
