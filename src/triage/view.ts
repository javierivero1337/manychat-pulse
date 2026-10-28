import { toThreadView } from "../api/now.js";
import type { TriageThreadView, TriageView } from "../api/types.js";
import { SUPPORT_CATEGORY_IDS } from "../sources/categories.js";
import { triageCandidates } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { triageReply } from "./reply.js";
import { missingFields, REQUIRED_FIELDS, TRIAGE_DAYS } from "./rules.js";

const DAY_MS = 86_400_000;
const LIMIT = 50;

/** Recent bug reports with no staff reply that lack what their area needs, most missing first, then oldest. */
export function buildTriage(db: Db, forumBase: string, now: Date): TriageView {
  const sinceIso = new Date(now.getTime() - TRIAGE_DAYS * DAY_MS).toISOString();
  const rows: { view: TriageThreadView; all: boolean }[] = [];
  for (const t of triageCandidates(db, { sinceIso, categoryIds: SUPPORT_CATEGORY_IDS })) {
    const e = t.enrichment;
    if (!e) continue;
    const missing = missingFields(e);
    if (missing.length === 0) continue;
    rows.push({
      view: { ...toThreadView(t, forumBase, now), missing, reply: triageReply(missing, e.area) },
      all: missing.length === REQUIRED_FIELDS[e.area].length,
    });
  }
  // Candidates arrive oldest first, and the sort is stable, so ties stay oldest first.
  rows.sort((a, b) => b.view.missing.length - a.view.missing.length);
  return {
    generatedAt: now.toISOString(),
    total: rows.length,
    missingAll: rows.filter((r) => r.all).length,
    threads: rows.slice(0, LIMIT).map((r) => r.view),
  };
}
