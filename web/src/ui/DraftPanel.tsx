import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CitedDoc = { title: string; url: string };

/** The panel title is an h3, so draft headings start at h4 and never add a second h1 to the page. */
const HEADINGS = { h1: "h4", h2: "h5", h3: "h6", h4: "h6", h5: "h6" } as const;

/**
 * A drafted reply or help-article fix. Copy-only: Pulse never posts anywhere, so the one action is Copy.
 */
export function DraftPanel({
  title,
  markdown,
  cited = [],
  note,
  className,
}: {
  title: string;
  markdown: string;
  cited?: CitedDoc[];
  note?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setFailed(false);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  }

  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-5", className)}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-[0.9375rem] font-medium">{title}</h3>
        <Button variant="secondary" size="sm" className="rounded-full" onClick={copy}>
          {copied ? <Check aria-hidden strokeWidth={1.75} /> : <Copy aria-hidden strokeWidth={1.75} />}
          {copied ? "Copied" : "Copy draft"}
        </Button>
      </header>
      <div className="draft-prose max-w-[68ch] text-sm leading-relaxed text-card-foreground">
        <Markdown components={HEADINGS}>{markdown}</Markdown>
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? "Draft copied to clipboard" : ""}
      </p>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Couldn't reach the clipboard. Select the text above and copy it by hand.
        </p>
      )}
      {cited.length > 0 && (
        <div className="flex flex-col gap-2 border-t pt-4">
          <h4 className="font-mono text-[0.6875rem] tracking-[0.08em] text-muted-foreground uppercase">Cites</h4>
          <ul className="flex flex-col gap-1 text-sm">
            {cited.map((d) => (
              <li key={d.url}>
                <a href={d.url} target="_blank" rel="noreferrer" className="underline decoration-border hover:decoration-foreground">
                  {d.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}
