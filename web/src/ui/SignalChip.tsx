import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "hot" | "warm" | "cool" | "neutral";

const TONES: Record<Tone, string> = {
  hot: "bg-heat-hot-wash text-heat-hot-fg",
  warm: "bg-heat-warm-wash text-heat-warm-fg",
  cool: "bg-heat-cool-wash text-heat-cool-fg",
  neutral: "bg-muted text-muted-foreground",
};

const DOTS: Record<Tone, string> = {
  hot: "bg-heat-hot",
  warm: "bg-heat-warm",
  cool: "bg-heat-cool",
  neutral: "bg-mark",
};

/** A reason pill: why a thread or cluster is shown. Colour is state only; the words carry the meaning. */
export function SignalChip({
  tone = "neutral",
  dot,
  children,
  className,
}: {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs leading-none whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[tone])} />}
      {children}
    </span>
  );
}
