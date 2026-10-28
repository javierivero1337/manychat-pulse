import type { FeatureRequestView, FeatureRequestsView } from "@api/types";
import { isDefaultFilter, WINDOW_LABEL } from "@api/filters";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ClusterSheet } from "@/app/ClusterSheet";
import { usePageTitle } from "@/app/routes";
import { useFeatureRequests } from "@/lib/api";
import { useListFilter } from "@/lib/filters";
import { formatAge, hoursSince } from "@/lib/format";
import { EmptyState, FilterBar, NoMatches, SignalChip, ThreadRowSkeleton, VerdictChip } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const DAY = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

export function featureHeadline(d: FeatureRequestsView): { lead: string; tail: string | null } {
  // The tail names the most-asked request, which isn't always rank 1 (likes and recent asks also count).
  const most = Math.max(0, ...d.rows.map((r) => r.threadCount));
  if (d.repeated === 0 || most < 2) return { lead: "No request asked twice yet", tail: null };
  return { lead: `${plural(d.repeated, "request")} asked more than once`, tail: `the most asked ${most} times` };
}

/** One merged ask: the mono rank column, then the label (stretched, opens the cluster sheet), meta and chips. */
function FeatureRow({ row, rank, onOpen, now }: { row: FeatureRequestView; rank: number; onOpen: (id: number) => void; now?: Date }) {
  return (
    <li className="grid grid-cols-[3rem_1fr] items-start">
      <p className="flex flex-col items-end pt-3.5 font-mono text-[0.6875rem] leading-tight tracking-[0.08em] text-muted-foreground uppercase tabular-nums">
        <span className="text-sm tracking-normal text-foreground">{rank}</span>
        <span aria-label={`score ${row.score}`}>{row.score.toFixed(1)}</span>
      </p>
      <div className="relative flex min-w-0 flex-col gap-2 rounded-xl px-4 py-3.5 transition-colors hover:bg-accent/70 has-[button:focus-visible]:bg-accent/70">
        <div className="grid gap-x-6 gap-y-1 md:grid-cols-[1fr_auto]">
          <h3 className="text-[0.9375rem] font-medium text-balance">
            <button
              type="button"
              onClick={() => onOpen(row.clusterId)}
              className="text-left outline-offset-4 after:absolute after:inset-0 after:rounded-xl after:content-['']"
            >
              {row.label}
            </button>
          </h3>
          <p className="font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase tabular-nums md:pt-1 md:text-right md:whitespace-nowrap">
            {row.area} · {plural(row.threadCount, "thread")} · {plural(row.likes, "like")} <span aria-hidden>· </span>
            <span className="sr-only">, last one </span>
            <time dateTime={row.lastThreadAt}>{formatAge(hoursSince(row.lastThreadAt, now))}</time>
          </p>
        </div>
        {(row.verdict || row.recentThreads >= 2 || (!row.labeled && row.threadCount >= 2)) && (
          <div className="flex flex-wrap gap-1.5">
            {row.verdict && <VerdictChip verdict={row.verdict} kind="feature" />}
            {row.recentThreads >= 2 && (
              <SignalChip tone="warm" dot>
                Asked {row.recentThreads} times in 14 days
              </SignalChip>
            )}
            {!row.labeled && row.threadCount >= 2 && <SignalChip>Not labeled yet</SignalChip>}
          </div>
        )}
      </div>
    </li>
  );
}

export function FeatureList({ rows, onOpen, now }: { rows: FeatureRequestView[]; onOpen: (id: number) => void; now?: Date }) {
  return (
    <ol className="-mx-4 flex flex-col">
      {rows.map((r, i) => (
        <FeatureRow key={r.clusterId} row={r} rank={i + 1} onOpen={onOpen} now={now} />
      ))}
    </ol>
  );
}

export function FeatureRequests() {
  usePageTitle("Feature requests");
  const [filter, setFilter, clearFilter] = useListFilter("feature-requests");
  const { data, error, loading, refresh } = useFeatureRequests(filter);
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

  const head = featureHeadline(data);
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-4">
        <h1 className="max-w-[28ch] text-[2.5rem] leading-[1.1] font-[450] tracking-[-0.02em] text-balance">
          {head.lead}
          {head.tail && (
            <>
              <span className="sr-only"> · </span>
              <span className="block text-heat-warm-fg">{head.tail}</span>
            </>
          )}
        </h1>
        <p className="max-w-[68ch] text-sm text-muted-foreground">
          Threads from Feature requests in the last {WINDOW_LABEL[data.filter.window]}, with duplicates merged into one ask. Ranked by threads,
          likes and how often it came up in the last 14 days.
        </p>
        {!data.backfillDone && (
          <p className="text-sm text-muted-foreground">
            History so far reaches back to {data.historyFrom ? DAY.format(new Date(data.historyFrom)) : "today"}; Pulse is
            still loading 90 days.
          </p>
        )}
        <FilterBar echo={data} onChange={setFilter} className="pt-2" />
        {error && (
          <p role="status" className="text-sm text-heat-warm-fg">
            Couldn't refresh ({error.message}). Showing the last data that loaded.
          </p>
        )}
      </header>

      <section aria-labelledby="ranked-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="ranked-title" className="text-lg font-medium">
            Ranked
          </h2>
          <p className="text-sm text-muted-foreground">
            {data.total > data.rows.length ? `Top ${data.rows.length} of ${data.total}` : "Highest first"}
          </p>
        </div>
        {data.rows.length === 0 && !isDefaultFilter(data.filter, "feature-requests") ? (
          <NoMatches onClear={clearFilter} />
        ) : data.rows.length === 0 ? (
          <EmptyState title="No feature requests yet" className="py-4">
            <p>Requests appear here once Pulse has read the Feature requests category.</p>
          </EmptyState>
        ) : (
          <FeatureList rows={data.rows} onOpen={setOpen} />
        )}
      </section>

      <ClusterSheet clusterId={open} onClose={() => setOpen(null)} />
    </div>
  );
}
