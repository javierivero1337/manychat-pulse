import type { BurstView, IncidentRow } from "@api/types";
import { type KeyboardEvent, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDayHour, formatHour, formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";
import { leadTime } from "./LeadTime";

const HOUR_MS = 3_600_000;

type Bucket = { hour: string; count: number };
const dayFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const formatDay = (iso: string) => dayFormat.format(new Date(iso));

function overlaps(bucketStart: number, i: IncidentRow, endMs: number, bucketMs: number): boolean {
  const s = Date.parse(i.createdAt);
  const e = i.resolvedAt ? Date.parse(i.resolvedAt) : endMs;
  return s < bucketStart + bucketMs && e > bucketStart;
}

type Bracket = {
  key: number;
  from: number;
  to: number;
  open: boolean;
  hot: boolean;
  label: string;
  /** Leg times, forum then status page, when an incident matched. */
  legs: string | null;
  /** Where the incident sits, so the leg that lands on it gets the incident marker. */
  incidentAt: number | null;
  summary: string;
};

/**
 * The lead-time measurement for one burst: from the first forum thread to the status incident (or to now while the
 * status page hasn't posted, drawn open-ended). A burst the status page never posted spans the burst itself.
 */
function bracketFor(b: BurstView, endMs: number): Bracket {
  const start = Date.parse(b.startedAt);
  const lt = leadTime(b);
  const target = b.incident ? Date.parse(b.incident.createdAt) : b.endedAt === null ? endMs : Date.parse(b.endedAt);
  return {
    key: b.clusterId,
    from: Math.min(start, target),
    to: Math.max(start, target),
    open: !b.incident && b.endedAt === null,
    hot: lt.tone === "hot",
    label: lt.text,
    legs: b.incident ? `${formatHour(b.startedAt)} forum → ${formatHour(b.incident.createdAt)} status page` : null,
    incidentAt: b.incident ? Date.parse(b.incident.createdAt) : null,
    summary: `${b.area} burst of ${b.threadsInWindow} threads from ${formatDayHour(b.startedAt)}: ${lt.text.toLowerCase()}.`,
  };
}

/**
 * 48 hourly bars of new forum threads with status-page incidents drawn as bands behind them.
 * Keyboard: the bar group is one tab stop; arrow keys, Home and End move between bars, each with a tooltip.
 */
export function Timeline({
  volume,
  incidents,
  bursts = [],
  className,
  height = 160,
  maxListed = 3,
  statusUrl = "https://status.cursor.com/history",
  statusName = "status.cursor.com",
  threadSource = "forum",
  bucketUnit = "hour",
  windowLabel = "48 hours",
}: {
  volume: Bucket[];
  incidents: IncidentRow[];
  /** Forum bursts, newest first. Each draws a lead-time bracket above the bars; only the newest carries its label. */
  bursts?: BurstView[];
  className?: string;
  height?: number;
  /** Incidents named under the chart, newest first; the rest are summarized with a link to the status page. */
  maxListed?: number;
  statusUrl?: string;
  statusName?: string;
  threadSource?: string;
  bucketUnit?: "hour" | "day";
  windowLabel?: string;
}) {
  const [active, setActive] = useState(volume.length - 1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  if (volume.length === 0) return null;

  const bucketSize = bucketUnit === "day" ? 24 * HOUR_MS : HOUR_MS;
  const formatBucket = bucketUnit === "day" ? formatDay : formatDayHour;
  const startMs = Date.parse(volume[0].hour);
  const endMs = Date.parse(volume[volume.length - 1].hour) + bucketSize;
  const span = endMs - startMs;
  const max = Math.max(...volume.map((b) => b.count), 1);
  const pct = (ms: number) => `${(Math.min(Math.max(ms - startMs, 0), span) / span) * 100}%`;
  const bands = incidents.filter((i) => (i.resolvedAt ? Date.parse(i.resolvedAt) : endMs) > startMs && Date.parse(i.createdAt) < endMs);
  const total = volume.reduce((n, b) => n + b.count, 0);
  const brackets = bursts
    .map((b) => bracketFor(b, endMs))
    .filter((k) => k.to > startMs && k.from < endMs);
  const labelled = brackets[0];
  // Incidents a burst matched, with the forum's lead, so the list under the chart closes the bracket's claim.
  const matchedLead = new Map(
    bursts
      .filter((b) => b.incident)
      .map((b) => [b.incident!.id, (b.leadMinutes ?? 0) > 0 ? `matched · forum ${formatMinutes(b.leadMinutes!)} ahead` : "matched"]),
  );
  const left = (ms: number) => (Math.min(Math.max(ms - startMs, 0), span) / span) * 100;

  function move(ev: KeyboardEvent<HTMLDivElement>) {
    const next =
      ev.key === "ArrowRight" ? active + 1
      : ev.key === "ArrowLeft" ? active - 1
      : ev.key === "Home" ? 0
      : ev.key === "End" ? volume.length - 1
      : null;
    if (next === null) return;
    ev.preventDefault();
    const i = Math.min(Math.max(next, 0), volume.length - 1);
    setActive(i);
    refs.current[i]?.focus();
  }

  return (
    <TooltipProvider delayDuration={0}>
      <figure className={cn("flex flex-col gap-3", className)}>
        <figcaption className="sr-only">
          New {threadSource} threads per {bucketUnit} over the last {windowLabel}, {total} in total, with {bands.length} status-page incident
          {bands.length === 1 ? "" : "s"} shown as bands.
          {brackets.map((k) => ` ${k.summary}`).join("")}
        </figcaption>
        {brackets.length > 0 && (
          <div aria-hidden className="relative h-7">
            {labelled && (
              // The spacer holds the label at its bracket edge and shrinks first, so on a narrow screen the label slides
              // back inside the chart instead of running off it.
              <div className="absolute inset-x-0 top-0 flex">
                {left(labelled.from) < 55 ? (
                  <span className="min-w-0 shrink" style={{ flexBasis: `${left(labelled.from)}%` }} />
                ) : (
                  <span className="min-w-0 flex-1" />
                )}
                <span
                  className={cn(
                    "shrink-0 font-mono text-xs leading-none whitespace-nowrap tabular-nums",
                    labelled.hot ? "text-heat-hot-fg" : "text-muted-foreground",
                  )}
                >
                  {labelled.label}
                  {labelled.legs && <span className="hidden text-muted-foreground sm:inline"> · {labelled.legs}</span>}
                </span>
                {left(labelled.from) >= 55 && (
                  <span className="min-w-0 shrink" style={{ flexBasis: `${100 - left(labelled.to)}%` }} />
                )}
              </div>
            )}
            {brackets.map((k) => (
              <span
                key={k.key}
                data-testid="lead-bracket"
                className={cn(
                  "absolute bottom-0 h-2 border-t border-l",
                  !k.open && "border-r",
                  k.hot ? "border-heat-hot" : "border-mark",
                )}
                style={{ left: `${left(k.from)}%`, width: `max(3px, ${left(k.to) - left(k.from)}%)` }}
              />
            ))}
            {brackets
              .filter((k) => k.incidentAt !== null)
              .map((k) => (
                <span
                  key={`m${k.key}`}
                  className="absolute bottom-[3px] size-2 -translate-x-1/2 rounded-[2px] bg-heat-hot"
                  style={{ left: `${left(k.incidentAt!)}%` }}
                />
              ))}
          </div>
        )}
        <div className="relative" style={{ height }}>
          {bands.map((i) => {
            const s = Date.parse(i.createdAt);
            const e = i.resolvedAt ? Date.parse(i.resolvedAt) : endMs;
            return (
              <div
                key={i.id}
                aria-hidden
                className="absolute inset-y-0 rounded-sm bg-band"
                style={{ left: pct(s), width: `max(3px, calc(${pct(e)} - ${pct(s)}))` }}
              />
            );
          })}
          {brackets.map((k) => (
            <span
              key={k.key}
              aria-hidden
              className={cn("absolute inset-y-0 w-px", k.hot ? "bg-heat-hot/50" : "bg-mark/60")}
              style={{ left: `${left(k.from)}%` }}
            />
          ))}
          <div
            role="group"
            aria-label={`Threads per ${bucketUnit}`}
            onKeyDown={move}
            className="absolute inset-0 flex items-end gap-[2px]"
          >
            {volume.map((b, idx) => {
              const bucketMs = Date.parse(b.hour);
              const hit = bands.some((i) => overlaps(bucketMs, i, endMs, bucketSize));
              const inBurst = !hit && bursts.some((bu) => {
                const s = Date.parse(bu.startedAt);
                const e = bu.endedAt ? Date.parse(bu.endedAt) : endMs;
                return s < bucketMs + bucketSize && e >= bucketMs;
              });
              const label = `${formatBucket(b.hour)}: ${b.count} thread${b.count === 1 ? "" : "s"}${hit ? ", during an incident" : inBurst ? ", during a forum burst" : ""}`;
              return (
                <Tooltip key={b.hour}>
                  <TooltipTrigger asChild>
                    <button
                      ref={(el) => {
                        refs.current[idx] = el;
                      }}
                      type="button"
                      tabIndex={idx === active ? 0 : -1}
                      aria-label={label}
                      onFocus={() => setActive(idx)}
                      className="group/bar flex h-full min-w-0 flex-1 items-end rounded-[2px] outline-offset-1"
                    >
                      <span
                        className={cn(
                          "w-full rounded-t-[2px] transition-[background-color] duration-150",
                          hit ? "bg-heat-hot"
                          : inBurst ? "bg-heat-warm"
                          : "bg-mark group-hover/bar:bg-mark-strong group-focus-visible/bar:bg-mark-strong",
                        )}
                        style={{ height: b.count === 0 ? 1 : `${Math.max((b.count / max) * 100, 3)}%` }}
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-xs tabular-nums">
                    {label}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </div>
        <div aria-hidden className="flex justify-between font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase tabular-nums">
          <span>{formatBucket(volume[0].hour)}</span>
          <span>{formatBucket(volume[Math.floor(volume.length / 2)].hour)}</span>
          <span>Now</span>
        </div>
        {bands.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-sm" aria-label="Status-page incidents in this window">
            {[...bands]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, maxListed)
              .map((i) => (
              <li key={i.id} className="grid grid-cols-[auto_1fr] items-baseline gap-x-2.5">
                <span aria-hidden className="size-2 translate-y-[-1px] rounded-[2px] bg-heat-hot" />
                {/* Wrapped lines (time, matched note) share the name's left edge, never the marker's. */}
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <a href={i.shortlink} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:underline">
                    {i.name}
                  </a>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDayHour(i.createdAt)}
                    {i.resolvedAt ? ` – ${formatHour(i.resolvedAt)}` : " – ongoing"}
                  </span>
                  {matchedLead.has(i.id) && <span className="text-xs text-heat-hot-fg">{matchedLead.get(i.id)}</span>}
                </span>
              </li>
            ))}
            {bands.length > maxListed && (
              <li className="pl-[1.125rem] text-muted-foreground">
                <a href={statusUrl} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
                  {bands.length - maxListed} more on {statusName}
                </a>
              </li>
            )}
          </ul>
        )}
      </figure>
    </TooltipProvider>
  );
}

export function TimelineSkeleton({ height = 160 }: { height?: number }) {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <Skeleton className="w-full rounded-md" style={{ height }} />
      <Skeleton className="h-3 w-full" />
    </div>
  );
}
