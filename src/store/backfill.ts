import type { Db } from "./types.js";

/** Where the category backfill stands: the next list page to read, and when it reached the end. */
export function getBackfill(db: Db, categoryId: number): { nextPage: number; doneAt: string | null } {
  const r = db.prepare("SELECT next_page, done_at FROM backfill_state WHERE category_id = ?").get(categoryId) as
    | { next_page: number; done_at: string | null }
    | undefined;
  return r ? { nextPage: r.next_page, doneAt: r.done_at } : { nextPage: 0, doneAt: null };
}

export function setBackfill(db: Db, categoryId: number, nextPage: number, doneAt: string | null): void {
  db.prepare(
    `INSERT INTO backfill_state (category_id, next_page, done_at) VALUES (?, ?, ?)
     ON CONFLICT(category_id) DO UPDATE SET next_page = excluded.next_page, done_at = excluded.done_at`,
  ).run(categoryId, nextPage, doneAt);
}

/** Threads in the category created in [sinceIso, beforeIso) that never got their posts, newest first. */
export function backfillMissingDetail(db: Db, categoryId: number, sinceIso: string, beforeIso: string, limit: number): number[] {
  return (
    db
      .prepare(
        `SELECT id FROM threads WHERE category_id = ? AND detail_posts_count IS NULL AND created_at >= ? AND created_at < ?
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(categoryId, sinceIso, beforeIso, limit) as { id: number }[]
  ).map((r) => r.id);
}

/** Threads in the category created before `beforeIso`: what the backfill added beyond the live poll's reach. */
export function backfilledCount(db: Db, categoryId: number, beforeIso: string): number {
  return (db.prepare("SELECT count(*) AS n FROM threads WHERE category_id = ? AND created_at < ?").get(categoryId, beforeIso) as { n: number }).n;
}
