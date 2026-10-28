import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SignalChip, type Tone } from "./SignalChip";

export type ClusterSample = { title: string; url: string };

/**
 * A group of similar threads (a burst, a recurring issue, a merged feature request). The count leads because
 * "how many people hit this" is the first question. With `onOpen` the whole card opens it (the title is the button,
 * stretched over the card); links inside stay their own targets.
 */
export function ClusterCard({
  title,
  count,
  area,
  signals = [],
  samples = [],
  summary,
  footer,
  onOpen,
  className,
}: {
  title: string;
  count: number;
  area?: string;
  signals?: { tone: Tone; text: string }[];
  samples?: ClusterSample[];
  summary?: ReactNode;
  footer?: ReactNode;
  onOpen?: () => void;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-5",
        onOpen && "relative transition-colors hover:bg-accent/40 has-[button:focus-visible]:bg-accent/40",
        className,
      )}
    >
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[0.9375rem] font-medium text-balance">
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                className="text-left outline-offset-4 after:absolute after:inset-0 after:rounded-lg after:content-['']"
              >
                {title}
              </button>
            ) : (
              title
            )}
          </h3>
          {area && <p className="mt-1 font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase">{area}</p>}
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-2xl leading-none font-[450] tabular-nums">{count}</span>
          <span className="font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase">
            thread{count === 1 ? "" : "s"}
          </span>
        </p>
      </header>
      {summary && <div className="relative text-sm leading-relaxed text-muted-foreground [&_a]:relative [&_a]:z-10">{summary}</div>}
      {signals.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {signals.map((s) => (
            <SignalChip key={s.text} tone={s.tone} dot={s.tone !== "neutral"}>
              {s.text}
            </SignalChip>
          ))}
        </div>
      )}
      {samples.length > 0 && (
        <ul className="flex flex-col gap-1 border-t pt-3 text-sm" aria-label="Threads in this cluster">
          {samples.slice(0, 3).map((s) => (
            <li key={s.url} className="relative z-10 truncate">
              <a href={s.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground hover:underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      )}
      {footer}
    </article>
  );
}
