import type { EscalationsView, ThreadView } from "@api/types";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DetailSheet } from "@/app/DetailSheet";
import { usePageTitle } from "@/app/routes";
import { useEscalations } from "@/lib/api";
import { EmptyState, ThreadRow, ThreadRowSkeleton } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function escalationsHeadline(d: EscalationsView): { lead: string; tail: string | null } {
  if (d.total === 0) return { lead: "Nobody needs escalating right now", tail: null };
  return {
    // Not "need a staff reply": some rank on tickets or tone and already have one.
    lead: `${plural(d.total, "open support thread")}, ranked`,
    tail: d.inOutage > 0 ? `${d.inOutage} ${d.inOutage === 1 ? "is" : "are"} part of an outage` : null,
  };
}

export function Escalations() {
  usePageTitle("Escalations");
  const { data, error, loading, refresh } = useEscalations();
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
          Support threads from the last 7 days without an accepted answer, ranked by time without a staff reply, ticket
          IDs, tone, replies and live outages. Each row shows the reasons it ranks where it does.
        </p>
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
        {data.threads.length === 0 ? (
          <EmptyState title="Nobody needs escalating right now" className="py-4">
            <p>Every recent support thread has a staff reply or an answer, and none is part of an outage.</p>
          </EmptyState>
        ) : (
          <ol className="-mx-4 flex flex-col">
            {data.threads.map((t) => (
              <li key={t.id}>
                <ThreadRow thread={t} signals={t.reasons} onOpen={setOpen} />
              </li>
            ))}
          </ol>
        )}
      </section>

      <DetailSheet thread={open} onClose={() => setOpen(null)} />
    </div>
  );
}
