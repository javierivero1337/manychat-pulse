import { log } from "../logger.js";
import { closeQuietClusters, createCluster, joinCluster, nearestOpenClusters, unclusteredThreads } from "../store/clusters.js";
import { markError, markOk } from "../store/sourceState.js";
import type { Db } from "../store/types.js";

/**
 * One clustering pass: close issue clusters that went quiet, then give each unclustered thread (oldest first) to the
 * nearest joinable cluster of its own kind within `maxDistance`, or found a new cluster with it. Threads later in the batch see clusters
 * founded earlier in it. No LLM: it only reads the vectors enrichment already stored.
 */
export function assignClusters(
  db: Db,
  opts: { limit: number; maxDistance: number; openDays: number; nowIso: string },
): { assigned: number; created: number; closed: number } {
  try {
    const closed = closeQuietClusters(db, new Date(Date.parse(opts.nowIso) - opts.openDays * 86_400_000).toISOString());
    let assigned = 0;
    let created = 0;
    for (const t of unclusteredThreads(db, opts.limit)) {
      const [near] = nearestOpenClusters(db, t.embedding, 1, t.kind ?? "issue");
      if (near && near.distance <= opts.maxDistance) joinCluster(db, near.clusterId, t, near.distance, opts.nowIso);
      else {
        createCluster(db, t, opts.nowIso);
        created++;
      }
      assigned++;
    }
    markOk(db, "cluster", opts.nowIso);
    return { assigned, created, closed };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    markError(db, "cluster", message, opts.nowIso);
    log("warn", "cluster pass failed", { error: message });
    throw err;
  }
}
