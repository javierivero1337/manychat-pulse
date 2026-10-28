import { LlmError, type Llm } from "../llm/gateway.js";
import { log } from "../logger.js";
import { clusterThreads } from "../store/clusters.js";
import { chunksWithoutEmbedding, docChunkCount, docsNeedingIndex } from "../store/docChunks.js";
import { markError, markOk } from "../store/sourceState.js";
import { clustersNeedingSynth, recordSynthCall, saveSynth, synthAttemptsSince } from "../store/synth.js";
import { threadPosts } from "../store/threads.js";
import { BACKFILL_DAYS } from "../features/params.js";
import type { ClusterKind, ClusterRow, Db } from "../store/types.js";
import {
  SYNTH_ACTIVE_DAYS,
  SYNTH_BATCH,
  SYNTH_DEBOUNCE_MIN,
  SYNTH_MIN_THREADS,
  SYNTH_RETRY_FAILED_MIN,
  SYNTH_THREADS_MAX,
} from "./params.js";
import { FEATURE_SYSTEM, renderClusterForSynth, SYNTH_SYSTEM, type SynthThread } from "./prompt.js";
import { docCandidates, type DocCandidate } from "./retrieve.js";
import {
  FEATURE_PROMPT_VERSION,
  FeatureSynthSchema,
  SYNTH_PROMPT_VERSION,
  SynthSchema,
  type FeatureSynth,
  type Synth,
} from "./schema.js";

const HOUR_MS = 3_600_000;
const FIRST_POSTS = 3;

/** Drops citations the model made up; then a verdict that needs a citation or an article and lacks one fails. */
export function validateSynth(s: Synth, candidates: DocCandidate[]): Synth {
  const known = new Set(candidates.map((c) => c.path));
  const citedPaths = [...new Set(s.docs.citedPaths.filter((p) => known.has(p)))];
  if (s.docs.verdict !== "missing" && citedPaths.length === 0) throw new LlmError("schema", "no valid citation");
  if (s.docs.verdict !== "covered" && !s.article?.trim()) throw new LlmError("schema", "article required");
  return {
    ...s,
    label: s.label.trim().slice(0, 80),
    docs: { ...s.docs, citedPaths },
    article: s.docs.verdict === "covered" ? null : s.article,
  };
}

/** Drops citations the model made up; a "covered" feature with no citation left fails. A feature never has an article. */
export function validateFeatureSynth(s: FeatureSynth, candidates: DocCandidate[]): FeatureSynth {
  const known = new Set(candidates.map((c) => c.path));
  const citedPaths = [...new Set(s.docs.citedPaths.filter((p) => known.has(p)))];
  if (s.docs.verdict === "covered" && citedPaths.length === 0) throw new LlmError("schema", "no valid citation");
  return { ...s, label: s.label.trim().slice(0, 80), docs: { ...s.docs, citedPaths } };
}

/** One forced tool call for a cluster, with the prompt, schema and validation of its kind; features get `article: null`. */
async function synthOne(llm: Llm, kind: ClusterKind, user: string, candidates: DocCandidate[]): Promise<Synth> {
  if (kind === "issue") {
    const raw = await llm.synthesize({ system: SYNTH_SYSTEM, user, schema: SynthSchema, toolName: "record_breakdown" });
    return validateSynth(raw, candidates);
  }
  const raw = await llm.synthesize({ system: FEATURE_SYSTEM, user, schema: FeatureSynthSchema, toolName: "record_feature" });
  return { ...validateFeatureSynth(raw, candidates), article: null };
}

const PROMPT_VERSION: Record<ClusterKind, string> = { issue: SYNTH_PROMPT_VERSION, feature: FEATURE_PROMPT_VERSION };

function synthInput(db: Db, c: ClusterRow, nowMs: number): { user: string; candidates: DocCandidate[] } {
  const threads = clusterThreads(db, c.id).reverse().slice(0, SYNTH_THREADS_MAX);
  const rendered: SynthThread[] = threads.map((t, i) => {
    const posts = threadPosts(db, t.id);
    return {
      title: t.title,
      summary: t.enrichment?.summary ?? null,
      appVersion: t.enrichment?.appVersion ?? null,
      os: t.enrichment?.os ?? null,
      ageHours: (nowMs - Date.parse(t.createdAt)) / HOUR_MS,
      staffReplied: t.hasStaffReply,
      firstPost: i < FIRST_POSTS ? (posts.find((p) => p.postNumber === 1)?.text ?? null) : null,
      staffReply: posts.find((p) => p.isStaff && p.postNumber > 1)?.text ?? null,
    };
  });
  const candidates = docCandidates(db, c.id);
  return { user: renderClusterForSynth({ area: c.area, threadCount: c.threadCount, threads: rendered, docs: candidates }), candidates };
}

/** True once every doc is chunked and every chunk has a vector: a verdict on a half-built index would call covered issues missing. */
export function docIndexReady(db: Db): boolean {
  return docChunkCount(db) > 0 && docsNeedingIndex(db, 1).length === 0 && chunksWithoutEmbedding(db, 1).length === 0;
}

/**
 * Writes Opus breakdowns for the clusters that are due (issues first, then feature requests), within the hourly call budget. A schema failure is retried
 * once, then saved as failed. A gateway http/network error stops the batch, records no attempt for that cluster
 * (so the debounce doesn't hide an outage) and marks `synth` errored. `clusterId` forces one cluster now.
 */
export async function synthBatch(
  db: Db,
  llm: Llm,
  opts: { maxPerHour: number; nowIso: string; clusterId?: number },
): Promise<{ ok: number; failed: number; skippedBudget: number }> {
  if (!docIndexReady(db)) {
    log("info", "synth waiting for the docs index");
    return { ok: 0, failed: 0, skippedBudget: 0 };
  }
  const nowMs = Date.parse(opts.nowIso);
  let budget = opts.maxPerHour - synthAttemptsSince(db, new Date(nowMs - HOUR_MS).toISOString());
  // Issue clusters first, then feature clusters (whose history reaches back as far as the backfill).
  const due = (["issue", "feature"] as const).flatMap((kind) =>
    clustersNeedingSynth(db, {
      kind,
      promptVersion: PROMPT_VERSION[kind],
      nowIso: opts.nowIso,
      limit: 1000,
      minThreads: opts.clusterId === undefined ? SYNTH_MIN_THREADS : 1,
      activeDays: kind === "issue" ? SYNTH_ACTIVE_DAYS : BACKFILL_DAYS,
      debounceMin: SYNTH_DEBOUNCE_MIN,
      retryFailedMin: SYNTH_RETRY_FAILED_MIN,
      clusterId: opts.clusterId,
    }),
  );
  let ok = 0;
  let failed = 0;
  let done = 0;
  let stopped: LlmError | null = null;

  for (const c of due) {
    if (budget < 1 || done >= SYNTH_BATCH) break;
    done++;
    const { user, candidates } = synthInput(db, c, nowMs);
    let result: Synth | null = null;
    let lastError = "";
    for (let attempt = 0; attempt < 2 && !result && budget >= 1; attempt++) {
      budget--;
      recordSynthCall(db, new Date().toISOString());
      try {
        result = await synthOne(llm, c.kind, user, candidates);
      } catch (err) {
        if (err instanceof LlmError && err.kind === "schema") {
          lastError = err.message;
          continue;
        }
        stopped = err instanceof LlmError ? err : new LlmError("network", String(err));
        break;
      }
    }
    if (stopped) break;
    const base = { clusterId: c.id, promptVersion: PROMPT_VERSION[c.kind], threadCountAt: c.threadCount, attemptedAt: opts.nowIso };
    if (result) {
      saveSynth(db, {
        ...base,
        status: "ok",
        label: result.label,
        summary: result.summary,
        verdict: result.docs.verdict,
        reason: result.docs.reason,
        citedPaths: result.docs.citedPaths,
        article: result.article,
        reply: result.reply,
        error: null,
      });
      ok++;
    } else if (lastError) {
      saveSynth(db, {
        ...base, status: "failed", label: null, summary: null, verdict: null, reason: null, citedPaths: [], article: null,
        reply: null, error: lastError,
      });
      failed++;
    }
  }

  const skippedBudget = stopped ? 0 : Math.max(0, due.length - done);
  if (stopped) {
    markError(db, "synth", stopped.message, opts.nowIso);
    log("warn", "synth batch stopped", { kind: stopped.kind, message: stopped.message, ok, failed });
  } else {
    markOk(db, "synth", opts.nowIso);
  }
  return { ok, failed, skippedBudget };
}

