import { createHash } from "node:crypto";
import { upsertDoc } from "../store/docs.js";
import { markError, markOk } from "../store/sourceState.js";
import type { Db, DocRow } from "../store/types.js";
import type { Fetcher } from "./fetcher.js";

const DOC_URL = /https:\/\/cursor\.com\/[^\s)\]"'<>]*\.md(?=$|[\s)\]"'<>,;])/g;

/**
 * Pulls every cursor.com `.md` URL out of llms.txt. Each one carries the nearest preceding `## ` heading as its section.
 * The first occurrence of a URL wins.
 */
export function parseLlmsTxt(text: string): { url: string; section: string }[] {
  const seen = new Set<string>();
  const out: { url: string; section: string }[] = [];
  let section = "";
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      section = line.slice(3).trim();
      continue;
    }
    for (const match of line.matchAll(DOC_URL)) {
      const url = match[0];
      if (seen.has(url)) continue;
      seen.add(url);
      out.push({ url, section });
    }
  }
  return out;
}

function titleOf(text: string, pathname: string): string {
  const heading = text.split("\n").find((l) => l.startsWith("# "));
  const fromHeading = heading?.slice(2).trim();
  if (fromHeading) return fromHeading;
  return (pathname.split("/").pop() ?? "").replace(/\.md$/, "");
}

export async function pollDocs(
  db: Db,
  fetch: Fetcher,
  indexUrl: string,
): Promise<{ inserted: number; updated: number; unchanged: number }> {
  const counts = { inserted: 0, updated: 0, unchanged: 0 };

  let entries: { url: string; section: string }[];
  try {
    const res = await fetch(indexUrl);
    if (res.status !== 200) {
      markError(db, "docs", `HTTP ${res.status}`, new Date().toISOString());
      return counts;
    }
    entries = parseLlmsTxt(res.text);
  } catch (err) {
    markError(db, "docs", err instanceof Error ? err.message : String(err), new Date().toISOString());
    return counts;
  }

  for (const { url, section } of entries) {
    let text: string;
    try {
      const res = await fetch(url);
      if (res.status !== 200) continue;
      text = res.text;
    } catch {
      continue;
    }

    const doc: DocRow = {
      path: new URL(url).pathname,
      title: titleOf(text, new URL(url).pathname),
      section,
      markdown: text,
      hash: createHash("sha256").update(text).digest("hex"),
      fetchedAt: new Date().toISOString(),
    };
    counts[upsertDoc(db, doc)]++;
  }

  markOk(db, "docs", new Date().toISOString());
  return counts;
}
