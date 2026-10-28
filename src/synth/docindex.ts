import { LlmError, type Llm } from "../llm/gateway.js";
import { log } from "../logger.js";
import {
  chunksWithoutEmbedding,
  docsNeedingIndex,
  replaceDocChunks,
  saveChunkEmbedding,
} from "../store/docChunks.js";
import { markError, markOk } from "../store/sourceState.js";
import type { Db } from "../store/types.js";
import { chunkMarkdown } from "./chunk.js";
import { DOCINDEX_MAX_CHUNKS_PER_RUN } from "./params.js";

const EMBED_BATCH = 64;

/**
 * Re-chunks every doc whose content changed (local and cheap), then embeds chunks that have no vector yet, up to
 * DOCINDEX_MAX_CHUNKS_PER_RUN. A gateway error stops embedding and marks `docindex` errored; saved work stays.
 */
export async function indexDocs(db: Db, llm: Llm, dims: number, nowIso: string): Promise<{ docs: number; chunks: number }> {
  let docs = 0;
  for (const d of docsNeedingIndex(db, 1000)) {
    replaceDocChunks(db, d.path, d.hash, chunkMarkdown(d.title, d.markdown));
    docs++;
  }

  let chunks = 0;
  try {
    while (chunks < DOCINDEX_MAX_CHUNKS_PER_RUN) {
      const batch = chunksWithoutEmbedding(db, Math.min(EMBED_BATCH, DOCINDEX_MAX_CHUNKS_PER_RUN - chunks));
      if (batch.length === 0) break;
      const vectors = await llm.embed(batch.map((c) => `${c.heading}\n${c.text}`));
      batch.forEach((c, i) => saveChunkEmbedding(db, c.id, vectors[i]!, dims));
      chunks += batch.length;
    }
  } catch (err) {
    const e = err instanceof LlmError ? err : new LlmError("network", String(err));
    markError(db, "docindex", e.message, nowIso);
    log("warn", "docindex stopped", { kind: e.kind, message: e.message, docs, chunks });
    return { docs, chunks };
  }
  markOk(db, "docindex", nowIso);
  return { docs, chunks };
}
