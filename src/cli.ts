import path from "node:path";
import { config } from "./config.js";
import { enrichBatch } from "./enrich/run.js";
import { buildJobs, sourceFetchers } from "./jobs.js";
import { gatewayLlm } from "./llm/gateway.js";
import { httpFetcher, USER_AGENT } from "./sources/fetcher.js";
import { openDb } from "./store/db.js";

const USAGE = "usage: pulse poll <forum|status|docs> | pulse enrich [--limit N]";

async function main(argv: string[]): Promise<number> {
  const [cmd, arg, ...rest] = argv;
  const db = openDb(path.join(config.dataDir, "pulse.db"), config.embedDims);
  const fetchers = sourceFetchers(config, (rpm) => httpFetcher({ rpm, userAgent: USER_AGENT }));
  const llm = gatewayLlm(config);
  try {
    if (cmd === "poll") {
      const job = buildJobs(db, { config, fetchers, llm }).find((j) => j.name === arg && j.name !== "enrich");
      if (!job) return (console.error(USAGE), 2);
      console.log(JSON.stringify(await job.run()));
      return 0;
    }
    if (cmd === "enrich") {
      const flags = [arg, ...rest].filter(Boolean) as string[];
      const i = flags.indexOf("--limit");
      const limit = i >= 0 ? Number(flags[i + 1]) : 25;
      if (!Number.isInteger(limit) || limit <= 0) return (console.error("--limit must be a positive integer"), 2);
      if (!config.gatewayKey) return (console.error("GATEWAY_KEY is not set"), 2);
      console.log(JSON.stringify(await enrichBatch(db, llm, limit, config.embedDims)));
      return 0;
    }
    console.error(USAGE);
    return 2;
  } finally {
    db.close();
  }
}

process.exitCode = await main(process.argv.slice(2));
