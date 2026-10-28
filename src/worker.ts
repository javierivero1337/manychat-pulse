import { log } from "./logger.js";
import type { SourceName } from "./store/types.js";

export type Job = { name: SourceName; everyMs: number; run: () => Promise<unknown> };

export type Clock = {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

export const STAGGER_MS = 5_000;
export const MAX_BACKOFF = 8;

/**
 * Runs each job on its own timer: first run staggered 5 s apart, then every `everyMs`. A failing job waits
 * 2×, 4×, then up to 8× its interval; one success resets it. A job never overlaps itself: each run schedules
 * the next only after it settles, and a run that is still going when `stop()` is called is left to finish.
 */
export function startWorker(jobs: Job[], clock: Clock = realClock): { stop(): Promise<void> } {
  let stopped = false;
  const timers = new Map<string, unknown>();
  const running = new Set<Promise<unknown>>();

  function schedule(job: Job, ms: number, failures: number) {
    if (stopped) return;
    timers.set(job.name, clock.setTimeout(() => void tick(job, failures), ms));
  }

  async function tick(job: Job, failures: number) {
    if (stopped) return;
    const started = clock.now();
    const p = job.run();
    running.add(p);
    try {
      const result = await p;
      log("info", `job ${job.name} ok`, { ms: clock.now() - started, result });
      schedule(job, job.everyMs, 0);
    } catch (err) {
      const next = Math.min(failures + 1, Math.log2(MAX_BACKOFF));
      const factor = 2 ** next;
      log("error", `job ${job.name} failed`, { message: err instanceof Error ? err.message : String(err), retryInMs: job.everyMs * factor });
      schedule(job, job.everyMs * factor, next);
    } finally {
      running.delete(p);
    }
  }

  jobs.forEach((job, i) => schedule(job, i * STAGGER_MS, 0));

  return {
    async stop() {
      stopped = true;
      for (const h of timers.values()) clock.clearTimeout(h);
      timers.clear();
      await Promise.allSettled([...running]);
    },
  };
}
