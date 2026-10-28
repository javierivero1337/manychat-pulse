import type { Enrichment } from "../enrich/schema.js";
import type { Db, ListedTopic, PostRow, ThreadForEnrich, ThreadRecord, ThreadRow } from "./types.js";

/**
 * Inserts or updates a thread. A row from a list poll leaves `firstStaffReplyAt` undefined and keeps the
 * stored detail columns; a row from a detail fetch sets them and marks which list state the detail matches.
 */
export function upsertThread(db: Db, t: ThreadRow): void {
  const detail = t.firstStaffReplyAt !== undefined;
  db.prepare(
    `INSERT INTO threads (id, category_id, title, slug, created_at, last_posted_at, posts_count, like_count, views,
       has_accepted_answer, has_staff_reply, first_staff_reply_at, detail_posts_count, detail_last_posted_at, fetched_at)
     VALUES (@id, @categoryId, @title, @slug, @createdAt, @lastPostedAt, @postsCount, @likeCount, @views,
       @hasAcceptedAnswer, @hasStaffReply, @firstStaffReplyAt, @detailPostsCount, @detailLastPostedAt, @fetchedAt)
     ON CONFLICT(id) DO UPDATE SET
       category_id = excluded.category_id, title = excluded.title, slug = excluded.slug,
       last_posted_at = excluded.last_posted_at, posts_count = excluded.posts_count,
       like_count = excluded.like_count, views = excluded.views,
       has_accepted_answer = excluded.has_accepted_answer, fetched_at = excluded.fetched_at
       ${detail ? `, has_staff_reply = excluded.has_staff_reply, first_staff_reply_at = excluded.first_staff_reply_at,
       detail_posts_count = excluded.detail_posts_count, detail_last_posted_at = excluded.detail_last_posted_at` : ""}`,
  ).run({
    id: t.id,
    categoryId: t.categoryId,
    title: t.title,
    slug: t.slug,
    createdAt: t.createdAt,
    lastPostedAt: t.lastPostedAt,
    postsCount: t.postsCount,
    likeCount: t.likeCount,
    views: t.views,
    hasAcceptedAnswer: t.hasAcceptedAnswer ? 1 : 0,
    hasStaffReply: t.firstStaffReplyAt ? 1 : 0,
    firstStaffReplyAt: t.firstStaffReplyAt ?? null,
    detailPostsCount: detail ? t.postsCount : null,
    detailLastPostedAt: detail ? t.lastPostedAt : null,
    fetchedAt: t.fetchedAt,
  });
}

export function upsertPosts(db: Db, posts: PostRow[]): void {
  const stmt = db.prepare(
    `INSERT INTO posts (id, thread_id, post_number, author, is_staff, created_at, text)
     VALUES (@id, @threadId, @postNumber, @author, @isStaff, @createdAt, @text)
     ON CONFLICT(id) DO UPDATE SET text = excluded.text, is_staff = excluded.is_staff`,
  );
  db.transaction(() => {
    for (const p of posts) stmt.run({ ...p, isStaff: p.isStaff ? 1 : 0 });
  })();
}

/** Ids from a list poll that are new, or whose posts count / last post time moved since the last detail fetch. */
export function threadsNeedingDetail(db: Db, list: ListedTopic[]): number[] {
  const get = db.prepare("SELECT detail_posts_count AS n, detail_last_posted_at AS at FROM threads WHERE id = ?");
  return list
    .filter((t) => {
      const row = get.get(t.id) as { n: number | null; at: string | null } | undefined;
      return !row || row.n !== t.postsCount || row.at !== t.lastPostedAt;
    })
    .map((t) => t.id);
}

/**
 * Stored threads never detail-fetched, created at or after `sinceIso`, newest first. A cold start lists more threads
 * than one poll's detail budget, and later polls only list what changed, so these would otherwise never get posts.
 */
export function threadsMissingDetail(db: Db, limit: number, sinceIso: string): number[] {
  return (
    db
      .prepare("SELECT id FROM threads WHERE detail_posts_count IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT ?")
      .all(sinceIso, limit) as { id: number }[]
  ).map((r) => r.id);
}

/**
 * Escalation candidates: enriched, detail-fetched threads in `categoryIds` created at or after `sinceIso`, with no
 * accepted answer. Oldest first.
 */
export function escalationCandidates(db: Db, opts: { sinceIso: string; categoryIds: number[] }): ThreadRecord[] {
  const cats = opts.categoryIds.map(Number).join(",") || "NULL";
  const rows = db
    .prepare(
      `${RECORD_SELECT} WHERE e.status = 'ok' AND t.detail_posts_count IS NOT NULL AND t.has_accepted_answer = 0
       AND t.created_at >= ? AND t.category_id IN (${cats}) ORDER BY t.created_at ASC`,
    )
    .all(opts.sinceIso) as RecordRow[];
  return rows.map(toRecord);
}

/** Triage candidates: enriched bug threads in `categoryIds` created at or after `sinceIso` with no staff reply, oldest first. */
export function triageCandidates(db: Db, opts: { sinceIso: string; categoryIds: number[] }): ThreadRecord[] {
  const cats = opts.categoryIds.map(Number).join(",") || "NULL";
  const rows = db
    .prepare(
      `${RECORD_SELECT} WHERE e.status = 'ok' AND e.kind = 'bug' AND t.detail_posts_count IS NOT NULL AND t.has_staff_reply = 0
       AND t.created_at >= ? AND t.category_id IN (${cats}) ORDER BY t.created_at ASC`,
    )
    .all(opts.sinceIso) as RecordRow[];
  return rows.map(toRecord);
}

/** Enriched support threads (not feature requests) in `categoryIds` created at or after `sinceIso`, oldest first. */
export function supportThreadsSince(db: Db, opts: { sinceIso: string; categoryIds: number[] }): ThreadRecord[] {
  const cats = opts.categoryIds.map(Number).join(",") || "NULL";
  const rows = db
    .prepare(
      `${RECORD_SELECT} WHERE e.status = 'ok' AND e.kind <> 'feature' AND t.created_at >= ? AND t.category_id IN (${cats})
       ORDER BY t.created_at ASC`,
    )
    .all(opts.sinceIso) as RecordRow[];
  return rows.map(toRecord);
}

/** Enriched bug threads created at or after `sinceIso` that state an app version, oldest first. */
export function bugsWithVersionSince(db: Db, sinceIso: string): ThreadRecord[] {
  const rows = db
    .prepare(
      `${RECORD_SELECT} WHERE e.status = 'ok' AND e.kind = 'bug' AND e.app_version IS NOT NULL AND t.created_at >= ?
       ORDER BY t.created_at ASC`,
    )
    .all(sinceIso) as RecordRow[];
  return rows.map(toRecord);
}

/**
 * Detail-fetched threads with no enrichment for `promptVersion`, plus failed ones older than an hour, newest first.
 */
export function threadsNeedingEnrichment(db: Db, promptVersion: string, limit: number, nowIso = new Date().toISOString()): ThreadForEnrich[] {
  const retryBefore = new Date(Date.parse(nowIso) - 3600_000).toISOString();
  const rows = db.prepare(
    `SELECT t.id, t.title, t.category_id AS categoryId FROM threads t
     LEFT JOIN enrichments e ON e.thread_id = t.id
     WHERE t.detail_posts_count IS NOT NULL
       AND (e.thread_id IS NULL OR e.prompt_version <> @pv OR (e.status = 'failed' AND e.created_at < @retryBefore))
     ORDER BY t.created_at DESC LIMIT @limit`,
  ).all({ pv: promptVersion, retryBefore, limit }) as { id: number; title: string; categoryId: number }[];
  const posts = db.prepare(
    `SELECT id, thread_id AS threadId, post_number AS postNumber, author, is_staff AS isStaff, created_at AS createdAt, text
     FROM posts WHERE thread_id = ? ORDER BY post_number`,
  );
  return rows.map((r) => ({
    ...r,
    posts: (posts.all(r.id) as (Omit<PostRow, "isStaff"> & { isStaff: number })[]).map((p) => ({ ...p, isStaff: !!p.isStaff })),
  }));
}

export const RECORD_SELECT = `
  SELECT t.*, e.status AS e_status, e.kind, e.area, e.app_version, e.os, e.model, e.has_request_id, e.ticket_ids,
         e.sentiment, e.summary
  FROM threads t LEFT JOIN enrichments e ON e.thread_id = t.id`;

export type RecordRow = Record<string, unknown> & { e_status: string | null };

export function toRecord(r: RecordRow): ThreadRecord {
  const enrichment: Enrichment | null =
    r.e_status === "ok"
      ? {
          kind: r.kind as Enrichment["kind"],
          area: r.area as Enrichment["area"],
          appVersion: (r.app_version as string | null) ?? null,
          os: (r.os as Enrichment["os"]) ?? null,
          model: (r.model as string | null) ?? null,
          hasRequestId: !!r.has_request_id,
          ticketIds: JSON.parse((r.ticket_ids as string) ?? "[]"),
          sentiment: r.sentiment as Enrichment["sentiment"],
          summary: r.summary as string,
        }
      : null;
  return {
    id: r.id as number,
    categoryId: r.category_id as number,
    title: r.title as string,
    slug: r.slug as string,
    createdAt: r.created_at as string,
    lastPostedAt: r.last_posted_at as string,
    postsCount: r.posts_count as number,
    likeCount: r.like_count as number,
    views: r.views as number,
    hasAcceptedAnswer: !!r.has_accepted_answer,
    hasStaffReply: !!r.has_staff_reply,
    firstStaffReplyAt: (r.first_staff_reply_at as string | null) ?? null,
    fetchedAt: r.fetched_at as string,
    enrichment,
  };
}

export function threadById(db: Db, id: number): ThreadRecord | null {
  const row = db.prepare(`${RECORD_SELECT} WHERE t.id = ?`).get(id) as RecordRow | undefined;
  return row ? toRecord(row) : null;
}

/** Posts of one thread in reading order; `limit` caps how many (the detail sheet needs the first few). */
export function threadPosts(db: Db, threadId: number, limit = 50): PostRow[] {
  const rows = db
    .prepare(
      `SELECT id, thread_id, post_number, author, is_staff, created_at, text FROM posts
       WHERE thread_id = ? ORDER BY post_number ASC LIMIT ?`,
    )
    .all(threadId, limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as number,
    threadId: r.thread_id as number,
    postNumber: r.post_number as number,
    author: r.author as string,
    isStaff: !!r.is_staff,
    createdAt: r.created_at as string,
    text: r.text as string,
  }));
}

export function recentThreads(db: Db, opts: { limit: number; sinceIso?: string }): ThreadRecord[] {
  const rows = db
    .prepare(`${RECORD_SELECT} WHERE t.created_at >= @since ORDER BY t.created_at DESC LIMIT @limit`)
    .all({ since: opts.sinceIso ?? "", limit: opts.limit }) as RecordRow[];
  return rows.map(toRecord);
}

/**
 * Threads still waiting on staff: detail fetched, no staff post, no accepted answer, created at least
 * `minHours` before `nowIso`. Oldest first.
 */
export function waitingThreads(
  db: Db,
  opts: { minHours: number; nowIso: string; limit?: number; categoryIds?: number[] },
): ThreadRecord[] {
  const before = new Date(Date.parse(opts.nowIso) - opts.minHours * 3600_000).toISOString();
  const cats = opts.categoryIds?.length ? `AND t.category_id IN (${opts.categoryIds.map(Number).join(",")})` : "";
  const rows = db
    .prepare(
      `${RECORD_SELECT} WHERE t.detail_posts_count IS NOT NULL AND t.has_staff_reply = 0 AND t.has_accepted_answer = 0
       AND t.created_at <= @before ${cats} ORDER BY t.created_at ASC LIMIT @limit`,
    )
    .all({ before, limit: opts.limit ?? 1000 }) as RecordRow[];
  return rows.map(toRecord);
}
