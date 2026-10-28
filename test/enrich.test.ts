import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderThreadForEnrich } from "../src/enrich/prompt.js";
import { enrichBatch } from "../src/enrich/run.js";
import type { Enrichment } from "../src/enrich/schema.js";
import { fakeLlm } from "../src/llm/fake.js";
import { LlmError } from "../src/llm/gateway.js";
import { parseTopicDetail } from "../src/sources/forum.js";
import { openDb } from "../src/store/db.js";
import { getSourceStates } from "../src/store/sourceState.js";
import { upsertPosts, upsertThread } from "../src/store/threads.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/enrich/threads.json", import.meta.url), "utf8")) as {
  case: string;
  detail: unknown;
}[];

const DIMS = 1024;
const good: Enrichment = {
  kind: "bug", area: "Grok Bot", appVersion: null, os: null, model: null, hasRequestId: false,
  ticketIds: [], sentiment: -1, summary: "Something is broken.",
};

function seeded(cases?: string[]) {
  const db = openDb(":memory:");
  for (const f of fixture) {
    if (cases && !cases.includes(f.case)) continue;
    const { thread, posts } = parseTopicDetail(f.detail);
    upsertThread(db, thread);
    upsertPosts(db, posts);
  }
  return db;
}

const count = (db: ReturnType<typeof openDb>, sql: string) => (db.prepare(sql).get() as { n: number }).n;

describe("enrich", () => {
  it("saves enrichment and embedding", async () => {
    const db = seeded();
    const res = await enrichBatch(db, fakeLlm({ extract: () => good, dims: DIMS }), 25, DIMS);
    expect(res).toEqual({ ok: 8, failed: 0 });
    expect(count(db, "SELECT count(*) AS n FROM enrichments WHERE status = 'ok'")).toBe(8);
    expect(count(db, "SELECT count(*) AS n FROM vec_threads")).toBe(8);
    expect(getSourceStates(db).find((s) => s.source === "enrich")!.lastOkAt).not.toBeNull();
  });

  it("regex ticket ids merged", async () => {
    const db = seeded(["ticket-in-title"]);
    await enrichBatch(db, fakeLlm({ extract: () => ({ ...good, ticketIds: ["T-X1"] }), dims: DIMS }), 25, DIMS);
    const ids = JSON.parse((db.prepare("SELECT ticket_ids AS t FROM enrichments").get() as { t: string }).t);
    expect(ids).toEqual(expect.arrayContaining(["T-X1", "T-I8096"]));
  });

  it("regex request id", async () => {
    const db = seeded(["ticket-in-title", "bug-with-agent-id"]);
    await enrichBatch(db, fakeLlm({ extract: () => good, dims: DIMS }), 25, DIMS);
    const rows = db.prepare("SELECT thread_id AS id, has_request_id AS rid, area FROM enrichments ORDER BY thread_id").all();
    // 175787 carries "Request ID: f9a7046a-…"; 175885 only has a Cloud Agent id (bc-…), which doesn't count
    expect(rows).toEqual([
      { id: 175787, rid: 1, area: "Grok Bot" },
      { id: 175885, rid: 0, area: "Grok Bot" },
    ]);
  });

  it("billing area forces billing kind", async () => {
    const db = seeded(["billing"]);
    await enrichBatch(db, fakeLlm({ extract: () => ({ ...good, kind: "question", area: "Billing" }), dims: DIMS }), 25, DIMS);
    expect((db.prepare("SELECT kind FROM enrichments").get() as { kind: string }).kind).toBe("billing");
  });

  it("retry then failed", async () => {
    const db = seeded(["question"]);
    let calls = 0;
    const res = await enrichBatch(db, fakeLlm({ extract: () => (calls++, { kind: "rant" }), dims: DIMS }), 25, DIMS);
    expect(calls).toBe(2);
    expect(res).toEqual({ ok: 0, failed: 1 });
    expect((db.prepare("SELECT status FROM enrichments").get() as { status: string }).status).toBe("failed");
  });

  it("network error stops batch", async () => {
    const db = seeded();
    let calls = 0;
    const llm = fakeLlm({ extract: () => (++calls === 3 ? new LlmError("network", "gateway down") : good), dims: DIMS });
    const res = await enrichBatch(db, llm, 25, DIMS, 1);
    expect(res.ok).toBe(2);
    expect(calls).toBe(3);
    expect(getSourceStates(db).find((s) => s.source === "enrich")!.lastError).toBe("gateway down");
    // the two saved ones get their vectors on the next healthy batch
    await enrichBatch(db, fakeLlm({ extract: () => good, dims: DIMS }), 25, DIMS);
    expect(count(db, "SELECT count(*) AS n FROM vec_threads")).toBe(8);
  });

  it("render truncates", () => {
    const long = "x".repeat(5000);
    const text = renderThreadForEnrich({
      id: 1, title: "T", categoryId: 6,
      posts: [
        { id: 1, threadId: 1, postNumber: 1, author: "a", isStaff: false, createdAt: "", text: long },
        { id: 2, threadId: 1, postNumber: 2, author: "staff", isStaff: true, createdAt: "", text: "staff reply" },
        ...[3, 4, 5, 6].map((n) => ({ id: n, threadId: 1, postNumber: n, author: `u${n}`, isStaff: false, createdAt: "", text: long })),
      ],
    });
    expect(text).toContain("Category: Bug reports");
    expect(text).not.toContain("staff reply");
    expect(text.match(/Reply from/g)).toHaveLength(3);
    expect(text.length).toBeLessThan(4000 + 3 * 900 + 200);
  });

  it("extracts in parallel up to the concurrency", async () => {
    const db = seeded();
    let inFlight = 0;
    let peak = 0;
    const llm = fakeLlm({ dims: DIMS, extract: () => good });
    const slow = {
      ...llm,
      async extract(args: Parameters<typeof llm.extract>[0]) {
        peak = Math.max(peak, ++inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return llm.extract(args);
      },
    } as typeof llm;
    const res = await enrichBatch(db, slow, 25, DIMS, 3);
    expect(res.ok).toBe(fixture.length);
    expect(peak).toBe(3);
    expect(count(db, "SELECT count(*) AS n FROM vec_threads")).toBe(fixture.length);
  });

  it("network error stops new work, in-flight ones are saved", async () => {
    const db = seeded();
    let calls = 0;
    const llm = fakeLlm({ dims: DIMS, extract: () => good });
    const flaky = {
      ...llm,
      async extract(args: Parameters<typeof llm.extract>[0]) {
        const n = ++calls;
        await new Promise((r) => setTimeout(r, n === 1 ? 1 : 10));
        if (n === 1) throw new LlmError("network", "gateway down");
        return llm.extract(args);
      },
    } as typeof llm;
    const res = await enrichBatch(db, flaky, 25, DIMS, 3);
    expect(calls).toBe(3); // the two already in flight finish; nothing new starts
    expect(res.ok).toBe(2);
    expect(getSourceStates(db).find((s) => s.source === "enrich")!.lastError).toBe("gateway down");
  });
});
