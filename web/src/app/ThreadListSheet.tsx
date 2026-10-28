import type { ThreadView } from "@api/types";
import { useRef, useState } from "react";
import { DetailSheet } from "./DetailSheet";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ThreadRow } from "@/ui/ThreadRow";

const LABEL = "font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase";

export type ThreadList = { title: string; meta: string; description: string; threads: ThreadView[] };

/**
 * A plain list of threads in a side sheet, for rows that stand for a set of threads but no cluster. Like the
 * cluster sheet, a row opens the thread's detail sheet on top, and Escape closes the thread first, then the list.
 */
export function ThreadListSheet({ list, onClose }: { list: ThreadList | null; onClose: () => void }) {
  const [thread, setThread] = useState<ThreadView | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (list && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;

  return (
    <Sheet
      open={list !== null}
      onOpenChange={(open) => {
        if (open) return;
        setThread(null);
        onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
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
        {list && (
          <>
            <SheetHeader className="gap-3 border-b p-6 pr-12">
              <SheetTitle className="text-lg leading-snug font-medium text-balance">{list.title}</SheetTitle>
              <p className={LABEL}>{list.meta}</p>
              <SheetDescription className="text-sm leading-relaxed">{list.description}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col p-2">
              {list.threads.map((t) => (
                <ThreadRow key={t.id} thread={t} onOpen={setThread} stacked />
              ))}
            </div>
          </>
        )}
        <DetailSheet thread={thread} onClose={() => setThread(null)} />
      </SheetContent>
    </Sheet>
  );
}
