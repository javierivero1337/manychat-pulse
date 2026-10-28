import type { IncidentRow, ThreadView } from "@api/types";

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
