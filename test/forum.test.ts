import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "../src/store/db.js";
import { getSourceStates } from "../src/store/sourceState.js";
import { threadsMissingDetail, upsertThread } from "../src/store/threads.js";
import type { Fetcher } from "../src/sources/fetcher.js";
import { parseTopicDetail, parseTopicList, pollForum } from "../src/sources/forum.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const load = (f: string) => readFileSync(path.resolve(__dirname, "fixtures/forum", f), "utf8");

const BASE = "https://forum.cursor.com";
const NO_STAFF_ID = 176436;
const STAFF_ID = 176127;

function fakeFetch(routes: Record<string, { status: number; text: string }>, calls: string[] = []): Fetcher {
  return async (url) => {
    calls.push(url);
    return routes[url] ?? { status: 404, text: "" };
  };
}

const latestRoutes = (latestStatus = 200) => ({
  [`${BASE}/latest.json`]: { status: latestStatus, text: load("latest.json") },
  [`${BASE}/t/${NO_STAFF_ID}.json`]: { status: 200, text: load("topic.json") },
  [`${BASE}/t/${STAFF_ID}.json`]: { status: 200, text: load("topic-staff.json") },
});

describe("forum source", () => {
  it("parses list skipping pinned", () => {
    const topics = parseTopicList(JSON.parse(load("latest.json")));
    expect(topics.map((t) => t.id)).toEqual([NO_STAFF_ID, STAFF_ID]);
    expect(topics[1]).toMatchObject({ id: STAFF_ID, categoryId: 6, postsCount: 5, likeCount: 0, views: 75, hasAcceptedAnswer: false });
  });

  it("staff flag and first staff reply", () => {
    const { thread, posts } = parseTopicDetail(JSON.parse(load("topic-staff.json")));
    const staff = posts.filter((p) => p.isStaff);
    expect(staff.map((p) => p.postNumber)).toContain(8);
    expect(thread.firstStaffReplyAt).toBe(posts.find((p) => p.postNumber === 8)?.createdAt);
    expect(thread.id).toBe(STAFF_ID);
    expect(posts.every((p) => p.threadId === STAFF_ID)).toBe(true);
    expect(posts.some((p) => p.text.includes("<"))).toBe(false);
  });

  it("no staff → null", () => {
    const { thread, posts } = parseTopicDetail(JSON.parse(load("topic.json")));
    expect(thread.firstStaffReplyAt).toBeNull();
    expect(posts.every((p) => !p.isStaff)).toBe(true);
  });

  it("poll fetches only changed details", async () => {
    const db = openDb(":memory:");
    const calls: string[] = [];
    const fetch = fakeFetch(latestRoutes(), calls);

    const first = await pollForum(db, fetch, BASE);
    expect(first).toEqual({ listed: 2, fetched: 2 });
    expect(calls.filter((u) => u.includes("/t/"))).toHaveLength(2);

    calls.length = 0;
    const second = await pollForum(db, fetch, BASE);
    expect(second).toEqual({ listed: 2, fetched: 0 });
    expect(calls).toEqual([`${BASE}/latest.json`]);
  });

  it("latest 500 marks error", async () => {
    const db = openDb(":memory:");
    const result = await pollForum(db, fakeFetch(latestRoutes(500)), BASE);
    expect(result).toEqual({ listed: 0, fetched: 0 });
    const forum = getSourceStates(db).find((s) => s.source === "forum");
    expect(forum?.lastError).toBe("HTTP 500");
  });

  it("cold start pages back 48 h, then reads only since the last poll", async () => {
    const db = openDb(":memory:");
    const now = new Date("2026-10-28T02:00:00.000Z");
    const at = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();
    const topic = (id: number, h: number) => ({
      id, title: `T${id}`, slug: `t${id}`, category_id: 6, created_at: at(h), last_posted_at: at(h), posts_count: 1,
    });
    const page = (topics: unknown[], more: boolean) =>
      ({ status: 200, text: JSON.stringify({ topic_list: { topics, ...(more ? { more_topics_url: "/latest?page=x" } : {}) } }) });
    const calls: string[] = [];
    const routes = {
      [`${BASE}/latest.json`]: page([topic(1, 1), topic(2, 20)], true),
      [`${BASE}/latest.json?page=1`]: page([topic(3, 30), topic(4, 47)], true),
      [`${BASE}/latest.json?page=2`]: page([topic(5, 60), topic(6, 70)], true),
      [`${BASE}/latest.json?page=3`]: page([topic(7, 80)], false),
    };
    const first = await pollForum(db, fakeFetch(routes, calls), BASE, { now });
    expect(first.listed).toBe(6); // pages 0–2: page 2 reaches past 48 h, so it stops there
    expect(calls.filter((u) => u.includes("latest"))).toEqual([
      `${BASE}/latest.json`, `${BASE}/latest.json?page=1`, `${BASE}/latest.json?page=2`,
    ]);

    calls.length = 0;
    await pollForum(db, fakeFetch(routes, calls), BASE, { now: new Date(now.getTime() + 120_000) });
    expect(calls.filter((u) => u.includes("latest"))).toEqual([`${BASE}/latest.json`]);
  });

  it("spare detail budget fetches threads an earlier poll never detailed", async () => {
    const db = openDb(":memory:");
    const now = new Date("2026-10-28T02:00:00.000Z");
    const at = new Date(now.getTime() - 3600_000).toISOString();
    upsertThread(db, {
      id: NO_STAFF_ID, categoryId: 6, title: "t", slug: "t", createdAt: at, lastPostedAt: at, postsCount: 1,
      likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: at,
    });
    const calls: string[] = [];
    const routes = {
      [`${BASE}/latest.json`]: { status: 200, text: JSON.stringify({ topic_list: { topics: [] } }) },
      [`${BASE}/t/${NO_STAFF_ID}.json`]: { status: 200, text: load("topic.json") },
    };
    const r = await pollForum(db, fakeFetch(routes, calls), BASE, { now });
    expect(r.fetched).toBe(1);
    expect(calls).toContain(`${BASE}/t/${NO_STAFF_ID}.json`);
    expect(threadsMissingDetail(db, 10, "")).toEqual([]);
  });

  it("post text keeps paragraph breaks", () => {
    const html = "<h1>Describe the Bug</h1><p>It loops.<br>Every time.</p><ul><li>mac</li><li>2.4.1</li></ul><p>a &amp; b</p>";
    const json = { id: 1, title: "t", slug: "t", category_id: 6, created_at: "x", last_posted_at: "x", posts_count: 1,
      post_stream: { posts: [{ id: 1, topic_id: 1, post_number: 1, username: "u", created_at: "x", cooked: html }] } };
    expect(parseTopicDetail(json).posts[0].text).toBe("Describe the Bug\n\nIt loops.\nEvery time.\n\n• mac\n\n• 2.4.1\n\na & b");
  });
});

