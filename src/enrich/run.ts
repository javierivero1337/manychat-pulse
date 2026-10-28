import { LlmError, type Llm } from "../llm/gateway.js";
import { log } from "../logger.js";
import { enrichedWithoutEmbedding, markEnrichFailed, saveEmbedding, saveEnrichment } from "../store/enrichments.js";
import { markError, markOk } from "../store/sourceState.js";
import { threadsNeedingEnrichment } from "../store/threads.js";
import type { Db, ThreadForEnrich } from "../store/types.js";
import { ENRICH_SYSTEM, renderThreadForEnrich } from "./prompt.js";
import { EnrichmentSchema, PROMPT_VERSION, type Enrichment } from "./schema.js";

const TICKET = /\bT-[A-Z]?\d{3,}\b/g;
/** A UUID right after "request id" (Cursor's in-app request IDs). Agent ids (`bc-<uuid>`) don't count. */
const REQUEST_ID = /request[\s_-]*id\W{0,5}[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function threadText(t: ThreadForEnrich): string {
  return [t.title, ...t.posts.map((p) => p.text)].join("\n");
}

/** Deterministic fixes on top of the model: regex ticket ids and request ids, and billing-area threads are kind billing. */
export function postProcess(e: Enrichment, t: ThreadForEnrich): Enrichment {
  const text = threadText(t);
  return {
    ...e,
    kind: e.area === "Billing" ? "billing" : e.kind,
    ticketIds: [...new Set([...e.ticketIds, ...(text.match(TICKET) ?? [])])],
    hasRequestId: e.hasRequestId || REQUEST_ID.test(text),
  };
}

async function extractOnce(llm: Llm, t: ThreadForEnrich): Promise<Enrichment> {
  return llm.extract({ system: ENRICH_SYSTEM, user: renderThreadForEnrich(t), schema: EnrichmentSchema, toolName: "record_enrichment" });
}

/** Extractions in flight at once. Each call only waits on the gateway, so a few in parallel cut catch-up time. */
export const ENRICH_CONCURRENCY = 6;
/** Embedding calls per batch (64 vectors each), so vectors keep up with parallel extraction. */
const EMBED_ROUNDS = 4;

/**
 * Enriches up to `limit` threads: one fast-route extraction each, `concurrency` at a time (a schema failure is
 * retried once, then recorded as failed), then embeddings for everything enriched so far that has no vector yet.
 * A gateway http/network error stops new work and marks the `enrich` source as errored; extractions already in
 * flight finish and are saved.
 */
export async function enrichBatch(
  db: Db,
  llm: Llm,
  limit: number,
  embedDims = 1024,
  concurrency = ENRICH_CONCURRENCY,
): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  let stopped: LlmError | null = null;
  const queue = threadsNeedingEnrichment(db, PROMPT_VERSION, limit);

  async function enrichOne(t: ThreadForEnrich): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const e = await extractOnce(llm, t);
        saveEnrichment(db, t.id, postProcess(e, t), PROMPT_VERSION);
        ok++;
        return;
      } catch (err) {
        if (err instanceof LlmError && err.kind === "schema") {
          if (attempt === 1) {
            markEnrichFailed(db, t.id, PROMPT_VERSION, err.message);
            failed++;
          }
          continue;
        }
        stopped ??= err instanceof LlmError ? err : new LlmError("network", String(err));
        return;
      }
    }
  }

  // A small worker pool: each worker takes the next thread until the queue is empty or a gateway error stops it.
  // better-sqlite3 writes are synchronous, so saves from different workers never interleave.
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, async () => {
      for (let t = queue.shift(); t && !stopped; t = stopped ? undefined : queue.shift()) await enrichOne(t);
    }),
  );

  for (let round = 0; round < EMBED_ROUNDS && !stopped; round++) {
    const pending = enrichedWithoutEmbedding(db, 64);
    if (!pending.length) break;
    try {
      const vectors = await llm.embed(pending.map((p) => `${p.title}\n${p.summary}`));
      pending.forEach((p, i) => saveEmbedding(db, p.threadId, vectors[i]!, embedDims));
    } catch (err) {
      stopped = err instanceof LlmError ? err : new LlmError("network", String(err));
    }
  }

  const now = new Date().toISOString();
  if (stopped) {
    markError(db, "enrich", stopped.message, now);
    log("warn", "enrich batch stopped", { kind: stopped.kind, message: stopped.message, ok, failed });
  } else {
    markOk(db, "enrich", now);
  }
  return { ok, failed };
}
