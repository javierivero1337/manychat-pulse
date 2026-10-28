import { describe, expect, it } from "vitest";
import type { Enrichment } from "../src/enrich/schema.js";
import { buildRegressions } from "../src/regressions/view.js";
import { lineOf, parseVersion } from "../src/regressions/version.js";
import { openDb } from "../src/store/db.js";
import { saveEnrichment } from "../src/store/enrichments.js";
import { upsertThread } from "../src/store/threads.js";
import type { Db } from "../src/store/types.js";

const NOW = new Date("2026-10-28T12:00:00.000Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const FORUM = "https://forum.cursor.com";
let next = 1;

function bug(db: Db, area: Enrichment["area"], version: string, d: number) {
  const id = next++;
  upsertThread(db, {
    id, categoryId: 6, title: `${area} ${version}`, slug: `s${id}`, createdAt: daysAgo(d), lastPostedAt: daysAgo(d), postsCount: 1,
    likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW.toISOString(),
  });
  saveEnrichment(db, id, { kind: "bug", area, appVersion: version, os: "mac", model: null, hasRequestId: false, ticketIds: [], sentiment: 0, summary: "s" }, "e1");
}

describe("regressions", () => {
  it("parses semver lines and rejects date builds", () => {
    expect(parseVersion("3.27.12")).toEqual({ major: 3, minor: 27 });
    expect(parseVersion("0.77")).toEqual({ major: 0, minor: 77 });
    expect(parseVersion("2026.10.22-27dcf5f")).toBeNull();
    expect(parseVersion("latest")).toBeNull();
    expect(lineOf("v1.18.0")).toBe("1.18");
  });

  it("flags a doubled rate with 3+ threads", () => {
    const db = openDb(":memory:");
    // 3.26: 3 reports over the 10 days before 3.27 → 0.3/day. 3.27: 4 reports over its 2 days → 2/day.
    bug(db, "Agent", "3.26.1", 12);
    bug(db, "Agent", "3.26.2", 8);
    bug(db, "Agent", "3.26.4", 4);
    for (const d of [2, 1.5, 1, 0.5]) bug(db, "Agent", "3.27.0", d);
    const v = buildRegressions(db, FORUM, NOW);
    expect(v.rows[0]).toMatchObject({ area: "Agent", line: "3.27", previous: "3.26", threads: 4, previousThreads: 3, rate: 2, previousRate: 0.3, ratio: 6.7, flagged: true });
    expect(v.flagged).toBe(1);
    expect(v.rows[0]!.samples[0]!.title).toBe("Agent 3.27.0");
  });

  it("too few earlier reports → not flagged", () => {
    const db = openDb(":memory:");
    bug(db, "Agent", "3.26.1", 3);
    for (const d of [2, 1.5, 1, 0.5]) bug(db, "Agent", "3.27.0", d);
    expect(buildRegressions(db, FORUM, NOW).rows[0]).toMatchObject({ previous: "3.26", previousThreads: 1, flagged: false });
  });

  it("no previous line → never flagged, ratio null", () => {
    const db = openDb(":memory:");
    for (const d of [3, 2, 1]) bug(db, "Tab", "2.4.0", d);
    expect(buildRegressions(db, FORUM, NOW).rows[0]).toMatchObject({ previous: null, ratio: null, previousRate: null, flagged: false });
  });

  it("grok bot 0.x and 1.x never compared", () => {
    const db = openDb(":memory:");
    for (const d of [5, 4]) bug(db, "Grok Bot", "0.77.0", d);
    for (const d of [3, 2, 1]) bug(db, "Grok Bot", "1.18.0", d);
    const rows = buildRegressions(db, FORUM, NOW).rows;
    expect(rows.map((r) => [r.line, r.previous])).toEqual([["1.18", null], ["0.77", null]]);
  });

  it("previous rate only counts before the new line appeared", () => {
    const db = openDb(":memory:");
    bug(db, "Agent", "3.26.0", 10);
    bug(db, "Agent", "3.26.0", 6);
    for (const d of [5, 4, 3]) bug(db, "Agent", "3.27.0", d);
    for (const d of [2, 1]) bug(db, "Agent", "3.26.0", d); // late reports on the old line don't count
    bug(db, "Agent", "2026.10.22-27dcf5f", 1);
    const v = buildRegressions(db, FORUM, NOW);
    expect(v.rows[0]).toMatchObject({ previousThreads: 2, previousRate: 0.4 });
    expect(v.unparsed).toBe(1);
  });
});
