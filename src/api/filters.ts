import { AREAS, type Area } from "../enrich/schema.js";

export type WindowKey = "24h" | "7d" | "14d" | "30d" | "90d";
export type FilterPage = "escalations" | "triage" | "incidents" | "docs-gaps" | "feature-requests";
export type ListFilter = { area: Area | null; window: WindowKey; q: string };
/** What a filtered list echoes back: the filter it applied, the page's windows, and area counts before the area filter. */
export type FilterEcho = { filter: ListFilter; windows: WindowKey[]; areaCounts: Record<string, number> };

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const Q_MAX = 100;

/** Windows each page offers; the first is its default, matching the window the page used before filters existed. */
export const PAGE_WINDOWS: Record<FilterPage, WindowKey[]> = {
  escalations: ["7d", "24h"],
  triage: ["7d", "24h"],
  incidents: ["7d", "24h"],
  "docs-gaps": ["14d", "7d"],
  "feature-requests": ["90d", "30d", "14d"],
};

export const WINDOW_MS: Record<WindowKey, number> = {
  "24h": DAY_MS,
  "7d": 7 * DAY_MS,
  "14d": 14 * DAY_MS,
  "30d": 30 * DAY_MS,
  "90d": 90 * DAY_MS,
};

export const WINDOW_LABEL: Record<WindowKey, string> = {
  "24h": "24 h",
  "7d": "7 days",
  "14d": "14 days",
  "30d": "30 days",
  "90d": "90 days",
};

const first = (v: unknown): string => (Array.isArray(v) ? first(v[0]) : typeof v === "string" ? v : "");

/** Reads `area`, `window` and `q` from a query. Anything invalid falls back to the page default; it never throws. */
export function parseListFilter(query: Record<string, unknown>, page: FilterPage): ListFilter {
  const windows = PAGE_WINDOWS[page];
  const area = first(query.area);
  const window = first(query.window) as WindowKey;
  return {
    area: (AREAS as readonly string[]).includes(area) ? (area as Area) : null,
    window: windows.includes(window) ? window : windows[0]!,
    q: first(query.q).trim().slice(0, Q_MAX),
  };
}

export function isDefaultFilter(f: ListFilter, page: FilterPage): boolean {
  return f.area === null && f.q === "" && f.window === PAGE_WINDOWS[page][0];
}

/** True when `q` is empty or a case-insensitive substring of any of the texts. */
export function matchesQuery(q: string, texts: (string | null | undefined)[]): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return texts.some((t) => !!t && t.toLowerCase().includes(needle));
}

export function countAreas<T>(items: T[], areaOf: (t: T) => string | null): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const a = areaOf(item);
    if (a) counts[a] = (counts[a] ?? 0) + 1;
  }
  return counts;
}
