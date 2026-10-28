import { cn } from "@/lib/utils";

/**
 * Freshness mark. Pulses only while data is fresh; stale data gets a still grey dot, never fake liveness.
 * The label is for assistive tech; the visible freshness line lives next to it.
 */
export function LiveDot({ fresh, label, className }: { fresh: boolean; label?: string; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)} role="img" aria-label={label ?? (fresh ? "Live" : "Stale")}>
      {fresh && (
        <span aria-hidden className="absolute inset-0 rounded-full bg-heat-cool opacity-60 motion-safe:animate-[pulse-ring_2s_cubic-bezier(0.16,1,0.3,1)_infinite]" />
      )}
      <span aria-hidden className={cn("relative size-2 rounded-full", fresh ? "bg-heat-cool" : "bg-mark")} />
    </span>
  );
}
