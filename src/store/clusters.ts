import { RECORD_SELECT, type RecordRow, toRecord } from "./threads.js";
import type { ClusterKind, ClusterRow, Db, ThreadRecord, Unclustered } from "./types.js";

/** vec0 returns vectors as raw float32 bytes; copy them out so the Buffer can be reused. */
function toVector(b: Buffer): Float32Array {
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

function normalize(v: Float32Array): Float32Array {
  let sum = 0;
  for (const x of v) sum += x * x;
  const n = Math.sqrt(sum) || 1;
  return v.map((x) => x / n);
}

function l2(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(sum);
}

export function toCluster(r: Record<string, unknown>): ClusterRow {
  return {
    id: r.id as number,
    kind: r.kind as ClusterKind,
    area: r.area as string,
    createdAt: r.created_at as string,
    lastThreadAt: r.last_thread_at as string,
    threadCount: r.thread_count as number,
    representativeThreadId: r.representative_thread_id as number,
    status: r.status as ClusterRow["status"],
  };
}

function writeCentroid(db: Db, clusterId: number, v: Float32Array): void {
  // vec0 has no upsert: replace by deleting first. rowid must be bound as a BigInt.
  db.prepare("DELETE FROM vec_clusters WHERE rowid = ?").run(BigInt(clusterId));
  db.prepare("INSERT INTO vec_clusters (rowid, embedding) VALUES (?, ?)").run(BigInt(clusterId), v);
}

/** Enriched threads with a vector and no cluster yet, oldest first. */
export function unclusteredThreads(db: Db, limit: number): Unclustered[] {
  const rows = db
    .prepare(
      `SELECT t.id AS threadId, t.created_at AS createdAt, e.area, CASE WHEN e.kind = 'feature' THEN 'feature' ELSE 'issue' END AS kind, v.embedding
       FROM enrichments e JOIN threads t ON t.id = e.thread_id JOIN vec_threads v ON v.rowid = e.thread_id
       WHERE e.status = 'ok' AND NOT EXISTS (SELECT 1 FROM cluster_members m WHERE m.thread_id = e.thread_id)
       ORDER BY t.created_at ASC LIMIT ?`,
    )
    .all(limit) as { threadId: number; createdAt: string; area: string; kind: ClusterKind; embedding: Buffer }[];
  return rows.map((r) => ({ ...r, embedding: toVector(r.embedding) }));
}

/**
 * Up to `k` joinable clusters of `kind` nearest to `v`: open issue clusters, or any feature cluster (they never
 * close). Oversamples so nearer clusters of the other kind, or closed ones, don't crowd them out.
 */
export function nearestOpenClusters(
  db: Db,
  v: Float32Array,
  k: number,
  kind: ClusterKind = "issue",
): { clusterId: number; distance: number }[] {
  const rows = db
    .prepare(
      `SELECT rowid AS clusterId, distance FROM vec_clusters WHERE embedding MATCH ? AND k = ? ORDER BY distance`,
    )
    .all(v, k * 8) as { clusterId: number; distance: number }[];
  if (rows.length === 0) return [];
  const open = new Set(
    (
      db
        .prepare(
          `SELECT id FROM clusters WHERE kind = ? AND (status = 'open' OR kind = 'feature')
           AND id IN (${rows.map((r) => Number(r.clusterId)).join(",")})`,
        )
        .all(kind) as { id: number }[]
    ).map((r) => r.id),
  );
  return rows
    .map((r) => ({ clusterId: Number(r.clusterId), distance: r.distance }))
    .filter((r) => open.has(r.clusterId))
    .slice(0, k);
}

export function createCluster(db: Db, t: Unclustered, nowIso: string): number {
  return db.transaction(() => {
    const id = Number(
      db
        .prepare(
          `INSERT INTO clusters (kind, area, created_at, last_thread_at, thread_count, representative_thread_id, status)
           VALUES (?, ?, ?, ?, 1, ?, 'open')`,
        )
        .run(t.kind ?? "issue", t.area, t.createdAt, t.createdAt, t.threadId).lastInsertRowid,
    );
    writeCentroid(db, id, t.embedding);
    db.prepare("INSERT INTO cluster_members (thread_id, cluster_id, distance, assigned_at) VALUES (?, ?, 0, ?)").run(
      t.threadId, id, nowIso,
    );
    return id;
  })();
}

/**
 * Adds a thread to a cluster. The centroid is the running mean of member vectors, renormalized to unit length so
 * L2 distances stay comparable to the thread vectors'. The representative becomes the member nearest the new centroid.
 */
export function joinCluster(db: Db, clusterId: number, t: Unclustered, distance: number, nowIso: string): void {
  db.transaction(() => {
    const c = db.prepare("SELECT * FROM clusters WHERE id = ?").get(clusterId) as Record<string, unknown> | undefined;
    if (!c) throw new Error(`cluster ${clusterId} not found`);
    const n = c.thread_count as number;
    const row = db.prepare("SELECT embedding FROM vec_clusters WHERE rowid = ?").get(BigInt(clusterId)) as
      | { embedding: Buffer }
      | undefined;
    if (!row) throw new Error(`cluster ${clusterId} has no centroid`);
    const old = toVector(row.embedding);
    const centroid = normalize(old.map((x, i) => (x * n + t.embedding[i]!) / (n + 1)));
    writeCentroid(db, clusterId, centroid);
    db.prepare("INSERT INTO cluster_members (thread_id, cluster_id, distance, assigned_at) VALUES (?, ?, ?, ?)").run(
      t.threadId, clusterId, distance, nowIso,
    );

    const members = db
      .prepare(
        `SELECT m.thread_id AS threadId, v.embedding FROM cluster_members m JOIN vec_threads v ON v.rowid = m.thread_id
         WHERE m.cluster_id = ?`,
      )
      .all(clusterId) as { threadId: number; embedding: Buffer }[];
    let rep = t.threadId;
    let best = Infinity;
    for (const m of members) {
      const d = l2(toVector(m.embedding), centroid);
      if (d < best) [best, rep] = [d, m.threadId];
    }
    const last = (c.last_thread_at as string) > t.createdAt ? (c.last_thread_at as string) : t.createdAt;
    db.prepare(
      "UPDATE clusters SET thread_count = ?, last_thread_at = ?, representative_thread_id = ? WHERE id = ?",
    ).run(n + 1, last, rep, clusterId);
  })();
}

/** Closes open issue clusters whose newest thread is older than `beforeIso`; feature clusters stay open. */
export function closeQuietClusters(db: Db, beforeIso: string): number {
  return db
    .prepare("UPDATE clusters SET status = 'closed' WHERE status = 'open' AND kind = 'issue' AND last_thread_at < ?")
    .run(beforeIso).changes;
}

/** Clusters of `kind` with a thread at or after `sinceIso`, newest activity first. */
export function clustersOfKindActiveSince(db: Db, kind: ClusterKind, sinceIso: string): ClusterRow[] {
  return (
    db.prepare("SELECT * FROM clusters WHERE kind = ? AND last_thread_at >= ? ORDER BY last_thread_at DESC").all(kind, sinceIso) as Record<
      string,
      unknown
    >[]
  ).map(toCluster);
}

/** Likes summed over a cluster's threads. */
export function clusterLikes(db: Db, clusterId: number): number {
  return (
    db
      .prepare("SELECT coalesce(sum(t.like_count), 0) AS n FROM cluster_members m JOIN threads t ON t.id = m.thread_id WHERE m.cluster_id = ?")
      .get(clusterId) as { n: number }
  ).n;
}

/** Members of a cluster created at or after `sinceIso`. */
export function clusterThreadsSince(db: Db, clusterId: number, sinceIso: string): number {
  return (
    db
      .prepare("SELECT count(*) AS n FROM cluster_members m JOIN threads t ON t.id = m.thread_id WHERE m.cluster_id = ? AND t.created_at >= ?")
      .get(clusterId, sinceIso) as { n: number }
  ).n;
}

/** The cluster's unit-length centroid, or null if it has none. */
export function clusterCentroid(db: Db, clusterId: number): Float32Array | null {
  const row = db.prepare("SELECT embedding FROM vec_clusters WHERE rowid = ?").get(BigInt(clusterId)) as
    | { embedding: Buffer }
    | undefined;
  return row ? toVector(row.embedding) : null;
}

export function getCluster(db: Db, id: number): ClusterRow | null {
  const r = db.prepare("SELECT * FROM clusters WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return r ? toCluster(r) : null;
}

/** Member threads of a cluster, oldest first. */
export function clusterThreads(db: Db, clusterId: number): ThreadRecord[] {
  const rows = db
    .prepare(
      `${RECORD_SELECT} JOIN cluster_members m ON m.thread_id = t.id WHERE m.cluster_id = ? ORDER BY t.created_at ASC`,
    )
    .all(clusterId) as RecordRow[];
  return rows.map(toRecord);
}

/** Clusters with a thread at or after `sinceIso`, open or closed. */
export function clustersActiveSince(db: Db, sinceIso: string): ClusterRow[] {
  return (db.prepare("SELECT * FROM clusters WHERE last_thread_at >= ? ORDER BY last_thread_at DESC").all(sinceIso) as Record<
    string,
    unknown
  >[]).map(toCluster);
}

export function clusterIdsByThread(db: Db, threadIds: number[]): Map<number, number> {
  if (threadIds.length === 0) return new Map();
  const rows = db
    .prepare(`SELECT thread_id, cluster_id FROM cluster_members WHERE thread_id IN (${threadIds.map(Number).join(",")})`)
    .all() as { thread_id: number; cluster_id: number }[];
  return new Map(rows.map((r) => [r.thread_id, r.cluster_id]));
}

export function clusterCounts(db: Db): { clusters: number; clustered: number } {
  const clusters = (db.prepare("SELECT count(*) AS n FROM clusters").get() as { n: number }).n;
  const clustered = (db.prepare("SELECT count(*) AS n FROM cluster_members").get() as { n: number }).n;
  return { clusters, clustered };
}

/** Drops every cluster (and its breakdown, whose ids would no longer match) so `pulse cluster --rebuild` can replay assignment from scratch. */
export function resetClusters(db: Db): void {
  db.transaction(() => {
    db.exec("DELETE FROM cluster_synth; DELETE FROM cluster_members; DELETE FROM clusters; DELETE FROM vec_clusters;");
    db.exec("DELETE FROM sqlite_sequence WHERE name = 'clusters'");
  })();
}
