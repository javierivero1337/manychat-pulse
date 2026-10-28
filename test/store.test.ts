import { describe, expect, it } from "vitest";
import { migrate, openDb } from "../src/store/db.js";
import { upsertDoc } from "../src/store/docs.js";
import { markEnrichFailed, saveEmbedding, saveEnrichment } from "../src/store/enrichments.js";
import { threadsNeedingDetail, threadsNeedingEnrichment, upsertPosts, upsertThread, waitingThreads } from "../src/store/threads.js";
import type { ThreadRow } from "../src/store/types.js";
import type { Enrichment } from "../src/enrich/schema.js";

const NOW = "2026-10-27T12:00:00.000Z";
const hoursAgo = (h: number) => new Date(Date.parse(NOW) - h * 3600_000).toISOString();

function thread(id: number, over: Partial<ThreadRow> = {}): ThreadRow {
  return {
    id, categoryId: 6, title: `Thread ${id}`, slug: `thread-${id}`, createdAt: hoursAgo(10), lastPostedAt: hoursAgo(9),
    postsCount: 1, likeCount: 0, views: 10, hasAcceptedAnswer: false, fetchedAt: NOW, ...over,
  };
}

const enrichment: Enrichment = {
  kind: "bug", area: "Grok Bot", appVersion: "0.68.1", os: "mac", model: null, hasRequestId: false,
  ticketIds: [], sentiment: -1, summary: "Bot computer frozen.",
};

describe("store", () => {
  it("migrates idempotently", () => {
    const db = openDb(":memory:");
    migrate(db);
    const n = (db.prepare("SELECT count(*) AS n FROM schema_migrations").get() as { n: number }).n;
    expect(n).toBe(4);
  });

  it("vec loaded", () => {
    const db = openDb(":memory:");
    expect(typeof (db.prepare("SELECT vec_version() AS v").get() as { v: string }).v).toBe("string");
  });

  it("upsert thread no dup", () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1));
    upsertThread(db, thread(1, { title: "Renamed", postsCount: 3 }));
    const rows = db.prepare("SELECT title, posts_count FROM threads").all();
    expect(rows).toEqual([{ title: "Renamed", posts_count: 3 }]);
  });

  it("needs detail on change", () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { firstStaffReplyAt: null }));
    upsertThread(db, thread(2, { firstStaffReplyAt: null }));
    const listed = [thread(1), thread(2, { postsCount: 2, lastPostedAt: hoursAgo(1) }), thread(3)];
    expect(threadsNeedingDetail(db, listed)).toEqual([2, 3]);
  });

  it("needs enrichment includes stale failed", () => {
    const db = openDb(":memory:");
    for (const id of [1, 2, 3]) upsertThread(db, thread(id, { firstStaffReplyAt: null }));
    upsertPosts(db, [{ id: 10, threadId: 1, postNumber: 1, author: "a", isStaff: false, createdAt: hoursAgo(10), text: "hi" }]);
    saveEnrichment(db, 1, enrichment, "e1");
    markEnrichFailed(db, 2, "e1", "bad json");
    db.prepare("UPDATE enrichments SET created_at = ? WHERE thread_id = 2").run(hoursAgo(2));
    markEnrichFailed(db, 3, "e1", "bad json");
    db.prepare("UPDATE enrichments SET created_at = ? WHERE thread_id = 3").run(hoursAgo(0.5));
    expect(threadsNeedingEnrichment(db, "e1", 10, NOW).map((t) => t.id)).toEqual([2]);
    expect(threadsNeedingEnrichment(db, "e2", 10, NOW).map((t) => t.id).sort()).toEqual([1, 2, 3]);
    const [t1] = threadsNeedingEnrichment(db, "e2", 10, NOW).filter((t) => t.id === 1);
    expect(t1!.posts[0]!.isStaff).toBe(false);
  });

  it("waiting excludes staff-replied", () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { firstStaffReplyAt: null, createdAt: hoursAgo(8) }));
    upsertThread(db, thread(2, { firstStaffReplyAt: hoursAgo(5), createdAt: hoursAgo(9) }));
    upsertThread(db, thread(3, { firstStaffReplyAt: null, createdAt: hoursAgo(2) }));
    upsertThread(db, thread(4, { firstStaffReplyAt: null, createdAt: hoursAgo(20) }));
    upsertThread(db, thread(5)); // never detail-fetched: unknown, not waiting
    expect(waitingThreads(db, { minHours: 4, nowIso: NOW }).map((t) => t.id)).toEqual([4, 1]);
  });

  it("waiting filters categories", () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1, { firstStaffReplyAt: null, categoryId: 6 }));
    upsertThread(db, thread(2, { firstStaffReplyAt: null, categoryId: 18 }));
    expect(waitingThreads(db, { minHours: 4, nowIso: NOW, categoryIds: [6, 8] }).map((t) => t.id)).toEqual([1]);
  });

  it("embedding dim check", () => {
    const db = openDb(":memory:");
    upsertThread(db, thread(1));
    expect(() => saveEmbedding(db, 1, new Float32Array(3))).toThrow("embedding has 3 dims, expected 1024");
    saveEmbedding(db, 1, new Float32Array(1024).fill(0.1));
    saveEmbedding(db, 1, new Float32Array(1024).fill(0.2));
    expect((db.prepare("SELECT count(*) AS n FROM vec_threads").get() as { n: number }).n).toBe(1);
  });

  it("doc unchanged by hash", () => {
    const db = openDb(":memory:");
    const doc = { path: "/docs/a.md", title: "A", section: "S", markdown: "# A", hash: "h1", fetchedAt: NOW };
    expect(upsertDoc(db, doc)).toBe("inserted");
    expect(upsertDoc(db, doc)).toBe("unchanged");
    expect(upsertDoc(db, { ...doc, hash: "h2" })).toBe("updated");
  });
});
