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

/**
 * Enriches up to `limit` threads: one fast-route extraction each (a schema failure is retried once, then recorded
 * as failed), then one embedding call for everything enriched so far that has no vector yet. A gateway
 * http/network error stops the batch and marks the `enrich` source as errored; work already saved stays saved.
 */
export async function enrichBatch(db: Db, llm: Llm, limit: number, embedDims = 1024): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  let stopped: LlmError | null = null;

  for (const t of threadsNeedingEnrichment(db, PROMPT_VERSION, limit)) {
    let e: Enrichment | null = null;
    for (let attempt = 0; attempt < 2 && !e; attempt++) {
      try {
        e = await extractOnce(llm, t);
      } catch (err) {
        if (err instanceof LlmError && err.kind === "schema") {
          if (attempt === 1) {
            markEnrichFailed(db, t.id, PROMPT_VERSION, err.message);
            failed++;
          }
          continue;
        }
        stopped = err instanceof LlmError ? err : new LlmError("network", String(err));
        break;
      }
    }
    if (stopped) break;
    if (!e) continue;
    saveEnrichment(db, t.id, postProcess(e, t), PROMPT_VERSION);
    ok++;
  }

  if (!stopped) {
    const pending = enrichedWithoutEmbedding(db, 64);
    if (pending.length) {
      try {
        const vectors = await llm.embed(pending.map((p) => `${p.title}\n${p.summary}`));
        pending.forEach((p, i) => saveEmbedding(db, p.threadId, vectors[i]!, embedDims));
      } catch (err) {
        stopped = err instanceof LlmError ? err : new LlmError("network", String(err));
      }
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
