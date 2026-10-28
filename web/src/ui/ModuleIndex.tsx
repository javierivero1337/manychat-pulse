import type { ModuleView, Tone } from "@api/types";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { SignalChip } from "./SignalChip";

/** The state a module's tone stands for, in words, so the chip reads without its colour. */
const CHIP: Record<string, Partial<Record<Tone, string>>> = {
  "/incidents": { hot: "Forum first" },
  "/escalations": { hot: "Outage" },
  "/docs-gaps": { warm: "No help article", hot: "Docs out of date" },
  "/triage": { warm: "Missing details" },
  "/regressions": { hot: "Regressed" },
  "/feature-requests": { warm: "Repeated" },
  "/trends": { hot: "Rising" },
};

/**
 * "Across Pulse": one link per module with its headline under the default filter, so Now says what each page would
 * show before the visitor opens it. A module that failed to load says so in quiet text and carries no chip.
 */
export function ModuleIndex({ modules }: { modules: ModuleView[] }) {
  return (
    <ul className="flex flex-col divide-y">
      {modules.map((m) => {
        const chip = m.error ? undefined : CHIP[m.path]?.[m.tone];
        return (
          <li key={m.path}>
            <Link
              to={m.path}
              className="group -mx-4 flex items-center gap-4 rounded-xl px-4 py-3 transition-colors hover:bg-accent/70 focus-visible:bg-accent/70"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-6">
                <span className="shrink-0 text-[0.9375rem] font-medium sm:w-40">{m.label}</span>
                <span className="text-sm text-muted-foreground tabular-nums">{m.headline}</span>
                {chip && (
                  <SignalChip tone={m.tone} dot className="mt-1.5 self-start sm:hidden">
                    {chip}
                  </SignalChip>
                )}
              </span>
              {chip && (
                <SignalChip tone={m.tone} dot className="hidden sm:inline-flex">
                  {chip}
                </SignalChip>
              )}
              <ArrowRight
                aria-hidden
                strokeWidth={1.75}
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
