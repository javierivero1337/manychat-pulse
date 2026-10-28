import { type ReactNode, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import CountUp from "@/components/CountUp";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Tone } from "./SignalChip";

const DELTA_TONES: Record<Tone, string> = {
  hot: "text-heat-hot-fg",
  warm: "text-heat-warm-fg",
  cool: "text-heat-cool-fg",
  neutral: "text-muted-foreground",
};

/** Count-up runs only when someone can see it: never under reduced motion, never in a hidden tab (no frames there). */
function canCountUp(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  return document.visibilityState === "visible";
}

/**
 * One number in the Now strip: a label, the value (counted up once on load) and an optional note under it.
 * Not a card: it sits in a row of stats separated by hairlines. Under reduced motion the final value shows at once.
 */
export function Stat({
  label,
  value,
  suffix,
  decimals,
  delta,
  deltaTone = "neutral",
  href,
  className,
}: {
  label: string;
  value: number;
  suffix?: string;
  decimals?: number;
  delta?: ReactNode;
  deltaTone?: Tone;
  href?: string;
  className?: string;
}) {
  const text = `${value.toFixed(decimals ?? 0)}${suffix ?? ""}`;
  const [animate] = useState(canCountUp);
  const body = (
    <>
      <dt className="flex items-center gap-1 font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase">
        {label}
        {href && /^https?:/.test(href) && (
          <ArrowUpRight aria-label="opens in a new tab" className="size-3 transition-colors group-hover:text-foreground" strokeWidth={1.75} />
        )}
      </dt>
      <dd className="flex items-end gap-3">
        <span className="text-[2rem] leading-none font-[450] tracking-[-0.02em] tabular-nums">
          <span className="sr-only">{text}</span>
          <span aria-hidden data-testid="stat-value">
            {animate ? (
              <CountUp to={value} decimals={decimals} suffix={suffix} duration={1.1} easing="expo" trigger="load" />
            ) : (
              text
            )}
          </span>
        </span>
      </dd>
      {delta && <dd className={cn("text-sm", DELTA_TONES[deltaTone])}>{delta}</dd>}
    </>
  );
  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5", className)}>
      {href ? (
        <a href={href} {...(/^https?:/.test(href) ? { target: "_blank", rel: "noreferrer" } : {})} className="group -m-2 flex flex-col gap-2.5 rounded-lg p-2 transition-colors hover:bg-accent/60">
          <dl className="contents">{body}</dl>
        </a>
      ) : (
        <dl className="contents">{body}</dl>
      )}
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-hidden>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-16" />
      <Skeleton className="h-3 w-20" />
    </div>
  );
}

/** The row of stats: hairline-separated cells that wrap to two columns on narrow screens. */
export function StatStrip({ children, label }: { children: ReactNode; label: string }) {
  return (
    <section
      aria-label={label}
      className="grid grid-cols-2 gap-y-6 border-y py-6 md:grid-cols-4 md:divide-x md:divide-border md:[&>*]:px-6 md:[&>*:first-child]:pl-0"
    >
      {children}
    </section>
  );
}
