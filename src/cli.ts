import path from "node:path";
import { config } from "./config.js";
import { assignClusters } from "./cluster/assign.js";
import { distanceReport } from "./cluster/calibrate.js";
import { CLUSTER_BATCH, CLUSTER_MAX_DISTANCE, CLUSTER_OPEN_DAYS } from "./cluster/params.js";
import { ENRICH_CONCURRENCY, enrichBatch } from "./enrich/run.js";
import { backfillStep } from "./features/backfill.js";
import { buildJobs, sourceFetchers } from "./jobs.js";
import { gatewayLlm } from "./llm/gateway.js";
import { httpFetcher, USER_AGENT } from "./sources/fetcher.js";
import { resetClusters } from "./store/clusters.js";
import { openDb } from "./store/db.js";
import { indexDocs } from "./synth/docindex.js";
import { synthBatch } from "./synth/run.js";

const USAGE =
  "usage: pulse poll <forum|status|docs> | pulse enrich [--limit N] [--concurrency N] | pulse cluster [--rebuild] | pulse cluster-report [--sample N] | pulse docindex | pulse synth [--cluster N] | pulse backfill";

async function main(argv: string[]): Promise<number> {
  const [cmd, arg, ...rest] = argv;
  const db = openDb(path.join(config.dataDir, "pulse.db"), config.embedDims);
  const fetchers = sourceFetchers(config, (rpm) => httpFetcher({ rpm, userAgent: USER_AGENT }));
  const llm = gatewayLlm(config);
  try {
    if (cmd === "poll") {
      const job = buildJobs(db, { config, fetchers, llm }).find((j) => j.name === arg && ["forum", "status", "docs"].includes(j.name));
      if (!job) return (console.error(USAGE), 2);
      console.log(JSON.stringify(await job.run()));
      return 0;
    }
    if (cmd === "enrich") {
      const flags = [arg, ...rest].filter(Boolean) as string[];
      const i = flags.indexOf("--limit");
      const limit = i >= 0 ? Number(flags[i + 1]) : 25;
      if (!Number.isInteger(limit) || limit <= 0) return (console.error("--limit must be a positive integer"), 2);
      const c = flags.indexOf("--concurrency");
      const concurrency = c >= 0 ? Number(flags[c + 1]) : ENRICH_CONCURRENCY;
      if (!Number.isInteger(concurrency) || concurrency <= 0 || concurrency > 32) {
        return (console.error("--concurrency must be an integer from 1 to 32"), 2);
      }
      if (!config.gatewayKey) return (console.error("GATEWAY_KEY is not set"), 2);
      console.log(JSON.stringify(await enrichBatch(db, llm, limit, config.embedDims, concurrency)));
      return 0;
    }
    if (cmd === "docindex") {
      if (!config.gatewayKey) return (console.error("GATEWAY_KEY is not set"), 2);
      console.log(JSON.stringify(await indexDocs(db, llm, config.embedDims, new Date().toISOString())));
      return 0;
    }
    if (cmd === "synth") {
      const clusterId = arg === "--cluster" ? Number(rest[0]) : undefined;
      if (clusterId !== undefined && !(Number.isInteger(clusterId) && clusterId > 0)) {
        return (console.error("--cluster must be a positive integer"), 2);
      }
      if (!config.gatewayKey) return (console.error("GATEWAY_KEY is not set"), 2);
      const nowIso = new Date().toISOString();
      console.log(JSON.stringify(await synthBatch(db, llm, { maxPerHour: config.synthMaxPerHour, nowIso, clusterId })));
      return 0;
    }
    if (cmd === "backfill") {
      console.log(JSON.stringify(await backfillStep(db, fetchers.forum, config.forumBase, new Date())));
      return 0;
    }
    if (cmd === "cluster-report") {
      const sample = arg === "--sample" ? Number(rest[0]) : 150;
      if (!Number.isInteger(sample) || sample <= 1) return (console.error("--sample must be an integer above 1"), 2);
      console.log(JSON.stringify(distanceReport(db, { sample }), null, 2));
      return 0;
    }
    if (cmd === "cluster") {
      const pass = () =>
        assignClusters(db, {
          limit: CLUSTER_BATCH,
          maxDistance: CLUSTER_MAX_DISTANCE,
          openDays: CLUSTER_OPEN_DAYS,
          nowIso: new Date().toISOString(),
        });
      if (arg !== "--rebuild") return (console.log(JSON.stringify(pass())), 0);
      resetClusters(db);
      const total = { assigned: 0, created: 0, closed: 0 };
      for (let r = pass(); r.assigned > 0; r = pass()) {
        total.assigned += r.assigned;
        total.created += r.created;
        total.closed += r.closed;
      }
      console.log(JSON.stringify(total));
      return 0;
    }
    console.error(USAGE);
    return 2;
  } finally {
    db.close();
  }
}

process.exitCode = await main(process.argv.slice(2));
