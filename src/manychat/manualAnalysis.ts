import type { Config } from "../config.js";
import { log } from "../logger.js";
import type { Db } from "../store/types.js";
import { ENRICH_LIMIT } from "../jobs.js";
import { runManychatAnalysis } from "./analyze.js";
import type { manychatCursorProvider } from "./provider.js";

export type ManualAnalysis = { start(): boolean; status(): string; stop(): Promise<void> };

/** A user starts one bounded run; source polling continues independently. */
export function createManualAnalysis(db: Db, provider: ReturnType<typeof manychatCursorProvider>, config: Config): ManualAnalysis {
  let running: Promise<void> | null = null;
  let status = "idle";
  return {
    start() {
      if (running) return false;
      status = "running";
      running = new Promise<void>((resolve) => setImmediate(resolve)).then(async () => {
        // Drain eligible batches within a single user-requested sync and the existing hourly AI limit.
        let partial = false;
        for (let i = 0; i < 20; i++) {
          const result = await runManychatAnalysis(db, provider.llm, {
            at: new Date().toISOString(), dims: config.embedDims, limit: ENRICH_LIMIT,
            maxPerHour: config.synthMaxPerHour, embeddingSpace: provider.embeddingSpace,
          });
          log("info", "manual analysis batch", result);
          if (result.waitingForGuides || result.failed || ("deferred" in result && result.deferred)) partial = true;
          if (result.waitingForGuides || (result.clustered < ENRICH_LIMIT && !result.analyzed)) break;
        }
        status = partial ? "partial" : "complete";
      }).catch((error: unknown) => {
        status = "failed";
        log("error", "manual analysis failed", { message: error instanceof Error ? error.message : "Analysis failed" });
      }).finally(() => { running = null; });
      return true;
    },
    status: () => status,
    async stop() { await running; },
  };
}
