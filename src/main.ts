import { createManualAnalysis } from "./manychat/manualAnalysis.js";
import { manychatAnalysisProvider } from "./manychat/provider.js";
import { MANYCHAT_BASE } from "./sources/manychat.js";
import path from "node:path";
import { buildServer } from "./api/server.js";
import { config } from "./config.js";
import { buildJobs, sourceFetchers } from "./jobs.js";
import { gatewayLlm } from "./llm/gateway.js";
import { log } from "./logger.js";
import { httpFetcher, USER_AGENT } from "./sources/fetcher.js";
import { openDb } from "./store/db.js";
import { startWorker } from "./worker.js";

const SHUTDOWN_MS = 10_000;

const db = openDb(path.join(config.dataDir, "pulse.db"), config.embedDims);
const provider = manychatAnalysisProvider(config);
const manualAnalysis = provider && config.syncPassword ? createManualAnalysis(db, provider, config) : null;
const app = buildServer(db, {
  webDist: path.resolve(process.cwd(), "web", "dist"), forumBase: config.forumBase,
  manychatAiEnabled: !!provider, syncPassword: config.syncPassword, manualAnalysis,
});

const worker =
  config.worker === "on"
    ? startWorker(
        buildJobs(db, {
          config,
          fetchers: sourceFetchers(config, (rpm) => httpFetcher({ rpm, userAgent: USER_AGENT })),
          llm: gatewayLlm(config),
        }),
      )
    : null;

if (worker && !config.gatewayKey && config.forumBase !== MANYCHAT_BASE) log("warn", "GATEWAY_KEY is not set: sources will poll, enrichment will fail until it is");

await app.listen({ port: config.port, host: "0.0.0.0" });
log("info", "cursor-pulse listening", { port: config.port, worker: config.worker, dataDir: config.dataDir });

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  log("info", `${signal}: shutting down`);
  const force = setTimeout(() => {
    log("error", "shutdown timed out, exiting");
    process.exit(1);
  }, SHUTDOWN_MS);
  force.unref();
  await worker?.stop();
  await manualAnalysis?.stop();
  await app.close();
  db.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
