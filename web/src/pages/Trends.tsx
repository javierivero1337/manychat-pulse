import type { TrendAreaView, TrendStatus } from "@api/types";
import { trendsHeadline } from "@api/headlines";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AreaSheet } from "@/app/AreaSheet";
import { ClusterSheet } from "@/app/ClusterSheet";
import { usePageTitle } from "@/app/routes";
import { useTrends } from "@/lib/api";
import { DailyBars, EmptyState, SignalChip, ThreadRowSkeleton, type Tone } from "@/ui";

const DAY = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const DAY_MS = 86_400_000;
/** Mirrors TREND_MIN on the server: a percentage off fewer threads than this is noise, so only the counts show. */
const MIN_FOR_PCT = 5;

const STATUS: Record<TrendStatus, { tone: Tone; text: string }> = {
  new: { tone: "hot", text: "New this week" },
  rising: { tone: "hot", text: "Rising" },
  steady: { tone: "neutral", text: "Steady" },
  falling: { tone: "cool", text: "Falling" },
};

const GROUPS: { id: string; title: string; has: (s: TrendStatus) => boolean }[] = [
  { id: "rising", title: "Rising", has: (s) => s === "new" || s === "rising" },
  { id: "steady", title: "Steady", has: (s) => s === "steady" },
  { id: "falling", title: "Falling", has: (s) => s === "falling" },
];

const change = (pct: number | null) => (pct === null ? null : `${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct)}%`);

export function TrendRow({
  row,
  onOpen,
  onCluster,
  labelled = false,
}: {
  row: TrendAreaView;
  onOpen: (r: TrendAreaView) => void;
  onCluster: (id: number) => void;
  labelled?: boolean;
}) {
  const s = STATUS[row.status];
  const pct = row.lastWeek >= MIN_FOR_PCT ? change(row.changePct) : null;
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 rounded-xl px-4 py-4 transition-colors hover:bg-accent/70 has-[button:focus-visible]:bg-accent/70 md:grid-cols-[minmax(0,13rem)_9rem_9.5rem_auto]">
      <h3 className="col-span-2 text-[0.9375rem] font-medium md:col-span-1">
        <button
          type="button"
          onClick={() => onOpen(row)}
          className="text-left outline-offset-4 after:absolute after:inset-0 after:rounded-xl after:content-['']"
        >
          {row.area}
        </button>
      </h3>
      <p className="flex items-baseline gap-2 tabular-nums">
        <span className="text-2xl leading-none font-[450] tracking-[-0.02em]">{row.thisWeek}</span>
        <span className="text-sm text-muted-foreground">
          vs {row.lastWeek}
          {pct && ` · ${pct}`}
        </span>
        <span className="sr-only"> threads, this week against the week before</span>
      </p>
      <DailyBars daily={row.daily} status={row.status} labelled={labelled} className="justify-self-end md:justify-self-start" />
      <SignalChip tone={s.tone} dot={s.tone !== "neutral"} className="col-span-2 justify-self-start md:col-span-1">
        {s.text}
      </SignalChip>
      {row.clusters.length > 0 && (
        <div className="col-span-2 flex flex-wrap items-center gap-1.5 md:col-span-4">
          <span className="sr-only">Top issues:</span>
          {row.clusters.map((c) => (
            <button
              key={c.clusterId}
              type="button"
              onClick={() => onCluster(c.clusterId)}
              className="relative z-10 inline-flex h-6 max-w-full items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:max-w-[24rem]"
            >
              <span className="truncate">{c.label}</span>
              <span className="font-mono text-muted-foreground/80 tabular-nums">{c.thisWeek}</span>
            </button>
          ))}
          {row.moreClusters.length > 0 && (
            <span className="text-xs text-muted-foreground">+{row.moreClusters.length} more</span>
          )}
        </div>
      )}
    </li>
  );
}

export function Trends() {
  usePageTitle("Trends");
  const { data, error, loading, refresh } = useTrends();
  const [area, setArea] = useState<TrendAreaView | null>(null);
  const [cluster, setCluster] = useState<number | null>(null);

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

  const head = trendsHeadline(data);
  const partial = data.historyFrom !== null && Date.now() - Date.parse(data.historyFrom) < 14 * DAY_MS;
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
          Support threads per area, this week against the week before. Rising means 5 or more threads and half again as
          many.
        </p>
        {partial && (
          <p className="text-sm text-muted-foreground">
            Comparing from {DAY.format(new Date(data.historyFrom!))}; Pulse is still loading the full two weeks.
          </p>
        )}
        {error && (
          <p role="status" className="text-sm text-heat-warm-fg">
            Couldn't refresh ({error.message}). Showing the last data that loaded.
          </p>
        )}
      </header>

      {data.rows.length === 0 ? (
        <EmptyState title="No area has enough threads to compare yet" className="py-4">
          <p>An area shows up here once it has 3 or more support threads in either week.</p>
        </EmptyState>
      ) : (
        GROUPS.map((g) => {
          const rows = data.rows.filter((r) => g.has(r.status));
          if (rows.length === 0) return null;
          return (
            <section key={g.id} aria-labelledby={`${g.id}-title`} className="flex flex-col gap-3">
              <h2 id={`${g.id}-title`} className="text-lg font-medium">
                {g.title}
              </h2>
              <ul className="-mx-4 flex flex-col">
                {rows.map((r, i) => (
                  <TrendRow key={r.area} row={r} onOpen={setArea} onCluster={setCluster} labelled={i === 0} />
                ))}
              </ul>
            </section>
          );
        })
      )}

      {data.quiet.length > 0 && (
        <footer className="border-t pt-6 text-sm text-muted-foreground">
          <p className="max-w-[68ch]">Quiet this week: {data.quiet.join(", ")}.</p>
        </footer>
      )}

      <AreaSheet row={area} onClose={() => setArea(null)} />
      <ClusterSheet clusterId={cluster} onClose={() => setCluster(null)} />
    </div>
  );
}
