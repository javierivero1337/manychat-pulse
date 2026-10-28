import { describe, expect, it } from "vitest";
import type { Enrichment } from "../src/enrich/schema.js";
import { openDb } from "../src/store/db.js";
import { saveEnrichment } from "../src/store/enrichments.js";
import { upsertPosts, upsertThread } from "../src/store/threads.js";
import type { Db } from "../src/store/types.js";
import { AGENT_ISSUES_URL, REPORTING_URL, triageReply } from "../src/triage/reply.js";
import { missingFields } from "../src/triage/rules.js";
import { buildTriage } from "../src/triage/view.js";
import { parseListFilter } from "../src/api/filters.js";

const NOW = new Date("2026-10-28T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const bug = (over: Partial<Enrichment> = {}): Enrichment => ({
  kind: "bug", area: "Agent", appVersion: null, os: null, model: null, hasRequestId: false, ticketIds: [], sentiment: 0, summary: "Broken.", ...over,
});

function seed(db: Db, id: number, e: Enrichment, opts: { staff?: boolean; hours?: number } = {}) {
  const at = hoursAgo(opts.hours ?? 5);
  upsertThread(db, {
    id, categoryId: 6, title: `Bug ${id}`, slug: `b${id}`, createdAt: at, lastPostedAt: at, postsCount: 1, likeCount: 0, views: 0,
    hasAcceptedAnswer: false, fetchedAt: NOW.toISOString(), firstStaffReplyAt: opts.staff ? hoursAgo(1) : null,
  });
  upsertPosts(db, [{ id: id * 10, threadId: id, postNumber: 1, author: "u", isStaff: false, createdAt: at, text: "x" }]);
  saveEnrichment(db, id, e, "e1");
}

describe("triage", () => {
  it("agent bug without anything needs all three", () => {
    expect(missingFields(bug())).toEqual(["requestId", "version", "os"]);
  });

  it("billing needs nothing", () => {
    expect(missingFields(bug({ area: "Billing" }))).toEqual([]);
  });

  it("grok bot needs version and os, not request id", () => {
    expect(missingFields(bug({ area: "Grok Bot" }))).toEqual(["version", "os"]);
    expect(missingFields(bug({ area: "Grok Bot", os: "ios" }))).toEqual(["version"]);
  });

  it("reply names only missing fields and cites agent issues only for request id", () => {
    const one = triageReply(["version"], "Agent");
    expect(one.markdown).toContain("Help > About");
    expect(one.markdown).not.toContain("Request ID");
    expect(one.cited.map((c) => c.url)).toEqual([REPORTING_URL]);
    const all = triageReply(["requestId", "os"], "Agent");
    expect(all.markdown).toContain("Copy Request ID");
    expect(all.markdown).toContain("Mac, Windows or Linux");
    expect(all.cited.map((c) => c.url)).toEqual([REPORTING_URL, AGENT_ISSUES_URL]);
  });

  it("staff-replied threads are excluded", () => {
    const db = openDb(":memory:");
    seed(db, 1, bug(), { staff: true });
    seed(db, 2, bug({ kind: "question" }));
    seed(db, 3, bug({ appVersion: "3.27.1", os: "mac", hasRequestId: true }));
    seed(db, 4, bug(), { hours: 24 * 8 });
    expect(buildTriage(db, "https://forum.cursor.com", NOW, parseListFilter({}, "triage")).total).toBe(0);
  });
});
