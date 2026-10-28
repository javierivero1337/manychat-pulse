import type { BurstView, ClusterView, DocsGapView, IncidentRow, RegressionView, ModuleView, ThreadView, TrendAreaView } from "@api/types";

// Sample data for /design only. Titles echo the kind of threads the forum gets; numbers are illustrative.
const HOUR_MS = 3_600_000;
export const SAMPLE_NOW = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS + 40 * 60_000);
const hoursAgo = (h: number) => new Date(SAMPLE_NOW.getTime() - h * HOUR_MS).toISOString();

const SHAPE = [2, 1, 1, 0, 1, 2, 3, 4, 3, 5, 4, 3, 2, 3, 2, 1, 1, 0, 0, 1, 2, 3, 4, 2, 3, 2, 4, 3, 5, 9, 12, 8, 6, 4, 3, 2, 2, 1, 1, 2, 3, 2, 4, 3, 2, 3, 2, 1];
const firstHour = Math.floor(SAMPLE_NOW.getTime() / HOUR_MS) * HOUR_MS - 47 * HOUR_MS;
export const SAMPLE_VOLUME = SHAPE.map((count, i) => ({ hour: new Date(firstHour + i * HOUR_MS).toISOString(), count }));

export const SAMPLE_INCIDENTS: IncidentRow[] = [
  {
    id: "sample-1",
    name: "Elevated errors for Grok Bot computers",
    impact: "major",
    status: "resolved",
    createdAt: new Date(firstHour + 29 * HOUR_MS + 20 * 60_000).toISOString(),
    resolvedAt: new Date(firstHour + 32 * HOUR_MS + 5 * 60_000).toISOString(),
    updates: [],
    shortlink: "https://status.cursor.com",
  },
  {
    id: "sample-2",
    name: "Slow responses from cloud agents",
    impact: "minor",
    status: "monitoring",
    createdAt: hoursAgo(2.5),
    resolvedAt: null,
    updates: [],
    shortlink: "https://status.cursor.com",
  },
];

const base = { url: "https://forum.cursor.com", categoryId: 6, category: "Bug reports", postsCount: 3 };

export const SAMPLE_THREADS: ThreadView[] = [
  {
    ...base,
    id: 1,
    title: "Grok Bot computer frozen for 26+ hours, all bots down (ticket T-I8096)",
    createdAt: hoursAgo(27),
    hoursWithoutStaff: 27,
    enrichment: {
      kind: "bug", area: "Grok Bot", appVersion: null, os: "mac", model: null, hasRequestId: false,
      ticketIds: ["T-I8096"], sentiment: -2,
      summary: "Every bot on the user's Grok Bot computer has timed out since yesterday; support ticket open, no reply.",
    },
  },
  {
    ...base,
    id: 2,
    title: "Cursor completely broken after trying to update",
    createdAt: hoursAgo(6.2),
    hoursWithoutStaff: 6.2,
    enrichment: {
      kind: "bug", area: "Install & update", appVersion: "2.4.1", os: "windows", model: null, hasRequestId: false,
      ticketIds: [], sentiment: -1,
      summary: "The app won't start after an update on Windows; reinstalling didn't help.",
    },
  },
  {
    ...base,
    id: 3,
    categoryId: 8,
    category: "Help",
    title: "How do we publish a plugin update?",
    createdAt: hoursAgo(4.4),
    hoursWithoutStaff: 4.4,
    enrichment: {
      kind: "question", area: "Plugins", appVersion: null, os: null, model: null, hasRequestId: false,
      ticketIds: [], sentiment: 0,
      summary: "A plugin author asks how to ship a new version to existing installs.",
    },
  },
];

export const SAMPLE_UNENRICHED: ThreadView = {
  ...base,
  id: 4,
  title: "Error en volver a checkpoint",
  createdAt: hoursAgo(0.5),
  hoursWithoutStaff: null,
  enrichment: null,
};

export const SAMPLE_DRAFT = `Thanks for the report, and sorry it's been down this long.

This matches the **Grok Bot computers** incident from yesterday, which is now resolved. If your bots are still timing out, reply here with:

- the request ID shown under a failed command
- the time it last worked

Your ticket \`T-I8096\` is linked so support sees this thread.`;

const at = (hourIndex: number, min = 0) => new Date(firstHour + hourIndex * HOUR_MS + min * 60_000).toISOString();

const burst = (over: Partial<BurstView> & Pick<BurstView, "clusterId" | "startedAt">): BurstView => ({
  title: "Grok Bot computer frozen, all commands time out",
  area: "Grok Bot",
  threadCount: 14,
  threadsInWindow: 9,
  detectedAt: over.startedAt,
  endedAt: null,
  incident: null,
  leadMinutes: null,
  aheadMinutes: null,
  samples: SAMPLE_THREADS.slice(0, 3),
  ...over,
});

/** Forum first, matched to sample-1 40 minutes later. */
export const SAMPLE_BURST_MATCHED = burst({
  clusterId: 1,
  startedAt: at(28, 40),
  endedAt: at(31, 10),
  incident: { id: "sample-1", name: SAMPLE_INCIDENTS[0].name, createdAt: SAMPLE_INCIDENTS[0].createdAt, shortlink: "https://status.cursor.com" },
  leadMinutes: 40,
});

/** Live, nothing on the status page yet. */
export const SAMPLE_BURST_AHEAD = burst({
  clusterId: 2,
  title: "Tab completions stop after the 2.4.1 update",
  area: "Tab",
  threadCount: 5,
  threadsInWindow: 5,
  startedAt: hoursAgo(1.2),
  aheadMinutes: 72,
});

/** Over, and the status page never posted it. */
export const SAMPLE_BURST_NEVER = burst({
  clusterId: 3,
  title: "Usage meter jumps after a plan change",
  area: "Billing",
  threadCount: 4,
  threadsInWindow: 4,
  startedAt: at(8, 15),
  endedAt: at(9, 50),
});

const RECOVERY = { title: "Grok Bot computer", url: "https://cursor.com/help/grok-bot/computer-recovery" };

export const SAMPLE_GAPS: DocsGapView[] = [
  {
    clusterId: 1, label: "Grok Bot computer stuck: commands time out or browser tools blocked", area: "Grok Bot", threadCount: 15,
    lastThreadAt: new Date(SAMPLE_NOW.getTime() - 9 * HOUR_MS).toISOString(), verdict: "missing",
    reason: "The recovery page covers Reconnecting and Reset, not a host service that never started or the saved-credential error.",
    cited: [RECOVERY], hasArticle: true, score: 14.2,
  },
  {
    clusterId: 2, label: "Bot titles merged into names, title edits reverted", area: "Grok Bot", threadCount: 2,
    lastThreadAt: new Date(SAMPLE_NOW.getTime() - 23 * HOUR_MS).toISOString(), verdict: "stale",
    reason: "The edit page still says a Bot has its own label; staff say titles are being retired.",
    cited: [{ title: "Change a Bot's name, picture, and what it does", url: "https://cursor.com/help/grok-bot/edit-bot" }], hasArticle: true, score: 1.8,
  },
  {
    clusterId: 3, label: "Computer shows Reconnecting after sleep", area: "Grok Bot", threadCount: 3,
    lastThreadAt: new Date(SAMPLE_NOW.getTime() - 30 * HOUR_MS).toISOString(), verdict: "covered",
    reason: "The recovery page walks through Retry, Update and Recover for exactly this state.",
    cited: [RECOVERY], hasArticle: false, score: 2.6,
  },
];

export const SAMPLE_CLUSTER: ClusterView = {
  id: 1, kind: "issue", title: SAMPLE_GAPS[0]!.label, area: "Grok Bot", threadCount: 15, createdAt: SAMPLE_INCIDENTS[0]!.createdAt,
  lastThreadAt: SAMPLE_GAPS[0]!.lastThreadAt, burst: null, threads: [],
  synth: {
    kind: "issue",
    label: SAMPLE_GAPS[0]!.label,
    summary: "Since Oct 23, shared Grok Bot computers stay unusable for days: commands hang about 14 minutes or browser tools fail with a saved-credential error. Update and Reset didn't help. Staff fixed several accounts by moving them to a working computer.",
    verdict: "missing", reason: SAMPLE_GAPS[0]!.reason, cited: [RECOVERY],
    article: "# Grok Bot computer won't respond\n\nSome computers get stuck: commands time out, or browser tools fail with a saved-credential error.\n\n## What to try\n\n1. Check status.cursor.com.\n2. Quit and reopen Grok Bot.\n3. If it's still stuck, contact support instead of resetting again.",
    reply: SAMPLE_DRAFT, createdAt: SAMPLE_GAPS[0]!.lastThreadAt, threadCountAt: 15,
  },
};

/** Regression pairs as the Regressions page shows them: flagged, calm, and a line with nothing to compare. */
export const SAMPLE_REGRESSIONS: RegressionView[] = [
  {
    area: "Agent", major: 3, line: "3.27", previous: "3.26", threads: 14, previousThreads: 9, rate: 1.4, previousRate: 0.4,
    ratio: 3.5, flagged: true, firstSeenAt: SAMPLE_THREADS[0]!.createdAt, samples: SAMPLE_THREADS.slice(0, 2),
  },
  {
    area: "Tab", major: 3, line: "3.27", previous: "3.26", threads: 4, previousThreads: 6, rate: 0.4, previousRate: 0.3,
    ratio: 1.3, flagged: false, firstSeenAt: SAMPLE_THREADS[1]!.createdAt, samples: SAMPLE_THREADS.slice(1, 2),
  },
  {
    area: "Grok Bot", major: 1, line: "1.18", previous: null, threads: 5, previousThreads: 0, rate: 0.5, previousRate: null,
    ratio: null, flagged: false, firstSeenAt: SAMPLE_THREADS[2]!.createdAt, samples: SAMPLE_THREADS.slice(2, 3),
  },
];

const DAY_MS = 86_400_000;
const days = (counts: number[]) =>
  counts.map((count, i) => ({ day: new Date(Date.now() - (counts.length - 1 - i) * DAY_MS).toISOString().slice(0, 10), count }));

export const SAMPLE_TRENDS: TrendAreaView[] = [
  {
    area: "Grok Bot", status: "rising", thisWeek: 42, lastWeek: 24, changePct: 75,
    daily: days([3, 4, 2, 5, 3, 4, 3, 4, 6, 5, 7, 9, 6, 5]),
    clusters: [
      { clusterId: 1, label: "Grok Bot computers frozen, commands time out", thisWeek: 14 },
      { clusterId: 2, label: "Reset does nothing on a stuck computer", thisWeek: 6 },
      { clusterId: 3, label: "Routines skipped after update", thisWeek: 4 },
    ],
    moreClusters: [{ clusterId: 4, label: "Shared computer shows another user's files", thisWeek: 2 }],
  },
  {
    area: "Bugbot", status: "new", thisWeek: 6, lastWeek: 0, changePct: null,
    daily: days([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 1, 1, 1]),
    clusters: [{ clusterId: 5, label: "Bugbot comments on unchanged lines", thisWeek: 3 }],
    moreClusters: [],
  },
  {
    area: "Agent", status: "steady", thisWeek: 14, lastWeek: 12, changePct: 17,
    daily: days([2, 1, 2, 2, 1, 2, 2, 2, 2, 1, 3, 2, 2, 2]),
    clusters: [],
    moreClusters: [],
  },
  {
    area: "Tab", status: "falling", thisWeek: 3, lastWeek: 9, changePct: -67,
    daily: days([1, 2, 1, 2, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0]),
    clusters: [{ clusterId: 6, label: "Tab completions stop after an hour", thisWeek: 2 }],
    moreClusters: [],
  },
];

export const SAMPLE_MODULES: ModuleView[] = [
  { path: "/incidents", label: "Incidents", headline: "2 bursts in 7 days · 1 hit the forum before the status page", tone: "hot", error: false },
  { path: "/escalations", label: "Escalations", headline: "56 open support threads, ranked · 5 are part of an outage", tone: "hot", error: false },
  { path: "/docs-gaps", label: "Docs gaps", headline: "12 recurring issues · 4 have no help article", tone: "warm", error: false },
  { path: "/triage", label: "Triage", headline: "9 bug reports are missing details · 4 have none of them", tone: "warm", error: false },
  { path: "/regressions", label: "Regressions", headline: "No version stands out", tone: "neutral", error: false },
  { path: "/feature-requests", label: "Feature requests", headline: "7 requests asked more than once · the most asked 5 times", tone: "warm", error: false },
  { path: "/trends", label: "Trends", headline: "Unavailable right now", tone: "neutral", error: true },
];
