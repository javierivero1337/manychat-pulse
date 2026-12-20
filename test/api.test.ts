import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildServer } from "../src/api/server.js";
import type { FastifyInstance } from "fastify";
import { openDb } from "../src/store/db.js";
import { upsertDoc } from "../src/store/docs.js";
import { markEnrichFailed, saveEmbedding, saveEnrichment } from "../src/store/enrichments.js";
import { assignClusters } from "../src/cluster/assign.js";
import { createCluster, joinCluster } from "../src/store/clusters.js";
import { saveSynth } from "../src/store/synth.js";
import type { ClusterKind, SynthRow, Verdict } from "../src/store/types.js";
import { upsertIncident } from "../src/store/incidents.js";
import { markOk } from "../src/store/sourceState.js";
import { upsertPosts, upsertThread } from "../src/store/threads.js";
import type { Db, ThreadRow } from "../src/store/types.js";
import type { Enrichment } from "../src/enrich/schema.js";

const NOW = "2026-10-27T12:30:00.000Z";
const FORUM = "https://forum.cursor.com";
const hoursAgo = (h: number) => new Date(Date.parse(NOW) - h * 3600_000).toISOString();

function thread(id: number, over: Partial<ThreadRow> = {}): ThreadRow {
  return {
    id, categoryId: 6, title: `Thread ${id}`, slug: `thread-${id}`, createdAt: hoursAgo(1), lastPostedAt: hoursAgo(1),
    postsCount: 1, likeCount: 0, views: 10, hasAcceptedAnswer: false, fetchedAt: NOW, ...over,
  };
}

function enrichment(area: Enrichment["area"]): Enrichment {
  return {
    kind: "bug", area, appVersion: null, os: null, model: null, hasRequestId: false,
    ticketIds: [], sentiment: -1, summary: "Something broke.",
  };
}

const apps: FastifyInstance[] = [];
function make(db: Db, webDist: string | null = null): FastifyInstance {
  const app = buildServer(db, { webDist, forumBase: FORUM, now: () => new Date(NOW) });
  apps.push(app);
  return app;
}

afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

describe("api", () => {
  it("health counts", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1));
    upsertThread(db, thread(2));
    upsertThread(db, thread(3));
    saveEnrichment(db, 1, enrichment("Agent"), "e1");
    markEnrichFailed(db, 2, "e1", "bad json");
    upsertDoc(db, { path: "/a.md", title: "A", section: "s", markdown: "a", hash: "h1", fetchedAt: NOW });
    upsertDoc(db, { path: "/b.md", title: "B", section: "s", markdown: "b", hash: "h2", fetchedAt: NOW });
    upsertIncident(db, { id: "i1", name: "Outage", impact: "major", status: "investigating", createdAt: hoursAgo(1), resolvedAt: null, updates: [], shortlink: "x" });
    markOk(db, "forum", NOW);
    const res = await make(db).inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ok: true,
      counts: { threads: 3, enriched: 1, enrichFailed: 1, docs: 2, incidents: 1 },
      sources: [{ source: "forum", lastOkAt: NOW }, { source: "status", lastOkAt: null, lastError: null, lastErrorAt: null }, expect.anything(), expect.anything(), expect.anything(), expect.anything(), expect.anything(), expect.anything()],
    });
  });

  it("now stats with fixed clock", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { title: "Grok frozen", createdAt: hoursAgo(1), firstStaffReplyAt: hoursAgo(0.5) }));
    upsertThread(db, thread(2, { title: "Billing issue", createdAt: hoursAgo(5), firstStaffReplyAt: null }));
    upsertThread(db, thread(3, { title: "Old grok", createdAt: hoursAgo(30), firstStaffReplyAt: null }));
    upsertThread(db, thread(4, { title: "Agent crash", createdAt: hoursAgo(10), firstStaffReplyAt: hoursAgo(9) }));
    saveEnrichment(db, 4, enrichment("Grok Bot"), "e1");
    upsertThread(db, thread(5, { title: "Tab lag", createdAt: hoursAgo(20) })); // no detail fetch: not waiting
    upsertIncident(db, { id: "open", name: "Open", impact: "minor", status: "investigating", createdAt: hoursAgo(3), resolvedAt: null, updates: [], shortlink: "a" });
    upsertIncident(db, { id: "done", name: "Done", impact: "minor", status: "resolved", createdAt: hoursAgo(2), resolvedAt: hoursAgo(1), updates: [], shortlink: "b" });

    const res = await make(db).inject({ method: "GET", url: "/api/now" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.generatedAt).toBe(NOW);
    expect(body.stats).toEqual({ threads24h: 4, waiting4h: 2, activeIncidents: 1, grokShare24h: 0.5 });
    expect(body.waiting.map((t: { id: number }) => t.id)).toEqual([3, 2]);
    expect(body.waiting[1]).toMatchObject({ url: `${FORUM}/t/thread-2/2`, hoursWithoutStaff: 5 });
    expect(body.incidents.map((i: { id: string }) => i.id)).toEqual(["done", "open"]);
  });

  it("topArea2h picks busiest area", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { createdAt: hoursAgo(1) }));
    upsertThread(db, thread(2, { createdAt: hoursAgo(1.5) }));
    upsertThread(db, thread(3, { createdAt: hoursAgo(0.5) }));
    upsertThread(db, thread(4, { createdAt: hoursAgo(5) }));
    saveEnrichment(db, 1, enrichment("Grok Bot"), "e1");
    saveEnrichment(db, 2, enrichment("Grok Bot"), "e1");
    saveEnrichment(db, 3, enrichment("Agent"), "e1");
    saveEnrichment(db, 4, enrichment("Agent"), "e1");
    const res = await make(db).inject({ method: "GET", url: "/api/now" });
    expect(res.json().topArea2h).toEqual({ area: "Grok Bot", count: 2 });
  });

  it("volume has 48 zero-filled buckets", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { createdAt: hoursAgo(0.5) }));
    upsertThread(db, thread(2, { createdAt: hoursAgo(5) }));
    upsertThread(db, thread(3, { createdAt: hoursAgo(47) }));
    upsertThread(db, thread(4, { createdAt: hoursAgo(60) })); // outside the window
    const { volume } = (await make(db).inject({ method: "GET", url: "/api/now" })).json();
    expect(volume).toHaveLength(48);
    expect(volume[47].hour).toBe("2026-10-27T12:00:00.000Z");
    expect(volume[0].hour).toBe("2026-10-25T13:00:00.000Z");
    expect(volume.reduce((sum: number, b: { count: number }) => sum + b.count, 0)).toBe(3);
    expect(volume.filter((b: { count: number }) => b.count === 0)).toHaveLength(45);
  });

  it("threads limit clamp", async () => {
    const db = openDb(":memory:");
    for (const id of [1, 2, 3]) upsertThread(db, thread(id));
    const app = make(db);
    const all = await app.inject({ method: "GET", url: "/api/threads?limit=999" });
    expect(all.statusCode).toBe(200);
    expect(all.json().threads.length).toBeLessThanOrEqual(200);
    expect(all.json().threads).toHaveLength(3);
    const one = await app.inject({ method: "GET", url: "/api/threads?limit=1" });
    expect(one.json().threads).toHaveLength(1);
  });

  it("bad since 400", async () => {
    const db = openDb(":memory:");
    const res = await make(db).inject({ method: "GET", url: "/api/threads?since=yesterday" });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "since must be ISO-8601" });
  });

  it("spa fallback", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pulse-web-"));
    writeFileSync(join(dir, "index.html"), "<html><body>PULSE</body></html>");
    const db = openDb(":memory:");
    const app = make(db, dir);
    const page = await app.inject({ method: "GET", url: "/some/page" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("PULSE");
    const missing = await app.inject({ method: "GET", url: "/api/nope" });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "not found" });
  });

  it("bootstraps the Manychat sidebar before its API data arrives on home and deep links", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pulse-manychat-web-"));
    const db = openDb(":memory:");
    writeFileSync(join(dir, "index.html"), "<html><head><title>Cursor Forum Pulse · unofficial</title></head><body>PULSE</body></html>");
    const app = buildServer(db, { webDist: dir, forumBase: "https://community.manychat.com" });
    try {
      for (const url of ["/", "/index.html", "/docs-gaps", "/triage"]) {
        const res = await app.inject({ method: "GET", url });
        expect(res.statusCode).toBe(200);
        expect(res.headers["cache-control"]).toBe("no-store");
        expect(res.body).toContain('<meta name="pulse-mode" content="manychat">');
        expect(res.body).toContain("<title>Manychat Pulse</title>");
      }
    } finally {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("thread detail with first post and staff reply", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(7, { title: "Agent loops", postsCount: 3 }));
    upsertPosts(db, [
      { id: 70, threadId: 7, postNumber: 1, author: "dana", isStaff: false, createdAt: hoursAgo(5), text: "It loops." },
      { id: 71, threadId: 7, postNumber: 2, author: "lee", isStaff: false, createdAt: hoursAgo(4), text: "Same here." },
      { id: 72, threadId: 7, postNumber: 3, author: "sam", isStaff: true, createdAt: hoursAgo(3), text: "Looking into it." },
    ]);
    saveEnrichment(db, 7, enrichment("Agent"), "e1");
    const app = make(db);
    const res = await app.inject({ method: "GET", url: "/api/threads/7" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.thread).toMatchObject({ id: 7, title: "Agent loops", category: "Bug reports", url: `${FORUM}/t/thread-7/7` });
    expect(body.thread.enrichment.area).toBe("Agent");
    expect(body.firstPost).toMatchObject({ author: "dana", text: "It loops.", isStaff: false });
    expect(body.firstStaffReply).toMatchObject({ author: "sam", postNumber: 3 });
    expect((await app.inject({ method: "GET", url: "/api/threads/999" })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/api/threads/abc" })).statusCode).toBe(400);
  });
});

/** A 1024-dim unit vector near axis `axis`, nudged by `jitter` so near-duplicates aren't identical. */
function vec(axis: number, jitter: number): Float32Array {
  const v = new Float32Array(1024);
  v[axis] = 1;
  v[(axis + 1) % 1024] = jitter;
  const n = Math.hypot(1, jitter);
  return v.map((x) => x / n);
}

const minutesAfter = (iso: string, m: number) => new Date(Date.parse(iso) + m * 60_000).toISOString();

/** Four Grok Bot threads at T, T+10, T+30, T+60 min, clustered together. */
function seedBurst(db: Db, startIso: string, over: Partial<ThreadRow> = {}) {
  [0, 10, 30, 60].forEach((m, i) => {
    const id = 100 + i;
    const at = minutesAfter(startIso, m);
    upsertThread(db, thread(id, { title: `Grok Bot computer frozen ${i}`, createdAt: at, lastPostedAt: at, firstStaffReplyAt: null, ...over }));
    saveEnrichment(db, id, enrichment("Grok Bot"), "e1");
    saveEmbedding(db, id, vec(0, i * 0.05));
  });
  assignClusters(db, { limit: 100, maxDistance: 0.65, openDays: 14, nowIso: NOW });
}

describe("phase 2 api", () => {
  it("incidents lists a matched burst with lead time", async () => {
    const db = openDb(":memory:");
    const t = hoursAgo(3);
    seedBurst(db, t);
    upsertIncident(db, { id: "g1", name: "Delayed responses in Grok Bot", impact: "minor", status: "resolved", createdAt: minutesAfter(t, 38), resolvedAt: hoursAgo(1), updates: [], shortlink: "https://stspg.io/g1" });
    const body = (await make(db).inject({ url: "/api/incidents" })).json();
    expect(body.bursts).toHaveLength(1);
    expect(body.bursts[0]).toMatchObject({ leadMinutes: 38, aheadMinutes: null, threadsInWindow: 4, startedAt: t, area: "Grok Bot" });
    expect(body.bursts[0].incident.name).toBe("Delayed responses in Grok Bot");
    expect(body.bursts[0].samples).toHaveLength(3);
    expect(body.quietIncidents).toEqual([]);
  });

  it("burst ahead of status page", async () => {
    const db = openDb(":memory:");
    seedBurst(db, hoursAgo(1.5));
    const [b] = (await make(db).inject({ url: "/api/incidents" })).json().bursts;
    expect(b).toMatchObject({ incident: null, endedAt: null, aheadMinutes: 90, leadMinutes: null });
  });

  it("quiet incident", async () => {
    const db = openDb(":memory:");
    upsertIncident(db, { id: "q", name: "Degraded Bitbucket integrations", impact: "minor", status: "resolved", createdAt: hoursAgo(20), resolvedAt: hoursAgo(19), updates: [], shortlink: "x" });
    const body = (await make(db).inject({ url: "/api/incidents" })).json();
    expect(body.bursts).toEqual([]);
    expect(body.quietIncidents.map((i: { id: string }) => i.id)).toEqual(["q"]);
  });

  it("escalations rank ticket over age", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { title: "A", createdAt: hoursAgo(10), firstStaffReplyAt: null }));
    upsertThread(db, thread(2, { title: "B", createdAt: hoursAgo(20), firstStaffReplyAt: null }));
    saveEnrichment(db, 1, { ...enrichment("Agent"), sentiment: 0, ticketIds: ["T-I8096"] }, "e1");
    saveEnrichment(db, 2, { ...enrichment("Agent"), sentiment: 0 }, "e1");
    const body = (await make(db).inject({ url: "/api/escalations" })).json();
    expect(body.threads.map((t: { id: number }) => t.id)).toEqual([1, 2]);
    expect(body.threads[0].reasons.map((r: { text: string }) => r.text)).toEqual(["No staff reply · 10h", "T-I8096"]);
    expect(body).toMatchObject({ total: 2, inOutage: 0 });
  });

  it("escalations flag threads in a live burst", async () => {
    const db = openDb(":memory:");
    seedBurst(db, hoursAgo(1.5));
    const body = (await make(db).inject({ url: "/api/escalations" })).json();
    expect(body.inOutage).toBeGreaterThan(0);
    expect(body.threads[0].reasons.at(-1)).toEqual({ tone: "hot", text: "Part of an outage" });
  });

  it("cluster detail 404 and 400", async () => {
    const db = openDb(":memory:");
    seedBurst(db, hoursAgo(3));
    const app = make(db);
    const ok = (await app.inject({ url: "/api/clusters/1" })).json();
    expect(ok).toMatchObject({ id: 1, threadCount: 4, area: "Grok Bot" });
    expect(ok.threads).toHaveLength(4);
    expect(ok.burst.clusterId).toBe(1);
    expect((await app.inject({ url: "/api/clusters/99" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/api/clusters/x" })).statusCode).toBe(400);
  });

  it("now includes bursts", async () => {
    const db = openDb(":memory:");
    seedBurst(db, hoursAgo(3));
    expect((await make(db).inject({ url: "/api/now" })).json().bursts).toHaveLength(1);
  });
});

/** A Grok Bot cluster of `n` threads (ids from `firstId`), its newest thread `ageH` hours old. */
function seedCluster(db: Db, firstId: number, n: number, ageH = 1, kind: ClusterKind = "issue"): number {
  let id = 0;
  for (let i = 0; i < n; i++) {
    const tid = firstId + i;
    const at = hoursAgo(ageH + i);
    upsertThread(db, thread(tid, { title: `Raw title ${tid}!!`, createdAt: at, lastPostedAt: at }));
    saveEnrichment(db, tid, enrichment("Grok Bot"), "e1");
    const v = vec(0, 0);
    saveEmbedding(db, tid, v);
    const u = { threadId: tid, createdAt: at, area: "Grok Bot", embedding: v, kind };
    if (i === 0) id = createCluster(db, u, NOW);
    else joinCluster(db, id, u, 0, NOW);
  }
  return id;
}

function synth(clusterId: number, verdict: Verdict, over: Partial<SynthRow> = {}): SynthRow {
  return {
    clusterId, promptVersion: "s2", status: "ok", threadCountAt: 2, label: `Label ${clusterId}`, summary: "Users see it.",
    verdict, reason: "Because.", citedPaths: ["/docs/bot.md"], article: verdict === "covered" ? null : "# Article", reply: "Hi.",
    error: null, attemptedAt: NOW, ...over,
  };
}

describe("phase 3 api", () => {
  it("docs gaps ranks missing first then score", async () => {
    const db = openDb(":memory:");
    upsertDoc(db, { path: "/docs/bot.md", title: "Grok Bot", section: "docs", markdown: "x", hash: "h", fetchedAt: NOW });
    const covered = seedCluster(db, 10, 5);
    const missingOld = seedCluster(db, 20, 2, 24 * 7);
    const missingNew = seedCluster(db, 30, 2);
    const stale = seedCluster(db, 40, 3);
    saveSynth(db, synth(covered, "covered"));
    saveSynth(db, synth(missingOld, "missing"));
    saveSynth(db, synth(missingNew, "missing"));
    saveSynth(db, synth(stale, "stale"));
    const body = (await make(db).inject({ url: "/api/docs-gaps" })).json();
    expect(body.gaps.map((g: { clusterId: number }) => g.clusterId)).toEqual([missingNew, missingOld, stale, covered]);
    expect(body.counts).toEqual({ missing: 2, stale: 1, covered: 1, pending: 0 });
    expect(body.freshness).toEqual({ synthOkAt: null, latestBreakdownAt: NOW });
    expect(body.gaps[0]).toMatchObject({ label: `Label ${missingNew}`, hasArticle: true, cited: [{ title: "Grok Bot", url: "https://cursor.com/docs/bot" }] });
    expect(body.gaps[1].score).toBeCloseTo(1, 1);
  });

  it("docs gaps excludes feature clusters", async () => {
    const db = openDb(":memory:");
    const issue = seedCluster(db, 10, 2);
    const feature = seedCluster(db, 20, 3, 1, "feature");
    saveSynth(db, synth(issue, "missing"));
    saveSynth(db, synth(feature, "missing", { promptVersion: "f1", article: null }));
    const body = (await make(db).inject({ url: "/api/docs-gaps" })).json();
    expect(body.gaps.map((g: { clusterId: number }) => g.clusterId)).toEqual([issue]);
    expect(body.counts).toEqual({ missing: 1, stale: 0, covered: 0, pending: 0 });
    const detail = (await make(db).inject({ url: `/api/clusters/${feature}` })).json();
    expect(detail).toMatchObject({ kind: "feature", synth: { kind: "feature", verdict: "missing", article: null } });
  });

  it("docs gaps counts pending", async () => {
    const db = openDb(":memory:");
    const a = seedCluster(db, 10, 2);
    seedCluster(db, 20, 3);
    seedCluster(db, 30, 1);
    saveSynth(db, synth(a, "missing", { status: "failed", label: null, verdict: null }));
    const body = (await make(db).inject({ url: "/api/docs-gaps" })).json();
    expect(body.gaps).toEqual([]);
    expect(body.counts.pending).toBe(2);
  });

  it("cluster detail carries synth with doc urls", async () => {
    const db = openDb(":memory:");
    upsertDoc(db, { path: "/docs/bot.md", title: "Grok Bot", section: "docs", markdown: "x", hash: "h", fetchedAt: NOW });
    const id = seedCluster(db, 10, 2);
    saveSynth(db, synth(id, "stale", { citedPaths: ["/docs/bot.md", "/docs/gone.md"] }));
    const body = (await make(db).inject({ url: `/api/clusters/${id}` })).json();
    expect(body.title).toBe(`Label ${id}`);
    expect(body.synth).toMatchObject({ verdict: "stale", article: "# Article", cited: [{ title: "Grok Bot", url: "https://cursor.com/docs/bot" }] });
    const bare = seedCluster(db, 20, 2);
    expect((await make(db).inject({ url: `/api/clusters/${bare}` })).json()).toMatchObject({ synth: null, title: "Raw title 20!!" });
  });

  it("burst title uses synth label", async () => {
    const db = openDb(":memory:");
    seedBurst(db, hoursAgo(1.5));
    const [b] = (await make(db).inject({ url: "/api/incidents" })).json().bursts;
    saveSynth(db, synth(b.clusterId, "missing", { label: "Grok Bot computer stops responding" }));
    const [after] = (await make(db).inject({ url: "/api/incidents" })).json().bursts;
    expect(after.title).toBe("Grok Bot computer stops responding");
  });
});

describe("phase 4 api", () => {
  it("triage ranks most missing first", async () => {
    const db = openDb(":memory:");
    const base = enrichment("Agent");
    [
      { id: 1, e: { ...base, appVersion: "3.27.1", os: "mac" as const }, h: 10 },
      { id: 2, e: { ...base }, h: 3 },
      { id: 3, e: { ...base, area: "Grok Bot" as const }, h: 6 },
    ].forEach(({ id, e, h }) => {
      upsertThread(db, thread(id, { createdAt: hoursAgo(h), firstStaffReplyAt: null }));
      upsertPosts(db, [{ id: id * 10, threadId: id, postNumber: 1, author: "u", isStaff: false, createdAt: hoursAgo(h), text: "x" }]);
      saveEnrichment(db, id, e, "e1");
    });
    const body = (await make(db).inject({ url: "/api/triage" })).json();
    expect(body.threads.map((t: { id: number }) => t.id)).toEqual([2, 3, 1]);
    expect(body).toMatchObject({ total: 3, missingAll: 2 });
    expect(body.threads[0].missing).toEqual(["requestId", "version", "os"]);
    expect(body.threads[0].reply.cited).toHaveLength(2);
  });

  it("regressions route", async () => {
    const db = openDb(":memory:");
    [5, 4, 3].forEach((h, i) => {
      upsertThread(db, thread(500 + i, { createdAt: hoursAgo(h * 24) }));
      saveEnrichment(db, 500 + i, { ...enrichment("Agent"), appVersion: "3.27.1" }, "e1");
    });
    const body = (await make(db).inject({ url: "/api/regressions" })).json();
    expect(body).toMatchObject({ windowDays: 21, flagged: 0, unparsed: 0 });
    expect(body.rows[0]).toMatchObject({ area: "Agent", line: "3.27", threads: 3 });
  });

  it("feature requests rank by score", async () => {
    const db = openDb(":memory:");
    const repeated = seedCluster(db, 10, 3, 1, "feature");
    const old = seedCluster(db, 20, 1, 24 * 60, "feature");
    db.prepare("UPDATE threads SET like_count = 50 WHERE id = ?").run(20);
    const body = (await make(db).inject({ url: "/api/feature-requests" })).json();
    expect(body.rows.map((r: { clusterId: number }) => r.clusterId)).toEqual([old, repeated]);
    expect(body.rows.map((r: { score: number }) => r.score)).toEqual([11, 9]);
    expect(body).toMatchObject({ total: 2, repeated: 1 });
  });

  it("unlabeled cluster uses thread title", async () => {
    const db = openDb(":memory:");
    const id = seedCluster(db, 10, 1, 1, "feature");
    const body = (await make(db).inject({ url: "/api/feature-requests" })).json();
    expect(body.rows[0]).toMatchObject({ clusterId: id, labeled: false, label: "Raw title 10!!", verdict: null });
  });

  it("issue clusters are not listed", async () => {
    const db = openDb(":memory:");
    seedCluster(db, 10, 2);
    const feature = seedCluster(db, 20, 1, 1, "feature");
    const body = (await make(db).inject({ url: "/api/feature-requests" })).json();
    expect(body.rows.map((r: { clusterId: number }) => r.clusterId)).toEqual([feature]);
    expect(body.total).toBe(1);
  });
});

describe("phase 5 api", () => {
  it("escalations filter by area keeps counts", async () => {
    const db = openDb(":memory:");
    [1, 2, 3].forEach((id) => upsertThread(db, thread(id, { title: `Thread ${id}`, createdAt: hoursAgo(5), firstStaffReplyAt: null })));
    saveEnrichment(db, 1, enrichment("Grok Bot"), "e1");
    saveEnrichment(db, 2, enrichment("Grok Bot"), "e1");
    saveEnrichment(db, 3, enrichment("Agent"), "e1");
    const body = (await make(db).inject({ url: "/api/escalations?area=Grok%20Bot" })).json();
    expect(body.threads.map((t: { id: number }) => t.id).sort()).toEqual([1, 2]);
    expect(body.areaCounts).toEqual({ "Grok Bot": 2, Agent: 1 });
    expect(body.total).toBe(2);
  });

  it("triage window 24h drops older", async () => {
    const db = openDb(":memory:");
    [
      { id: 1, h: 30 },
      { id: 2, h: 3 },
    ].forEach(({ id, h }) => {
      upsertThread(db, thread(id, { createdAt: hoursAgo(h), firstStaffReplyAt: null }));
      upsertPosts(db, [{ id: id * 10, threadId: id, postNumber: 1, author: "u", isStaff: false, createdAt: hoursAgo(h), text: "x" }]);
      saveEnrichment(db, id, { ...enrichment("Agent"), appVersion: null }, "e1");
    });
    const body = (await make(db).inject({ url: "/api/triage?window=24h" })).json();
    expect(body.threads.map((t: { id: number }) => t.id)).toEqual([2]);
    expect(body.total).toBe(1);
  });

  it("invalid filter falls back", async () => {
    const db = openDb(":memory:");
    const body = (await make(db).inject({ url: "/api/escalations?window=90d&area=Nope" })).json();
    expect(body.filter).toEqual({ area: null, window: "7d", q: "" });
    expect(body.windows).toEqual(["7d", "24h"]);
  });

  it("query filters by title and summary", async () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { title: "Login loop on mac", createdAt: hoursAgo(5), firstStaffReplyAt: null }));
    upsertThread(db, thread(2, { title: "Other", createdAt: hoursAgo(5), firstStaffReplyAt: null }));
    upsertThread(db, thread(3, { title: "Unrelated", createdAt: hoursAgo(5), firstStaffReplyAt: null }));
    saveEnrichment(db, 2, { ...enrichment("Agent"), summary: "The LOGIN button does nothing." }, "e1");
    saveEnrichment(db, 1, enrichment("Agent"), "e1");
    saveEnrichment(db, 3, enrichment("Agent"), "e1");
    const body = (await make(db).inject({ url: "/api/escalations?q=login" })).json();
    expect(body.threads.map((t: { id: number }) => t.id).sort()).toEqual([1, 2]);
    expect(body.filter.q).toBe("login");
    expect(body.total).toBe(2);
  });

  it("incidents filter by area", async () => {
    const db = openDb(":memory:");
    const t = hoursAgo(3);
    seedBurst(db, t);
    [0, 10, 30, 60].forEach((m, i) => {
      const id = 200 + i;
      const at = minutesAfter(t, m);
      upsertThread(db, thread(id, { title: `Agent login loop ${i}`, createdAt: at, lastPostedAt: at, firstStaffReplyAt: null }));
      saveEnrichment(db, id, enrichment("Agent"), "e1");
      saveEmbedding(db, id, vec(5, i * 0.05));
    });
    assignClusters(db, { limit: 100, maxDistance: 0.65, openDays: 14, nowIso: NOW });
    const body = (await make(db).inject({ url: "/api/incidents?area=Agent" })).json();
    expect(body.bursts.map((b: { area: string }) => b.area)).toEqual(["Agent"]);
    expect(body.areaCounts).toEqual({ "Grok Bot": 1, Agent: 1 });
  });

  it("docs gaps query matches a member title", async () => {
    const db = openDb(":memory:");
    upsertDoc(db, { path: "/docs/bot.md", title: "Grok Bot", section: "docs", markdown: "x", hash: "h", fetchedAt: NOW });
    const a = seedCluster(db, 10, 2);
    const b = seedCluster(db, 20, 2);
    saveSynth(db, synth(a, "missing"));
    saveSynth(db, synth(b, "missing"));
    const body = (await make(db).inject({ url: "/api/docs-gaps?q=raw%20title%2011" })).json();
    expect(body.gaps.map((g: { clusterId: number }) => g.clusterId)).toEqual([a]);
    expect(body.counts.missing).toBe(1);
    expect(body.filter.q).toBe("raw title 11");
  });

  it("feature requests window 14d drops an older ask", async () => {
    const db = openDb(":memory:");
    const recent = seedCluster(db, 10, 1, 1, "feature");
    seedCluster(db, 20, 1, 24 * 20, "feature");
    const body = (await make(db).inject({ url: "/api/feature-requests?window=14d" })).json();
    expect(body.rows.map((r: { clusterId: number }) => r.clusterId)).toEqual([recent]);
    expect(body).toMatchObject({ total: 1, windows: ["90d", "30d", "14d"], filter: { window: "14d" } });
  });
});
