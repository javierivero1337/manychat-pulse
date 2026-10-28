import { PAGE_WINDOWS, parseListFilter, type FilterPage, type ListFilter } from "@api/filters";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

/** Pages that read `area`, `window` and `q` from the URL, by path. */
export const FILTER_PAGES: Record<string, FilterPage> = {
  "/escalations": "escalations",
  "/triage": "triage",
  "/incidents": "incidents",
  "/docs-gaps": "docs-gaps",
  "/feature-requests": "feature-requests",
};

/** The URL params for a filter, defaults left out so a plain page link stays plain. */
export function filterParams(f: ListFilter, page: FilterPage): URLSearchParams {
  const p = new URLSearchParams();
  if (f.area) p.set("area", f.area);
  if (f.window !== PAGE_WINDOWS[page][0]) p.set("window", f.window);
  if (f.q) p.set("q", f.q);
  return p;
}

/** The query string the API gets: every set value, window always (the server validates it per page). */
export function apiQuery(f: ListFilter | undefined): string {
  if (!f) return "";
  const p = new URLSearchParams({ window: f.window });
  if (f.area) p.set("area", f.area);
  if (f.q) p.set("q", f.q);
  return `?${p}`;
}

/**
 * A page's list filter, kept in the URL so a copied link reproduces the view and back/forward walk through changes.
 * Returns the filter, an update (merges into it; typing in search replaces history instead of pushing), and clear.
 */
export function useListFilter(page: FilterPage): [ListFilter, (next: Partial<ListFilter>) => void, () => void] {
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => parseListFilter(Object.fromEntries(params), page), [params, page]);
  const update = useCallback(
    (next: Partial<ListFilter>) => setParams(filterParams({ ...filter, ...next }, page), { replace: "q" in next }),
    [filter, page, setParams],
  );
  const clear = useCallback(() => setParams(new URLSearchParams()), [setParams]);
  return [filter, update, clear];
}

/** `area` and `q` from the current URL, for sidebar links to the other filtered pages (window is per page). */
export function carriedQuery(search: string): string {
  const from = new URLSearchParams(search);
  const p = new URLSearchParams();
  for (const k of ["area", "q"]) {
    const v = from.get(k);
    if (v) p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
