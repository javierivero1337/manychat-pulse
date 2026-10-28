import { describe, expect, it } from "vitest";
import type { Enrichment } from "../src/enrich/schema.js";
import { saveEmbedding, saveEnrichment } from "../src/store/enrichments.js";
import { createCluster, joinCluster } from "../src/store/clusters.js";
import { BACKFILL_TARGETS } from "../src/features/params.js";
import { setBackfill } from "../src/store/backfill.js";
import { openDb } from "../src/store/db.js";
import { upsertThread } from "../src/store/threads.js";
import type { Db, ThreadRow } from "../src/store/types.js";
import { buildTrends } from "../src/trends/view.js";

const NOW = new Date("2026-10-28T12:00:00.000Z");
const DAY_MS = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY_MS).toISOString();
let next = 1;

function vec(axis: number): Float32Array {
  const v = new Float32Array(1024);
  v[axis] = 1;
  return v;
}

/** A support thread (category 6, enriched as a bug) in `area`, created `d` days ago. */
function ticket(db: Db, area: Enrichment["area"], d: number, over: Partial<Enrichment> = {}): number {
  const id = next++;
  const row: ThreadRow = {
    id, categoryId: 6, title: `${area} ticket ${id}`, slug: `s${id}`, createdAt: daysAgo(d), lastPostedAt: daysAgo(d),
    postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW.toISOString(),
  };
  upsertThread(db, row);
  saveEnrichment(
    db, id,
    { kind: "bug", area, appVersion: null, os: null, model: null, hasRequestId: false, ticketIds: [], sentiment: 0, summary: "s", ...over },
    "e1",
  );
  return id;
}

/** Puts `n` tickets in `area`, each created on the given day offset. */
function tickets(db: Db, area: Enrichment["area"], days: number[]): void {
  for (const d of days) ticket(db, area, d);
}

describe("trends", () => {
  it("rising needs five and half again", () => {
    const db = openDb(":memory:");
    // last week 4, this week 6 → 6 >= 1.5 × 4 and >= 5 → rising
    tickets(db, "Agent", [1, 2, 3, 4, 5, 6, 7.5, 8, 9, 10]);
    // last week 4, this week 5 → 5 < 6 → steady
    tickets(db, "Tab", [1, 2, 3, 4, 5, 8, 9, 10, 11]);
    // this week 4 → below TREND_MIN → steady, not new
    tickets(db, "Editor", [1, 2, 3, 4, 9, 10, 11]);
    const rows = buildTrends(db, NOW).rows;
    expect(rows.find((r) => r.area === "Agent")).toMatchObject({ status: "rising", thisWeek: 6, lastWeek: 4, changePct: 50 });
    expect(rows.find((r) => r.area === "Tab")).toMatchObject({ status: "steady", thisWeek: 5, lastWeek: 4 });
    expect(rows.find((r) => r.area === "Editor")).toMatchObject({ status: "steady", thisWeek: 4, lastWeek: 3 });
  });

  it("new when last week empty", () => {
    const db = openDb(":memory:");
    tickets(db, "Billing", [0.5, 1, 2, 3, 4]);
    const row = buildTrends(db, NOW).rows[0]!;
    expect(row).toMatchObject({ area: "Billing", status: "new", thisWeek: 5, lastWeek: 0, changePct: null });
  });

  it("falling needs five last week", () => {
    const db = openDb(":memory:");
    // last week 5, this week 2 → 2 <= 2.5 → falling
    tickets(db, "Agent", [8, 9, 10, 11, 12, 1, 2]);
    // last week 4, this week 0 → lastWeek < 5 → not falling; quiet is false (lastWeek 4 is not < 3)
    tickets(db, "Tab", [8, 9, 10, 11]);
    const rows = buildTrends(db, NOW).rows;
    expect(rows.find((r) => r.area === "Agent")).toMatchObject({ status: "falling", thisWeek: 2, lastWeek: 5, changePct: -60 });
    expect(rows.find((r) => r.area === "Tab")).toMatchObject({ status: "steady", thisWeek: 0, lastWeek: 4 });
  });

  it("quiet areas listed by name", () => {
    const db = openDb(":memory:");
    tickets(db, "Tab", [1, 2]);
    tickets(db, "Agent", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    tickets(db, "Editor", [8, 9]);
    const v = buildTrends(db, NOW);
    expect(v.quiet).toEqual(["Editor", "Tab"]);
    expect(v.rows.map((r) => r.area)).toEqual(["Agent"]);
  });

  it("daily has fourteen zero-filled days", () => {
    const db = openDb(":memory:");
    tickets(db, "Agent", [0.1, 0.15, 0.2, 0.25, 0.3, 13.1, 13.15, 13.2, 13.25, 13.3]);
    const daily = buildTrends(db, NOW).rows[0]!.daily;
    expect(daily).toHaveLength(14);
    expect(daily[0]).toEqual({ day: daysAgo(13).slice(0, 10), count: 5 });
    expect(daily[13]).toEqual({ day: "2026-10-28", count: 5 });
    expect(daily.slice(1, 13).every((d) => d.count === 0)).toBe(true);
  });

  it("top clusters by this week", () => {
    const db = openDb(":memory:");
    // cluster A: 3 this week; cluster B: 1 this week + 4 last week; cluster C: only last week (excluded)
    const make = (clusterId: number | null, area: Enrichment["area"], d: number, axis: number) => {
      const id = ticket(db, area, d);
      saveEmbedding(db, id, vec(axis));
      const u = { threadId: id, createdAt: daysAgo(d), area, embedding: vec(axis), kind: "issue" as const };
      if (clusterId === null) return createCluster(db, u, NOW.toISOString());
      joinCluster(db, clusterId, u, 0, NOW.toISOString());
      return clusterId;
    };
    let a = make(null, "Agent", 1, 0);
    make(a, "Agent", 2, 0);
    make(a, "Agent", 3, 0);
    let b = make(null, "Agent", 1.5, 1);
    make(b, "Agent", 9, 1);
    make(b, "Agent", 10, 1);
    make(b, "Agent", 11, 1);
    make(b, "Agent", 12, 1);
    let c = make(null, "Agent", 9.5, 2);
    make(c, "Agent", 10.5, 2);
    make(c, "Agent", 11.5, 2);
    make(c, "Agent", 12.5, 2);
    const row = buildTrends(db, NOW).rows[0]!;
    expect(row.clusters.map((c) => [c.clusterId, c.thisWeek])).toEqual([[a, 3], [b, 1]]);
    expect(row.moreClusters).toEqual([]);
    expect(row.clusters[0]!.label).toMatch(/^Agent ticket \d+$/);
  });

  it("history starts at the window until the support backfill is done", () => {
    const db = openDb(":memory:");
    ticket(db, "Agent", 400); // an old pinned thread the poller happened to see
    ticket(db, "Agent", 3);
    expect(buildTrends(db, NOW).historyFrom).toBe(daysAgo(3));
    for (const t of BACKFILL_TARGETS) setBackfill(db, t.categoryId, 9, NOW.toISOString());
    expect(buildTrends(db, NOW).historyFrom).toBe(daysAgo(400));
  });
});
