import { WINDOW_LABEL, WINDOW_MS, type FilterEcho, type ListFilter, type WindowKey } from "@api/filters";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";

const SEARCH_DEBOUNCE_MS = 250;
const SHORT: Record<WindowKey, string> = { "24h": "24H", "7d": "7D", "14d": "14D", "30d": "30D", "90d": "90D" };

function AreaChip({ label, count, pressed, onClick }: { label: string; count?: number; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs transition-colors",
        pressed ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {label}
      {count !== undefined && (
        <span className={cn("font-mono tabular-nums", pressed ? "text-primary-foreground/70" : "text-muted-foreground/80")}>{count}</span>
      )}
    </button>
  );
}

/**
 * The shared list filter: a window toggle (only when the page offers more than one), area chips with counts from the
 * server (counted before the area filter, so every chip shows what it would give), and a debounced search.
 */
export function FilterBar({
  echo,
  onChange,
  className,
}: {
  echo: FilterEcho;
  onChange: (next: Partial<ListFilter>) => void;
  className?: string;
}) {
  const { filter, windows, areaCounts } = echo;
  const [text, setText] = useState(filter.q);
  const typed = useRef(false);

  // Follow the URL when it changes from outside (clear, back/forward), unless the user is mid-typing.
  useEffect(() => {
    if (!typed.current) setText(filter.q);
  }, [filter.q]);

  useEffect(() => {
    if (!typed.current) return;
    const t = setTimeout(() => {
      typed.current = false;
      if (text.trim() !== filter.q) onChange({ q: text.trim() });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, filter.q, onChange]);

  const areas = Object.entries(areaCounts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // A selected area with nothing left in the window still shows, so it can be turned off.
  if (filter.area && !areas.some(([a]) => a === filter.area)) areas.unshift([filter.area, 0]);
  const total = Object.values(areaCounts).reduce((s, n) => s + n, 0);

  return (
    <div role="search" aria-label="Filter this list" className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center gap-3">
        {windows.length > 1 && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={filter.window}
            onValueChange={(v) => v && onChange({ window: v as WindowKey })}
            aria-label="Time window"
          >
            {windows.map((w) => (
              <ToggleGroupItem key={w} value={w} className="px-3 font-mono text-xs tabular-nums text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground" aria-label={`Last ${WINDOW_LABEL[w]}`}>
                {SHORT[w]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <label className="relative flex min-w-0 basis-full items-center sm:max-w-xs sm:flex-1 sm:basis-auto">
          <span className="sr-only">Search titles and summaries</span>
          <Search aria-hidden strokeWidth={1.75} className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
          <input
            type="search"
            value={text}
            placeholder="Search titles and summaries"
            onChange={(e) => {
              typed.current = true;
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && text) {
                e.preventDefault();
                typed.current = false;
                setText("");
                onChange({ q: "" });
              }
            }}
            className="h-8 w-full min-w-0 rounded-full border border-input bg-transparent pr-8 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                typed.current = false;
                setText("");
                onChange({ q: "" });
              }}
              className="absolute right-2 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X aria-hidden strokeWidth={1.75} className="size-3.5" />
            </button>
          )}
        </label>
      </div>
      {areas.length > 0 && (
        <div
          role="group"
          aria-label="Area"
          className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent)] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 sm:[mask-image:none]"
        >
          <AreaChip label="All areas" count={total} pressed={filter.area === null} onClick={() => onChange({ area: null })} />
          {areas.map(([a, n]) => (
            <AreaChip
              key={a}
              label={a}
              count={n}
              pressed={filter.area === a}
              onClick={() => onChange({ area: filter.area === a ? null : (a as ListFilter["area"]) })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const joinOr = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);

/**
 * What a filtered list shows when nothing is left: what was asked for, and only the ways out that exist on this page
 * (a wider window only when there is one).
 */
export function NoMatches({ echo, onClear }: { echo: FilterEcho; onClear: () => void }) {
  const { filter, windows } = echo;
  const widest = windows.reduce((w, x) => (WINDOW_MS[x] > WINDOW_MS[w] ? x : w), filter.window);
  const where = `${filter.area ? ` in ${filter.area}` : ""} in the last ${WINDOW_LABEL[filter.window]}`;
  const said = filter.q ? `No titles or summaries contain “${filter.q}”${where}.` : `Nothing${where}.`;
  const ways = [
    filter.area && "all areas",
    widest !== filter.window && `the last ${WINDOW_LABEL[widest]}`,
    filter.q && "other words",
  ].filter((w): w is string => Boolean(w));
  return (
    <EmptyState
      title="Nothing matches these filters"
      className="py-4"
      action={
        <Button variant="secondary" size="sm" className="rounded-full" onClick={onClear}>
          Clear filters
        </Button>
      }
    >
      <p>
        {said}
        {ways.length > 0 && ` Try ${joinOr(ways)}.`}
      </p>
    </EmptyState>
  );
}
