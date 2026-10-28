import type { PostView, ThreadView } from "@api/types";
import { ArrowUpRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useThread } from "@/lib/api";
import { formatAge, formatAgeLong, formatDayHour, hoursSince } from "@/lib/format";
import { SignalChip } from "@/ui/SignalChip";
import { threadSignals } from "@/ui/ThreadRow";

const LABEL = "font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase";

function Post({ post, heading, url }: { post: PostView; heading: string; url: string }) {
  const paragraphs = post.text.split(/\n{2,}/).filter(Boolean);
  return (
    <section aria-label={heading} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">
        {heading}{" "}
        <span className="font-normal text-muted-foreground">
          · {post.author}
          {post.isStaff && " (staff)"} · <time dateTime={post.createdAt}>{formatDayHour(post.createdAt)}</time>
        </span>
      </h3>
      <div className="relative">
        <div className="max-h-80 overflow-y-auto pb-6 text-sm leading-relaxed text-foreground [mask-image:linear-gradient(to_bottom,black_calc(100%-2.5rem),transparent)]">
          {paragraphs.map((p, i) => (
            <p key={i} className="mt-3 whitespace-pre-line first:mt-0">
              {p}
            </p>
          ))}
        </div>
        <a href={url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline">
          Read the full thread on the forum <ArrowUpRight aria-hidden className="size-3" strokeWidth={1.75} />
        </a>
      </div>
    </section>
  );
}

/**
 * The thread side sheet. It opens on the row data right away and fills in the posts when they load.
 * Escape or the close button dismisses it and focus goes back to the row that opened it.
 */
export function DetailSheet({
  thread,
  onClose,
  extra,
}: {
  thread: ThreadView | null;
  onClose: () => void;
  /** Page-specific content under the facts, such as Triage's suggested reply. */
  extra?: ReactNode;
}) {
  const opener = useRef<HTMLElement | null>(null);
  if (thread && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  const { data, error } = useThread(thread?.id ?? null);
  const e = thread?.enrichment ?? null;

  const facts: [string, string][] = e
    ? [
        ["Kind", e.kind],
        ["Area", e.area],
        ["App version", e.appVersion ?? "Not given"],
        ["OS", e.os ?? "Not given"],
        ["Model", e.model ?? "Not given"],
        ["Request ID", e.hasRequestId ? "Included" : "Missing"],
        ["Tickets", e.ticketIds.length ? e.ticketIds.join(", ") : "None"],
      ]
    : [];

  return (
    <Sheet open={thread !== null} onOpenChange={(open) => !open && onClose()}>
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
        {thread && (
          <>
            <SheetHeader className="gap-3 border-b p-6 pr-12">
              <SheetTitle className="text-lg leading-snug font-medium text-balance">{thread.title}</SheetTitle>
              <p className={LABEL}>
                {thread.category}
                {e && ` · ${e.area}`} · opened {formatAge(hoursSince(thread.createdAt))} ago · {thread.postsCount} post
                {thread.postsCount === 1 ? "" : "s"}
              </p>
              <SheetDescription className="text-sm leading-relaxed">
                {e?.summary ?? "Not analyzed yet. The summary appears within a few minutes of the thread being fetched."}
              </SheetDescription>
              {threadSignals(thread).length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {threadSignals(thread).map((s) => (
                    <SignalChip key={s.text} tone={s.tone} dot={s.tone !== "neutral"}>
                      {s.text}
                    </SignalChip>
                  ))}
                </div>
              )}
            </SheetHeader>

            <div className="flex flex-col gap-8 p-6">
              {facts.length > 0 && (
                <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2.5 text-sm">
                  {facts.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className={v === "Missing" ? "text-heat-warm-fg" : "first-letter:uppercase"}>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {extra}

              {error && (
                <p role="alert" className="text-sm text-muted-foreground">
                  Couldn't load the posts ({error.message}). The thread is still on the forum.
                </p>
              )}
              {!data && !error && (
                <div aria-hidden className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-3/5" />
                </div>
              )}
              {data?.firstPost && <Post post={data.firstPost} heading="First post" url={thread.url} />}
              {data && !data.firstPost && <p className="text-sm text-muted-foreground">The opening post hasn't been fetched yet.</p>}
              {data?.firstStaffReply && <Post post={data.firstStaffReply} heading="First staff reply" url={thread.url} />}
              {data && !data.firstStaffReply && thread.hoursWithoutStaff !== null && (
                <p className="text-sm text-muted-foreground">
                  No staff reply after {formatAgeLong(thread.hoursWithoutStaff)}.
                </p>
              )}

              <Button asChild className="self-start rounded-full">
                <a href={thread.url} target="_blank" rel="noreferrer">
                  Open on forum.cursor.com <ArrowUpRight aria-hidden strokeWidth={1.75} />
                </a>
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
