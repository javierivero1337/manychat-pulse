import { describe, expect, it } from "vitest";
import { LlmError } from "../src/llm/gateway.js";
import { fakeLlm } from "../src/llm/fake.js";
import { createCluster, joinCluster } from "../src/store/clusters.js";
import { openDb } from "../src/store/db.js";
import { upsertDoc } from "../src/store/docs.js";
import { saveEmbedding, saveEnrichment } from "../src/store/enrichments.js";
import { getSourceStates } from "../src/store/sourceState.js";
import { getSynth, synthAttemptsSince } from "../src/store/synth.js";
import { upsertPosts, upsertThread } from "../src/store/threads.js";
import type { ClusterKind, Db } from "../src/store/types.js";
import { indexDocs } from "../src/synth/docindex.js";
import { synthBatch } from "../src/synth/run.js";
import { FEATURE_PROMPT_VERSION } from "../src/synth/schema.js";

const DIMS = 4;
const NOW = "2026-10-27T12:00:00.000Z";
const at = (min: number) => new Date(Date.parse(NOW) + min * 60_000).toISOString();
const hoursAgo = (h: number) => new Date(Date.parse(NOW) - h * 3600_000).toISOString();
const V = new Float32Array([1, 0, 0, 0]);

function thread(db: Db, id: number, kind: ClusterKind = "issue") {
  upsertThread(db, {
    id, categoryId: 6, title: `Bot frozen ${id}`, slug: `t${id}`, createdAt: hoursAgo(id), lastPostedAt: hoursAgo(id),
    postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, fetchedAt: NOW,
  });
  upsertPosts(db, [{ id: id * 10, threadId: id, postNumber: 1, author: "u", isStaff: false, createdAt: hoursAgo(id), text: `Post ${id}` }]);
  saveEnrichment(db, id, { kind: kind === "feature" ? "feature" : "bug", area: "Grok Bot", appVersion: null, os: null, model: null, hasRequestId: false, ticketIds: [], sentiment: -1, summary: "Frozen." }, "e1");
  saveEmbedding(db, id, V, DIMS);
  return { threadId: id, createdAt: hoursAgo(id), area: "Grok Bot", embedding: V, kind };
}

/** A cluster of `ids` (first one founds it). */
function cluster(db: Db, ids: number[], kind: ClusterKind = "issue"): number {
  const id = createCluster(db, thread(db, ids[0]!, kind), NOW);
  for (const t of ids.slice(1)) joinCluster(db, id, thread(db, t, kind), 0, NOW);
  return id;
}

async function setup(): Promise<Db> {
  const db = openDb(":memory:", DIMS);
  upsertDoc(db, { path: "/docs/bot.md", title: "Grok Bot", section: "docs", markdown: `## Reset\n\n${"r".repeat(300)}.`, hash: "h", fetchedAt: NOW });
  await indexDocs(db, fakeLlm({ dims: DIMS }), DIMS, NOW);
  return db;
}

const good = {
  label: "Grok Bot computer stops responding",
  summary: "Users see the bot computer freeze.",
  docs: { verdict: "covered", citedPaths: ["/docs/bot.md"], reason: "The reset page covers it." },
  article: null,
  reply: "Try the reset steps.",
};

describe("synth", () => {
  it("synthesizes eligible clusters only", async () => {
    const db = await setup();
    const big = cluster(db, [1, 2, 3]);
    const single = cluster(db, [4]);
    const seen: string[] = [];
    const llm = fakeLlm({ dims: DIMS, synthesize: (u) => (seen.push(u), good) });
    expect(await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).toEqual({ ok: 1, failed: 0, skippedBudget: 0 });
    expect(getSynth(db, big)).toMatchObject({ status: "ok", threadCountAt: 3, verdict: "covered", citedPaths: ["/docs/bot.md"] });
    expect(getSynth(db, single)).toBeNull();
    expect(seen[0]).toContain("path: /docs/bot.md");
    expect(seen[0]).toContain("[no staff reply]");
    expect(getSourceStates(db).find((s) => s.source === "synth")!.lastOkAt).toBe(NOW);
  });

  it("no re-synth without change", async () => {
    const db = await setup();
    const id = cluster(db, [1, 2]);
    const llm = fakeLlm({ dims: DIMS, synthesize: () => good });
    await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW });
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: at(60) })).ok).toBe(0);
    joinCluster(db, id, thread(db, 5), 0, at(10));
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: at(20) })).ok).toBe(0); // inside the 30 min debounce
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: at(31) })).ok).toBe(1);
    expect(getSynth(db, id)!.threadCountAt).toBe(3);
  });

  it("invalid citation dropped, covered without citation fails", async () => {
    const db = await setup();
    const id = cluster(db, [1, 2]);
    const bad = { ...good, docs: { ...good.docs, citedPaths: ["/docs/made-up.md"] } };
    const llm = fakeLlm({ dims: DIMS, synthesize: () => bad });
    expect(await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).toEqual({ ok: 0, failed: 1, skippedBudget: 0 });
    expect(getSynth(db, id)).toMatchObject({ status: "failed", error: "no valid citation" });
    expect(synthAttemptsSince(db, hoursAgo(1))).toBe(2);
  });

  it("missing needs an article", async () => {
    const db = await setup();
    const id = cluster(db, [1, 2]);
    const missing = { ...good, docs: { verdict: "missing", citedPaths: [], reason: "No page covers it." } };
    let n = 0;
    const llm = fakeLlm({ dims: DIMS, synthesize: () => (n++ === 0 ? missing : { ...missing, article: "# Bot frozen\n\nSteps." }) });
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).ok).toBe(1);
    expect(getSynth(db, id)).toMatchObject({ verdict: "missing", article: "# Bot frozen\n\nSteps." });
  });

  it("hourly budget", async () => {
    const db = await setup();
    cluster(db, [1, 2]);
    cluster(db, [3, 4]);
    const llm = fakeLlm({ dims: DIMS, synthesize: () => good });
    expect(await synthBatch(db, llm, { maxPerHour: 1, nowIso: NOW })).toEqual({ ok: 1, failed: 0, skippedBudget: 1 });
  });

  it("waits for a complete docs index", async () => {
    const db = openDb(":memory:", DIMS);
    cluster(db, [1, 2]);
    const llm = fakeLlm({ dims: DIMS, synthesize: () => good });
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).ok).toBe(0);
    upsertDoc(db, { path: "/docs/bot.md", title: "Grok Bot", section: "docs", markdown: `## Reset\n\n${"r".repeat(300)}.`, hash: "h", fetchedAt: NOW });
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).ok).toBe(0);
    await indexDocs(db, llm, DIMS, NOW);
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).ok).toBe(1);
  });

  it("gateway error stops and records nothing", async () => {
    const db = await setup();
    const id = cluster(db, [1, 2]);
    const llm = fakeLlm({ dims: DIMS, synthesize: () => new LlmError("http", "gateway HTTP 529") });
    expect(await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).toEqual({ ok: 0, failed: 0, skippedBudget: 0 });
    expect(getSynth(db, id)).toBeNull();
    expect(getSourceStates(db).find((s) => s.source === "synth")!.lastError).toContain("529");
  });

  it("feature clusters synthesized after issues within budget", async () => {
    const db = await setup();
    const feature = cluster(db, [100, 101, 102, 103], "feature"); // bigger, but issues go first
    const issue = cluster(db, [1, 2]);
    const llm = fakeLlm({ dims: DIMS, synthesize: () => good });
    expect(await synthBatch(db, llm, { maxPerHour: 1, nowIso: NOW })).toEqual({ ok: 1, failed: 0, skippedBudget: 1 });
    expect(getSynth(db, issue)).toMatchObject({ status: "ok", promptVersion: "s2" });
    expect(getSynth(db, feature)).toBeNull();
    expect((await synthBatch(db, llm, { maxPerHour: 2, nowIso: NOW })).ok).toBe(1);
    expect(getSynth(db, feature)).toMatchObject({ status: "ok", promptVersion: FEATURE_PROMPT_VERSION });
  });

  it("feature covered needs a citation", async () => {
    const db = await setup();
    const id = cluster(db, [100, 101], "feature");
    const bad = { ...good, docs: { ...good.docs, citedPaths: ["/docs/made-up.md"] } };
    const llm = fakeLlm({ dims: DIMS, synthesize: () => bad });
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).failed).toBe(1);
    expect(getSynth(db, id)).toMatchObject({ status: "failed", error: "no valid citation" });
  });

  it("feature result stores no article", async () => {
    const db = await setup();
    const id = cluster(db, [100, 101], "feature");
    const seen: string[] = [];
    const missing = { ...good, docs: { verdict: "missing", citedPaths: [], reason: "No page does this." }, article: "# Should not be kept" };
    const llm = fakeLlm({ dims: DIMS, synthesize: (u) => (seen.push(u), missing) });
    expect((await synthBatch(db, llm, { maxPerHour: 20, nowIso: NOW })).ok).toBe(1);
    expect(getSynth(db, id)).toMatchObject({ status: "ok", verdict: "missing", article: null, promptVersion: FEATURE_PROMPT_VERSION });
  });
});
