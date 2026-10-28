import { describe, expect, it } from "vitest";
import { migrate, openDb } from "../src/store/db.js";
import {
  clusterCounts, closeQuietClusters, createCluster, getCluster, joinCluster, nearestOpenClusters, unclusteredThreads,
} from "../src/store/clusters.js";
import { markEnrichFailed, saveEmbedding, saveEnrichment } from "../src/store/enrichments.js";
import { upsertThread } from "../src/store/threads.js";
import type { Db, ThreadRow } from "../src/store/types.js";
import type { Enrichment } from "../src/enrich/schema.js";

const DIMS = 4;
const NOW = "2026-10-27T12:00:00.000Z";
const hoursAgo = (h: number) => new Date(Date.parse(NOW) - h * 3600_000).toISOString();

const enrichment: Enrichment = {
  kind: "bug", area: "Grok Bot", appVersion: null, os: null, model: null, hasRequestId: false,
  ticketIds: [], sentiment: 0, summary: "s",
};

function unit(...xs: number[]): Float32Array {
  const n = Math.hypot(...xs);
  return new Float32Array(xs.map((x) => x / n));
}

function seed(db: Db, id: number, v: Float32Array | null, createdH = 10, ok = true) {
  const t: ThreadRow = {
    id, categoryId: 6, title: `T${id}`, slug: `t${id}`, createdAt: hoursAgo(createdH), lastPostedAt: hoursAgo(createdH),
    postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW,
  };
  upsertThread(db, t);
  if (ok) saveEnrichment(db, id, enrichment, "e1");
  else markEnrichFailed(db, id, "e1", "boom");
  if (v) saveEmbedding(db, id, v, DIMS);
}

const dist = (a: Float32Array, b: Float32Array) => Math.hypot(...a.map((x, i) => x - b[i]!));

function centroid(db: Db, id: number): Float32Array {
  const r = db.prepare("SELECT embedding FROM vec_clusters WHERE rowid = ?").get(BigInt(id)) as { embedding: Buffer };
  return new Float32Array(r.embedding.buffer.slice(r.embedding.byteOffset, r.embedding.byteOffset + r.embedding.byteLength));
}

describe("cluster store", () => {
  it("migration 2 applies once", () => {
    const db = openDb(":memory:", DIMS);
    migrate(db, DIMS);
    const rows = db.prepare("SELECT version FROM schema_migrations WHERE version = 2").all();
    expect(rows).toHaveLength(1);
    expect(clusterCounts(db)).toEqual({ clusters: 0, clustered: 0 });
  });

  it("create then join updates centroid", () => {
    const db = openDb(":memory:", DIMS);
    const a = unit(1, 0, 0, 0);
    const b = unit(0, 1, 0, 0);
    seed(db, 1, a);
    seed(db, 2, b, 9);
    const [ta, tb] = unclusteredThreads(db, 10);
    const id = createCluster(db, ta!, NOW);
    joinCluster(db, id, tb!, dist(a, b), NOW);
    const c = centroid(db, id);
    expect(Array.from(c).map((x) => +x.toFixed(4))).toEqual(Array.from(unit(1, 1, 0, 0)).map((x) => +x.toFixed(4)));
    expect(dist(c, a)).toBeCloseTo(dist(c, b), 5);
    expect(getCluster(db, id)).toMatchObject({ threadCount: 2, lastThreadAt: hoursAgo(9), status: "open" });
  });

  it("nearest skips closed", () => {
    const db = openDb(":memory:", DIMS);
    seed(db, 1, unit(1, 0, 0, 0), 400);
    seed(db, 2, unit(0, 1, 0, 0), 1);
    const [old, fresh] = unclusteredThreads(db, 10);
    const closedId = createCluster(db, old!, NOW);
    const openId = createCluster(db, fresh!, NOW);
    expect(closeQuietClusters(db, hoursAgo(14 * 24))).toBe(1);
    const near = nearestOpenClusters(db, unit(1, 0.1, 0, 0), 1);
    expect(near.map((n) => n.clusterId)).toEqual([openId]);
    expect(near[0]!.clusterId).not.toBe(closedId);
  });

  it("unclustered excludes members and failed", () => {
    const db = openDb(":memory:", DIMS);
    seed(db, 1, unit(1, 0, 0, 0), 12);
    seed(db, 2, null, 11, false);
    seed(db, 3, unit(0, 1, 0, 0), 10);
    createCluster(db, unclusteredThreads(db, 1)[0]!, NOW);
    expect(unclusteredThreads(db, 10).map((t) => t.threadId)).toEqual([3]);
  });

  it("representative is nearest centroid", () => {
    const db = openDb(":memory:", DIMS);
    const vs = [unit(1, 0.4, 0, 0), unit(1, 0.05, 0, 0), unit(1, -0.3, 0, 0)];
    vs.forEach((v, i) => seed(db, i + 1, v, 10 - i));
    const [t1, t2, t3] = unclusteredThreads(db, 10);
    const id = createCluster(db, t1!, NOW);
    joinCluster(db, id, t2!, dist(vs[0]!, vs[1]!), NOW);
    joinCluster(db, id, t3!, dist(vs[0]!, vs[2]!), NOW);
    expect(getCluster(db, id)!.representativeThreadId).toBe(2);
  });
});
