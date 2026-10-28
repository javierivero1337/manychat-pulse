import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildServer } from "../src/api/server.js";
import { assignClusters } from "../src/cluster/assign.js";
import { clusterLikes, clusterThreadsSince, clustersOfKindActiveSince, createCluster, getCluster, unclusteredThreads } from "../src/store/clusters.js";
import { migrate, openDb } from "../src/store/db.js";
import { saveEmbedding, saveEnrichment } from "../src/store/enrichments.js";
import { upsertThread } from "../src/store/threads.js";
import type { Db } from "../src/store/types.js";
import type { Enrichment } from "../src/enrich/schema.js";

const DIMS = 4;
const NOW = "2026-10-27T12:00:00.000Z";
const hoursAgo = (h: number) => new Date(Date.parse(NOW) - h * 3600_000).toISOString();
const OPTS = { limit: 200, maxDistance: 0.62, openDays: 14, nowIso: NOW };

const enrichment: Enrichment = {
  kind: "bug", area: "Grok Bot", appVersion: null, os: null, model: null, hasRequestId: false,
  ticketIds: [], sentiment: 0, summary: "s",
};

function unit(...xs: number[]): Float32Array {
  const n = Math.hypot(...xs);
  return new Float32Array(xs.map((x) => x / n));
}

function seed(db: Db, id: number, v: Float32Array, createdH = 10) {
  upsertThread(db, {
    id, categoryId: 6, title: `T${id}`, slug: `t${id}`, createdAt: hoursAgo(createdH), lastPostedAt: hoursAgo(createdH),
    postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW,
  });
  saveEnrichment(db, id, enrichment, "e1");
  saveEmbedding(db, id, v, DIMS);
}

/** Three near-duplicates (within 0.2 of each other) and one unrelated thread. */
function seedFour(db: Db) {
  seed(db, 1, unit(1, 0.05, 0, 0), 10);
  seed(db, 2, unit(1, -0.05, 0.05, 0), 9);
  seed(db, 3, unit(1, 0.08, -0.04, 0), 8);
  seed(db, 4, unit(0, 0, 0, 1), 7);
}

const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

describe("assignClusters", () => {
  it("similar threads share a cluster", () => {
    const db = openDb(":memory:", DIMS);
    seedFour(db);
    expect(assignClusters(db, OPTS)).toEqual({ assigned: 4, created: 2, closed: 0 });
    const sizes = (db.prepare("SELECT thread_count AS n FROM clusters ORDER BY n DESC").all() as { n: number }[]).map((r) => r.n);
    expect(sizes).toEqual([3, 1]);
  });

  it("idempotent", () => {
    const db = openDb(":memory:", DIMS);
    seedFour(db);
    assignClusters(db, OPTS);
    expect(assignClusters(db, OPTS)).toEqual({ assigned: 0, created: 0, closed: 0 });
  });

  it("quiet cluster closes and does not absorb", () => {
    const db = openDb(":memory:", DIMS);
    seed(db, 1, unit(1, 0, 0, 0), 15 * 24);
    const oldId = createCluster(db, unclusteredThreads(db, 1)[0]!, NOW);
    seed(db, 2, unit(1, 0.02, 0, 0), 1);
    expect(assignClusters(db, OPTS)).toEqual({ assigned: 1, created: 1, closed: 1 });
    expect(getCluster(db, oldId)).toMatchObject({ status: "closed", threadCount: 1 });
  });

  it("health counts clusters", async () => {
    const db = openDb(":memory:", DIMS);
    seedFour(db);
    assignClusters(db, OPTS);
    const app = buildServer(db, { webDist: null, forumBase: "https://forum.cursor.com", now: () => new Date(NOW) });
    apps.push(app);
    const res = await app.inject({ url: "/api/health" });
    expect(res.json().counts).toMatchObject({ clusters: 2, clustered: 4 });
  });
});

describe("cluster kind", () => {
  const feature: Enrichment = { ...enrichment, kind: "feature" };
  function seedKind(db: Db, id: number, v: Float32Array, createdH: number, e: Enrichment) {
    upsertThread(db, {
      id, categoryId: 5, title: `T${id}`, slug: `t${id}`, createdAt: hoursAgo(createdH), lastPostedAt: hoursAgo(createdH),
      postsCount: 1, likeCount: id, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW,
    });
    saveEnrichment(db, id, e, "e1");
    saveEmbedding(db, id, v, DIMS);
  }

  it("feature thread skips nearer issue cluster", () => {
    const db = openDb(":memory:", DIMS);
    seedKind(db, 1, unit(1, 0, 0, 0), 10, enrichment);
    seedKind(db, 2, unit(1, 0.4, 0, 0), 9, feature);
    assignClusters(db, OPTS);
    seedKind(db, 3, unit(1, 0.1, 0, 0), 1, feature);
    assignClusters(db, OPTS);
    const rows = db.prepare("SELECT m.thread_id AS t, c.kind FROM cluster_members m JOIN clusters c ON c.id = m.cluster_id ORDER BY t").all();
    expect(rows).toEqual([{ t: 1, kind: "issue" }, { t: 2, kind: "feature" }, { t: 3, kind: "feature" }]);
    const ids = db.prepare("SELECT cluster_id AS c FROM cluster_members WHERE thread_id IN (2, 3)").all() as { c: number }[];
    expect(ids[0]!.c).toBe(ids[1]!.c);
  });

  it("feature cluster stays open and joinable after 30 days", () => {
    const db = openDb(":memory:", DIMS);
    seedKind(db, 1, unit(1, 0, 0, 0), 40 * 24, feature);
    assignClusters(db, OPTS);
    seedKind(db, 2, unit(1, 0.05, 0, 0), 1, feature);
    expect(assignClusters(db, OPTS)).toEqual({ assigned: 1, created: 0, closed: 0 });
    expect(getCluster(db, 1)).toMatchObject({ kind: "feature", status: "open", threadCount: 2 });
  });

  it("issue clusters still close after 14 days", () => {
    const db = openDb(":memory:", DIMS);
    seedKind(db, 1, unit(1, 0, 0, 0), 15 * 24, enrichment);
    assignClusters(db, OPTS);
    expect(assignClusters(db, OPTS).closed).toBe(1);
  });

  it("migration marks existing feature clusters", () => {
    const db = openDb(":memory:", DIMS);
    seedKind(db, 1, unit(1, 0, 0, 0), 10, feature);
    const id = createCluster(db, { ...unclusteredThreads(db, 1)[0]!, kind: "issue" }, NOW);
    db.prepare("UPDATE clusters SET status = 'closed' WHERE id = ?").run(id);
    db.prepare("DELETE FROM schema_migrations WHERE version = 4").run();
    db.exec("CREATE TABLE clusters_tmp AS SELECT id, area, created_at, last_thread_at, thread_count, representative_thread_id, status FROM clusters");
    db.exec("DROP TABLE backfill_state");
    // Rebuild the pre-migration-4 shape (no kind column), then run the migration for real.
    db.pragma("foreign_keys = OFF");
    db.exec("DROP TABLE clusters; CREATE TABLE clusters (id INTEGER PRIMARY KEY AUTOINCREMENT, area TEXT NOT NULL, created_at TEXT NOT NULL, last_thread_at TEXT NOT NULL, thread_count INTEGER NOT NULL, representative_thread_id INTEGER NOT NULL, status TEXT NOT NULL); INSERT INTO clusters SELECT * FROM clusters_tmp; DROP TABLE clusters_tmp;");
    db.pragma("foreign_keys = ON");
    migrate(db, DIMS);
    expect(getCluster(db, id)).toMatchObject({ kind: "feature", status: "open" });
  });

  it("likes and recent counts", () => {
    const db = openDb(":memory:", DIMS);
    seedKind(db, 3, unit(1, 0, 0, 0), 20 * 24, feature);
    seedKind(db, 4, unit(1, 0.05, 0, 0), 2, feature);
    assignClusters(db, OPTS);
    const [c] = clustersOfKindActiveSince(db, "feature", hoursAgo(30 * 24));
    expect(clusterLikes(db, c!.id)).toBe(7);
    expect(clusterThreadsSince(db, c!.id, hoursAgo(14 * 24))).toBe(1);
  });
});
