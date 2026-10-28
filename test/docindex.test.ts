import { describe, expect, it } from "vitest";
import { LlmError } from "../src/llm/gateway.js";
import { fakeLlm } from "../src/llm/fake.js";
import { openDb } from "../src/store/db.js";
import { docChunkCount } from "../src/store/docChunks.js";
import { upsertDoc } from "../src/store/docs.js";
import { getSourceStates } from "../src/store/sourceState.js";
import type { Db } from "../src/store/types.js";
import { indexDocs } from "../src/synth/docindex.js";

const DIMS = 4;
const NOW = "2026-10-27T12:00:00.000Z";
const body = (w: string) => `# Doc\n\n## Setup\n\n${w.repeat(300)}.\n\n## Troubleshooting\n\n${w.repeat(400)}.`;

function seedDocs(db: Db) {
  upsertDoc(db, { path: "/docs/a.md", title: "A", section: "docs", markdown: body("a"), hash: "ha", fetchedAt: NOW });
  upsertDoc(db, { path: "/docs/b.md", title: "B", section: "docs", markdown: body("b"), hash: "hb", fetchedAt: NOW });
}

const vectors = (db: Db) => (db.prepare("SELECT count(*) AS n FROM vec_doc_chunks").get() as { n: number }).n;

describe("docindex", () => {
  it("indexes new docs and embeds chunks", async () => {
    const db = openDb(":memory:", DIMS);
    seedDocs(db);
    const r = await indexDocs(db, fakeLlm({ dims: DIMS }), DIMS, NOW);
    expect(r.docs).toBe(2);
    expect(r.chunks).toBeGreaterThan(0);
    expect(vectors(db)).toBe(docChunkCount(db));
    expect(getSourceStates(db).find((s) => s.source === "docindex")!.lastOkAt).toBe(NOW);
  });

  it("second run is a no-op", async () => {
    const db = openDb(":memory:", DIMS);
    seedDocs(db);
    const llm = fakeLlm({ dims: DIMS });
    await indexDocs(db, llm, DIMS, NOW);
    expect(await indexDocs(db, llm, DIMS, NOW)).toEqual({ docs: 0, chunks: 0 });
  });

  it("embed failure keeps chunks and marks error", async () => {
    const db = openDb(":memory:", DIMS);
    seedDocs(db);
    const llm = { ...fakeLlm({ dims: DIMS }), embed: async () => { throw new LlmError("http", "gateway HTTP 502"); } };
    const r = await indexDocs(db, llm, DIMS, NOW);
    expect(r).toEqual({ docs: 2, chunks: 0 });
    expect(docChunkCount(db)).toBeGreaterThan(0);
    expect(getSourceStates(db).find((s) => s.source === "docindex")!.lastError).toContain("502");
  });
});
