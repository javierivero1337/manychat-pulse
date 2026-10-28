import type { TriageField, TriageThreadView, TriageView } from "@api/types";
import { isDefaultFilter, WINDOW_LABEL } from "@api/filters";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DetailSheet } from "@/app/DetailSheet";
import { usePageTitle } from "@/app/routes";
import { useListFilter } from "@/lib/filters";
import { useTriage } from "@/lib/api";
import { DraftPanel, EmptyState, FilterBar, NoMatches, ThreadRow, ThreadRowSkeleton } from "@/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Chip words per missing field, in the order the reply asks for them. */
export const FIELD_CHIP: Record<TriageField, string> = {
  requestId: "Needs request ID",
  version: "Needs version",
  os: "Needs OS",
};

const REPLY_NOTE = "A template built from cursor.com's bug-reporting help. Copy it, check it, post it yourself.";

export function triageHeadline(d: TriageView): { lead: string; tail: string | null } {
  if (d.total === 0) return { lead: "Every recent bug report has what support needs", tail: null };
  return {
    lead: `${plural(d.total, "bug report")} ${d.total === 1 ? "is" : "are"} missing details`,
    tail: d.missingAll > 0 ? `${d.missingAll} ${d.missingAll === 1 ? "has" : "have"} none of them` : null,
  };
}

export function Triage() {
  usePageTitle("Triage");
  const [filter, setFilter, clearFilter] = useListFilter("triage");
  const { data, error, loading, refresh } = useTriage(filter);
  const [open, setOpen] = useState<TriageThreadView | null>(null);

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

  const head = triageHeadline(data);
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
          Bug reports from the last {WINDOW_LABEL[data.filter.window]} with no staff reply, checked for the request ID, version and OS their area
          needs.
        </p>
        <FilterBar echo={data} onChange={setFilter} className="pt-2" />
        {error && (
          <p role="status" className="text-sm text-heat-warm-fg">
            Couldn't refresh ({error.message}). Showing the last data that loaded.
          </p>
        )}
      </header>

      <section aria-labelledby="missing-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="missing-title" className="text-lg font-medium">
            Missing details
          </h2>
          <p className="text-sm text-muted-foreground">
            {data.total > data.threads.length ? `Top ${data.threads.length} of ${data.total}` : "Most missing first"}
          </p>
        </div>
        {data.threads.length === 0 && !isDefaultFilter(data.filter, "triage") ? (
          <NoMatches onClear={clearFilter} />
        ) : data.threads.length === 0 ? (
          <EmptyState title="Nothing to ask for" className="py-4">
            <p>Every bug report from the last {WINDOW_LABEL[data.filter.window]} without a staff reply already has the details its area needs.</p>
          </EmptyState>
        ) : (
          <ul className="-mx-4 flex flex-col">
            {data.threads.map((t) => (
              <li key={t.id}>
                <ThreadRow
                  thread={t}
                  signals={t.missing.map((f) => ({ tone: "warm" as const, text: FIELD_CHIP[f] }))}
                  onOpen={() => setOpen(t)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <DetailSheet
        thread={open}
        onClose={() => setOpen(null)}
        extra={open && <DraftPanel title="Suggested reply" markdown={open.reply.markdown} cited={open.reply.cited} note={REPLY_NOTE} />}
      />
    </div>
  );
}
