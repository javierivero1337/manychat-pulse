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

/** Support threads of the last `ESCALATION_DAYS`, ranked by score (oldest first on ties); zero scores left out. */
export function buildEscalations(db: Db, forumBase: string, now: Date, limit: number): EscalationsView {
  const nowIso = now.toISOString();
  const sinceIso = new Date(now.getTime() - ESCALATION_DAYS * DAY_MS).toISOString();
  // Members of bursts that are live or ended within a day count as part of an outage.
  const outageThreadIds = new Set(
    burstsWithMembers(db, forumBase, now, sinceIso)
      .filter((b) => b.view.endedAt === null || now.getTime() - Date.parse(b.view.endedAt) <= OUTAGE_RECENT_MS)
      .flatMap((b) => b.memberIds),
  );
  const scored = escalationCandidates(db, { sinceIso, categoryIds: SUPPORT_CATEGORY_IDS })
    .map((t) => ({ t, ...scoreThread(t, { nowIso, outageThreadIds }) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.t.createdAt.localeCompare(b.t.createdAt));
  return {
    generatedAt: nowIso,
    total: scored.length,
    inOutage: scored.filter((s) => s.reasons.some((r) => r.text === "Part of an outage")).length,
    threads: scored.slice(0, limit).map((s) => ({ ...toThreadView(s.t, forumBase, now), score: s.score, reasons: s.reasons })),
  };
}
