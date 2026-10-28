import { CHUNK_MAX_CHARS, CHUNK_MIN_CHARS, CHUNKS_PER_DOC_MAX } from "./params.js";

export type Chunk = { ord: number; heading: string; text: string };

type Section = { heading: string; paragraphs: string[] };

const HEADING = /^(#{2,3})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;

/**
 * Splits a doc into sections at `##`/`###` headings (ignoring `#` lines inside code fences), each section into
 * blank-line paragraphs (a fenced block stays one paragraph).
 */
function sections(title: string, markdown: string): Section[] {
  const out: Section[] = [{ heading: title, paragraphs: [] }];
  let h2: string | null = null;
  let para: string[] = [];
  let inFence = false;
  const flush = () => {
    const p = para.join("\n").trim();
    if (p) out.at(-1)!.paragraphs.push(p);
    para = [];
  };
  for (const line of markdown.split("\n")) {
    if (FENCE.test(line)) inFence = !inFence;
    const m = inFence ? null : HEADING.exec(line);
    if (m) {
      flush();
      const text = m[2]!;
      if (m[1] === "##") h2 = text;
      const heading = m[1] === "##" || h2 === null ? `${title} › ${text}` : `${title} › ${h2} › ${text}`;
      out.push({ heading, paragraphs: [] });
    } else if (!inFence && line.trim() === "") {
      flush();
    } else if (!(out.length === 1 && para.length === 0 && /^#\s/.test(line))) {
      // the doc's own `# Title` line is dropped: the title already heads every chunk
      para.push(line);
    }
  }
  flush();
  return out.filter((s) => s.paragraphs.length > 0);
}

/** Cuts an over-long paragraph at the last sentence end before the limit, else at the limit. */
function hardSplit(p: string): string[] {
  const parts: string[] = [];
  let rest = p;
  while (rest.length > CHUNK_MAX_CHARS) {
    const window = rest.slice(0, CHUNK_MAX_CHARS);
    const cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf(".\n"), window.lastIndexOf("\n"));
    const at = cut > CHUNK_MAX_CHARS / 2 ? cut + 1 : CHUNK_MAX_CHARS;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Heading-aware chunks of a doc, each at most CHUNK_MAX_CHARS, tiny ones merged into the previous chunk. */
export function chunkMarkdown(title: string, markdown: string): Chunk[] {
  const chunks: { heading: string; text: string }[] = [];
  for (const s of sections(title, markdown)) {
    let buf = "";
    const push = () => {
      if (!buf) return;
      const prev = chunks.at(-1);
      if (buf.length < CHUNK_MIN_CHARS && prev && prev.text.length + buf.length + 2 <= CHUNK_MAX_CHARS + CHUNK_MIN_CHARS) {
        prev.text += `\n\n${buf}`;
      } else {
        chunks.push({ heading: s.heading, text: buf });
      }
      buf = "";
    };
    for (const p of s.paragraphs.flatMap(hardSplit)) {
      if (buf && buf.length + p.length + 2 > CHUNK_MAX_CHARS) push();
      buf = buf ? `${buf}\n\n${p}` : p;
    }
    push();
  }
  return chunks.slice(0, CHUNKS_PER_DOC_MAX).map((c, ord) => ({ ord, ...c }));
}
