import type { RegressionView, RegressionsView } from "@api/types";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/app/routes";
import { ThreadListSheet, type ThreadList } from "@/app/ThreadListSheet";
import { useRegressions } from "@/lib/api";
import { formatDayHour } from "@/lib/format";
import { EmptyState, RatioMark, SignalChip, ThreadRowSkeleton } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Mirrors REGRESSION_MIN_PREVIOUS on the server: below it the earlier rate is too thin to compare against. */
const MIN_PREVIOUS = 3;
const HONESTY = "Rates are reported threads per day, not crash rates. Pulse can't see how many people run each version.";

/** "1.4 a day", with two decimals under 0.1 so a slow line doesn't read as zero. */
export const perDay = (r: number) => `${r.toFixed(r < 0.1 ? 2 : 1)} a day`;

export function regressionsHeadline(d: RegressionsView): { lead: string; tail: string | null } {
  const top = d.rows.find((r) => r.flagged);
  if (d.flagged === 0 || !top) return { lead: "No version stands out", tail: null };
  return {
    lead: `${plural(d.flagged, "version")} doubled ${d.flagged === 1 ? "its" : "their"} bug rate`,
    tail: `${top.area} ${top.line} at ${top.ratio}×`,
  };
}

export function RegressionRow({ row, onOpen }: { row: RegressionView; onOpen: (r: RegressionView) => void }) {
  return (
    <li className="relative grid gap-x-8 gap-y-2 rounded-xl px-4 py-3.5 transition-colors hover:bg-accent/70 has-[button:focus-visible]:bg-accent/70 md:grid-cols-[1fr_auto_auto] md:items-center">
      <div className="min-w-0">
        <h3 className="text-[0.9375rem] font-medium">
          <button
            type="button"
            onClick={() => onOpen(row)}
            className="text-left outline-offset-4 after:absolute after:inset-0 after:rounded-xl after:content-['']"
          >
            {row.area}
          </button>
        </h3>
        <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
          {row.previous ? `${row.line} vs ${row.previous}` : row.line}
        </p>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        <span className="text-foreground">{perDay(row.rate)}</span>
        {row.previousRate !== null && ` vs ${perDay(row.previousRate)}`}
        <span className="sr-only">
          , {plural(row.threads, "report")} on {row.line}
          {row.previous && ` and ${row.previousThreads} on ${row.previous}`}
        </span>
      </p>
      <RatioMark rate={row.rate} previousRate={row.previousRate} flagged={row.flagged} className="hidden md:flex" />
      <div className="flex flex-wrap gap-1.5 md:col-span-3">
        {row.flagged ? (
          <SignalChip tone="hot" dot>
            {row.ratio}× · flagged
          </SignalChip>
        ) : row.previous && row.previousThreads < MIN_PREVIOUS ? (
          <SignalChip>Too few reports on {row.previous} to compare</SignalChip>
        ) : row.ratio === null ? (
          <SignalChip>No earlier version to compare</SignalChip>
        ) : (
          <SignalChip>{row.ratio}× the earlier rate</SignalChip>
        )}
        <SignalChip>{plural(row.threads, "report")}</SignalChip>
      </div>
    </li>
  );
}

function toList(r: RegressionView, windowDays: number): ThreadList {
  return {
    title: `${r.area} ${r.line}`,
    meta: `${plural(r.threads, "bug report")} · since ${formatDayHour(r.firstSeenAt)}`,
    description:
      r.samples.length < r.threads ? `The newest ${r.samples.length} reports on ${r.line}.` : `Every report on ${r.line} in the last ${windowDays} days.`,
    threads: r.samples,
  };
}

export function Regressions() {
  usePageTitle("Regressions");
  const { data, error, loading, refresh } = useRegressions();
  const [open, setOpen] = useState<ThreadList | null>(null);

  if (!data && loading) {
    return (
      <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-10">
        <Skeleton className="h-10 w-2/3" />
        <div className="-mx-4 flex flex-col">
          <ThreadRowSkeleton />
          <ThreadRowSkeleton />
          <ThreadRowSkeleton />
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <EmptyState
        tone="error"
        title="Can't reach the Pulse API"
        action={
          <Button variant="secondary" size="sm" className="rounded-full" onClick={refresh}>
            <RotateCw aria-hidden strokeWidth={1.75} /> Try again
          </Button>
        }
      >
        <p>{error?.message ?? "No data yet"}. Pulse retries every minute on its own.</p>
      </EmptyState>
    );
  }

  const head = regressionsHeadline(data);
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-4">
        <h1 className="max-w-[28ch] text-[2.5rem] leading-[1.1] font-[450] tracking-[-0.02em] text-balance">
          {head.lead}
          {head.tail && (
            <>
              <span className="sr-only"> · </span>
              <span className="block text-heat-hot-fg">{head.tail}</span>
            </>
          )}
        </h1>
        <p className="max-w-[68ch] text-sm text-muted-foreground">
          Bug reports from the last {data.windowDays} days that name an app version, grouped by area. Each newest
          version is compared with the one before it; a version is flagged at 3 or more reports, against 3 or more
          on the one before, and twice the earlier rate.
        </p>
        {error && (
          <p role="status" className="text-sm text-heat-warm-fg">
            Couldn't refresh ({error.message}). Showing the last data that loaded.
          </p>
        )}
      </header>

      <section aria-labelledby="versions-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="versions-title" className="text-lg font-medium">
            Newest version per area
          </h2>
          <p className="text-sm text-muted-foreground">Flagged first</p>
        </div>
        {data.rows.length === 0 ? (
          <EmptyState title="No versions to compare yet" className="py-4">
            <p>None of the recent bug reports gave an app version Pulse could read.</p>
          </EmptyState>
        ) : (
          <ul className="-mx-4 flex flex-col">
            {data.rows.map((r) => (
              <RegressionRow key={`${r.area}-${r.major}`} row={r} onOpen={(x) => setOpen(toList(x, data.windowDays))} />
            ))}
          </ul>
        )}
      </section>

      <footer className="flex flex-col gap-1 border-t pt-6 text-sm text-muted-foreground *:max-w-[68ch]">
        <p>{HONESTY}</p>
        {data.unparsed > 0 && <p>{plural(data.unparsed, "bug report")} gave a version Pulse couldn't read.</p>}
      </footer>

      <ThreadListSheet list={open} onClose={() => setOpen(null)} />
    </div>
  );
}
