// Seeds a Pulse db for the e2e run: a few threads (two waiting on staff), posts, enrichments, two incidents, a
// clustered burst of four threads that the status page posted 36 min late, a recurring Plugins issue with an Opus
// breakdown (written directly, no gateway) citing two docs pages, a flagging Agent version pair, a feature request with its write-up, a week-before for Trends, and fresh source states, all relative to now. Usage: tsx test/fixtures/e2e/seed.ts <db file>
import { rmSync } from "node:fs";
import { openDb } from "../../../src/store/db.js";
import { assignClusters } from "../../../src/cluster/assign.js";
import { CLUSTER_MAX_DISTANCE } from "../../../src/cluster/params.js";
import { upsertDoc } from "../../../src/store/docs.js";
import { saveEmbedding, saveEnrichment } from "../../../src/store/enrichments.js";
import { saveSynth } from "../../../src/store/synth.js";
import { FEATURE_PROMPT_VERSION, SYNTH_PROMPT_VERSION } from "../../../src/synth/schema.js";
import { setBackfill } from "../../../src/store/backfill.js";
import { upsertIncident } from "../../../src/store/incidents.js";
import { markOk } from "../../../src/store/sourceState.js";
import { upsertPosts, upsertThread } from "../../../src/store/threads.js";
import type { Enrichment } from "../../../src/enrich/schema.js";

const file = process.argv[2];
if (!file) throw new Error("usage: seed.ts <db file>");
for (const f of [file, `${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });

const db = openDb(file);
const now = Date.now();
const at = (h: number) => new Date(now - h * 3_600_000).toISOString();

const threads: { id: number; title: string; hours: number; staff: boolean; e: Enrichment }[] = [
  {
    id: 9001, title: "Grok Bot computer frozen for 26+ hours, all bots down (ticket T-I8096)", hours: 27, staff: false,
    e: { kind: "bug", area: "Grok Bot", appVersion: null, os: "mac", model: null, hasRequestId: false, ticketIds: ["T-I8096"], sentiment: -2, summary: "Every bot on the computer times out since yesterday." },
  },
  {
    id: 9002, title: "Cursor completely broken after trying to update", hours: 6, staff: false,
    e: { kind: "bug", area: "Install & update", appVersion: "2.4.1", os: "windows", model: null, hasRequestId: false, ticketIds: [], sentiment: -1, summary: "The app won't start after an update on Windows." },
  },
  {
    id: 9003, title: "Agent chat shows the same assistant message twice", hours: 3, staff: true,
    e: { kind: "bug", area: "Agent", appVersion: "2.4.1", os: "mac", model: null, hasRequestId: true, ticketIds: [], sentiment: 0, summary: "Assistant replies appear twice in the chat." },
  },
];

for (const t of threads) {
  const created = at(t.hours);
  upsertThread(db, {
    id: t.id, categoryId: 6, title: t.title, slug: `seed-${t.id}`, createdAt: created, lastPostedAt: at(t.hours / 2),
    postsCount: t.staff ? 2 : 1, likeCount: 0, views: 20, hasAcceptedAnswer: false, fetchedAt: at(0),
    // A defined firstStaffReplyAt makes this a detail upsert (sets has_staff_reply and the detail columns).
    firstStaffReplyAt: t.staff ? at(t.hours - 1) : null,
  });
  const posts = [{ id: t.id * 10 + 1, threadId: t.id, postNumber: 1, author: "reporter", isStaff: false, createdAt: created, text: `${t.e.summary} Steps to reproduce follow.` }];
  if (t.staff) posts.push({ id: t.id * 10 + 2, threadId: t.id, postNumber: 2, author: "staffer", isStaff: true, createdAt: at(t.hours - 1), text: "Thanks, we're looking into it." });
  upsertPosts(db, posts);
  saveEnrichment(db, t.id, t.e, "e1");
}

upsertIncident(db, {
  id: "seed-incident", name: "Elevated errors for Grok Bot computers", impact: "major", status: "resolved",
  createdAt: at(26), resolvedAt: at(24), updates: [], shortlink: "https://status.cursor.com",
});

// The burst: four near-duplicate Grok Bot threads 10 to 9 h ago (ended, so Now's headline stays on volume), with
// deterministic unit vectors well inside CLUSTER_MAX_DISTANCE of each other. No gateway involved.
const burstHours = [10, 9.8, 9.5, 9];
burstHours.forEach((h, i) => {
  const id = 9101 + i;
  upsertThread(db, {
    id, categoryId: 6, title: `Grok Bot computer unresponsive, shell and file reads hang (${i + 1})`, slug: `seed-${id}`,
    createdAt: at(h), lastPostedAt: at(h - 0.2), postsCount: 1, likeCount: 0, views: 10, hasAcceptedAnswer: false,
    // Staff replied to these, so they stay off Now's waiting list and the seeded waiting rows keep their place.
    fetchedAt: at(0), firstStaffReplyAt: at(h - 0.5),
  });
  upsertPosts(db, [
    { id: id * 10 + 1, threadId: id, postNumber: 1, author: "reporter", isStaff: false, createdAt: at(h), text: "Every command on the bot computer times out." },
    { id: id * 10 + 2, threadId: id, postNumber: 2, author: "staffer", isStaff: true, createdAt: at(h - 0.5), text: "We're on it." },
  ]);
  saveEnrichment(db, id, {
    kind: "bug", area: "Grok Bot", appVersion: null, os: "mac", model: null, hasRequestId: false,
    ticketIds: i === 0 ? ["T-I46083"] : [], sentiment: -1, summary: "The bot computer stopped answering commands.",
  }, "e1");
  const v = new Float32Array(1024);
  v[0] = 1;
  v[1] = i * 0.05;
  const n = Math.hypot(1, i * 0.05);
  saveEmbedding(db, id, v.map((x) => x / n));
});
upsertIncident(db, {
  id: "seed-burst-incident", name: "Delayed responses in Grok Bot", impact: "minor", status: "resolved",
  createdAt: at(10 - 36 / 60), resolvedAt: at(8), updates: [], shortlink: "https://status.cursor.com",
});

// The recurring issue: two Plugins threads 30 and 20 h ago on their own axis, both answered by staff.
[30, 20].forEach((h, i) => {
  const id = 9201 + i;
  upsertThread(db, {
    id, categoryId: 6, title: `Can't publish a new plugin version (${i + 1})`, slug: `seed-${id}`, createdAt: at(h),
    lastPostedAt: at(h - 1), postsCount: 2, likeCount: 0, views: 10, hasAcceptedAnswer: false, fetchedAt: at(0),
    firstStaffReplyAt: at(h - 1),
  });
  upsertPosts(db, [
    { id: id * 10 + 1, threadId: id, postNumber: 1, author: "author", isStaff: false, createdAt: at(h), text: "Where do I upload a new version?" },
    { id: id * 10 + 2, threadId: id, postNumber: 2, author: "staffer", isStaff: true, createdAt: at(h - 1), text: "From the marketplace dashboard." },
  ]);
  saveEnrichment(db, id, {
    kind: "question", area: "Plugins", appVersion: null, os: null, model: null, hasRequestId: false, ticketIds: [],
    sentiment: 0, summary: "A plugin author can't find how to publish an update.",
  }, "e1");
  const v = new Float32Array(1024);
  v[2] = 1;
  v[3] = i * 0.05;
  const n = Math.hypot(1, i * 0.05);
  saveEmbedding(db, id, v.map((x) => x / n));
});
// Regressions: Agent 3.27 (4 reports over the last ~3.3 days) against 3.26 (3 in the ~6.7 days before), so 3.27 flags
// at about 2.7×. All older than 48 h and answered by staff, so Now, Escalations' outage row and Triage stay as they were.
[["3.27.2", 50], ["3.27.4", 60], ["3.27.4", 70], ["3.27.1", 80], ["3.26.3", 120], ["3.26.1", 180], ["3.26.0", 240]].forEach(([version, h], i) => {
  const id = 9301 + i;
  const hours = h as number;
  upsertThread(db, {
    id, categoryId: 6, title: `Agent stops mid-edit on ${version} (${i + 1})`, slug: `seed-${id}`, createdAt: at(hours),
    lastPostedAt: at(hours - 1), postsCount: 2, likeCount: 0, views: 10, hasAcceptedAnswer: false, fetchedAt: at(0),
    firstStaffReplyAt: at(hours - 1),
  });
  saveEnrichment(db, id, {
    kind: "bug", area: "Agent", appVersion: version as string, os: "mac", model: null, hasRequestId: true, ticketIds: [],
    sentiment: -1, summary: "The agent stops halfway through an edit.",
  }, "e1");
});

// A feature request asked twice, 20 and 15 days ago, on its own axis. Its write-up says it's already possible.
[20, 15].forEach((d, i) => {
  const id = 9401 + i;
  upsertThread(db, {
    id, categoryId: 5, title: `Let plugins ship beta channels (${i + 1})`, slug: `seed-${id}`, createdAt: at(d * 24),
    lastPostedAt: at(d * 24 - 1), postsCount: 1, likeCount: 12, views: 40, hasAcceptedAnswer: false, fetchedAt: at(0),
  });
  saveEnrichment(db, id, {
    kind: "feature", area: "Plugins", appVersion: null, os: null, model: null, hasRequestId: false, ticketIds: [],
    sentiment: 0, summary: "A plugin author wants to ship a beta version to some users first.",
  }, "e1");
  const v = new Float32Array(1024);
  v[4] = 1;
  v[5] = i * 0.05;
  const n = Math.hypot(1, i * 0.05);
  saveEmbedding(db, id, v.map((x) => x / n));
});
setBackfill(db, 5, 3, at(1));

// Trends' week before: Grok Bot 2 (so its 5 this week read as rising) and Agent 3 (6 vs 5, steady), 8 to 12 days old.
// Answered, no version and no vectors, so Escalations, Triage, Regressions, clusters and Now don't see them.
([["Grok Bot", 9], ["Grok Bot", 11], ["Agent", 8], ["Agent", 9], ["Agent", 12]] as const).forEach(([area, d], i) => {
  const id = 9501 + i;
  upsertThread(db, {
    id, categoryId: 6, title: `${area} report from last week (${i + 1})`, slug: `seed-${id}`, createdAt: at(d * 24),
    lastPostedAt: at(d * 24 - 1), postsCount: 2, likeCount: 0, views: 10, hasAcceptedAnswer: false, fetchedAt: at(0),
    firstStaffReplyAt: at(d * 24 - 1),
  });
  saveEnrichment(db, id, {
    kind: "bug", area, appVersion: null, os: "mac", model: null, hasRequestId: true, ticketIds: [], sentiment: 0,
    summary: "A report from the week before.",
  }, "e1");
});
// Support history reaches two weeks back, so Trends doesn't show its "still loading" line.
for (const c of [6, 8, 17, 21]) setBackfill(db, c, 2, at(1));

assignClusters(db, { limit: 100, maxDistance: CLUSTER_MAX_DISTANCE, openDays: 14, nowIso: at(0) });

for (const [path, title] of [["/docs/plugins/overview.md", "Plugins"], ["/docs/plugins/marketplace.md", "Marketplace"]]) {
  upsertDoc(db, { path: path!, title: title!, section: "docs", markdown: `# ${title}`, hash: "seed", fetchedAt: at(0) });
}
const pluginCluster = (db.prepare("SELECT cluster_id AS id FROM cluster_members WHERE thread_id = 9201").get() as { id: number }).id;
saveSynth(db, {
  clusterId: pluginCluster, promptVersion: SYNTH_PROMPT_VERSION, status: "ok", threadCountAt: 2,
  label: "Plugin authors can't find how to publish an update",
  summary: "Two plugin authors asked where to upload a new version. Staff pointed both to the marketplace dashboard.",
  verdict: "missing", reason: "The plugins pages cover building and listing a plugin, not shipping an update.",
  citedPaths: ["/docs/plugins/overview.md", "/docs/plugins/marketplace.md"],
  article: "# Publish a new version of your plugin\n\nOpen the marketplace dashboard and upload the new build.",
  reply: "Thanks for asking. New versions go up from the marketplace dashboard.", error: null, attemptedAt: at(0),
});

const featureCluster = (db.prepare("SELECT cluster_id AS id FROM cluster_members WHERE thread_id = 9401").get() as { id: number }).id;
saveSynth(db, {
  clusterId: featureCluster, promptVersion: FEATURE_PROMPT_VERSION, status: "ok", threadCountAt: 2,
  label: "Beta release channels for plugins",
  summary: "Plugin authors want to ship a beta version to some users before everyone gets it.",
  verdict: "covered", reason: "The marketplace page describes pre-release versions.",
  citedPaths: ["/docs/plugins/marketplace.md"], article: null,
  reply: "You can already publish a pre-release version from the marketplace dashboard.", error: null, attemptedAt: at(0),
});

for (const s of ["forum", "status", "docs", "cluster", "docindex", "synth", "backfill"] as const) markOk(db, s, at(0));
db.close();
console.log(`seeded ${file}`);
