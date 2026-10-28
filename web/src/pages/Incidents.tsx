import type { BurstView, IncidentsView } from "@api/types";
import { isDefaultFilter, WINDOW_LABEL } from "@api/filters";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ClusterSheet } from "@/app/ClusterSheet";
import { usePageTitle } from "@/app/routes";
import { useIncidents } from "@/lib/api";
import { useListFilter } from "@/lib/filters";
import { formatDayHour, formatHour } from "@/lib/format";
import { ClusterCard, EmptyState, FilterBar, leadTime, NoMatches } from "@/ui";
import { Skeleton } from "@/components/ui/skeleton";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Bursts the forum saw before (or without) the status page: matched with a positive lead, or never posted. */
const forumFirst = (b: BurstView) => (b.leadMinutes !== null ? b.leadMinutes > 0 : true);

export function incidentsHeadline(d: IncidentsView): { lead: string; tail: string | null } {
  if (d.bursts.length === 0) return { lead: "No bursts in 7 days", tail: null };
  const first = d.bursts.filter(forumFirst).length;
  return {
    lead: `${plural(d.bursts.length, "burst")} in 7 days`,
    tail: first > 0 ? `${first} hit the forum before the status page` : null,
  };
}

function span(b: BurstView): string {
  return `${formatDayHour(b.startedAt)} – ${b.endedAt ? formatHour(b.endedAt) : "ongoing"}`;
}

function BurstCard({ burst, onOpen }: { burst: BurstView; onOpen: () => void }) {
  const lt = leadTime(burst);
  return (
    <ClusterCard
      title={burst.title}
      area={burst.area}
      count={burst.threadCount}
      onOpen={onOpen}
      signals={[
        { tone: burst.endedAt === null ? "hot" : "warm", text: `Burst · ${burst.threadsInWindow} of them within 2 h` },
        { tone: lt.tone, text: lt.text },
      ]}
      summary={
        <p>
          <span className="font-mono text-xs tabular-nums">{span(burst)}</span>
          {burst.incident ? (
            <>
              {" · "}
              <a href={burst.incident.shortlink} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
                {burst.incident.name}
              </a>
            </>
          ) : (
            " · nothing on status.cursor.com"
          )}
        </p>
      }
      samples={burst.samples.map((t) => ({ title: t.title, url: t.url }))}
    />
  );
}

function IncidentsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-10">
      <Skeleton className="h-10 w-2/3" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-56 rounded-lg" />
        <Skeleton className="h-56 rounded-lg" />
      </div>
    </div>
  );
}

export function Incidents() {
  usePageTitle("Incidents");
  const [filter, setFilter, clearFilter] = useListFilter("incidents");
  const { data, error, loading, refresh } = useIncidents(filter);
  const [cluster, setCluster] = useState<number | null>(null);

  if (!data && loading) return <IncidentsSkeleton />;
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

  const head = incidentsHeadline(data);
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
          A burst is 4 or more threads about the same problem within 2 hours. Each one is checked against
          status.cursor.com.
        </p>
        <FilterBar echo={data} onChange={setFilter} className="pt-2" />
        {error && (
          <p role="status" className="text-sm text-heat-warm-fg">
            Couldn't refresh ({error.message}). Showing the last data that loaded.
          </p>
        )}
      </header>

      <section aria-labelledby="bursts-title" className="flex flex-col gap-5">
        <h2 id="bursts-title" className="text-lg font-medium">
          Bursts
        </h2>
        {data.bursts.length === 0 && !isDefaultFilter(data.filter, "incidents") ? (
          <NoMatches onClear={clearFilter} />
        ) : data.bursts.length === 0 ? (
          <EmptyState title={`No bursts in the last ${WINDOW_LABEL[data.filter.window]}`} className="py-4">
            <p>When 4 or more threads about one problem land within 2 hours, they show up here with their lead time on the status page.</p>
          </EmptyState>
        ) : (
          <div className={data.bursts.length > 1 ? "grid gap-4 lg:grid-cols-2" : "grid max-w-3xl gap-4"}>
            {data.bursts.map((b) => (
              <BurstCard key={b.clusterId} burst={b} onOpen={() => setCluster(b.clusterId)} />
            ))}
          </div>
        )}
      </section>

      {data.quietIncidents.length > 0 && (
        <section aria-labelledby="quiet-title" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="quiet-title" className="text-lg font-medium">
              Quiet in the forum
            </h2>
            <p className="text-sm text-muted-foreground">On the status page, no burst of threads</p>
          </div>
          <ul className="flex flex-col gap-1.5 text-sm">
            {data.quietIncidents.map((i) => (
              <li key={i.id} className="flex items-baseline gap-2.5">
                <span aria-hidden className="size-2 shrink-0 translate-y-[-1px] rounded-[2px] bg-mark" />
                <a href={i.shortlink} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:underline">
                  {i.name}
                </a>
                <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  {formatDayHour(i.createdAt)}
                  {i.resolvedAt ? ` – ${formatHour(i.resolvedAt)}` : " – ongoing"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ClusterSheet clusterId={cluster} onClose={() => setCluster(null)} />
    </div>
  );
}
