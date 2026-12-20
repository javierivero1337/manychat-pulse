import type { ThreadView } from "@api/types";
import type { MouseEvent } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAge, formatAgeLong, hoursSince } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SignalChip, type Tone } from "./SignalChip";

function waitTone(hours: number): Tone {
  if (hours >= 24) return "hot";
  if (hours >= 4) return "warm";
  return "neutral";
}

/** The reasons a thread is worth a look, in the order a support person scans them. */
export function threadSignals(t: ThreadView): { tone: Tone; text: string }[] {
  const out: { tone: Tone; text: string }[] = [];
  if (t.hoursWithoutStaff !== null) {
    out.push({ tone: waitTone(t.hoursWithoutStaff), text: `No staff reply · ${formatAge(t.hoursWithoutStaff)}` });
  }
  const e = t.enrichment;
  if (!e) return out;
  // One chip however many tickets; the detail sheet lists them all.
  const [ticket, ...more] = e.ticketIds;
  if (ticket) out.push({ tone: "warm", text: more.length ? `${ticket} +${more.length}` : ticket });
  if (e.kind === "bug" && !e.hasRequestId) out.push({ tone: "neutral", text: "No request ID" });
  if (e.sentiment <= -2) out.push({ tone: "hot", text: "Frustrated" });
  return out;
}

/**
 * A thread as one link. Plain click opens the detail sheet (via `onOpen`); a modified click (new tab, cmd-click)
 * goes to the forum thread like any link.
 */
export function ThreadRow({
  thread,
  onOpen,
  now,
  signals: given,
  stacked = false,
  summary,
  external = false,
  className,
}: {
  thread: ThreadView;
  /** Chips to show instead of the default `threadSignals` (escalations pass their score reasons). */
  signals?: { tone: Tone; text: string }[];
  /** Meta under the title instead of beside it, for narrow containers such as a sheet. */
  stacked?: boolean;
  summary?: string;
  external?: boolean;
  onOpen?: (t: ThreadView) => void;
  now?: Date;
  className?: string;
}) {
  const age = hoursSince(thread.createdAt, now);
  const e = thread.enrichment;
  const signals = given ?? threadSignals(thread);

  function handleClick(ev: MouseEvent<HTMLAnchorElement>) {
    if (!onOpen || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
    ev.preventDefault();
    onOpen(thread);
  }

  return (
    <a
      href={thread.url}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      onClick={handleClick}
      aria-label={`${thread.title}, ${thread.category}, opened ${formatAgeLong(age)} ago`}
      className={cn(
        "group grid gap-x-6 gap-y-2 rounded-xl px-4 py-3.5 transition-colors hover:bg-accent/70",
        !stacked && "md:grid-cols-[1fr_auto]",
        className,
      )}
    >
      <div className="min-w-0">
        <p className={cn("line-clamp-2 text-[0.9375rem] font-medium text-foreground", !stacked && "md:line-clamp-1")}>{thread.title}</p>
        {(summary || e?.summary) ? (
          <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{summary || e?.summary}</p>
        ) : (
          <p className="mt-0.5 text-sm text-muted-foreground italic">Not analyzed yet. Summary and signals appear within a few minutes.</p>
        )}
      </div>
      <p
        className={cn(
          "font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase md:whitespace-nowrap",
          !stacked && "md:pt-1 md:text-right",
        )}
      >
        {thread.category}
        {e && ` · ${e.area}`}
        <span aria-hidden> · </span>
        <time dateTime={thread.createdAt}>{formatAge(age)}</time>
      </p>
      {signals.length > 0 && (
        <div className={cn("flex flex-wrap gap-1.5", !stacked && "md:col-span-2")}>
          {signals.map((s) => (
            <SignalChip key={s.text} tone={s.tone} dot={s.tone !== "neutral"}>
              {s.text}
            </SignalChip>
          ))}
        </div>
      )}
    </a>
  );
}

export function ThreadRowSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2 px-4 py-3.5">
      <Skeleton className="h-4 w-3/5" />
      <Skeleton className="h-3.5 w-4/5" />
      <div className="flex gap-1.5 pt-1">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
    </div>
  );
}
