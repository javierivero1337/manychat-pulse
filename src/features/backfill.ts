import { parseTopicDetail, parseTopicList } from "../sources/forum.js";
import type { Fetcher } from "../sources/fetcher.js";
import { backfillMissingDetail, getBackfill, setBackfill } from "../store/backfill.js";
import { markError, markOk } from "../store/sourceState.js";
import { upsertPosts, upsertThread } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { BACKFILL_DETAILS, BACKFILL_TARGETS } from "./params.js";

const DAY_MS = 86_400_000;
/** Threads newer than this are the live forum poll's detail backlog, not the backfill's. */
const LIVE_BACKLOG_DAYS = 7;

type Target = { categoryId: number; days: number };

/**
 * One backfill step. It reads the next list page (ordered by creation, newest first) of the first target that isn't
 * done, until that category reaches past its days, then spends BACKFILL_DETAILS on threads of every target that have
 * no detail yet, in target order. Resumable: each category's page cursor lives in `backfill_state`. A failed list page
 * keeps the cursor and marks `backfill` errored. `done` means every target has been listed to its end.
 */
export async function backfillStep(
  db: Db,
  fetch: Fetcher,
  base: string,
  now: Date,
  targets: Target[] = BACKFILL_TARGETS,
): Promise<{ category: number | null; listed: number; fetched: number; done: boolean }> {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const target = targets.find((t) => getBackfill(db, t.categoryId).doneAt === null) ?? null;
  let listed = 0;

  if (target) {
    const cutoffMs = nowMs - target.days * DAY_MS;
    let { nextPage, doneAt } = getBackfill(db, target.categoryId);
    let json: unknown;
    try {
      const res = await fetch(`${base}/c/${target.categoryId}.json?order=created&page=${nextPage}`);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      json = JSON.parse(res.text);
    } catch (err) {
      markError(db, "backfill", err instanceof Error ? err.message : String(err), nowIso);
      return { category: target.categoryId, listed: 0, fetched: 0, done: false };
    }
    const topics = parseTopicList(json).filter((t) => t.categoryId === target.categoryId);
    for (const t of topics) {
      if (Date.parse(t.createdAt) >= cutoffMs) upsertThread(db, { ...t, fetchedAt: nowIso });
    }
    listed = topics.length;
    const more = !!(json as { topic_list?: { more_topics_url?: string } })?.topic_list?.more_topics_url;
    const oldest = topics.length ? Math.min(...topics.map((t) => Date.parse(t.createdAt))) : -Infinity;
    if (!more || oldest < cutoffMs) doneAt = nowIso;
    else nextPage++;
    setBackfill(db, target.categoryId, nextPage, doneAt);
  }

  const beforeIso = new Date(nowMs - LIVE_BACKLOG_DAYS * DAY_MS).toISOString();
  const ids: number[] = [];
  for (const t of targets) {
    if (ids.length >= BACKFILL_DETAILS) break;
    const sinceIso = new Date(nowMs - t.days * DAY_MS).toISOString();
    ids.push(...backfillMissingDetail(db, t.categoryId, sinceIso, beforeIso, BACKFILL_DETAILS - ids.length));
  }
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
  const done = targets.every((t) => getBackfill(db, t.categoryId).doneAt !== null);
  return { category: target?.categoryId ?? null, listed, fetched, done };
}
