import type { DocsGapView } from "@api/types";
import { formatAge, hoursSince } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CitedLinks } from "./CitedLinks";
import { SignalChip } from "./SignalChip";
import { VerdictChip } from "./VerdictChip";

/**
 * One recurring issue and what the docs say about it. The label is the button, stretched over the row, so the
 * whole row opens the cluster sheet; the cited doc links stay their own targets.
 */
export function GapRow({ gap, onOpen, now, className, scoped }: { gap: DocsGapView; onOpen: (clusterId: number) => void; now?: Date; className?: string; scoped?: boolean }) {
  const age = hoursSince(gap.lastThreadAt, now);
  return (
    <li
      className={cn(
        "relative grid gap-x-6 gap-y-2 rounded-xl px-4 py-3.5 transition-colors hover:bg-accent/70 has-[button:focus-visible]:bg-accent/70 md:grid-cols-[1fr_auto]",
        className,
      )}
    >
      <div className="min-w-0">
        <h3 className="text-[0.9375rem] font-medium text-balance">
          <button
            type="button"
            onClick={() => onOpen(gap.clusterId)}
            className="text-left outline-offset-4 after:absolute after:inset-0 after:rounded-xl after:content-['']"
          >
            {gap.label}
          </button>
        </h3>
        <p className="mt-0.5 max-w-[80ch] text-sm text-muted-foreground">{gap.reason}</p>
      </div>
      <p className="font-mono text-[0.6875rem] tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase tabular-nums md:pt-1 md:text-right">
        {gap.area} · {gap.threadCount} threads <span aria-hidden>· </span>
        <span className="sr-only">, last one </span>
        <time dateTime={gap.lastThreadAt}>{formatAge(age)}</time>
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 md:col-span-2">
        <div className="flex flex-wrap gap-1.5">
          <VerdictChip verdict={gap.verdict} scoped={scoped} />
          {gap.hasArticle && <SignalChip>Article drafted</SignalChip>}
        </div>
        <CitedLinks cited={gap.cited} verdict={gap.verdict} />
      </div>
    </li>
  );
}
