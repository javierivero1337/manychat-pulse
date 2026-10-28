import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { backfillStep } from "../src/features/backfill.js";
import type { Fetcher } from "../src/sources/fetcher.js";
import { getBackfill } from "../src/store/backfill.js";
import { openDb } from "../src/store/db.js";
import { getSourceStates } from "../src/store/sourceState.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = "https://forum.cursor.com";
const NOW = new Date("2026-10-28T12:00:00.000Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const pageUrl = (n: number) => `${BASE}/c/5.json?order=created&page=${n}`;

/** A category page of `ids`, each created `days[i]` days ago. */
function page(ids: number[], days: number[], more = true) {
  return JSON.stringify({
    topic_list: {
      more_topics_url: more ? "/c/ideas/feature-requests/5?order=created&page=x" : undefined,
      topics: ids.map((id, i) => ({
        id, title: `Ask ${id}`, slug: `ask-${id}`, category_id: 5, created_at: daysAgo(days[i]!), last_posted_at: daysAgo(days[i]!),
        posts_count: 1, like_count: 2, views: 5,
      })),
    },
  });
}

const detail = (id: number, d: number) =>
  JSON.stringify({
    id, title: `Ask ${id}`, slug: `ask-${id}`, category_id: 5, created_at: daysAgo(d), last_posted_at: daysAgo(d), posts_count: 1,
    like_count: 2, views: 5, post_stream: { posts: [{ id: id * 10, topic_id: id, post_number: 1, username: "u", created_at: daysAgo(d), cooked: "<p>Please add it.</p>" }] },
  });

function fake(routes: Record<string, { status: number; text: string }>, calls: string[] = []): Fetcher {
  return async (url) => (calls.push(url), routes[url] ?? { status: 404, text: "" });
}

const FEATURE_ONLY = [{ categoryId: 5, days: 90 }];

describe("backfill", () => {
  it("parses a real category page", async () => {
    const db = openDb(":memory:");
    const real = readFileSync(path.resolve(__dirname, "fixtures/forum/category-5-page-3.json"), "utf8");
    const r = await backfillStep(db, fake({ [pageUrl(0)]: { status: 200, text: real } }), BASE, new Date("2026-10-28T12:00:00.000Z"), FEATURE_ONLY);
    expect(r.listed).toBe(3);
    expect((db.prepare("SELECT count(*) AS n FROM threads WHERE category_id = 5").get() as { n: number }).n).toBe(3);
  });

  it("walks pages and stops past 90 days", async () => {
    const db = openDb(":memory:");
    const f = fake({ [pageUrl(0)]: { status: 200, text: page([1, 2], [10, 40]) }, [pageUrl(1)]: { status: 200, text: page([3, 4], [80, 95]) } });
    expect((await backfillStep(db, f, BASE, NOW, FEATURE_ONLY)).done).toBe(false);
    expect(getBackfill(db, 5).nextPage).toBe(1);
    expect((await backfillStep(db, f, BASE, NOW, FEATURE_ONLY)).done).toBe(true);
    const ids = (db.prepare("SELECT id FROM threads ORDER BY id").all() as { id: number }[]).map((r) => r.id);
    expect(ids).toEqual([1, 2, 3]); // 4 is past 90 days
  });

  it("resumes from stored page", async () => {
    const db = openDb(":memory:");
    const calls: string[] = [];
    const f = fake({ [pageUrl(0)]: { status: 200, text: page([1], [10]) }, [pageUrl(1)]: { status: 200, text: page([2], [20]) } }, calls);
    await backfillStep(db, f, BASE, NOW, FEATURE_ONLY);
    await backfillStep(db, f, BASE, NOW, FEATURE_ONLY);
    expect(calls.filter((c) => c.includes("/c/5"))).toEqual([pageUrl(0), pageUrl(1)]);
  });

  it("list error keeps page and marks error", async () => {
    const db = openDb(":memory:");
    const r = await backfillStep(db, fake({ [pageUrl(0)]: { status: 503, text: "" } }), BASE, NOW, FEATURE_ONLY);
    expect(r).toEqual({ category: 5, listed: 0, fetched: 0, done: false });
    expect(getBackfill(db, 5).nextPage).toBe(0);
    expect(getSourceStates(db).find((s) => s.source === "backfill")!.lastError).toBe("HTTP 503");
  });

  it("details only for older backfilled threads", async () => {
    const db = openDb(":memory:");
    const calls: string[] = [];
    const f = fake(
      { [pageUrl(0)]: { status: 200, text: page([1, 2], [3, 30], false) }, [`${BASE}/t/2.json`]: { status: 200, text: detail(2, 30) } },
      calls,
    );
    const r = await backfillStep(db, f, BASE, NOW, FEATURE_ONLY);
    expect(r).toEqual({ category: 5, listed: 2, fetched: 1, done: true });
    expect(calls).toEqual([pageUrl(0), `${BASE}/t/2.json`]);
  });

  it("done makes no requests", async () => {
    const db = openDb(":memory:");
    const calls: string[] = [];
    const f = fake({ [pageUrl(0)]: { status: 200, text: page([1], [3], false) } }, calls);
    await backfillStep(db, f, BASE, NOW, FEATURE_ONLY);
    calls.length = 0;
    expect(await backfillStep(db, f, BASE, NOW, FEATURE_ONLY)).toEqual({ category: null, listed: 0, fetched: 0, done: true });
    expect(calls).toEqual([]);
  });

  /** A support-category page: same shape as `page`, another category id. */
  function supportPage(cat: number, ids: number[], days: number[]) {
    const p = JSON.parse(page(ids, days, false));
    for (const t of p.topic_list.topics) t.category_id = cat;
    return JSON.stringify(p);
  }
  const catUrl = (cat: number, n: number) => `${BASE}/c/${cat}.json?order=created&page=${n}`;
  const TWO = [{ categoryId: 5, days: 90 }, { categoryId: 6, days: 14 }];

  it("walks targets in order", async () => {
    const db = openDb(":memory:");
    const calls: string[] = [];
    const f = fake({ [pageUrl(0)]: { status: 200, text: page([1], [3], false) }, [catUrl(6, 0)]: { status: 200, text: supportPage(6, [2], [3]) } }, calls);
    expect(await backfillStep(db, f, BASE, NOW, TWO)).toMatchObject({ category: 5, done: false });
    expect(await backfillStep(db, f, BASE, NOW, TWO)).toMatchObject({ category: 6, listed: 1, done: true });
    expect(calls.filter((c) => c.includes("/c/"))).toEqual([pageUrl(0), catUrl(6, 0)]);
  });

  it("details budget shared across targets", async () => {
    const db = openDb(":memory:");
    const calls: string[] = [];
    const feature = Array.from({ length: 15 }, (_, i) => 100 + i);
    const bugs = Array.from({ length: 10 }, (_, i) => 200 + i);
    const f = fake(
      { [pageUrl(0)]: { status: 200, text: page(feature, feature.map(() => 30), false) }, [catUrl(6, 0)]: { status: 200, text: supportPage(6, bugs, bugs.map(() => 10)) } },
      calls,
    );
    await backfillStep(db, f, BASE, NOW, TWO);
    calls.length = 0;
    await backfillStep(db, f, BASE, NOW, TWO);
    const details = calls.filter((c) => c.includes("/t/"));
    // 15 feature details were tried in run one (5 left of the budget had no bug threads yet); run two lists category 6 and tries
    // the 15 features again (they 404 here, so they stay missing) plus 5 bug threads.
    expect(details).toHaveLength(20);
    expect(details.filter((c) => /\/t\/2\d\d\.json/.test(c))).toHaveLength(5);
  });

  it("support target keeps 14 days only", async () => {
    const db = openDb(":memory:");
    const f = fake({ [catUrl(6, 0)]: { status: 200, text: supportPage(6, [1, 2], [10, 20]) } });
    await backfillStep(db, f, BASE, NOW, [{ categoryId: 6, days: 14 }]);
    expect((db.prepare("SELECT id FROM threads").all() as { id: number }[]).map((r) => r.id)).toEqual([1]);
  });
});
