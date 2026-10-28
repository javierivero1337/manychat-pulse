import type { Db, DocChunk, DocRow } from "./types.js";

type ChunkRecord = { id: number; path: string; ord: number; heading: string; text: string; doc_hash: string };

function toChunk(r: ChunkRecord): DocChunk {
  return { id: r.id, path: r.path, ord: r.ord, heading: r.heading, text: r.text, docHash: r.doc_hash };
}

/** Docs with no chunks, or whose chunks were built from an older hash. */
export function docsNeedingIndex(db: Db, limit: number): DocRow[] {
  return db
    .prepare(
      `SELECT d.path, d.title, d.section, d.markdown, d.hash, d.fetched_at AS fetchedAt FROM docs d
       WHERE NOT EXISTS (SELECT 1 FROM doc_chunks c WHERE c.path = d.path AND c.doc_hash = d.hash)
       ORDER BY d.path LIMIT ?`,
    )
    .all(limit) as DocRow[];
}

/** Swaps a doc's chunks (and their vectors) for new ones in one transaction. Returns the new chunk ids. */
export function replaceDocChunks(
  db: Db,
  path: string,
  docHash: string,
  chunks: { ord: number; heading: string; text: string }[],
): number[] {
  return db.transaction(() => {
    const old = db.prepare("SELECT id FROM doc_chunks WHERE path = ?").all(path) as { id: number }[];
    const dropVec = db.prepare("DELETE FROM vec_doc_chunks WHERE rowid = ?");
    for (const o of old) dropVec.run(BigInt(o.id));
    db.prepare("DELETE FROM doc_chunks WHERE path = ?").run(path);
    const insert = db.prepare("INSERT INTO doc_chunks (path, ord, heading, text, doc_hash) VALUES (?, ?, ?, ?, ?)");
    return chunks.map((c) => Number(insert.run(path, c.ord, c.heading, c.text, docHash).lastInsertRowid));
  })();
}

export function saveChunkEmbedding(db: Db, chunkId: number, v: Float32Array, dims: number): void {
  if (v.length !== dims) throw new Error(`embedding has ${v.length} dims, expected ${dims}`);
  // vec0 has no upsert: replace by deleting first. rowid must be bound as a BigInt.
  db.transaction(() => {
    db.prepare("DELETE FROM vec_doc_chunks WHERE rowid = ?").run(BigInt(chunkId));
    db.prepare("INSERT INTO vec_doc_chunks (rowid, embedding) VALUES (?, ?)").run(BigInt(chunkId), v);
  })();
}

/** Chunks still waiting for a vector, oldest first, with their doc's title. */
export function chunksWithoutEmbedding(db: Db, limit: number): (DocChunk & { title: string })[] {
  const rows = db
    .prepare(
      `SELECT c.*, d.title FROM doc_chunks c JOIN docs d ON d.path = c.path
       WHERE NOT EXISTS (SELECT 1 FROM vec_doc_chunks v WHERE v.rowid = c.id)
       ORDER BY c.id LIMIT ?`,
    )
    .all(limit) as (ChunkRecord & { title: string })[];
  return rows.map((r) => ({ ...toChunk(r), title: r.title }));
}

/** The `k` chunks nearest to `v`, nearest first. */
export function nearestChunks(db: Db, v: Float32Array, k: number): { chunk: DocChunk; title: string; distance: number }[] {
  const hits = db
    .prepare("SELECT rowid AS id, distance FROM vec_doc_chunks WHERE embedding MATCH ? AND k = ? ORDER BY distance")
    .all(v, k) as { id: number; distance: number }[];
  if (hits.length === 0) return [];
  const rows = db
    .prepare(
      `SELECT c.*, d.title FROM doc_chunks c JOIN docs d ON d.path = c.path
       WHERE c.id IN (${hits.map((h) => Number(h.id)).join(",")})`,
    )
    .all() as (ChunkRecord & { title: string })[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return hits.flatMap((h) => {
    const r = byId.get(Number(h.id));
    return r ? [{ chunk: toChunk(r), title: r.title, distance: h.distance }] : [];
  });
}

export function docChunkCount(db: Db): number {
  return (db.prepare("SELECT count(*) AS n FROM doc_chunks").get() as { n: number }).n;
}
