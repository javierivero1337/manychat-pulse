import type { ThreadView } from "@api/types";
import { ArrowUpRight } from "lucide-react";
import { useRef } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCluster } from "@/lib/api";
import { formatDayHour, formatHour } from "@/lib/format";
import { LeadTime } from "@/ui/LeadTime";
import { ThreadRow, ThreadRowSkeleton } from "@/ui/ThreadRow";

const LABEL = "font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase";

/**
 * Every thread in one cluster. A row opens the thread's detail sheet on top; closing that returns here, and
 * closing this returns focus to the card that opened it.
 */
export function ClusterSheet({
  clusterId,
  onClose,
  onOpenThread,
}: {
  clusterId: number | null;
  onClose: () => void;
  onOpenThread: (t: ThreadView) => void;
}) {
  const opener = useRef<HTMLElement | null>(null);
  if (clusterId !== null && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  const { data, error } = useCluster(clusterId);
  const b = data?.burst ?? null;

  return (
    <Sheet open={clusterId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        onCloseAutoFocus={(ev) => {
          const el = opener.current;
          opener.current = null;
          if (el && document.contains(el)) {
            ev.preventDefault();
            el.focus();
          }
        }}
      >
        <SheetHeader className="gap-3 border-b p-6 pr-12">
          <SheetTitle className="text-lg leading-snug font-medium text-balance">{data?.title ?? "Loading cluster"}</SheetTitle>
          {data && (
            <p className={LABEL}>
              {data.area} · {data.threadCount} thread{data.threadCount === 1 ? "" : "s"} · since {formatDayHour(data.createdAt)}
            </p>
          )}
          <SheetDescription className="text-sm leading-relaxed">
            {error
              ? `Couldn't load this cluster (${error.message}).`
              : b
                ? `${b.threadsInWindow} threads within 2 hours from ${formatDayHour(b.startedAt)}${b.endedAt ? ` to ${formatHour(b.endedAt)}` : ", still arriving"}.`
                : "Threads Pulse grouped as the same problem, oldest first."}
          </SheetDescription>
          {b && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-sm">
              <LeadTime burst={b} />
              {b.incident && (
                <a href={b.incident.shortlink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline">
                  {b.incident.name} <ArrowUpRight aria-hidden className="size-3" strokeWidth={1.75} />
                </a>
              )}
            </div>
          )}
        </SheetHeader>
        <div className="-mx-0 flex flex-col p-2">
          {!data && !error && (
            <>
              <ThreadRowSkeleton />
              <ThreadRowSkeleton />
              <ThreadRowSkeleton />
            </>
          )}
          {data?.threads.map((t) => (
            <ThreadRow key={t.id} thread={t} onOpen={onOpenThread} stacked />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
