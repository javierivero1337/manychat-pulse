import { countAreas, matchesQuery, PAGE_WINDOWS, WINDOW_MS, type ListFilter } from "../api/filters.js";
import { toThreadView } from "../api/now.js";
import type { BurstView, ClusterView, IncidentsView } from "../api/types.js";
import { BURST_MIN_THREADS, BURST_WINDOW_MIN, INCIDENT_MATCH_SLACK_MIN } from "../cluster/params.js";
import { clusterThreads, clustersOfKindActiveSince, getCluster } from "../store/clusters.js";
import { incidentsSince } from "../store/incidents.js";
import { threadById } from "../store/threads.js";
import type { ClusterRow, Db, IncidentRow } from "../store/types.js";
import { detectBurst } from "./bursts.js";
import { matchIncident } from "./match.js";
import { clusterLabel, synthView } from "../synth/view.js";

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

/** A burst plus the ids of the threads in it, so escalations can tell who is part of an outage. */
export type BurstWithMembers = { view: BurstView; memberIds: number[] };

function burstFor(
  db: Db,
  c: ClusterRow,
  sinceIso: string,
  incidents: IncidentRow[],
  forumBase: string,
  now: Date,
): BurstWithMembers | null {
  const nowIso = now.toISOString();
  // Only threads inside the window count: a 3-week-old cluster's first spike must not hide this week's.
  const members = clusterThreads(db, c.id).filter((t) => t.createdAt >= sinceIso);
  const burst = detectBurst(members.map((t) => t.createdAt), {
    minThreads: BURST_MIN_THREADS,
    windowMin: BURST_WINDOW_MIN,
    nowIso,
  });
  if (!burst) return null;
  const inBurst = members.filter((t) => t.createdAt >= burst.startedAt);
  const incident = matchIncident(burst, { area: c.area, titles: inBurst.map((t) => t.title) }, incidents, {
    slackMin: INCIDENT_MATCH_SLACK_MIN,
    nowIso,
  });
  const startMs = Date.parse(burst.startedAt);
  const title = clusterLabel(db, c.id, threadById(db, c.representativeThreadId)?.title ?? inBurst[0]!.title);
  return {
    memberIds: inBurst.map((t) => t.id),
    view: {
      clusterId: c.id,
      title,
      area: c.area,
      threadCount: c.threadCount,
      threadsInWindow: burst.threadsInWindow,
      startedAt: burst.startedAt,
      detectedAt: burst.detectedAt,
      endedAt: burst.endedAt,
      incident: incident
        ? { id: incident.id, name: incident.name, createdAt: incident.createdAt, shortlink: incident.shortlink }
        : null,
      leadMinutes: incident ? Math.round((Date.parse(incident.createdAt) - startMs) / MIN_MS) : null,
      aheadMinutes: !incident && burst.endedAt === null ? Math.round((now.getTime() - startMs) / MIN_MS) : null,
      samples: inBurst.slice(0, 3).map((t) => toThreadView(t, forumBase, now)),
    },
  };
}

/** Bursts of every cluster active since `sinceIso`, newest start first. */
export function burstsWithMembers(db: Db, forumBase: string, now: Date, sinceIso: string): BurstWithMembers[] {
  const incidents = incidentsSince(db, new Date(Date.parse(sinceIso) - INCIDENT_MATCH_SLACK_MIN * MIN_MS).toISOString());
  // Only issue clusters burst: a run of similar feature requests is not an outage.
  return clustersOfKindActiveSince(db, "issue", sinceIso)
    .map((c) => burstFor(db, c, sinceIso, incidents, forumBase, now))
    .filter((b): b is BurstWithMembers => b !== null)
    .sort((a, b) => b.view.startedAt.localeCompare(a.view.startedAt));
}

export function buildBursts(db: Db, forumBase: string, now: Date, sinceIso: string): BurstView[] {
  return burstsWithMembers(db, forumBase, now, sinceIso).map((b) => b.view);
}

/** The /incidents page: bursts of the filter's window, and the status incidents the forum stayed quiet about. */
export function buildIncidents(db: Db, forumBase: string, now: Date, filter: ListFilter): IncidentsView {
  const sinceIso = new Date(now.getTime() - WINDOW_MS[filter.window]).toISOString();
  const all = buildBursts(db, forumBase, now, sinceIso);
  // Quiet incidents ignore area and q, so "matched" is taken over every burst, not the filtered ones.
  const matched = new Set(all.map((b) => b.incident?.id).filter(Boolean));
  const quietIncidents = incidentsSince(db, sinceIso).filter((i) => i.createdAt >= sinceIso && !matched.has(i.id));
  const byQuery = all.filter((b) => matchesQuery(filter.q, [b.title]));
  const areaCounts = countAreas(byQuery, (b) => b.area);
  const bursts = filter.area ? byQuery.filter((b) => b.area === filter.area) : byQuery;
  return {
    generatedAt: now.toISOString(),
    bursts,
    quietIncidents,
    filter,
    windows: PAGE_WINDOWS.incidents,
    areaCounts,
  };
}

/** One cluster with every thread, oldest first, and its burst of the last 7 days if it had one. */
export function buildCluster(db: Db, forumBase: string, now: Date, id: number): ClusterView | null {
  const c = getCluster(db, id);
  if (!c) return null;
  const sinceIso = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const incidents = incidentsSince(db, new Date(Date.parse(sinceIso) - INCIDENT_MATCH_SLACK_MIN * MIN_MS).toISOString());
  const threads = clusterThreads(db, id);
  return {
    id: c.id,
    kind: c.kind,
    title: clusterLabel(db, c.id, threadById(db, c.representativeThreadId)?.title ?? threads[0]?.title ?? ""),
    area: c.area,
    threadCount: c.threadCount,
    createdAt: c.createdAt,
    lastThreadAt: c.lastThreadAt,
    burst: burstFor(db, c, sinceIso, incidents, forumBase, now)?.view ?? null,
    synth: synthView(db, c.id),
    threads: threads.map((t) => toThreadView(t, forumBase, now)),
  };
}
