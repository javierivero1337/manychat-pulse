import type { Enrichment } from "../enrich/schema.js";
import type { Reason } from "../escalations/score.js";
import type { TriageField } from "../triage/rules.js";
import type { ClusterKind, IncidentRow, SourceState, Verdict } from "../store/types.js";
import type { FilterEcho } from "./filters.js";

export type { Enrichment, Reason, TriageField, Verdict };
export type { ClusterKind, SourceState, IncidentRow };
export type { FilterEcho, ListFilter, WindowKey } from "./filters.js";

/** Heat of a state, as the chips and headline tails use it. */
export type Tone = "hot" | "warm" | "cool" | "neutral";

export type ThreadView = {
  id: number;
  title: string;
  url: string;
  categoryId: number;
  category: string;
  createdAt: string;
  postsCount: number;
  hoursWithoutStaff: number | null;
  enrichment: Enrichment | null;
};

export type NowView = {
  generatedAt: string;
  sources: SourceState[];
  stats: { threads24h: number; waiting4h: number; activeIncidents: number; grokShare24h: number };
  topArea2h: { area: string; count: number } | null;
  volume: { hour: string; count: number }[];
  incidents: IncidentRow[];
  waiting: ThreadView[];
  /** Bursts of the last 48 h, newest first. */
  bursts: BurstView[];
  /** One line per module, in nav order, for "Across Pulse". */
  modules: ModuleView[];
};

/** A module's line on Now: its headline under the default filter. `error` when its read model threw. */
export type ModuleView = { path: string; label: string; headline: string; tone: Tone; error: boolean };

/**
 * A cluster that produced at least `BURST_MIN_THREADS` threads inside one window: the forum's view of an outage.
 * `leadMinutes` is set when a status incident matched (positive: the forum was first); `aheadMinutes` is set while
 * the burst is ongoing with no incident yet (minutes since it started).
 */
export type BurstView = {
  clusterId: number;
  title: string;
  area: string;
  threadCount: number;
  threadsInWindow: number;
  startedAt: string;
  detectedAt: string;
  endedAt: string | null;
  incident: { id: string; name: string; createdAt: string; shortlink: string } | null;
  leadMinutes: number | null;
  aheadMinutes: number | null;
  /** Up to 3 burst threads, oldest first. */
  samples: ThreadView[];
};

export type IncidentsView = { generatedAt: string; bursts: BurstView[]; quietIncidents: IncidentRow[] } & FilterEcho;

export type EscalationView = ThreadView & { score: number; reasons: Reason[] };
export type EscalationsView = { generatedAt: string; total: number; inOutage: number; threads: EscalationView[] } & FilterEcho;

export type ClusterView = {
  id: number;
  kind: ClusterKind;
  title: string;
  area: string;
  threadCount: number;
  createdAt: string;
  lastThreadAt: string;
  burst: BurstView | null;
  synth: SynthView | null;
  threads: ThreadView[];
};

export type CitedDocView = { title: string; url: string };

/** A cluster's Opus breakdown. `cited` for a missing verdict lists the closest pages that fall short. */
export type SynthView = {
  /** Which prompt wrote it: features get "Already possible" / "Not in the docs" wording. */
  kind: ClusterKind;
  label: string;
  summary: string;
  verdict: Verdict;
  reason: string;
  cited: CitedDocView[];
  article: string | null;
  reply: string;
  createdAt: string;
  threadCountAt: number;
};

export type DocsGapView = {
  clusterId: number;
  label: string;
  area: string;
  threadCount: number;
  lastThreadAt: string;
  verdict: Verdict;
  reason: string;
  cited: CitedDocView[];
  hasArticle: boolean;
  score: number;
};

export type DocsGapsView = {
  generatedAt: string;
  counts: { missing: number; stale: number; covered: number; pending: number };
  /** When the synth job last ran cleanly, and when the newest breakdown was written. */
  freshness: { synthOkAt: string | null; latestBreakdownAt: string | null };
  gaps: DocsGapView[];
} & FilterEcho;

export type PostView = { postNumber: number; author: string; isStaff: boolean; createdAt: string; text: string };

/** One thread for the detail sheet: the row plus its opening post and the first staff reply, if any. */
export type ThreadDetailView = {
  thread: ThreadView;
  firstPost: PostView | null;
  firstStaffReply: PostView | null;
};

export type HealthView = {
  ok: true;
  sources: SourceState[];
  counts: {
    threads: number;
    enriched: number;
    enrichFailed: number;
    docs: number;
    docChunks: number;
    incidents: number;
    clusters: number;
    clustered: number;
    synthesized: number;
    synthFailed: number;
    synthLastHour: number;
    backfilled: number;
  };
};

export type TriageThreadView = ThreadView & { missing: TriageField[]; reply: { markdown: string; cited: CitedDocView[] } };
export type TriageView = { generatedAt: string; total: number; missingAll: number; threads: TriageThreadView[] } & FilterEcho;

export type RegressionView = {
  area: string;
  major: number;
  line: string;
  previous: string | null;
  threads: number;
  previousThreads: number;
  rate: number;
  previousRate: number | null;
  ratio: number | null;
  flagged: boolean;
  firstSeenAt: string;
  samples: ThreadView[];
};
export type RegressionsView = { generatedAt: string; windowDays: number; flagged: number; unparsed: number; rows: RegressionView[] };

export type FeatureRequestView = {
  clusterId: number;
  label: string;
  labeled: boolean;
  area: string;
  threadCount: number;
  likes: number;
  recentThreads: number;
  lastThreadAt: string;
  verdict: "covered" | "missing" | null;
  score: number;
};
export type FeatureRequestsView = {
  generatedAt: string;
  total: number;
  repeated: number;
  historyFrom: string | null;
  backfillDone: boolean;
  rows: FeatureRequestView[];
} & FilterEcho;

export type TrendStatus = "new" | "rising" | "steady" | "falling";
export type TrendClusterView = { clusterId: number; label: string; thisWeek: number };
export type TrendAreaView = {
  area: string;
  status: TrendStatus;
  thisWeek: number;
  lastWeek: number;
  changePct: number | null;
  daily: { day: string; count: number }[];
  clusters: TrendClusterView[];
  moreClusters: TrendClusterView[];
};
export type TrendsView = { generatedAt: string; historyFrom: string | null; rows: TrendAreaView[]; quiet: string[] };
