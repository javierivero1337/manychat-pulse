// Seeds a Pulse db for the e2e run: a few threads (two waiting on staff), posts, enrichments, two incidents, a
// clustered burst of four threads that the status page posted 36 min late, and fresh source states, all relative to now. Usage: tsx test/fixtures/e2e/seed.ts <db file>
import { rmSync } from "node:fs";
import { openDb } from "../../../src/store/db.js";
import { assignClusters } from "../../../src/cluster/assign.js";
import { CLUSTER_MAX_DISTANCE } from "../../../src/cluster/params.js";
import { saveEmbedding, saveEnrichment } from "../../../src/store/enrichments.js";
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
assignClusters(db, { limit: 100, maxDistance: CLUSTER_MAX_DISTANCE, openDays: 14, nowIso: at(0) });

for (const s of ["forum", "status", "docs", "cluster"] as const) markOk(db, s, at(0));
db.close();
console.log(`seeded ${file}`);
