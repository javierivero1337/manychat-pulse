import { clusterCentroid } from "../store/clusters.js";
import { nearestChunks } from "../store/docChunks.js";
import type { Db } from "../store/types.js";
import { RETRIEVE_CHUNKS_PER_DOC, RETRIEVE_DOCS, RETRIEVE_K, RETRIEVE_MAX_CHARS } from "./params.js";

export type DocCandidate = { path: string; title: string; url: string; excerpts: string[] };

/** `/docs/agent/overview.md` → `https://cursor.com/docs/agent/overview`. */
export function docUrl(path: string): string {
  return `https://cursor.com${path.replace(/\.md$/, "")}`;
}

/**
 * Docs whose chunks sit nearest the cluster centroid, in order of each doc's best chunk: at most RETRIEVE_DOCS docs
 * with RETRIEVE_CHUNKS_PER_DOC excerpts each, stopping before the excerpts pass RETRIEVE_MAX_CHARS in total.
 */
export function docCandidates(db: Db, clusterId: number, resolveUrl = docUrl): DocCandidate[] {
  const centroid = clusterCentroid(db, clusterId);
  if (!centroid) return [];
  const byPath = new Map<string, DocCandidate>();
  for (const { chunk, title } of nearestChunks(db, centroid, RETRIEVE_K)) {
    let c = byPath.get(chunk.path);
    if (!c) {
      if (byPath.size === RETRIEVE_DOCS) continue;
      c = { path: chunk.path, title, url: resolveUrl(chunk.path), excerpts: [] };
      byPath.set(chunk.path, c);
    }
    if (c.excerpts.length < RETRIEVE_CHUNKS_PER_DOC) c.excerpts.push(`${chunk.heading}\n${chunk.text}`);
  }
  const out: DocCandidate[] = [];
  let total = 0;
  for (const c of byPath.values()) {
    const size = c.excerpts.reduce((n, e) => n + e.length, 0);
    if (total + size > RETRIEVE_MAX_CHARS) break;
    total += size;
    out.push(c);
  }
  return out;
}
