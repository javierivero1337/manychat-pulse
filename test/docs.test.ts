import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "../src/store/db.js";
import { getSourceStates } from "../src/store/sourceState.js";
import type { Fetcher } from "../src/sources/fetcher.js";
import { parseLlmsTxt, pollDocs } from "../src/sources/docs.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const load = (f: string) => readFileSync(path.resolve(__dirname, "fixtures/docs", f), "utf8");

const INDEX_URL = "https://cursor.com/llms.txt";

function fakeFetch(): Fetcher {
  const llms = load("llms.txt");
  const page = load("page.md");
  return async (url) => ({ status: 200, text: url === INDEX_URL ? llms : page });
}

function fakeStatus(status: number): Fetcher {
  return async () => ({ status, text: "" });
}

describe("docs source", () => {
  it("parses urls with sections", () => {
    const entries = parseLlmsTxt(load("llms.txt"));
    expect(entries[0]).toEqual({ url: "https://cursor.com/docs.md", section: "Get Started" });
    expect(entries.find((e) => e.url === "https://cursor.com/docs/agent/overview.md")?.section).toBe("Agent");
    // the malformed line "- https://cursor.comhttps://cursor.com/changelog.md" still yields the real URL
    expect(entries.find((e) => e.url === "https://cursor.com/changelog.md")?.section).toBe("Get Started");
    expect(new Set(entries.map((e) => e.url)).size).toBe(entries.length);
    expect(entries.every((e) => e.url.startsWith("https://cursor.com/") && e.url.endsWith(".md"))).toBe(true);
  });

  it("title from heading", async () => {
    const db = openDb(":memory:");
    await pollDocs(db, fakeFetch(), INDEX_URL);
    const row = db
      .prepare("SELECT path, title, section FROM docs WHERE path = ?")
      .get("/docs/agent/overview.md") as { path: string; title: string; section: string };
    expect(row).toEqual({ path: "/docs/agent/overview.md", title: "Cursor Agent", section: "Agent" });
  });

  it("second poll unchanged", async () => {
    const db = openDb(":memory:");
    const total = parseLlmsTxt(load("llms.txt")).length;
    const first = await pollDocs(db, fakeFetch(), INDEX_URL);
    expect(first).toEqual({ inserted: total, updated: 0, unchanged: 0 });
    const second = await pollDocs(db, fakeFetch(), INDEX_URL);
    expect(second).toEqual({ inserted: 0, updated: 0, unchanged: total });
  });

  it("index 404 marks error", async () => {
    const db = openDb(":memory:");
    const result = await pollDocs(db, fakeStatus(404), INDEX_URL);
    expect(result).toEqual({ inserted: 0, updated: 0, unchanged: 0 });
    const docs = getSourceStates(db).find((s) => s.source === "docs");
    expect(docs?.lastError).toBe("HTTP 404");
  });
});
