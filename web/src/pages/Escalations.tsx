import type { EscalationView, EscalationsView, ThreadView } from "@api/types";
import { isDefaultFilter, WINDOW_LABEL } from "@api/filters";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DetailSheet } from "@/app/DetailSheet";
import { usePageTitle } from "@/app/routes";
import { useListFilter } from "@/lib/filters";
import { useEscalations } from "@/lib/api";
import { EmptyState, FilterBar, NoMatches, ThreadRow, ThreadRowSkeleton } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function escalationsHeadline(d: EscalationsView): { lead: string; tail: string | null } {
  if (d.total === 0) return { lead: "Nobody needs escalating right now", tail: null };
  return {
    // Not "need a staff reply": some rank on tickets or tone and already have one.
    lead: `${plural(d.total, "open support thread")}, ranked`,
    tail: d.inOutage > 0 ? `${d.inOutage} ${d.inOutage === 1 ? "is" : "are"} part of an outage` : null,
  };
}

/** Ranked rows: the rank and score sit in a mono column so the order reads as a measurement. */
function RankedList({ threads, start, onOpen }: { threads: EscalationView[]; start: number; onOpen: (t: ThreadView) => void }) {
  return (
    <ol start={start} className="-mx-4 flex flex-col">
      {threads.map((t, i) => (
        <li key={t.id} className="grid grid-cols-[3rem_1fr] items-start">
          <p className="flex flex-col items-end pt-3.5 font-mono text-[0.6875rem] leading-tight tracking-[0.08em] text-muted-foreground uppercase tabular-nums">
            <span className="text-sm tracking-normal text-foreground">{start + i}</span>
            <span aria-label={`score ${t.score}`}>{t.score.toFixed(1)}</span>
          </p>
          <ThreadRow thread={t} signals={t.reasons} onOpen={onOpen} />
        </li>
      ))}
    </ol>
  );
}

export function Escalations() {
  usePageTitle("Escalations");
  const [filter, setFilter, clearFilter] = useListFilter("escalations");
  const { data, error, loading, refresh } = useEscalations(filter);
  const [open, setOpen] = useState<ThreadView | null>(null);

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

  const head = escalationsHeadline(data);
  // A row with only neutral reasons (unhappy tone, replies) ranks on weak signals; keep it below a rule.
  const isWeak = (t: EscalationView) => t.reasons.every((r) => r.tone === "neutral");
  const strong = data.threads.filter((t) => !isWeak(t));
  const weak = data.threads.filter(isWeak);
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
          Support threads from the last {WINDOW_LABEL[data.filter.window]} without an accepted answer, ranked by time without a staff reply, ticket
          IDs, tone, replies and live outages. Each row shows the reasons it ranks where it does.
        </p>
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
            {data.total > data.threads.length ? `Top ${data.threads.length} of ${data.total}` : "Highest first"}
          </p>
        </div>
        {data.threads.length === 0 && !isDefaultFilter(data.filter, "escalations") ? (
          <NoMatches onClear={clearFilter} />
        ) : data.threads.length === 0 ? (
          <EmptyState title="Nobody needs escalating right now" className="py-4">
            <p>Every recent support thread has a staff reply or an answer, and none is part of an outage.</p>
          </EmptyState>
        ) : (
          <>
            <RankedList threads={strong} start={1} onOpen={setOpen} />
            {weak.length > 0 && (
              <>
                <h3 className="mt-6 border-t pt-6 text-sm font-medium text-muted-foreground">
                  Ranked on tone or replies only
                </h3>
                <RankedList threads={weak} start={strong.length + 1} onOpen={setOpen} />
              </>
            )}
          </>
        )}
      </section>

      <DetailSheet thread={open} onClose={() => setOpen(null)} />
    </div>
  );
}
