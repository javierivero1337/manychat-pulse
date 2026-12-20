import type { NowView, ThreadView } from "@api/types";
import { RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { DetailSheet } from "@/app/DetailSheet";
import { usePageTitle } from "@/app/routes";
import { isLive, type NowState, staleSources } from "@/lib/api";
import { formatAgeLong } from "@/lib/format";
import { EmptyState, leadTime, LiveDot, ModuleIndex, Stat, StatSkeleton, StatStrip, ThreadRow, ThreadRowSkeleton, Timeline, TimelineSkeleton } from "@/ui";
import { Skeleton } from "@/components/ui/skeleton";

const SOURCE_LABEL = { forum: "Forum",
  circle: "Circle", updates: "Product updates", status: "Status page", docs: "Docs", enrich: "Analysis", cluster: "Clustering", docindex: "Docs index", synth: "Breakdowns", backfill: "History" } as const;

/** Re-render on an interval so "3 min old" keeps telling the truth between polls. */
function useClock(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** An area leads the headline only when it is actually busy; one thread in 2 h is not news. */
const BUSY_AREA_MIN = 3;

/** A burst leads the headline while it's live or ended less than this long ago. */
const BURST_HEADLINE_MS = 2 * 3_600_000;

/**
 * The one data-written sentence at the top. A live (or just-ended) burst leads, with its lead time on the status
 * page as the tail. Otherwise the busiest area of the last 2 h when it is busy, else the 24 h volume; the tail says
 * the uncomfortable part (incidents, then people waiting).
 */
export function headline(d: NowView, now: Date = new Date()): { lead: string; tail: string | null; tone: "hot" | "warm" | "neutral" | null } {
  const burst = d.bursts.find((b) => b.endedAt === null || now.getTime() - Date.parse(b.endedAt) < BURST_HEADLINE_MS);
  if (burst) {
    const lt = leadTime(burst);
    // The area, not the thread title: titles are users' own words and run long.
    return { lead: `${burst.area}: ${burst.threadsInWindow} similar threads in 2 h`, tail: lt.text, tone: lt.tone };
  }
  const { activeIncidents, waiting4h, threads24h } = d.stats;
  const tail =
    activeIncidents > 0 ? { tail: plural(activeIncidents, "active incident"), tone: "hot" as const }
    : waiting4h > 0 ? { tail: `${waiting4h} waiting on staff`, tone: "warm" as const }
    : { tail: null, tone: null };
  const lead =
    d.topArea2h && d.topArea2h.count >= BUSY_AREA_MIN
      ? `${d.topArea2h.area}: ${plural(d.topArea2h.count, "thread")} in the last 2 h`
      : `${plural(threads24h, "new thread")} in the last 24 h`;
  return { lead, ...tail };
}

function ageMinutes(ms: number): string {
  return formatAgeLong(ms / 3_600_000);
}

function Freshness({ data, now, refreshError }: { data: NowView; now: Date; refreshError: string | null }) {
  const stale = staleSources(data.sources, now);
  const forum = data.sources.find((s) => s.source === "forum");
  const forumAgeMs = forum?.lastOkAt ? now.getTime() - Date.parse(forum.lastOkAt) : null;
  const fresh = isLive(data.sources, now) && !refreshError;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <p className="flex items-center gap-2.5 text-muted-foreground">
        <LiveDot fresh={fresh} label={fresh ? "Data is fresh" : "Data is stale"} />
        <span>{forumAgeMs === null ? "Forum not fetched yet" : `Forum data ${ageMinutes(forumAgeMs)} old`}</span>
        <span aria-hidden className="hidden sm:inline">·</span>
        <span className="hidden sm:inline">Updates every 2 minutes</span>
      </p>
      {stale
        .filter((s) => s.source !== "forum")
        .map((s) => (
          <p key={s.source} role="status" className="text-heat-warm-fg">
            {SOURCE_LABEL[s.source]} data {s.ageMs === null ? "hasn't loaded yet" : `is ${ageMinutes(s.ageMs)} old`}.
          </p>
        ))}
      {stale.some((s) => s.source === "forum") && (
        <p role="status" className="text-heat-warm-fg">
          {forumAgeMs === null ? "Forum data hasn't loaded yet." : "Forum polling is behind; numbers below may be too."}
        </p>
      )}
      {refreshError && (
        <p role="status" className="text-heat-warm-fg">
          Couldn't refresh ({refreshError}). Showing the last data that loaded.
        </p>
      )}
    </div>
  );
}

function NowSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-4 w-64" />
      </div>
      <StatStrip label="Loading stats">
        <StatSkeleton />
        <StatSkeleton />
        <StatSkeleton />
        <StatSkeleton />
      </StatStrip>
      <TimelineSkeleton />
      <div className="-mx-4 flex flex-col">
        <ThreadRowSkeleton />
        <ThreadRowSkeleton />
        <ThreadRowSkeleton />
      </div>
    </div>
  );
}

export function Now({ state }: { state: NowState }) {
  usePageTitle("Now");
  const now = useClock();
  const [open, setOpen] = useState<ThreadView | null>(null);
  const { data, error, loading, refresh } = state;

  if (!data && loading) return <NowSkeleton />;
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

  const s = data.stats;
  const head = headline(data, now);
  const grokPct = Math.round(s.grokShare24h * 100);
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-4">
        <h1 className="max-w-[28ch] text-[2.5rem] leading-[1.1] font-[450] tracking-[-0.02em] text-balance">
          {head.lead}
          {head.tail && (
            <>
              <span className="sr-only"> · </span>
              <span
                className={`block ${head.tone === "hot" ? "text-heat-hot-fg" : head.tone === "warm" ? "text-heat-warm-fg" : "text-muted-foreground"}`}
              >
                {head.tail}
              </span>
            </>
          )}
        </h1>
        <Freshness data={data} now={now} refreshError={error ? error.message : null} />
      </header>

      <StatStrip label="Last 24 hours">
        <Stat label="New · 24h" value={s.threads24h} href="https://forum.cursor.com/latest" />
        <Stat
          label="Waiting 4h+"
          value={s.waiting4h}
          delta={s.waiting4h > 0 ? "No staff reply yet" : "Everyone has a reply"}
          deltaTone={s.waiting4h > 0 ? "warm" : "cool"}
          href="#waiting"
        />
        <Stat
          label="Incidents"
          value={s.activeIncidents}
          delta={s.activeIncidents > 0 ? "On status.cursor.com" : "None active"}
          deltaTone={s.activeIncidents > 0 ? "hot" : "cool"}
          href="https://status.cursor.com"
        />
        <Stat label="Grok Bot share" value={grokPct} suffix="%" delta="Of new threads, 24h" href="https://forum.cursor.com/search?q=grok%20bot" />
      </StatStrip>

      <section aria-labelledby="timeline-title" className="flex flex-col gap-5">
        <h2 id="timeline-title" className="text-lg font-medium">
          Last 48 hours
        </h2>
        <Timeline volume={data.volume} incidents={data.incidents} bursts={data.bursts} />
      </section>

      {data.modules.length > 0 && (
        <section aria-labelledby="modules-title" className="flex flex-col gap-3">
          <h2 id="modules-title" className="text-lg font-medium">
            Across Pulse
          </h2>
          <ModuleIndex modules={data.modules} />
        </section>
      )}

      <section id="waiting" aria-labelledby="waiting-title" className="flex scroll-mt-8 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="waiting-title" className="text-lg font-medium">
            Waiting on staff
          </h2>
          <p className="text-sm text-muted-foreground">
            {s.waiting4h > data.waiting.length ? `Oldest ${data.waiting.length} of ${s.waiting4h}` : "Oldest first"} · 4 h or more
          </p>
        </div>
        {data.waiting.length === 0 ? (
          <EmptyState title="Nobody is waiting on staff" className="py-4">
            <p>Every support thread has a staff reply or an accepted answer. This list fills when one goes 4 hours without either.</p>
          </EmptyState>
        ) : (
          <div className="-mx-4 flex flex-col">
            {data.waiting.map((t) => (
              <ThreadRow key={t.id} thread={t} now={now} onOpen={setOpen} />
            ))}
          </div>
        )}
      </section>

      <DetailSheet thread={open} onClose={() => setOpen(null)} />
    </div>
  );
}
