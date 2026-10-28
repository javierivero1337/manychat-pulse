import type { CitedDocView, Verdict } from "@api/types";
import { cn } from "@/lib/utils";

/** The doc pages behind a verdict. For a missing one they are the closest pages Opus checked, not proof. */
export function CitedLinks({ cited, verdict, className }: { cited: CitedDocView[]; verdict: Verdict; className?: string }) {
  if (cited.length === 0) return null;
  return (
    <p className={cn("text-sm text-muted-foreground", className)}>
      <span>{verdict === "missing" ? "Closest pages checked: " : "Cites: "}</span>
      {cited.map((d, i) => (
        <span key={d.url}>
          {i > 0 && ", "}
          <a href={d.url} target="_blank" rel="noreferrer" className="relative z-10 text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground">
            {d.title}
          </a>
        </span>
      ))}
    </p>
  );
}
