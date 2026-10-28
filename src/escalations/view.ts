import { countAreas, matchesQuery, PAGE_WINDOWS, WINDOW_MS, type ListFilter } from "../api/filters.js";
import { toThreadView } from "../api/now.js";
import type { EscalationsView } from "../api/types.js";
import { ESCALATION_DAYS } from "../cluster/params.js";
import { burstsWithMembers } from "../incidents/view.js";
import { SUPPORT_CATEGORY_IDS } from "../sources/categories.js";
import { escalationCandidates } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { scoreThread } from "./score.js";

const DAY_MS = 86_400_000;
const OUTAGE_RECENT_MS = DAY_MS;

/** Support threads of the filter's window, ranked by score (oldest first on ties); zero scores left out. */
export function buildEscalations(db: Db, forumBase: string, now: Date, limit: number, filter: ListFilter): EscalationsView {
  const nowIso = now.toISOString();
  const sinceIso = new Date(now.getTime() - WINDOW_MS[filter.window]).toISOString();
  // Members of bursts that are live or ended within a day count as part of an outage. Bursts are found over the full
  // ESCALATION_DAYS whatever the window, so a narrow window never hides an outage that started before it.
  const outageSinceIso = new Date(now.getTime() - ESCALATION_DAYS * DAY_MS).toISOString();
  const outageThreadIds = new Set(
    burstsWithMembers(db, forumBase, now, outageSinceIso)
      .filter((b) => b.view.endedAt === null || now.getTime() - Date.parse(b.view.endedAt) <= OUTAGE_RECENT_MS)
      .flatMap((b) => b.memberIds),
  );
  const scored = escalationCandidates(db, { sinceIso, categoryIds: SUPPORT_CATEGORY_IDS })
    .map((t) => ({ t, ...scoreThread(t, { nowIso, outageThreadIds }) }))
    .filter((s) => s.score > 0)
    .filter((s) => matchesQuery(filter.q, [s.t.title, s.t.enrichment?.summary]));
  const areaCounts = countAreas(scored, (s) => s.t.enrichment?.area ?? null);
  const kept = (filter.area ? scored.filter((s) => s.t.enrichment?.area === filter.area) : scored)
    .sort((a, b) => b.score - a.score || a.t.createdAt.localeCompare(b.t.createdAt));
  return {
    generatedAt: nowIso,
    total: kept.length,
    inOutage: kept.filter((s) => s.reasons.some((r) => r.text === "Part of an outage")).length,
    threads: kept.slice(0, limit).map((s) => ({ ...toThreadView(s.t, forumBase, now), score: s.score, reasons: s.reasons })),
    filter,
    windows: PAGE_WINDOWS.escalations,
    areaCounts,
  };
}
