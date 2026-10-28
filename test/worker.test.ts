import { describe, expect, it } from "vitest";
import { startWorker, STAGGER_MS, type Clock, type Job } from "../src/worker.js";

/** A manual clock: timers fire only when the test advances time, and every pending promise settles between steps. */
function fakeClock() {
  let now = 0;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const clock: Clock = {
    now: () => now,
    setTimeout: (fn, ms) => (timers.set(++seq, { at: now + ms, fn }), seq),
    clearTimeout: (h) => void timers.delete(h as number),
  };
  const flush = () => new Promise((r) => setImmediate(r));
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      await flush();
      const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
      await flush();
      await flush();
    }
    now = end;
  }
  return { clock, advance, pending: () => timers.size };
}

const job = (name: Job["name"], everyMs: number, run: Job["run"]): Job => ({ name, everyMs, run });

describe("worker", () => {
  it("runs each job on start staggered", async () => {
    const { clock, advance } = fakeClock();
    const starts: [string, number][] = [];
    const w = startWorker(
      ["forum", "status", "enrich"].map((n) => job(n as Job["name"], 60_000, async () => void starts.push([n, clock.now()]))),
      clock,
    );
    await advance(2 * STAGGER_MS);
    expect(starts).toEqual([["forum", 0], ["status", STAGGER_MS], ["enrich", 2 * STAGGER_MS]]);
    await w.stop();
  });

  it("no overlap", async () => {
    const { clock, advance } = fakeClock();
    let inFlight = 0;
    let maxInFlight = 0;
    let runs = 0;
    let release: () => void = () => {};
    const w = startWorker(
      [job("forum", 1_000, () => {
        runs++;
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        return new Promise<void>((r) => (release = () => (inFlight--, r())));
      })],
      clock,
    );
    await advance(10_000); // first run is still going; nothing else may start
    expect(runs).toBe(1);
    release();
    await advance(1_000);
    expect(runs).toBe(2);
    expect(maxInFlight).toBe(1);
    release();
    await w.stop();
  });

  it("backoff doubles and caps", async () => {
    const { clock, advance } = fakeClock();
    const at: number[] = [];
    const w = startWorker([job("forum", 1_000, async () => (at.push(clock.now()), Promise.reject(new Error("down"))))], clock);
    await advance(40_000);
    const gaps = at.slice(1).map((t, i) => t - at[i]!);
    expect(gaps.slice(0, 5)).toEqual([2_000, 4_000, 8_000, 8_000, 8_000]);
    await w.stop();
  });

  it("backoff resets on success", async () => {
    const { clock, advance } = fakeClock();
    const at: number[] = [];
    let n = 0;
    const w = startWorker(
      [job("forum", 1_000, async () => {
        at.push(clock.now());
        if (++n <= 2) throw new Error("down");
      })],
      clock,
    );
    await advance(12_000);
    const gaps = at.slice(1).map((t, i) => t - at[i]!);
    expect(gaps.slice(0, 4)).toEqual([2_000, 4_000, 1_000, 1_000]);
    await w.stop();
  });

  it("stop clears timers", async () => {
    const { clock, advance, pending } = fakeClock();
    let runs = 0;
    const w = startWorker([job("forum", 1_000, async () => void runs++), job("status", 1_000, async () => void runs++)], clock);
    await advance(0);
    await w.stop();
    expect(pending()).toBe(0);
    await advance(60_000);
    expect(runs).toBe(1);
  });
});
