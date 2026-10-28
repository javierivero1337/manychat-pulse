import { buildEscalations } from "../escalations/view.js";
import { buildFeatureRequests } from "../features/view.js";
import { buildIncidents } from "../incidents/view.js";
import { buildRegressions } from "../regressions/view.js";
import { buildDocsGaps } from "../synth/view.js";
import { buildTriage } from "../triage/view.js";
import { buildTrends } from "../trends/view.js";
import type { Db } from "../store/types.js";
import { parseListFilter } from "./filters.js";
import {
  docsGapsHeadline,
  escalationsHeadline,
  featureHeadline,
  headlineText,
  incidentsHeadline,
  regressionsHeadline,
  triageHeadline,
  trendsHeadline,
  type Headline,
} from "./headlines.js";
import type { ModuleView } from "./types.js";

type Module = { path: string; label: string; headline: (db: Db, forumBase: string, now: Date) => Headline };

/** Nav order. Each module is read with its page's default filter, so a line says what a plain click would show. */
export const MODULES: Module[] = [
  { path: "/incidents", label: "Incidents", headline: (db, base, now) => incidentsHeadline(buildIncidents(db, base, now, parseListFilter({}, "incidents"))) },
  { path: "/escalations", label: "Escalations", headline: (db, base, now) => escalationsHeadline(buildEscalations(db, base, now, 50, parseListFilter({}, "escalations"))) },
  { path: "/docs-gaps", label: "Docs gaps", headline: (db, _base, now) => docsGapsHeadline(buildDocsGaps(db, now, parseListFilter({}, "docs-gaps"))) },
  { path: "/triage", label: "Triage", headline: (db, base, now) => triageHeadline(buildTriage(db, base, now, parseListFilter({}, "triage"))) },
  { path: "/regressions", label: "Regressions", headline: (db, base, now) => regressionsHeadline(buildRegressions(db, base, now)) },
  { path: "/feature-requests", label: "Feature requests", headline: (db, base, now) => featureHeadline(buildFeatureRequests(db, base, now, parseListFilter({}, "feature-requests"))) },
  { path: "/trends", label: "Trends", headline: (db, _base, now) => trendsHeadline(buildTrends(db, now)) },
];

/** One line per module for Now. A module that throws says so on its own line; the rest of Now still loads. */
export function buildModules(db: Db, forumBase: string, now: Date, modules: Module[] = MODULES): ModuleView[] {
  return modules.map(({ path, label, headline }) => {
    try {
      const h = headline(db, forumBase, now);
      return { path, label, headline: headlineText(h), tone: h.tone, error: false };
    } catch {
      return { path, label, headline: "Unavailable right now", tone: "neutral", error: true };
    }
  });
}
