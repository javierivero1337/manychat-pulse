import { describe, expect, it } from "vitest";
import type { Enrichment } from "../src/enrich/schema.js";
import { scoreThread } from "../src/escalations/score.js";
import type { ThreadRecord } from "../src/store/types.js";

const NOW = "2026-10-27T12:00:00.000Z";

const enrichment = (over: Partial<Enrichment> = {}): Enrichment => ({
  kind: "bug", area: "Grok Bot", appVersion: null, os: null, model: null, hasRequestId: false,
  ticketIds: [], sentiment: 0, summary: "Something is broken.", ...over,
});

/** A thread created `hours` before NOW. */
function thread(over: Partial<ThreadRecord> & { hours: number }): ThreadRecord {
  const { hours, ...rest } = over;
  return {
    id: 1, categoryId: 1, title: "t", slug: "t", createdAt: new Date(Date.parse(NOW) - hours * 3_600_000).toISOString(),
    lastPostedAt: NOW, postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW,
    firstStaffReplyAt: null, hasStaffReply: false, enrichment: enrichment(),
    ...rest,
  };
}

const texts = (reasons: { text: string }[]) => reasons.map((r) => r.text);
const noOutage = { nowIso: NOW, outageThreadIds: new Set<number>() };

describe("escalations", () => {
  it("long wait with ticket", () => {
    const t = thread({ hours: 30, enrichment: enrichment({ ticketIds: ["T-I8096"], sentiment: -1 }) });
    const res = scoreThread(t, noOutage);
    expect(res.score).toBe(6.5);
    expect(texts(res.reasons)).toEqual(["No staff reply · 30h", "T-I8096", "Unhappy"]);
  });

  it("fresh thread scores nothing for waiting", () => {
    const res = scoreThread(thread({ hours: 2 }), noOutage);
    expect(res).toEqual({ score: 0, reasons: [] });
  });

  it("staff replied", () => {
    const t = thread({ hours: 30, hasStaffReply: true, enrichment: enrichment({ ticketIds: ["T-I8096"] }) });
    const res = scoreThread(t, noOutage);
    expect(res.score).toBe(3);
    expect(texts(res.reasons)).toEqual(["T-I8096"]);
  });

  it("outage adds two", () => {
    const t = thread({ id: 42, hours: 5 });
    const res = scoreThread(t, { nowIso: NOW, outageThreadIds: new Set([42]) });
    expect(res.score).toBe(2.4);
    expect(res.reasons.at(-1)!.text).toBe("Part of an outage");
  });

  it("wait caps at six", () => {
    const res = scoreThread(thread({ hours: 100 }), noOutage);
    expect(res.score).toBe(6);
    expect(texts(res.reasons)).toEqual(["No staff reply · 4d"]);
  });

  it("busy without answer", () => {
    const res = scoreThread(thread({ hours: 6, postsCount: 5 }), noOutage);
    expect(texts(res.reasons)).toEqual(expect.arrayContaining(["4 replies, no answer"]));
  });

  it("extra tickets fold into one chip", () => {
    const t = thread({ hours: 2, enrichment: enrichment({ ticketIds: ["T-I8096", "T-I1", "T-I2"] }) });
    expect(scoreThread(t, noOutage)).toEqual({ score: 3, reasons: [{ tone: "warm", text: "T-I8096 +2" }] });
  });
});
