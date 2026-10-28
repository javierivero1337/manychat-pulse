/** A run of cluster threads dense enough to look like an outage rather than a recurring topic. */
export type Burst = { startedAt: string; detectedAt: string; endedAt: string | null; threadsInWindow: number };

/**
 * Slides a `windowMin` window over the creation times. The first window holding `minThreads` defines the burst:
 * it starts at that window's first thread and is detected when its `minThreads`-th thread landed. The burst has
 * ended once a full window passed with no new thread; until then `endedAt` is null.
 */
export function detectBurst(
  createdAts: string[],
  opts: { minThreads: number; windowMin: number; nowIso: string },
): Burst | null {
  const ts = createdAts.map((s) => Date.parse(s)).sort((a, b) => a - b);
  const win = opts.windowMin * 60_000;
  let start = -1;
  let most = 0;
  for (let i = 0, j = 0; j < ts.length; j++) {
    while (ts[j]! - ts[i]! > win) i++;
    const n = j - i + 1;
    if (n > most) most = n;
    if (start < 0 && n >= opts.minThreads) start = i;
  }
  if (start < 0) return null;
  const last = ts[ts.length - 1]!;
  return {
    startedAt: new Date(ts[start]!).toISOString(),
    detectedAt: new Date(ts[start + opts.minThreads - 1]!).toISOString(),
    endedAt: Date.parse(opts.nowIso) - last >= win ? new Date(last).toISOString() : null,
    threadsInWindow: most,
  };
}
