import { describe, expect, it } from "vitest";
import { parseListFilter, type FilterPage, type ListFilter } from "../src/api/filters.js";
import {
  docsGapsHeadline,
  escalationsHeadline,
  featureHeadline,
  headlineText,
  incidentsHeadline,
  regressionsHeadline,
  triageHeadline,
  trendsHeadline,
} from "../src/api/headlines.js";
import { buildModules, MODULES } from "../src/api/modules.js";
import { buildNow } from "../src/api/now.js";
import type {
  BurstView,
  DocsGapsView,
  EscalationsView,
  FeatureRequestsView,
  IncidentsView,
  RegressionsView,
  TrendAreaView,
  TrendsView,
  TriageView,
} from "../src/api/types.js";
import { openDb } from "../src/store/db.js";

const GEN = "2026-10-28T12:00:00.000Z";
const echo = (page: FilterPage, over: Partial<ListFilter> = {}) => ({
  filter: { ...parseListFilter({}, page), ...over },
  windows: [],
  areaCounts: {},
});

const burst = (leadMinutes: number | null) => ({ leadMinutes }) as BurstView;
const incidents = (bursts: BurstView[], f: Partial<ListFilter> = {}): IncidentsView => ({
  generatedAt: GEN, bursts, quietIncidents: [], ...echo("incidents", f),
});
const escalations = (total: number, inOutage: number, f: Partial<ListFilter> = {}): EscalationsView => ({
  generatedAt: GEN, total, inOutage, threads: [], ...echo("escalations", f),
});
const docsGaps = (n: number, missing: number, stale: number, f: Partial<ListFilter> = {}): DocsGapsView => ({
  generatedAt: GEN,
  counts: { missing, stale, covered: n - missing - stale, pending: 0 },
  freshness: { synthOkAt: null, latestBreakdownAt: null },
  gaps: Array.from({ length: n }, () => ({}) as DocsGapsView["gaps"][number]),
  ...echo("docs-gaps", f),
});
const triage = (total: number, missingAll: number, f: Partial<ListFilter> = {}): TriageView => ({
  generatedAt: GEN, total, missingAll, threads: [], ...echo("triage", f),
});
const regressions = (flagged: number): RegressionsView => ({
  generatedAt: GEN, windowDays: 21, flagged, unparsed: 0,
  rows: flagged ? [{ area: "Grok Bot", line: "2.3", ratio: 2.4, flagged: true } as RegressionsView["rows"][number]] : [],
});
const features = (repeated: number, most: number, f: Partial<ListFilter> = {}): FeatureRequestsView => ({
  generatedAt: GEN, total: 30, repeated, historyFrom: null, backfillDone: true,
  rows: [{ threadCount: most } as FeatureRequestsView["rows"][number]],
  ...echo("feature-requests", f),
});

describe("headlines", () => {
  it("default wording unchanged", () => {
    expect(headlineText(incidentsHeadline(incidents([burst(40), burst(-5)])))).toBe(
      "2 bursts in 7 days · 1 hit the forum before the status page",
    );
    expect(headlineText(incidentsHeadline(incidents([])))).toBe("No bursts in 7 days");
    expect(headlineText(escalationsHeadline(escalations(56, 5)))).toBe("56 open support threads, ranked · 5 are part of an outage");
    expect(headlineText(escalationsHeadline(escalations(0, 0)))).toBe("Nobody needs escalating right now");
    expect(headlineText(docsGapsHeadline(docsGaps(3, 2, 0)))).toBe("3 recurring issues · 2 have no help article");
    expect(headlineText(docsGapsHeadline(docsGaps(0, 0, 0)))).toBe("No recurring issues analysed yet");
    expect(headlineText(triageHeadline(triage(9, 4)))).toBe("9 bug reports are missing details · 4 have none of them");
    expect(headlineText(triageHeadline(triage(0, 0)))).toBe("Every recent bug report has what support needs");
    expect(headlineText(regressionsHeadline(regressions(1)))).toBe("1 version doubled its bug rate · Grok Bot 2.3 at 2.4×");
    expect(headlineText(regressionsHeadline(regressions(0)))).toBe("No version stands out");
    expect(headlineText(featureHeadline(features(7, 5)))).toBe("7 requests asked more than once · the most asked 5 times");
    expect(headlineText(featureHeadline(features(0, 1)))).toBe("No request asked twice yet");
  });

  it("area named in the lead", () => {
    const g = { area: "Grok Bot" as const };
    expect(escalationsHeadline(escalations(12, 0, g)).lead).toBe("12 open Grok Bot support threads, ranked");
    expect(incidentsHeadline(incidents([burst(null)], g)).lead).toBe("1 Grok Bot burst in 7 days");
    expect(triageHeadline(triage(1, 0, g)).lead).toBe("1 Grok Bot bug report is missing details");
    expect(docsGapsHeadline(docsGaps(2, 0, 0, g)).lead).toBe("2 recurring Grok Bot issues");
    expect(featureHeadline(features(3, 2, g)).lead).toBe("3 Grok Bot requests asked more than once");
    // A filtered list that comes up empty says what was asked for, not "nothing analysed yet".
    expect(docsGapsHeadline(docsGaps(0, 0, 0, { ...g, q: "mcp" })).lead).toBe("No recurring Grok Bot issues matching “mcp”");
    expect(escalationsHeadline(escalations(0, 0, g)).lead).toBe("No open Grok Bot support threads");
  });

  it("window replaces 7 days", () => {
    const day = { window: "24h" as const };
    expect(incidentsHeadline(incidents([burst(null)], day)).lead).toBe("1 burst in 24 h");
    expect(incidentsHeadline(incidents([], day)).lead).toBe("No bursts in 24 h");
    expect(escalationsHeadline(escalations(4, 0, day)).lead).toBe("4 open support threads in 24 h, ranked");
    expect(triageHeadline(triage(2, 0, day)).lead).toBe("2 bug reports in 24 h are missing details");
    expect(docsGapsHeadline(docsGaps(2, 0, 0, { window: "7d" })).lead).toBe("2 recurring issues in 7 days");
    expect(featureHeadline(features(2, 3, { window: "30d" })).lead).toBe("2 requests asked more than once in 30 days");
  });

  it("tones", () => {
    expect(incidentsHeadline(incidents([burst(40)])).tone).toBe("hot");
    expect(incidentsHeadline(incidents([burst(-5)])).tone).toBe("neutral");
    expect(escalationsHeadline(escalations(5, 1)).tone).toBe("hot");
    expect(escalationsHeadline(escalations(5, 0)).tone).toBe("neutral");
    expect(docsGapsHeadline(docsGaps(3, 1, 0)).tone).toBe("warm");
    expect(docsGapsHeadline(docsGaps(3, 0, 1)).tone).toBe("hot");
    expect(docsGapsHeadline(docsGaps(3, 0, 0)).tone).toBe("neutral");
    expect(triageHeadline(triage(1, 0)).tone).toBe("warm");
    expect(triageHeadline(triage(0, 0)).tone).toBe("neutral");
    expect(regressionsHeadline(regressions(1)).tone).toBe("hot");
    expect(regressionsHeadline(regressions(0)).tone).toBe("neutral");
    expect(featureHeadline(features(2, 3)).tone).toBe("warm");
    expect(featureHeadline(features(0, 1)).tone).toBe("neutral");
  });

  it("trends names the top rising area", () => {
    const row = (area: string, status: TrendAreaView["status"], changePct: number | null, lastWeek = 8, thisWeek = 14) =>
      ({ area, status, changePct, lastWeek, thisWeek }) as TrendAreaView;
    const trends = (rows: TrendAreaView[]): TrendsView => ({ generatedAt: GEN, historyFrom: null, rows, quiet: [] });
    expect(headlineText(trendsHeadline(trends([row("Grok Bot", "rising", 75), row("Agent", "steady", 10)])))).toBe(
      "1 area rising this week · Grok Bot up 75%",
    );
    expect(headlineText(trendsHeadline(trends([row("Bugbot", "new", null), row("Tab", "rising", 60)])))).toBe(
      "2 areas rising this week · Bugbot, new this week",
    );
    expect(trendsHeadline(trends([row("Grok Bot", "rising", 2500, 1, 26)])).tail).toBe("Grok Bot up from 1 to 26");
    const none = trendsHeadline(trends([row("Agent", "falling", -60)]));
    expect(none).toEqual({ lead: "No area is rising this week", tail: null, tone: "neutral" });
    expect(trendsHeadline(trends([row("Tab", "rising", 60)])).tone).toBe("hot");
  });

  it("module error does not break now", () => {
    const db = openDb(":memory:");
    const now = new Date(GEN);
    const boom = { path: "/boom", label: "Boom", headline: () => { throw new Error("read model broke"); } };
    const lines = buildModules(db, "https://forum.cursor.com", now, [boom, ...MODULES]);
    expect(lines[0]).toEqual({ path: "/boom", label: "Boom", headline: "Unavailable right now", tone: "neutral", error: true });
    expect(lines.slice(1).every((m) => !m.error)).toBe(true);

    const view = buildNow(db, "https://forum.cursor.com", now);
    expect(view.modules.map((m) => m.label)).toEqual([
      "Incidents", "Escalations", "Docs gaps", "Triage", "Regressions", "Feature requests", "Trends",
    ]);
    expect(view.modules[1]).toMatchObject({ path: "/escalations", headline: "Nobody needs escalating right now", tone: "neutral" });
  });
});
