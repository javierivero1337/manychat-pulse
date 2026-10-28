import type { Db } from "../store/types.js";

type Quantiles = Record<"p10" | "p25" | "p50" | "p75" | "p90", number>;

function quantiles(xs: number[]): Quantiles {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => (s.length ? +s[Math.min(s.length - 1, Math.floor(q * s.length))]!.toFixed(4) : 0);
  return { p10: at(0.1), p25: at(0.25), p50: at(0.5), p75: at(0.75), p90: at(0.9) };
}

/**
 * How far apart thread vectors are, to pick `CLUSTER_MAX_DISTANCE` from data: quantiles of all pairwise L2
 * distances in a sample of the newest threads, and of each thread's distance to its nearest neighbor.
 */
export function distanceReport(db: Db, opts: { sample: number }): { pairs: number; quantiles: Quantiles; nearestNeighbor: Quantiles } {
  const rows = db
    .prepare(
      `SELECT v.embedding FROM vec_threads v JOIN threads t ON t.id = v.rowid ORDER BY t.created_at DESC LIMIT ?`,
    )
    .all(opts.sample) as { embedding: Buffer }[];
  const vs = rows.map((r) => new Float32Array(r.embedding.buffer.slice(r.embedding.byteOffset, r.embedding.byteOffset + r.embedding.byteLength)));
  const pairs: number[] = [];
  const nearest = vs.map(() => Infinity);
  for (let i = 0; i < vs.length; i++) {
    for (let j = i + 1; j < vs.length; j++) {
      let sum = 0;
      for (let k = 0; k < vs[i]!.length; k++) sum += (vs[i]![k]! - vs[j]![k]!) ** 2;
      const d = Math.sqrt(sum);
      pairs.push(d);
      nearest[i] = Math.min(nearest[i]!, d);
      nearest[j] = Math.min(nearest[j]!, d);
    }
  }
  return { pairs: pairs.length, quantiles: quantiles(pairs), nearestNeighbor: quantiles(nearest.filter(Number.isFinite)) };
}
