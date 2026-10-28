import { describe, expect, it } from "vitest";
import { createCluster } from "../src/store/clusters.js";
import { openDb } from "../src/store/db.js";
import { replaceDocChunks, saveChunkEmbedding } from "../src/store/docChunks.js";
import { upsertDoc } from "../src/store/docs.js";
import { saveEnrichment, saveEmbedding } from "../src/store/enrichments.js";
import { upsertThread } from "../src/store/threads.js";
import type { Db } from "../src/store/types.js";
import { docCandidates, docUrl } from "../src/synth/retrieve.js";

const DIMS = 4;
const NOW = "2026-10-27T12:00:00.000Z";

function unit(...xs: number[]): Float32Array {
  const n = Math.hypot(...xs);
  return new Float32Array(xs.map((x) => x / n));
}

/** A one-thread cluster whose centroid is (1,0,0,0). */
function cluster(db: Db): number {
  upsertThread(db, {
    id: 1, categoryId: 6, title: "T", slug: "t", createdAt: NOW, lastPostedAt: NOW, postsCount: 1, likeCount: 0, views: 0,
    hasAcceptedAnswer: false, fetchedAt: NOW,
  });
  saveEnrichment(db, 1, { kind: "bug", area: "Agent", appVersion: null, os: null, model: null, hasRequestId: false, ticketIds: [], sentiment: 0, summary: "s" }, "e1");
  const v = unit(1, 0, 0, 0);
  saveEmbedding(db, 1, v, DIMS);
  return createCluster(db, { threadId: 1, createdAt: NOW, area: "Agent", embedding: v }, NOW);
}

/** A doc with one chunk per vector, chunk text `text` (repeated to `size` chars). */
function doc(db: Db, path: string, vs: Float32Array[], size = 20) {
  upsertDoc(db, { path, title: path, section: "docs", markdown: "x", hash: "h", fetchedAt: NOW });
  const ids = replaceDocChunks(db, path, "h", vs.map((_, ord) => ({ ord, heading: `${path} › ${ord}`, text: "x".repeat(size) })));
  ids.forEach((id, i) => saveChunkEmbedding(db, id, vs[i]!, DIMS));
}

describe("retrieve", () => {
  it("doc url drops md", () => {
    expect(docUrl("/docs/agent/overview.md")).toBe("https://cursor.com/docs/agent/overview");
    expect(docUrl("/docs.md")).toBe("https://cursor.com/docs");
  });

  it("groups chunks by doc in rank order", () => {
    const db = openDb(":memory:", DIMS);
    const id = cluster(db);
    doc(db, "/docs/near.md", [unit(1, 0.05, 0, 0), unit(1, 0.1, 0, 0), unit(1, 0.12, 0, 0)]);
    doc(db, "/docs/mid.md", [unit(1, 0.5, 0, 0)]);
    doc(db, "/docs/far.md", [unit(0, 0, 1, 0)]);
    const c = docCandidates(db, id);
    expect(c.map((d) => d.path)).toEqual(["/docs/near.md", "/docs/mid.md", "/docs/far.md"]);
    expect(c[0]!.excerpts).toHaveLength(2);
    expect(c[0]!.url).toBe("https://cursor.com/docs/near");
  });

  it("respects char cap", () => {
    const db = openDb(":memory:", DIMS);
    const id = cluster(db);
    doc(db, "/docs/a.md", [unit(1, 0.05, 0, 0)], 5000);
    doc(db, "/docs/b.md", [unit(1, 0.1, 0, 0)], 3000);
    doc(db, "/docs/c.md", [unit(1, 0.2, 0, 0)], 3000);
    const c = docCandidates(db, id);
    expect(c.map((d) => d.path)).toEqual(["/docs/a.md", "/docs/b.md"]);
    expect(docCandidates(db, 999)).toEqual([]);
  });
});
