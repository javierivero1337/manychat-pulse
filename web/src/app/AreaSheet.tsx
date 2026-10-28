import type { TrendAreaView } from "@api/types";
import { useRef, useState } from "react";
import { ClusterSheet } from "./ClusterSheet";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const LABEL = "font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase";

/**
 * One area's issues this week, busiest first. Like the thread list sheet, a row opens the cluster sheet on top, and
 * Escape closes the cluster first, then the area.
 */
export function AreaSheet({ row, onClose }: { row: TrendAreaView | null; onClose: () => void }) {
  const [cluster, setCluster] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (row && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  const clusters = row ? [...row.clusters, ...row.moreClusters] : [];

  return (
    <Sheet
      open={row !== null}
      onOpenChange={(open) => {
        if (open) return;
        setCluster(null);
        onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        onEscapeKeyDown={(ev) => {
          if (cluster === null) return;
          ev.preventDefault();
          setCluster(null);
        }}
        onCloseAutoFocus={(ev) => {
          const el = opener.current;
          opener.current = null;
          if (el && document.contains(el)) {
            ev.preventDefault();
            el.focus();
          }
        }}
      >
        {row && (
          <>
            <SheetHeader className="gap-3 border-b p-6 pr-12">
              <SheetTitle className="text-lg leading-snug font-medium text-balance">{row.area}</SheetTitle>
              <p className={`${LABEL} tabular-nums`}>
                {row.thisWeek} this week · {row.lastWeek} the week before
              </p>
              <SheetDescription className="text-sm leading-relaxed">
                {clusters.length
                  ? `Recurring issues in ${row.area} with threads this week, busiest first.`
                  : `No recurring issue in ${row.area} has threads this week yet; the threads are one-offs so far.`}
              </SheetDescription>
            </SheetHeader>
            {clusters.length > 0 && (
              <ul className="flex flex-col p-2">
                {clusters.map((c) => (
                  <li key={c.clusterId}>
                    <button
                      type="button"
                      onClick={() => setCluster(c.clusterId)}
                      className="flex w-full items-baseline justify-between gap-4 rounded-xl px-4 py-3 text-left transition-colors hover:bg-accent/70 focus-visible:bg-accent/70"
                    >
                      <span className="text-[0.9375rem] font-medium">{c.label}</span>
                      <span className={`${LABEL} shrink-0 tabular-nums`}>{c.thisWeek} this week</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <ClusterSheet clusterId={cluster} onClose={() => setCluster(null)} />
      </SheetContent>
    </Sheet>
  );
}
