import { TREND_MIN } from "../trends/params.js";
import { isDefaultFilter, PAGE_WINDOWS, WINDOW_LABEL, type FilterPage, type ListFilter } from "./filters.js";
import type {
  BurstView,
  DocsGapsView,
  EscalationsView,
  FeatureRequestsView,
  IncidentsView,
  RegressionsView,
  Tone,
  TrendsView,
  TriageView,
} from "./types.js";

/**
 * Every module's headline, shared by its page (the h1) and Now's "Across Pulse" index, so the wording never drifts.
 * Pure: views in, words out. The default filter keeps the wording each page shipped with; a selected area is named in
 * the lead and a non-default window is said out loud.
 */
export type Headline = { lead: string; tail: string | null; tone: Tone };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const has = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** What the filter adds to a sentence: the area before the noun, the window and search after it. */
function scope(f: ListFilter, page: FilterPage) {
  return {
    area: f.area ? `${f.area} ` : "",
    window: f.window !== PAGE_WINDOWS[page][0] ? ` in ${WINDOW_LABEL[f.window]}` : "",
    q: f.q ? ` matching “${f.q}”` : "",
    narrowed: !isDefaultFilter(f, page),
  };
}

export const forumFirst = (b: BurstView) => (b.leadMinutes !== null ? b.leadMinutes > 0 : true);

export function incidentsHeadline(d: IncidentsView): Headline {
  const s = scope(d.filter, "incidents");
  const since = ` in ${WINDOW_LABEL[d.filter.window]}`;
  if (d.bursts.length === 0) return { lead: `No ${s.area}bursts${since}${s.q}`, tail: null, tone: "neutral" };
  const first = d.bursts.filter(forumFirst).length;
  return {
    lead: `${plural(d.bursts.length, `${s.area}burst`)}${since}`,
    tail: first > 0 ? `${first} hit the forum before the status page` : null,
    tone: first > 0 ? "hot" : "neutral",
  };
}

export function escalationsHeadline(d: EscalationsView): Headline {
  const s = scope(d.filter, "escalations");
  if (d.total === 0) {
    const lead = s.narrowed ? `No open ${s.area}support threads${s.window}${s.q}` : "Nobody needs escalating right now";
    return { lead, tail: null, tone: "neutral" };
  }
  return {
    // Not "need a staff reply": some rank on tickets or tone and already have one.
    lead: `${d.total} open ${s.area}support ${d.total === 1 ? "thread" : "threads"}${s.window}, ranked`,
    tail: d.inOutage > 0 ? `${d.inOutage} ${has(d.inOutage, "is", "are")} part of an outage` : null,
    tone: d.inOutage > 0 ? "hot" : "neutral",
  };
}

export function docsGapsHeadline(d: DocsGapsView): Headline {
  const s = scope(d.filter, "docs-gaps");
  const total = d.gaps.length;
  if (total === 0) {
    const lead = s.narrowed ? `No recurring ${s.area}issues${s.window}${s.q}` : "No recurring issues analysed yet";
    return { lead, tail: null, tone: "neutral" };
  }
  const { missing, stale } = d.counts;
  // One claim in the tail keeps it to two lines; the chips carry the stale count.
  const tail =
    missing > 0
      ? `${missing} ${has(missing, "has", "have")} no help article`
      : stale > 0
        ? `${stale} ${has(stale, "contradicts", "contradict")} the docs`
        : null;
  return {
    lead: `${total} recurring ${s.area}${total === 1 ? "issue" : "issues"}${s.window}`,
    tail,
    tone: missing > 0 ? "warm" : stale > 0 ? "hot" : "neutral",
  };
}

export function triageHeadline(d: TriageView): Headline {
  const s = scope(d.filter, "triage");
  if (d.total === 0) {
    const lead = s.narrowed
      ? `No ${s.area}bug reports${s.window}${s.q} are missing details`
      : "Every recent bug report has what support needs";
    return { lead, tail: null, tone: "neutral" };
  }
  return {
    lead: `${plural(d.total, `${s.area}bug report`)}${s.window} ${has(d.total, "is", "are")} missing details`,
    tail: d.missingAll > 0 ? `${d.missingAll} ${has(d.missingAll, "has", "have")} none of them` : null,
    tone: "warm",
  };
}

export function regressionsHeadline(d: RegressionsView): Headline {
  const top = d.rows.find((r) => r.flagged);
  if (d.flagged === 0 || !top) return { lead: "No version stands out", tail: null, tone: "neutral" };
  return {
    lead: `${plural(d.flagged, "version")} doubled ${has(d.flagged, "its", "their")} bug rate`,
    tail: `${top.area} ${top.line} at ${top.ratio}×`,
    tone: "hot",
  };
}

export function featureHeadline(d: FeatureRequestsView): Headline {
  const s = scope(d.filter, "feature-requests");
  // The tail names the most-asked request, which isn't always rank 1 (likes and recent asks also count).
  const most = Math.max(0, ...d.rows.map((r) => r.threadCount));
  if (d.repeated === 0 || most < 2) {
    const lead = s.narrowed ? `No ${s.area}request asked twice${s.window}${s.q}` : "No request asked twice yet";
    return { lead, tail: null, tone: "neutral" };
  }
  return {
    lead: `${plural(d.repeated, `${s.area}request`)} asked more than once${s.window}`,
    tail: `the most asked ${most} times`,
    tone: "warm",
  };
}

export function trendsHeadline(d: TrendsView): Headline {
  // Rows arrive new and rising first, busiest first, so the first one is the one to name.
  const rising = d.rows.filter((r) => r.status === "new" || r.status === "rising");
  const top = rising[0];
  if (!top) return { lead: "No area is rising this week", tail: null, tone: "neutral" };
  return {
    lead: `${rising.length} ${rising.length === 1 ? "area" : "areas"} rising this week`,
    // A percentage off a thin week the reader can't see is noise; below TREND_MIN say the counts instead.
    tail:
      top.status === "new"
        ? `${top.area}, new this week`
        : top.lastWeek < TREND_MIN
          ? `${top.area} up from ${top.lastWeek} to ${top.thisWeek}`
          : `${top.area} up ${top.changePct}%`,
    tone: "hot",
  };
}

/** One line for an index: the lead, then the tail after a middle dot. */
export function headlineText(h: { lead: string; tail: string | null }): string {
  return h.tail ? `${h.lead} · ${h.tail}` : h.lead;
}
