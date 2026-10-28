import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildServer } from "../src/api/server.js";
import { assignClusters } from "../src/cluster/assign.js";
import { createCluster, getCluster, unclusteredThreads } from "../src/store/clusters.js";
import { openDb } from "../src/store/db.js";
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
