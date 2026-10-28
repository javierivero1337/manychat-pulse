import type { Enrichment } from "../enrich/schema.js";
import type { Db } from "./types.js";

export function saveEnrichment(db: Db, threadId: number, e: Enrichment, promptVersion: string): void {
  db.prepare(
    `INSERT INTO enrichments (thread_id, prompt_version, status, kind, area, app_version, os, model, has_request_id,
       ticket_ids, sentiment, summary, error, created_at)
     VALUES (@threadId, @pv, 'ok', @kind, @area, @appVersion, @os, @model, @hasRequestId, @ticketIds, @sentiment, @summary, NULL, @now)
     ON CONFLICT(thread_id) DO UPDATE SET prompt_version = excluded.prompt_version, status = 'ok', kind = excluded.kind,
       area = excluded.area, app_version = excluded.app_version, os = excluded.os, model = excluded.model,
       has_request_id = excluded.has_request_id, ticket_ids = excluded.ticket_ids, sentiment = excluded.sentiment,
       summary = excluded.summary, error = NULL, created_at = excluded.created_at`,
  ).run({
    threadId,
    pv: promptVersion,
    kind: e.kind,
    area: e.area,
    appVersion: e.appVersion,
    os: e.os,
    model: e.model,
    hasRequestId: e.hasRequestId ? 1 : 0,
    ticketIds: JSON.stringify(e.ticketIds),
    sentiment: e.sentiment,
    summary: e.summary,
    now: new Date().toISOString(),
  });
}

/** Records a failed extraction. Keeps any earlier good enrichment's fields out: a failed row has no data. */
export function markEnrichFailed(db: Db, threadId: number, promptVersion: string, error: string): void {
  db.prepare(
    `INSERT INTO enrichments (thread_id, prompt_version, status, error, created_at) VALUES (?, ?, 'failed', ?, ?)
     ON CONFLICT(thread_id) DO UPDATE SET prompt_version = excluded.prompt_version, status = 'failed',
       kind = NULL, area = NULL, app_version = NULL, os = NULL, model = NULL, has_request_id = NULL,
       ticket_ids = NULL, sentiment = NULL, summary = NULL, error = excluded.error, created_at = excluded.created_at`,
  ).run(threadId, promptVersion, error.slice(0, 500), new Date().toISOString());
}

/** Successfully enriched threads that have no vector yet (new, or an embed call failed earlier), newest first. */
export function enrichedWithoutEmbedding(db: Db, limit: number): { threadId: number; title: string; summary: string }[] {
  return db
    .prepare(
      `SELECT e.thread_id AS threadId, t.title, e.summary FROM enrichments e JOIN threads t ON t.id = e.thread_id
       WHERE e.status = 'ok' AND NOT EXISTS (SELECT 1 FROM vec_threads v WHERE v.rowid = e.thread_id)
       ORDER BY t.created_at DESC LIMIT ?`,
    )
    .all(limit) as { threadId: number; title: string; summary: string }[];
}

export function saveEmbedding(db: Db, threadId: number, v: Float32Array, dims = 1024): void {
  if (v.length !== dims) throw new Error(`embedding has ${v.length} dims, expected ${dims}`);
  // vec0 has no upsert: replace by deleting first. rowid must be bound as a BigInt.
  db.transaction(() => {
    db.prepare("DELETE FROM vec_threads WHERE rowid = ?").run(BigInt(threadId));
    db.prepare("INSERT INTO vec_threads (rowid, embedding) VALUES (?, ?)").run(BigInt(threadId), v);
  })();
}
