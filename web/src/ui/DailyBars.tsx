import type { TrendAreaView, TrendStatus } from "@api/types";
import { cn } from "@/lib/utils";

const LABEL = "font-mono text-[0.625rem] leading-none tracking-[0.08em] text-muted-foreground uppercase";

/** This week's bars take the state's hue; the week before stays Bar Grey so the comparison reads at a glance. */
const THIS_WEEK: Record<TrendStatus, string> = {
  new: "bg-heat-hot",
  rising: "bg-heat-hot",
  falling: "bg-heat-cool",
  steady: "bg-mark",
};

/**
 * Fourteen daily bars, the week before on the left and this week on the right, split by a gap. Decorative: the row
 * writes the counts out. `labelled` names the two halves underneath, once per list, so every row below reads the same.
 */
export function DailyBars({
  daily,
  status,
  labelled = false,
  className,
}: {
  daily: TrendAreaView["daily"];
  status: TrendStatus;
  labelled?: boolean;
  className?: string;
}) {
  const max = Math.max(1, ...daily.map((d) => d.count));
  const half = Math.floor(daily.length / 2);
  return (
    <div aria-hidden className={cn("flex w-[9.5rem] shrink-0 flex-col gap-1.5", className)}>
      <div className="flex h-8 items-end gap-[2px]">
        {daily.map((d, i) => (
          <span key={d.day} className={cn("flex h-full min-w-0 flex-1 items-end", i === half && "ml-1.5")}>
            <span
              className={cn("w-full rounded-t-[2px]", i >= half ? THIS_WEEK[status] : "bg-mark")}
              style={{ height: d.count === 0 ? 1 : `${Math.max((d.count / max) * 100, 8)}%` }}
            />
          </span>
        ))}
      </div>
      {labelled && (
        <div className="flex gap-1.5">
          <span className={cn(LABEL, "flex-1")}>Before</span>
          <span className={cn(LABEL, "flex-1")}>This week</span>
        </div>
      )}
    </div>
  );
}
