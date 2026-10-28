import type { TrendAreaView, TrendStatus } from "@api/types";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const DAY = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** This week's bars take the state's hue; last week's stay Bar Grey so the comparison reads at a glance. */
const THIS_WEEK: Record<TrendStatus, string> = {
  new: "bg-heat-hot",
  rising: "bg-heat-hot",
  falling: "bg-heat-cool",
  steady: "bg-mark",
};

/**
 * Fourteen daily bars, the week before on the left and this week on the right, split by a gap. Decorative for screen
 * readers (the row writes the counts out); a pointer gets each day's count in a tooltip.
 */
export function DailyBars({
  daily,
  status,
  className,
}: {
  daily: TrendAreaView["daily"];
  status: TrendStatus;
  className?: string;
}) {
  const max = Math.max(1, ...daily.map((d) => d.count));
  const half = Math.floor(daily.length / 2);
  return (
    <TooltipProvider delayDuration={0}>
      <div aria-hidden className={cn("flex h-8 w-[9.5rem] shrink-0 items-end gap-[2px]", className)}>
        {daily.map((d, i) => (
          <Tooltip key={d.day}>
            <TooltipTrigger asChild>
              <span className={cn("flex h-full min-w-0 flex-1 items-end", i === half && "ml-1.5")}>
                <span
                  className={cn("w-full rounded-t-[2px]", i >= half ? THIS_WEEK[status] : "bg-mark")}
                  style={{ height: d.count === 0 ? 1 : `${Math.max((d.count / max) * 100, 8)}%` }}
                />
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="font-mono text-xs tabular-nums">
              {DAY.format(new Date(`${d.day}T00:00:00Z`))}: {d.count} thread{d.count === 1 ? "" : "s"}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  );
}
