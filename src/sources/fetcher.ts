export type Fetcher = (url: string) => Promise<{ status: number; text: string }>;

export const USER_AGENT = "cursor-pulse (+https://github.com/aibuildersmx/cursor-pulse)";

const WINDOW_MS = 60_000;

/**
 * A rate-limited GET. Requests start one at a time, and no more than `rpm` start in any 60 s window.
 * Redirects are followed by the global fetch.
 */
export function httpFetcher(opts: { rpm: number; userAgent: string }): Fetcher {
  const starts: number[] = [];
  let chain: Promise<unknown> = Promise.resolve();

  async function takeSlot(): Promise<void> {
    for (;;) {
      const now = Date.now();
      while (starts.length && now - starts[0] >= WINDOW_MS) starts.shift();
      if (starts.length < opts.rpm) {
        starts.push(now);
        return;
      }
      await new Promise((r) => setTimeout(r, starts[0] + WINDOW_MS - now));
    }
  }

  return (url) => {
    const run = chain.then(async () => {
      await takeSlot();
      const res = await fetch(url, {
        headers: { "User-Agent": opts.userAgent },
        signal: AbortSignal.timeout(15_000),
      });
      return { status: res.status, text: await res.text() };
    });
    chain = run.catch(() => undefined);
    return run;
  };
}
