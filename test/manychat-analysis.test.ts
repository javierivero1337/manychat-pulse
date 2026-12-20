import { expect, it, vi } from "vitest";
import { buildManychat } from "../src/api/manychat.js";
import { gatewayLlm, LlmError, type Llm } from "../src/llm/gateway.js";
import { fakeLlm } from "../src/llm/fake.js";
import { runManychatAnalysis } from "../src/manychat/analyze.js";
import { MANYCHAT_GUIDES } from "../src/manychat/docs.js";
import { getSynth } from "../src/store/synth.js";
import { openDb } from "../src/store/db.js";
import { upsertPosts, upsertThread } from "../src/store/threads.js";

it("clusters similar public reports, grounds drafts in vetted guide links, and serves stored results", async () => {
  const at = "2026-12-20T12:00:00.000Z";
  const db = openDb(":memory:", 3);
  const guide = MANYCHAT_GUIDES.find((doc) => doc.title === "Instagram connection troubleshooting")!;
  for (const [id, title] of [[1, "Instagram Refresh Permissions keeps failing"], [2, "Instagram connection error"], [3, "WhatsApp automation stopped working"]] as const) {
    upsertThread(db, {
      id, title, categoryId: 43, slug: `/general-q-a-43/thread-${id}`, createdAt: at, lastPostedAt: at,
      postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, firstStaffReplyAt: null, fetchedAt: at,
    });
    upsertPosts(db, [{ id, threadId: id, author: "Private display name", isStaff: false, postNumber: 1, createdAt: at,
      text: "The automation fails. My email is person@example.test and here is https://example.test/private." }]);
  }
  const synthesize = vi.fn((input: string) => {
    expect(input).not.toContain("Private display name");
    expect(input).not.toContain("person@example.test");
    expect(input).not.toContain("example.test/private");
    expect(input).toContain(guide.url);
    return {
      label: "Instagram connection errors", summary: "Two reports describe a failure while refreshing permissions.",
      docs: { verdict: "stale", citedPaths: [guide.url, "https://unverified.example/"], reason: "The guide omits this variation." },
      article: "Verify the connection type and document this error once reproduced.",
      reply: "Could you share the exact error text, without account information?",
    };
  });
  const embed = vi.fn(async (texts: string[]) => texts.map((text) => Float32Array.from(text.startsWith("WhatsApp automation") ? [0, 1, 0] : [1, 0, 0])));
  const llm = { ...fakeLlm({ synthesize, dims: 3 }), embed };
  try {
    const opts = { at, dims: 3, limit: 25, maxPerHour: 20 };
    await expect(runManychatAnalysis(db, llm, opts)).resolves.toMatchObject({ clustered: 3, analyzed: 1, failed: 0 });
    const ai = buildManychat(db, new Date(at), true).ai;
    expect(ai.clusters).toHaveLength(1);
    expect(ai.clusters[0]).toMatchObject({
      count: 2, label: "Instagram connection errors",
      analysis: { citations: [{ title: guide.title, url: guide.url }], reply: expect.stringContaining("exact error"), article: expect.any(String) },
    });
    await expect(runManychatAnalysis(db, llm, opts)).resolves.toMatchObject({ clustered: 0, analyzed: 0 });
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledTimes(2);
  } finally {
    db.close();
  }
});

it("requires a gateway credential for live embeddings", async () => {
  const llm = gatewayLlm({ gatewayUrl: "http://localhost", gatewayKey: "", routeFast: "", routeBest: "", embedModel: "", embedDims: 3 });
  await expect(llm.embed(["example"])).rejects.toThrow("GATEWAY_KEY is not set");
});


it("retries failed clusters immediately on request, then preserves a successful draft if a refresh fails", async () => {
  const at = "2026-12-20T12:00:00.000Z";
  const db = openDb(":memory:", 3);
  function addReport(id: number) {
    upsertThread(db, {
      id, title: "Instagram connection fails", categoryId: 43, slug: `/general-q-a-43/thread-${id}`,
      createdAt: at, lastPostedAt: at, postsCount: 1, likeCount: 0, views: 0,
      hasAcceptedAnswer: false, firstStaffReplyAt: null, fetchedAt: at,
    });
    upsertPosts(db, [{
      id, threadId: id, author: "Community member", isStaff: false,
      postNumber: 1, createdAt: at, text: "Instagram automation stopped working after reconnecting.",
    }]);
  }

  const draft = "Which connection mode and error do you see?";
  const valid = {
    label: "Instagram connection failure", summary: "The reports describe the same failure.",
    docs: { verdict: "missing", citedPaths: [], reason: "No sampled guide covers this error." },
    article: "Document the symptom and include verified reproduction steps.", reply: draft,
  };
  const embed = async (texts: string[]) => texts.map(() => Float32Array.from([1, 0, 0]));
  let recover = false;
  const prompts: string[] = [];
  const llm: Llm = {
    ...fakeLlm({ dims: 3, synthesize: () => valid }), embed,
    async synthesize({ system, schema }) {
      prompts.push(system);
      if (!recover || !system.includes("prior response failed validation")) {
        throw new LlmError("schema", "no valid citation");
      }
      return schema.parse(valid);
    },
  };
  try {
    addReport(1);
    addReport(2);
    const opts = { at, dims: 3, limit: 25, maxPerHour: 20 };
    await expect(runManychatAnalysis(db, llm, { ...opts, maxPerHour: 1 })).resolves.toMatchObject({
      analyzed: 0, failed: 0, retried: 0, deferred: 1,
    });
    await expect(runManychatAnalysis(db, llm, opts)).resolves.toMatchObject({ analyzed: 0, failed: 1, retried: 1 });
    expect(getSynth(db, 1)?.status).toBe("failed");
    recover = true;
    const soon = { ...opts, at: "2026-12-20T12:01:00.000Z" };
    await expect(runManychatAnalysis(db, llm, soon)).resolves.toMatchObject({ analyzed: 0, retried: 0 });
    await expect(runManychatAnalysis(db, llm, { ...soon, retryFailed: true })).resolves.toMatchObject({ analyzed: 1, failed: 0, retried: 1 });
    expect(prompts.some((prompt) => prompt.includes("prior response failed validation: no valid citation"))).toBe(true);
    recover = false;
    addReport(3);
    await expect(runManychatAnalysis(db, llm, { ...opts, at: "2026-12-20T12:32:00.000Z" })).resolves.toMatchObject({ analyzed: 0, failed: 1, retried: 1 });
    expect(getSynth(db, 1)).toMatchObject({ status: "ok", threadCountAt: 2, reply: draft });
  } finally {
    db.close();
  }
});

it("analyzes singleton feature requests and hides candidates the model identifies as support", async () => {
  const at = "2026-12-20T12:00:00.000Z";
  const db = openDb(":memory:", 3);
  for (const [id, title] of [
    [1, "Please add CSV export to the contacts screen"],
    [2, "Please add me back to my Instagram account"],
  ] as const) {
    upsertThread(db, {
      id, title, categoryId: 43, slug: `/general-q-a-43/thread-${id}`, createdAt: at, lastPostedAt: at,
      postsCount: 1, likeCount: 0, views: 0, hasAcceptedAnswer: false, firstStaffReplyAt: null, fetchedAt: at,
    });
    upsertPosts(db, [{ id, threadId: id, author: "Community member", isStaff: false, postNumber: 1, createdAt: at, text: title }]);
  }
  const llm = {
    ...fakeLlm({
      dims: 3,
      synthesize: (input) => ({
        isFeatureRequest: input.includes("CSV export"),
        label: input.includes("CSV export") ? "Export contacts as CSV" : "Account access",
        summary: "The public post describes an ask.",
        userNeed: "The user wants to move contact data into a spreadsheet.",
        reply: "Which fields would you need to export?",
      }),
    }),
    embed: async (texts: string[]) => texts.map((text) => Float32Array.from(text.includes("Please add me back") ? [0, 1, 0] : [1, 0, 0])),
  };
  try {
    await expect(runManychatAnalysis(db, llm, { at, dims: 3, limit: 10, maxPerHour: 20, featuresOnly: true }))
      .resolves.toMatchObject({ clustered: 2, analyzed: 2, failed: 0 });
    const view = buildManychat(db, new Date(at), true);
    expect(view.ai.clusters).toHaveLength(0);
    expect(view.ai.features).toHaveLength(1);
    expect(view.ai.features[0]).toMatchObject({
      kind: "feature", label: "Export contacts as CSV", count: 1,
      analysis: { reason: expect.stringContaining("spreadsheet"), verdict: null, reply: expect.stringContaining("fields") },
      evidence: [{ id: 1 }],
    });
  } finally {
    db.close();
  }
});
