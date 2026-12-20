import { expect, it } from "vitest";
import { buildManychat } from "../src/api/manychat.js";
import { MANYCHAT_BASE, pollManychat } from "../src/sources/manychat.js";
import { openDb } from "../src/store/db.js";
import type { Fetcher } from "../src/sources/fetcher.js";

it("backfills overlapping category pages to the cutoff and keeps only unique in-window topics", async () => {
  const cutoff = "2026-09-21T12:00:00.000Z";
  const now = new Date("2026-12-20T12:00:00.000Z");
  const makeTopic = (id: number, date: string) => ({
    publicId: String(id), categoryId: "43", title: "Instagram automation stopped working",
    content: "<p>It worked before reconnecting.</p>",
    topicUrl: { destination: `${MANYCHAT_BASE}/general-q-a-43/automation-${id}` },
    publishedAt: date, lastActivityAt: date, replyCount: 0, likes: 0, views: 0,
    hasBestAnswer: false, sticky: false, author: { username: "Community member" },
  });
  const newest = makeTopic(1, "2026-12-19T00:00:00.000Z");
  const atCutoff = makeTopic(2, cutoff);
  const tooOld = makeTopic(3, "2026-09-20T00:00:00.000Z");
  const requests: string[] = [];
  const fetch: Fetcher = async (url) => {
    requests.push(url);
    const nextPageUrl = url.includes("/ask-and-troubleshoot-5?") ? "/ask-and-troubleshoot-5/index2.html?sort=publishedAt"
      : url.includes("index2") ? "/should-not-fetch" : null;
    const topics = url.includes("index2") ? [atCutoff, tooOld] : [newest];
    const data = JSON.stringify({ topics, nextPageUrl, sortLinks: {} }).replaceAll('"', "&quot;");
    return { status: 200, text: `<div data-props="${data}"></div>` };
  };
  const db = openDb(":memory:");
  try {
    expect(await pollManychat(db, fetch, { since: cutoff, detailLimit: 0 })).toMatchObject({ listed: 2, errors: [] });
    expect(requests).toHaveLength(5);
    const dashboard = buildManychat(db, now);
    expect(dashboard.coverage.total).toBe(2);
    expect(dashboard.daily.reduce((sum, day) => sum + day.forum, 0)).toBe(2);
    expect(dashboard.threads).toHaveLength(2);
  } finally {
    db.close();
  }
});
