import type { ClusterView, ThreadView } from "@api/types";
import { ArrowUpRight } from "lucide-react";
import { useRef, useState } from "react";
import { DetailSheet } from "./DetailSheet";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCluster } from "@/lib/api";
import { formatDayHour, formatHour } from "@/lib/format";
import { CitedLinks } from "@/ui/CitedLinks";
import { DraftPanel } from "@/ui/DraftPanel";
import { LeadTime } from "@/ui/LeadTime";
import { VerdictChip } from "@/ui/VerdictChip";
import { ThreadRow, ThreadRowSkeleton } from "@/ui/ThreadRow";

const LABEL = "font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase";

/** Opus's breakdown: what's happening, what the docs say, and the drafts. Copy-only, like every draft. */
export function Breakdown({ cluster }: { cluster: ClusterView }) {
  const s = cluster.synth;
  if (!s) {
    return (
      <p className="border-b px-6 py-5 text-sm text-muted-foreground">
        {cluster.threadCount < 2
          ? "No breakdown yet. Pulse writes one once a second similar thread arrives."
          : cluster.kind === "feature"
            ? "Write-up pending. Pulse writes one for each repeated request; new ones can take up to an hour."
            : "Breakdown pending. Pulse writes one for each recurring issue; new ones can take up to an hour."}
      </p>
    );
  }
  const note = `Drafted by Opus from ${s.threadCountAt} thread${s.threadCountAt === 1 ? "" : "s"} and the docs. Check it before you use it.`;
  return (
    <section aria-labelledby="breakdown-title" className="flex flex-col gap-4 border-b p-6">
      <h3 id="breakdown-title" className="sr-only">
        Breakdown
      </h3>
      <p className="max-w-[68ch] text-sm leading-relaxed">{s.summary}</p>
      <div className="flex flex-col gap-2">
        <div>
          <VerdictChip verdict={s.verdict} kind={s.kind} />
        </div>
        <p className="text-sm text-muted-foreground">{s.reason}</p>
        <CitedLinks cited={s.cited} verdict={s.verdict} />
      </div>
      {s.kind === "issue" && s.article && <DraftPanel title="Drafted help article" markdown={s.article} note={note} />}
      <DraftPanel title="Suggested reply" markdown={s.reply} cited={s.verdict === "missing" ? [] : s.cited} note={note} />
    </section>
  );
}

/**
 * Every thread in one cluster. A row opens the thread's detail sheet on top; closing that returns here, and
 * closing this returns focus to the card that opened it. The detail sheet renders inside this one so Radix stacks
 * them: Escape and the focus trap belong to the top sheet.
 */
export function ClusterSheet({ clusterId, onClose }: { clusterId: number | null; onClose: () => void }) {
  const [thread, setThread] = useState<ThreadView | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (clusterId !== null && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  const { data, error } = useCluster(clusterId);
  const b = data?.burst ?? null;

  return (
    <Sheet
      open={clusterId !== null}
      onOpenChange={(open) => {
        if (open) return;
        setThread(null);
        onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        // Radix counts this sheet as the top layer even with the thread sheet open over it (observed in e2e), so
        // Escape lands here: close the thread first, the cluster on the next Escape.
        onEscapeKeyDown={(ev) => {
          if (!thread) return;
          ev.preventDefault();
          setThread(null);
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
                : data?.kind === "feature"
                  ? "Threads Pulse grouped as the same request."
                  : "Threads Pulse grouped as the same problem."}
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
        {data && <Breakdown cluster={data} />}
        {data && <h3 className="px-6 pt-5 text-sm font-medium text-muted-foreground">Threads, oldest first</h3>}
        <div className="-mx-0 flex flex-col p-2">
          {!data && !error && (
            <>
              <ThreadRowSkeleton />
              <ThreadRowSkeleton />
              <ThreadRowSkeleton />
            </>
          )}
          {data?.threads.map((t) => (
            <ThreadRow key={t.id} thread={t} onOpen={setThread} stacked />
          ))}
        </div>
        <DetailSheet thread={thread} onClose={() => setThread(null)} />
      </SheetContent>
    </Sheet>
  );
}
