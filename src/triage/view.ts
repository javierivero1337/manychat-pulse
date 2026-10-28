import { countAreas, matchesQuery, PAGE_WINDOWS, WINDOW_MS, type ListFilter } from "../api/filters.js";
import { toThreadView } from "../api/now.js";
import type { TriageThreadView, TriageView } from "../api/types.js";
import { SUPPORT_CATEGORY_IDS } from "../sources/categories.js";
import { triageCandidates } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { triageReply } from "./reply.js";
import { missingFields, REQUIRED_FIELDS } from "./rules.js";

const LIMIT = 50;

/** Recent bug reports with no staff reply that lack what their area needs, most missing first, then oldest. */
export function buildTriage(db: Db, forumBase: string, now: Date, filter: ListFilter): TriageView {
  const sinceIso = new Date(now.getTime() - WINDOW_MS[filter.window]).toISOString();
  const rows: { view: TriageThreadView; all: boolean }[] = [];
  for (const t of triageCandidates(db, { sinceIso, categoryIds: SUPPORT_CATEGORY_IDS })) {
    const e = t.enrichment;
    if (!e) continue;
    const missing = missingFields(e);
    if (missing.length === 0) continue;
    if (!matchesQuery(filter.q, [t.title, e.summary])) continue;
    rows.push({
      view: { ...toThreadView(t, forumBase, now), missing, reply: triageReply(missing, e.area) },
      all: missing.length === REQUIRED_FIELDS[e.area].length,
    });
  }
  const areaCounts = countAreas(rows, (r) => r.view.enrichment?.area ?? null);
  const kept = filter.area ? rows.filter((r) => r.view.enrichment?.area === filter.area) : rows;
  // Candidates arrive oldest first, and the sort is stable, so ties stay oldest first.
  kept.sort((a, b) => b.view.missing.length - a.view.missing.length);
  return {
    generatedAt: now.toISOString(),
    total: kept.length,
    missingAll: kept.filter((r) => r.all).length,
    threads: kept.slice(0, LIMIT).map((r) => r.view),
    filter,
    windows: PAGE_WINDOWS.triage,
    areaCounts,
  };
}
