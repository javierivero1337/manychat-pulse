import { describe, expect, it } from "vitest";
import { openDb } from "../src/store/db.js";
import { upsertDoc } from "../src/store/docs.js";
import { docsNeedingIndex, replaceDocChunks, saveChunkEmbedding } from "../src/store/docChunks.js";
import type { DocRow } from "../src/store/types.js";
import { chunkMarkdown } from "../src/synth/chunk.js";

const DIMS = 4;
const NOW = "2026-10-27T12:00:00.000Z";
const para = (n: number, ch = "a") => `${ch.repeat(n - 1)}.`;

function doc(path: string, hash: string): DocRow {
  return { path, title: "T", section: "docs", markdown: "# T\n\nBody.", hash, fetchedAt: NOW };
}

describe("doc chunks", () => {
  it("chunks split at headings with heading path", () => {
    const md = `# T\n\n${para(300)}\n\n## A\n\n${para(300, "b")}\n\n### B\n\n${para(300, "c")}\n\n## C\n\n\`\`\`\n## not a heading\n\`\`\`\n\n${para(300, "d")}`;
    const chunks = chunkMarkdown("T", md);
    expect(chunks.map((c) => c.heading)).toEqual(["T", "T › A", "T › A › B", "T › C"]);
    expect(chunks[3]!.text).toContain("## not a heading");
    expect(chunks.map((c) => c.ord)).toEqual([0, 1, 2, 3]);
  });

  it("long section packs to max", () => {
    const md = `## A\n\n${Array.from({ length: 5 }, () => para(700)).join("\n\n")}`;
    const chunks = chunkMarkdown("T", md);
    expect(chunks).toHaveLength(3);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(1500);
  });

  it("tiny tail merges", () => {
    const md = `## A\n\n${para(700)}\n\n${para(700)}\n\n${para(50, "z")}`;
    const chunks = chunkMarkdown("T", md);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text.endsWith(para(50, "z"))).toBe(true);
  });

  it("needs index on hash change", () => {
    const db = openDb(":memory:", DIMS);
    upsertDoc(db, doc("/docs/a.md", "h1"));
    expect(docsNeedingIndex(db, 10).map((d) => d.path)).toEqual(["/docs/a.md"]);
    replaceDocChunks(db, "/docs/a.md", "h1", [{ ord: 0, heading: "T", text: "Body." }]);
    expect(docsNeedingIndex(db, 10)).toEqual([]);
    upsertDoc(db, doc("/docs/a.md", "h2"));
    expect(docsNeedingIndex(db, 10).map((d) => d.hash)).toEqual(["h2"]);
  });

  it("replace drops old vectors", () => {
    const db = openDb(":memory:", DIMS);
    upsertDoc(db, doc("/docs/a.md", "h1"));
    const [old] = replaceDocChunks(db, "/docs/a.md", "h1", [{ ord: 0, heading: "T", text: "Body." }]);
    saveChunkEmbedding(db, old!, new Float32Array([1, 0, 0, 0]), DIMS);
    const fresh = replaceDocChunks(db, "/docs/a.md", "h2", [{ ord: 0, heading: "T", text: "New." }]);
    const vecIds = (db.prepare("SELECT rowid AS id FROM vec_doc_chunks").all() as { id: number }[]).map((r) => Number(r.id));
    expect(vecIds).not.toContain(old);
    expect(fresh).toHaveLength(1);
  });
});
