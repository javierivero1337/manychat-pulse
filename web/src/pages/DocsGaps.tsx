import type { DocsGapsView } from "@api/types";
import { isDefaultFilter, WINDOW_LABEL } from "@api/filters";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ClusterSheet } from "@/app/ClusterSheet";
import { usePageTitle } from "@/app/routes";
import { useDocsGaps } from "@/lib/api";
import { useListFilter } from "@/lib/filters";
import { formatAgeLong } from "@/lib/format";
import { EmptyState, FilterBar, GapRow, LiveDot, NoMatches, ThreadRowSkeleton } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function docsGapsHeadline(d: DocsGapsView): { lead: string; tail: string | null; tone: "warm" | "hot" } {
  const total = d.gaps.length;
  if (total === 0) return { lead: "No recurring issues analysed yet", tail: null, tone: "warm" };
  const { missing, stale } = d.counts;
  // One claim in the tail keeps it to two lines; the chips carry the stale count.
  const tail =
    missing > 0
      ? `${missing} ${missing === 1 ? "has" : "have"} no help article`
      : stale > 0
        ? `${stale} ${stale === 1 ? "contradicts" : "contradict"} the docs`
        : null;
  return { lead: plural(total, "recurring issue"), tail, tone: missing > 0 ? "warm" : "hot" };
}

/** Breakdowns are fresh while the synth job keeps running cleanly (every 5 min); the age shown is the newest write-up. */
const SYNTH_FRESH_MS = 15 * 60_000;

function Freshness({ data, now }: { data: DocsGapsView; now: Date }) {
  const { synthOkAt, latestBreakdownAt } = data.freshness;
  const fresh = synthOkAt !== null && now.getTime() - Date.parse(synthOkAt) < SYNTH_FRESH_MS;
  return (
    <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
      <LiveDot fresh={fresh} label={fresh ? "Breakdowns are current" : "Breakdowns are paused"} />
      <span>
        {latestBreakdownAt === null
          ? "No breakdown written yet"
          : `Latest breakdown ${formatAgeLong((now.getTime() - Date.parse(latestBreakdownAt)) / 3_600_000)} ago`}
      </span>
      <span aria-hidden className="hidden sm:inline">·</span>
      <span className="hidden sm:inline">{fresh ? "Checks for changed issues every 5 minutes" : "Not updating right now"}</span>
    </p>
  );
}

export function DocsGaps() {
  usePageTitle("Docs gaps");
  const [filter, setFilter, clearFilter] = useListFilter("docs-gaps");
  const { data, error, loading, refresh } = useDocsGaps(filter);
  const [open, setOpen] = useState<number | null>(null);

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

  const head = docsGapsHeadline(data);
  const gaps = data.gaps.filter((g) => g.verdict !== "covered");
  const covered = data.gaps.filter((g) => g.verdict === "covered");
  const pending = data.counts.pending;
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-4">
        <h1 className="max-w-[28ch] text-[2.5rem] leading-[1.1] font-[450] tracking-[-0.02em] text-balance">
          {head.lead}
          {head.tail && (
            <>
              <span className="sr-only"> · </span>
              <span className={head.tone === "warm" ? "block text-heat-warm-fg" : "block text-heat-hot-fg"}>{head.tail}</span>
            </>
          )}
        </h1>
        <Freshness data={data} now={new Date()} />
        <p className="max-w-[68ch] text-sm text-muted-foreground">
          Each issue is 2 or more similar threads from the last {WINDOW_LABEL[data.filter.window]}. Opus reads them against cursor.com's docs and
          says whether a page covers it, and drafts the missing article. Busiest and most recent first.
        </p>
        <FilterBar echo={data} onChange={setFilter} className="pt-2" />
        {error && (
          <p role="status" className="text-sm text-heat-warm-fg">
            Couldn't refresh ({error.message}). Showing the last data that loaded.
          </p>
        )}
      </header>

      <section aria-labelledby="gaps-title" className="flex flex-col gap-3">
        <h2 id="gaps-title" className="text-lg font-medium">
          Missing or out of date
        </h2>
        {data.gaps.length === 0 && !isDefaultFilter(data.filter, "docs-gaps") ? (
          <NoMatches onClear={clearFilter} />
        ) : gaps.length === 0 ? (
          <EmptyState title={data.gaps.length ? "Every analysed issue has a help page" : "Nothing analysed yet"} className="py-4">
            <p>
              {data.gaps.length
                ? "Opus found a docs page for each recurring issue below."
                : "Pulse writes a breakdown for each recurring issue as it forms. The first ones appear within the hour."}
            </p>
          </EmptyState>
        ) : (
          <ul className="-mx-4 flex flex-col">
            {gaps.map((g) => (
              <GapRow key={g.clusterId} gap={g} onOpen={setOpen} />
            ))}
          </ul>
        )}
        {covered.length > 0 && (
          <>
            <h3 className="mt-6 border-t pt-6 text-sm font-medium text-muted-foreground">Covered by the docs</h3>
            <ul className="-mx-4 flex flex-col">
              {covered.map((g) => (
                <GapRow key={g.clusterId} gap={g} onOpen={setOpen} />
              ))}
            </ul>
          </>
        )}
        {pending > 0 && (
          <p className="mt-4 text-sm text-muted-foreground">
            {pending} more {pending === 1 ? "issue is" : "issues are"} waiting for a breakdown.
          </p>
        )}
      </section>

      <ClusterSheet clusterId={open} onClose={() => setOpen(null)} />
    </div>
  );
}
