import { cn } from "@/lib/utils";

/**
 * Two bars for a regression pair, scaled to the larger rate: the earlier version in Bar Grey, the newest hot when
 * flagged. Decorative: the rates are always written out next to it.
 */
export function RatioMark({ rate, previousRate, flagged, className }: { rate: number; previousRate: number | null; flagged: boolean; className?: string }) {
  const max = Math.max(rate, previousRate ?? 0) || 1;
  const width = (r: number) => `${Math.max(3, (r / max) * 100)}%`;
  return (
    <div aria-hidden className={cn("flex w-32 flex-col gap-1", className)}>
      <span className={cn("h-1.5 rounded-[2px]", flagged ? "bg-heat-hot" : "bg-mark")} style={{ width: width(rate) }} />
      {previousRate !== null ? (
        <span className="h-1.5 rounded-[2px] bg-mark" style={{ width: width(previousRate) }} />
      ) : (
        <span className="h-1.5 w-full rounded-[2px] border border-dashed border-mark/60" />
      )}
    </div>
  );
}
