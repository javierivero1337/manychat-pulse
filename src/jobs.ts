import { manychatAnalysisProvider } from "./manychat/provider.js";
import { runManychatAnalysis } from "./manychat/analyze.js";
import { pollManychatStatus } from "./sources/manychatStatus.js";
import { pollCircle } from "./sources/circle.js";
import { MANYCHAT_BASE, pollManychat, pollManychatUpdates } from "./sources/manychat.js";
import type { Config } from "./config.js";
import { assignClusters } from "./cluster/assign.js";
import { backfillStep } from "./features/backfill.js";
import { CLUSTER_BATCH, CLUSTER_MAX_DISTANCE, CLUSTER_OPEN_DAYS } from "./cluster/params.js";
import { enrichBatch } from "./enrich/run.js";
import type { Llm } from "./llm/gateway.js";
import { pollDocs } from "./sources/docs.js";
import type { Fetcher } from "./sources/fetcher.js";
import { pollForum } from "./sources/forum.js";
import { pollStatus } from "./sources/status.js";
import { indexDocs } from "./synth/docindex.js";
import { synthBatch } from "./synth/run.js";
import type { Db } from "./store/types.js";
import type { Job } from "./worker.js";

export const ENRICH_LIMIT = 25;

/** One fetcher (one rate-limit queue) per source, so a long docs crawl never delays a forum poll. */
export type Fetchers = { forum: Fetcher; status: Fetcher; docs: Fetcher; circle?: Fetcher };

export function sourceFetchers(config: Config, make: (rpm: number) => Fetcher): Fetchers {
  return { forum: make(config.forumRpm), status: make(60), docs: make(60), ...(config.forumBase === MANYCHAT_BASE ? { circle: make(config.forumRpm) } : {}) };
}

/** The worker jobs, in start order. Shared by the in-process worker and the `pulse` CLI. */
export function buildJobs(db: Db, deps: { config: Config; fetchers: Fetchers; llm: Llm }): Job[] {
  const { config, fetchers, llm } = deps;
  if (config.forumBase === MANYCHAT_BASE) {
    const provider = manychatAnalysisProvider(config);
    return [
      { name: "forum", everyMs: 120_000, run: () => pollManychat(db, fetchers.forum) },
      { name: "circle", everyMs: 120_000, run: () => pollCircle(db, fetchers.circle ?? fetchers.forum) },
      { name: "status", everyMs: 120_000, run: () => pollManychatStatus(db, fetchers.status) },
      { name: "updates", everyMs: 3_600_000, run: () => pollManychatUpdates(db, fetchers.docs) },
      ...(provider ? [{
        name: "synth" as const, everyMs: 300_000,
        run: () => runManychatAnalysis(db, provider.llm, {
          at: new Date().toISOString(), dims: config.embedDims, limit: ENRICH_LIMIT, maxPerHour: config.synthMaxPerHour,
          embeddingSpace: provider.embeddingSpace,
        }),
      }] : []),
    ];
  }
  return [
    { name: "forum", everyMs: 120_000, run: () => pollForum(db, fetchers.forum, config.forumBase) },
    { name: "status", everyMs: 120_000, run: () => pollStatus(db, fetchers.status, config.statusUrl) },
    { name: "enrich", everyMs: 60_000, run: () => enrichBatch(db, llm, ENRICH_LIMIT, config.embedDims) },
    {
      name: "cluster",
      everyMs: 60_000,
      run: async () =>
        assignClusters(db, {
          limit: CLUSTER_BATCH,
          maxDistance: CLUSTER_MAX_DISTANCE,
          openDays: CLUSTER_OPEN_DAYS,
          nowIso: new Date().toISOString(),
        }),
    },
    { name: "docindex", everyMs: 600_000, run: () => indexDocs(db, llm, config.embedDims, new Date().toISOString()) },
    {
      name: "synth",
      everyMs: 300_000,
      run: () => synthBatch(db, llm, { maxPerHour: config.synthMaxPerHour, nowIso: new Date().toISOString() }),
    },
    { name: "backfill", everyMs: 300_000, run: () => backfillStep(db, fetchers.forum, config.forumBase, new Date()) },
    { name: "docs", everyMs: 24 * 3_600_000, run: () => pollDocs(db, fetchers.docs, config.docsIndexUrl) },
  ];
}
