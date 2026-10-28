# Cursor Pulse · Phase 2: Clustering, Incidents, Escalations

## Spec

**Goal:** group similar forum threads into clusters, detect bursts and match them to status-page incidents (with how many minutes the forum was ahead), and rank the threads that most need a staff reply, all live on Now, `/incidents` and `/escalations`.

**Why:** phase 1 shows volume and who's waiting, but not the product's core claim: "this outage showed up in the forum N minutes before the status page." Outages land as 5–15 duplicate threads that nobody links together or to status.cursor.com. And "waiting on staff" today is just a list sorted by age, with no sense of who is escalating (ticket IDs, frustration, part of an outage). Phase 2 makes both visible. It adds no Opus spend: clustering runs on the embeddings phase 1 already computes. Cluster labels written by a model arrive with synth in phase 3; until then a cluster is titled by its most central thread.

**Design:**

*Clustering (worker job `cluster`, every 60 s, no LLM).*
- Input: enriched threads that have a vector in `vec_threads` and no row in `cluster_members`, oldest first, 200 per run.
- For each one, find the nearest open cluster centroid in `vec_clusters` (vec0 KNN, L2 distance; the voyage vectors are unit length, so L2 tracks cosine).
- If the nearest distance is at most `CLUSTER_MAX_DISTANCE`, join that cluster. Otherwise create a new cluster seeded by this thread.
- Joining updates the centroid as the running mean of member vectors, renormalized to unit length. It also updates `thread_count` and `last_thread_at`, and re-picks the representative thread (the member nearest the new centroid).
- A cluster is open while its `last_thread_at` is within `CLUSTER_OPEN_DAYS` (14). Each run closes clusters that have gone quiet. A closed cluster never takes new members.
- `CLUSTER_MAX_DISTANCE` is calibrated in Task 3 on real data. The starting value is 0.62, about cosine 0.81.
- Assignment is deterministic and idempotent: a thread is assigned once. Re-clustering from scratch is a CLI command (`pulse cluster --rebuild`) that drops both cluster tables and replays.

*Bursts and incident matching (read model, computed per request from SQL, no LLM).*
- Burst: a cluster with at least `BURST_MIN_THREADS` (4) member threads created within some `BURST_WINDOW_MIN` (120) minute window.
  - `startedAt`: the first thread of the earliest qualifying window.
  - `detectedAt`: when the 4th thread landed.
  - `endedAt`: the last member's `createdAt`, set once no member has arrived for a full window. Until then the burst is ongoing.
- A burst matches a status incident when both conditions hold:
  - **Time:** the incident's `createdAt` is within 120 min before `startedAt` and 120 min after `endedAt` (or after now, while ongoing).
  - **Text:** the incident's name or update bodies share at least one significant token with the member titles (after stopwords and generic outage words like "error", "issue", "degraded", "elevated", "cursor"), or contain a keyword of the cluster's area (`AREA_KEYWORDS`, e.g. Grok Bot → "grok").
  - If several incidents qualify, the one created earliest wins.
- Lead time is the incident's `createdAt` minus the burst's `startedAt`, in whole minutes; a positive value means the forum was first. A live burst with no matching incident is "ahead of status page" by now − `startedAt`. A burst that ended with no incident is "never on the status page".
- Status incidents in the window with no matching burst are listed as "quiet in the forum".

*Escalations (read model).*
- Candidates: threads in the support categories (`SUPPORT_CATEGORY_IDS`), created in the last 7 days, no accepted answer, and enriched.
- Score is the sum of these parts, each part adding one reason chip:
  - **No staff reply:** `min(hours / 24, 3) × 2`, so up to 6. Chip "No staff reply · 27h", hot at 24 h or more, otherwise warm. Threads under 4 h get no points.
  - **Ticket:** +3 when the thread has a ticket ID. Chip with the ID, warm.
  - **Sentiment:** +2 at sentiment −2 (chip "Frustrated", hot), +1 at −1 (chip "Unhappy", neutral).
  - **Busy, no answer:** +1 when `postsCount ≥ 4` and there is no staff reply. Chip "N replies, no answer", neutral.
  - **Outage:** +2 when the thread belongs to a burst that is live or ended in the last 24 h. Chip "Part of an outage", hot.
- Threads with a score of 0 are left out. The list is sorted by score, then by oldest first. The reasons display in the order above.

*API (read-only, cache 30 s like the rest).*
- `GET /api/incidents`: bursts from the last 7 days, newest first, plus the quiet incidents.
- `GET /api/escalations`: the top 50.
- `GET /api/clusters/:id`: one cluster and its threads.
- `GET /api/now`: gains `bursts` for the last 48 h.

*Web.*
- **Now:** the headline leads with a live burst when there is one, e.g. "Grok Bot computer frozen: 9 threads in 2 h". The tail is then "· 38 min ahead of status page" (hot) or "· on the status page" (neutral).
- **Timeline (the contract's signature move):** draws a lead-time bracket from the burst start to the incident's creation, labeled "38 min ahead of status page". A burst with no incident gets an open bracket to now.
- **`/incidents`:** one `ClusterCard` per burst. Each card shows lead time or "ahead" as a chip, the matched incident linked, and three sample threads. Clicking a card opens a cluster sheet listing every thread (each opens the thread sheet). Quiet incidents follow in a short list.
- **`/escalations`:** `ThreadRow`s whose chips are the score reasons, plus a one-sentence summary ("12 threads need a staff reply; 3 are part of an outage"). Rows open the existing `DetailSheet`.
- Both modules drop their "soon" badge.

*Errors:*
- The `cluster` job records `source_state` like the other jobs (`SourceName` gains `"cluster"`, which the staleness check ignores).
- A thread without a vector waits.
- A failing cluster run leaves enrichment and the sources untouched.
- Every read model returns empty arrays rather than failing when there's no data.

**Out of scope:**
- Model-written cluster labels and summaries, and Opus synth (phase 3).
- Docs gaps (phase 3).
- Triage, regressions, feature requests and history backfill (phase 4).
- Merging or splitting existing clusters.
- Notifications or alerts of any kind.

**Done when:**
- On prod, `/incidents` lists the bursts of the last 7 days. Each is marked matched (with lead time), ahead of the status page, or never on it, and the matched incident links to status.cursor.com.
- When a burst exists in the last 48 h, Now's timeline shows the lead-time bracket.
- `/escalations` lists ranked threads, each with the reason chips that produced its score. The top of the list holds threads with ticket IDs or long waits, not just the oldest.
- `/api/health` counts `clusters` and `clustered`. Every enriched thread with a vector is clustered within 2 minutes.
- Gateway usage for `cursor-pulse` shows no `cursor-pulse-best` calls (phase 2 adds no Opus).
- `npm test` and `npm run e2e` pass.

## Plan

**Style:** no code. Signatures yes, bodies no.
**Test command:** `npm test` (Vitest, root + `web`), `npm run typecheck`, `npm run e2e` (Playwright)
**Constraints:**
- Everything from the phase-1 plan's Constraints still holds: Node 24, ESM with `.js` suffixes, TS strict, env read only in `src/config.ts`, ISO-8601 UTC text times, injectable external calls, and no gateway call from a request handler.
- Phase 2 makes no LLM calls at all. Clustering uses the vectors already in `vec_threads`.
- Tunables are named constants in `src/cluster/params.ts`, not env vars: `CLUSTER_MAX_DISTANCE`, `CLUSTER_OPEN_DAYS = 14`, `CLUSTER_BATCH = 200`, `BURST_MIN_THREADS = 4`, `BURST_WINDOW_MIN = 120`, `INCIDENT_MATCH_SLACK_MIN = 120`, `ESCALATION_DAYS = 7`.
- Migrations: append version 2 to `src/store/migrations.ts`; never edit version 1.
- vec0: KNN is `WHERE embedding MATCH ? AND k = ?` ordered by `distance`. Rowids are bound as BigInt, as `saveEmbedding` does. vec0 has no upsert, so delete then insert.
- Web follows the shipped world: `web/DESIGN.md`, `web/PRODUCT.md`, and the direction contract in `web/.impeccable/surfaces/src-pages-now-tsx.md`. Every new UI task runs the `impeccable` skill in Operate mode before editing.
- Work on branch `phase-2`. `main` deploys to prod on push; pushing is asked for at the end.

### Interfaces

Store (`src/store/`)
- Migration 2 `clusters`:
  - `clusters(id INTEGER PK AUTOINCREMENT, area TEXT NOT NULL, created_at TEXT NOT NULL, last_thread_at TEXT NOT NULL, thread_count INTEGER NOT NULL, representative_thread_id INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('open','closed')))`
  - `cluster_members(thread_id INTEGER PK REFERENCES threads(id), cluster_id INTEGER NOT NULL REFERENCES clusters(id), distance REAL NOT NULL, assigned_at TEXT NOT NULL)` plus index `cluster_members_cluster(cluster_id)`
  - `vec_clusters` (vec0, `embedding float[${dims}]`, rowid = cluster id)
- `src/store/types.ts`:
  - `SourceName` gains `"cluster"`
  - `type ClusterRow = { id: number; area: string; createdAt: string; lastThreadAt: string; threadCount: number; representativeThreadId: number; status: "open" | "closed" }`
  - `type Unclustered = { threadId: number; createdAt: string; area: string; embedding: Float32Array }`
- `src/store/clusters.ts`:
  - `unclusteredThreads(db, limit: number): Unclustered[]` (oldest first)
  - `nearestOpenClusters(db, v: Float32Array, k: number): { clusterId: number; distance: number }[]`
  - `createCluster(db, t: Unclustered, nowIso: string): number`
  - `joinCluster(db, clusterId: number, t: Unclustered, distance: number, nowIso: string): void`
  - `closeQuietClusters(db, beforeIso: string): number`
  - `getCluster(db, id: number): ClusterRow | null`
  - `clusterThreads(db, clusterId: number): ThreadRecord[]` (oldest first)
  - `clustersActiveSince(db, sinceIso: string): ClusterRow[]`
  - `clusterIdsByThread(db, threadIds: number[]): Map<number, number>`
  - `clusterCounts(db): { clusters: number; clustered: number }`
  - `resetClusters(db): void`

Cluster (`src/cluster/`)
- `params.ts`: the constants listed in Constraints
- `assign.ts`: `assignClusters(db, opts: { limit: number; maxDistance: number; openDays: number; nowIso: string }): { assigned: number; created: number; closed: number }`
- `calibrate.ts`: `distanceReport(db, opts: { sample: number }): { pairs: number; quantiles: Record<"p10"|"p25"|"p50"|"p75"|"p90", number>; nearestNeighbor: Record<"p10"|"p25"|"p50"|"p75"|"p90", number> }`

Incidents (`src/incidents/`)
- `bursts.ts`:
  - `type Burst = { startedAt: string; detectedAt: string; endedAt: string | null; threadsInWindow: number }`
  - `detectBurst(createdAts: string[], opts: { minThreads: number; windowMin: number; nowIso: string }): Burst | null`
- `match.ts`:
  - `AREA_KEYWORDS: Record<string, string[]>`
  - `significantTokens(text: string): Set<string>`
  - `matchIncident(burst: Burst, cluster: { area: string; titles: string[] }, incidents: IncidentRow[], opts: { slackMin: number; nowIso: string }): IncidentRow | null`
- `view.ts`: `buildBursts(db, forumBase: string, now: Date, sinceIso: string): BurstView[]` · `buildIncidents(db, forumBase: string, now: Date): IncidentsView`

Escalations (`src/escalations/`)
- `score.ts`:
  - `type Reason = { tone: "hot" | "warm" | "neutral"; text: string }`
  - `scoreThread(t: ThreadRecord, ctx: { nowIso: string; outageThreadIds: Set<number> }): { score: number; reasons: Reason[] }`
- `view.ts`: `buildEscalations(db, forumBase: string, now: Date, limit: number): EscalationsView`

API (`src/api/types.ts`, `src/api/server.ts`)
- `BurstView = { clusterId: number; title: string; area: string; threadCount: number; threadsInWindow: number; startedAt: string; detectedAt: string; endedAt: string | null; incident: { id: string; name: string; createdAt: string; shortlink: string } | null; leadMinutes: number | null; aheadMinutes: number | null; samples: ThreadView[] }`
  - `leadMinutes`: incident `createdAt` − `startedAt`, set when matched.
  - `aheadMinutes`: now − `startedAt`, set when ongoing and unmatched.
  - `samples`: at most 3, oldest first.
- `IncidentsView = { generatedAt: string; bursts: BurstView[]; quietIncidents: IncidentRow[] }`
- `EscalationView = ThreadView & { score: number; reasons: Reason[] }` · `EscalationsView = { generatedAt: string; total: number; inOutage: number; threads: EscalationView[] }`
- `ClusterView = { id: number; title: string; area: string; threadCount: number; createdAt: string; lastThreadAt: string; burst: BurstView | null; threads: ThreadView[] }`
- `NowView` gains `bursts: BurstView[]` (last 48 h). `HealthView.counts` gains `clusters` and `clustered`.
- Routes:
  - `GET /api/incidents` → `IncidentsView`
  - `GET /api/escalations` → `EscalationsView`
  - `GET /api/clusters/:id` → `ClusterView` (400 when `id` isn't a positive integer, 404 when there's no such cluster)

Worker and CLI
- `src/jobs.ts`: `buildJobs` adds `{ name: "cluster", everyMs: 60_000, run: () => assignClusters(db, …params, nowIso) }`, placed after `enrich`
- `src/cli.ts`: `pulse cluster [--rebuild]` · `pulse cluster-report [--sample N]` (prints `distanceReport` as JSON)

Web (`web/src/`)
- `lib/api.ts`: `getIncidents()`, `getEscalations()`, `getCluster(id)`; hooks `useIncidents()`, `useEscalations()` (poll every 60 s, same shape as `useNow`), `useCluster(id: number | null)`
- `ui/Timeline.tsx`: new prop `bursts?: BurstView[]`, drawing a lead-time bracket per burst
- `ui/LeadTime.tsx`: `LeadTime({ burst }: { burst: BurstView })` (chip text plus tone, shared by the timeline label, `ClusterCard` and headline)
- `app/ClusterSheet.tsx`: `ClusterSheet({ clusterId, onClose, onOpenThread })`
- `pages/Incidents.tsx`, `pages/Escalations.tsx`; `app/nav.ts` removes `phase` from Incidents and Escalations; `app/routes.tsx` routes them

### Task 1: Migration 2 and cluster store · `native`

**Files:** Modify `src/store/migrations.ts` (append version 2) · Modify `src/store/types.ts` (`SourceName`, `ClusterRow`, `Unclustered`) · Create `src/store/clusters.ts` · Create `test/clusters.test.ts`
**Anchor:** `src/store/enrichments.ts` (vec0 handling in `saveEmbedding`, BigInt rowids) · `test/store.test.ts` (in-memory db setup)
**Uses:** `openDb`, `saveEmbedding`, `saveEnrichment`, `upsertThread`, `ThreadRecord` (and `recentThreads`' record select for `clusterThreads`)
**Provides:** migration 2, every function under `src/store/clusters.ts` in Interfaces
**Behavior:**
- On a db at version 1, `openDb` applies version 2 once, and a second open is a no-op.
- `unclusteredThreads` returns enriched (`status = 'ok'`) threads that have a vector and no `cluster_members` row, oldest `created_at` first, with the stored vector as a `Float32Array` of `dims` length.
- `createCluster` inserts a cluster with `thread_count` 1, the thread as representative, `status` open, and `created_at = last_thread_at = thread.createdAt`; writes the thread's vector as the centroid; writes the member row with distance 0.
- `joinCluster`:
  - Recomputes the centroid as `(old × n + v) / (n + 1)`, then renormalizes to unit length.
  - Increments `thread_count`, sets `last_thread_at` to the later of the two, and writes the member row.
  - Sets the representative to the member whose vector is nearest the new centroid.
  - Everything happens in one transaction.
- `nearestOpenClusters` returns up to `k` open clusters by ascending L2 distance. Closed clusters are never returned, even when nearer: oversample with `k × 4` and filter.
- `closeQuietClusters(beforeIso)` closes open clusters whose `last_thread_at < beforeIso` and returns how many it closed.
- `resetClusters` empties `cluster_members`, `clusters` and `vec_clusters` and resets the AUTOINCREMENT sequence.
**Tests** (file `test/clusters.test.ts`):
- `migration 2 applies once`: open twice → `clusters` exists, version row 2 present once.
- `create then join updates centroid`: unit vectors a and b → centroid is normalize(a + b), and its distance to each is equal.
- `nearest skips closed`: two clusters, the nearer one closed → returns the open one.
- `unclustered excludes members and failed`: three threads (one clustered, one failed enrichment, one pending) → returns only the pending one.
- `representative is nearest centroid`: three members → the representative is the one with minimum distance.
**Verify:** `npx vitest run test/clusters.test.ts` → 5 passed; `npm run typecheck` exit 0
**Don't touch:** migration version 1, `vec_threads` handling.

### Task 2: Assignment job and CLI · `native`

**Files:** Create `src/cluster/params.ts`, `src/cluster/assign.ts` · Modify `src/jobs.ts` (add the `cluster` job after `enrich`) · Modify `src/cli.ts` (`pulse cluster [--rebuild]`) · Modify `src/api/server.ts` + `src/api/types.ts` (health `counts.clusters`, `counts.clustered`) · Create `test/cluster-assign.test.ts`
**Anchor:** `src/enrich/run.ts` (`enrichBatch`: batch loop, `markOk`/`markError` on `"cluster"`) · `src/jobs.ts`
**Uses:** `unclusteredThreads`, `nearestOpenClusters`, `createCluster`, `joinCluster`, `closeQuietClusters`, `clusterCounts`, `resetClusters`
**Provides:** `assignClusters`, the `cluster` job, the CLI command, the health counts
**Behavior:**
- First `closeQuietClusters(now − openDays)`.
- Then, for each of up to `limit` unclustered threads in order: take the nearest open cluster. If its distance is ≤ `maxDistance`, join it; otherwise create a new cluster. Threads in one batch see clusters created earlier in the same batch.
- Returns `{ assigned, created, closed }` (`assigned` counts joins plus creates) and marks `"cluster"` ok.
- Error: any thrown store error → `markError(db, "cluster", message)`, log warn, rethrow so the worker's backoff applies.
- `pulse cluster` runs one pass with `CLUSTER_BATCH` and prints the JSON result.
- `pulse cluster --rebuild` calls `resetClusters`, then loops passes until `assigned` is 0, then prints the totals.
**Tests** (file `test/cluster-assign.test.ts`):
- `similar threads share a cluster`: three vectors within 0.2 of each other plus one far away → 2 clusters, sizes 3 and 1.
- `idempotent`: run twice → the second run reports `{ assigned: 0, created: 0 }`.
- `quiet cluster closes and does not absorb`: a cluster with last thread 15 days ago and a new similar thread → the new thread founds a new cluster; `closed` is 1.
- `health counts clusters`: after assignment, `/api/health` `counts.clusters` is 2 and `counts.clustered` is 4.
**Verify:** `npx vitest run test/cluster-assign.test.ts test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** `enrichBatch`, the other jobs' intervals.

### Task 3: Calibrate `CLUSTER_MAX_DISTANCE` on real data · `native`

**Files:** Create `src/cluster/calibrate.ts` · Modify `src/cli.ts` (`pulse cluster-report`) · Modify `src/cluster/params.ts` (the chosen value, with a comment saying how it was chosen) · Modify this plan (record the numbers)
**Uses:** `vec_threads`, `assignClusters`, `clusterThreads`
**Provides:** `distanceReport`, the calibrated constant
**Behavior:**
- `distanceReport` samples up to `sample` threads and returns the quantiles of all pairwise distances, plus each thread's nearest-neighbor distance.
- Calibration run: start the local worker against a fresh dev db with the dev key, so threads backfill and enrich (about 150 threads, Haiku and embeddings only). Then run `pulse cluster-report` and `pulse cluster --rebuild` at three thresholds around the nearest-neighbor p25–p50.
- Read the resulting clusters by title and pick the value where known duplicates join and unrelated threads stay apart. Known duplicates are "Grok Bot computer frozen…" style threads, or threads sharing a ticket ID or the same incident.
- Record the report, the three thresholds and the resulting cluster sizes in this plan's as-built note.
**Tests:** none new (this task is a measurement). The Task 2 tests still pass with the new constant.
**Verify:** `npm run pulse -- cluster-report --sample 150` prints JSON with `nearestNeighbor.p50`; `npm test` passes
**Don't touch:** prod data.

**As built (2026-10-27):**
- The dev db had only 41 enriched threads out of 150, and prod had 39 of 149. Cause: a phase-1 bug. The cold start lists about 150 threads but fetches detail for only 40 (`DETAIL_LIMIT`), and later polls list only what changed, so the rest never got posts and never got enriched.
- Fixed in `pollForum`: spare detail budget now goes to `threadsMissingDetail` (never-detailed threads from the last 7 days, newest first). Test: `spare detail budget fetches threads an earlier poll never detailed`.
- After the fix, 109 threads had vectors. `cluster-report`: pairwise p10 0.96, p50 1.10; nearest-neighbor p10 0.45, p25 0.73, p50 0.82, p75 0.89.
- Rebuild sweep (threads in clusters with 2 or more members):

  | Threshold | Clusters | Multi-member sizes | What they were |
  |---|---|---|---|
  | 0.50 | 98 | 8, 4, 2 | splits the frozen-computer outage |
  | 0.60 | 93 | 15, 2, 2 | the frozen-computer outage whole, Teams trigger, bot titles |
  | 0.65 | 93 | 15, 2, 2 | same as 0.60 |
  | 0.70 | 91 | 15, 2, 2, 2, 2 | adds loosely related billing pairs |
  | 0.80 | 68 | 17, 7, 6, 4, … | topic buckets (feature requests, billing), not incidents |

- Chose **0.65**.

### Task 4: Burst detection and incident matching · `native`

**Files:** Create `src/incidents/bursts.ts`, `src/incidents/match.ts` · Create `test/bursts.test.ts`
**Anchor:** `src/enrich/run.ts` (`postProcess`: pure function over typed input) · `test/enrich.test.ts`
**Uses:** `IncidentRow`, `AREAS`
**Provides:** `detectBurst`, `Burst`, `AREA_KEYWORDS`, `significantTokens`, `matchIncident`
**Behavior:**
- `detectBurst` sorts the times and slides a window of `windowMin`. The first window holding at least `minThreads` defines the burst:
  - `startedAt` is that window's first time; `detectedAt` is the `minThreads`-th time in it.
  - `threadsInWindow` is the most threads in any window.
  - `endedAt` is the last time, if `nowIso − last ≥ windowMin`; otherwise null.
  - No qualifying window → null.
- `significantTokens` lowercases, splits on non-letters and non-digits, and drops tokens under 3 characters, English stopwords, and the generic outage words `cursor, issue, issues, error, errors, degraded, elevated, investigating, resolved, users, some, service, services, performance`.
- `AREA_KEYWORDS` covers every value in `AREAS` except "Other", e.g.:
  - Grok Bot → `grok`
  - Cloud agents → `cloud agent`, `background agent`
  - Billing → `billing`, `payment`, `invoice`
  - Integrations → `integration`, `github`, `gitlab`, `slack`, `linear`, `repository`
- `matchIncident` keeps incidents whose `createdAt` lies in [`startedAt` − `slackMin`, (`endedAt` ?? now) + `slackMin`]. From those it keeps incidents where at least one token is shared between the incident's name plus update bodies and the cluster titles, or where the incident text contains one of the area's keywords. It returns the earliest by `createdAt`, or null.
**Tests** (file `test/bursts.test.ts`):
- `four in two hours is a burst`: times at 0, 20, 50 and 110 min → `startedAt` 0, `detectedAt` 110.
- `spread out is not a burst`: four threads 50 min apart → null.
- `ongoing vs ended`: last thread 30 min before now → `endedAt` null; 3 h before → `endedAt` is that time.
- `matches by area keyword`: Grok Bot cluster, incident "Delayed responses in Grok Bot" 40 min after start → matched.
- `ignores generic words`: titles "Cursor error on save", incident "Elevated errors for Cursor" → no match.
- `outside the time slack`: an incident 5 h before the burst → no match.
**Verify:** `npx vitest run test/bursts.test.ts` → 6 passed
**Don't touch:** `src/sources/status.ts`.

### Task 5: Escalation scoring · `haiku`

**Files:** Create `src/escalations/score.ts` · Create `test/escalations.test.ts`
**Anchor:** `src/enrich/run.ts` (`postProcess`, a pure function with constants at module top) · `test/enrich.test.ts` (structure and naming)
**Uses:** `ThreadRecord`, `Enrichment`, `SUPPORT_CATEGORY_IDS` (from `src/sources/categories.ts`)
**Provides:** `Reason`, `scoreThread`
**Behavior:**
- `hours` = (`nowIso` − `t.createdAt`) in hours.
- No-staff part: when `t.hasStaffReply` is false and `hours ≥ 4`, add `min(hours / 24, 3) × 2` and the reason `{ tone: hours ≥ 24 ? "hot" : "warm", text: "No staff reply · " + age }`. The age is `<n>h` under 48 h, otherwise `<n>d`, with `n` rounded.
- Ticket part: for the first ticket ID in `t.enrichment.ticketIds`, add 3 and the reason `{ tone: "warm", text: <id> }`. Further IDs add no points, but each adds a reason with the same tone.
- Sentiment part: −2 adds 2 and `{ tone: "hot", text: "Frustrated" }`; −1 adds 1 and `{ tone: "neutral", text: "Unhappy" }`.
- Busy part: when `t.postsCount ≥ 4` and `t.hasStaffReply` is false, add 1 and `{ tone: "neutral", text: `${t.postsCount - 1} replies, no answer` }`.
- Outage part: when `ctx.outageThreadIds.has(t.id)`, add 2 and `{ tone: "hot", text: "Part of an outage" }`.
- Reasons appear in the order above. The score is rounded to 1 decimal.
- A thread with `enrichment === null` scores `{ score: 0, reasons: [] }`.
**Tests** (file `test/escalations.test.ts`):
- `long wait with ticket`: 30 h, no staff, ticket T-I8096, sentiment −1 → score 2.5 + 3 + 1 = 6.5, reasons `["No staff reply · 30h", "T-I8096", "Unhappy"]`.
- `fresh thread scores nothing for waiting`: 2 h, no staff, sentiment 0 → score 0, reasons [].
- `staff replied`: 30 h with a staff reply and a ticket → score 3, reasons `["T-I8096"]`.
- `outage adds two`: 5 h, no staff, in `outageThreadIds` → score round(5/24 × 2, 1) + 2 = 2.4, last reason "Part of an outage".
- `wait caps at six`: 100 h, no staff, nothing else → score 6, reason text "No staff reply · 4d".
- `busy without answer`: 6 h, 5 posts, no staff → includes "4 replies, no answer".
**Verify:** `npx vitest run test/escalations.test.ts` → 6 passed
**Don't touch:** anything outside the two files.

### Task 6: Read models and API routes · `native`

**Files:** Create `src/incidents/view.ts`, `src/escalations/view.ts` · Modify `src/api/types.ts` (`BurstView`, `IncidentsView`, `EscalationView`, `EscalationsView`, `ClusterView`, `NowView.bursts`) · Modify `src/api/now.ts` (`bursts` for 48 h) · Modify `src/api/server.ts` (three routes) · Modify `test/api.test.ts`
**Anchor:** `src/api/now.ts` (`buildNow`, `toThreadView`) · `src/api/server.ts` (`/api/threads/:id`: id validation and 404)
**Uses:** `clustersActiveSince`, `clusterThreads`, `getCluster`, `clusterIdsByThread`, `detectBurst`, `matchIncident`, `incidentsSince`, `scoreThread`, `toThreadView`, the params
**Provides:** `buildBursts`, `buildIncidents`, `buildEscalations`, the routes, `NowView.bursts`
**Behavior:**
- `buildBursts(sinceIso)`:
  - For each cluster active since `sinceIso`, run `detectBurst` over its members' `createdAt`. Keep the bursts whose `startedAt ≥ sinceIso` or that are still ongoing.
  - Match each against incidents since `sinceIso − slack`, and fill `leadMinutes` or `aheadMinutes` (whole minutes).
  - `title` is the representative thread's title; `samples` are the first 3 members.
  - Newest `startedAt` first.
- `buildIncidents` uses 7 days. `quietIncidents` are the incidents of those 7 days that no burst matched.
- `buildEscalations`:
  - Takes candidate threads in `SUPPORT_CATEGORY_IDS`, created within `ESCALATION_DAYS`, with no accepted answer and an enrichment.
  - `outageThreadIds` are the members of bursts that are ongoing or ended within 24 h.
  - Drops score 0; sorts by score desc, then `createdAt` asc; `limit` 50.
  - `total` counts all scored threads before the limit; `inOutage` counts those carrying the outage reason.
- `/api/clusters/:id`:
  - 400 `{ error: "id must be a positive integer" }`, or 404 `{ error: "cluster not found" }`.
  - Otherwise `ClusterView` with every thread oldest first, and `burst` from `buildBursts` restricted to this cluster (null when none).
- `buildNow` adds `bursts: buildBursts(now − 48 h)`.
**Tests** (file `test/api.test.ts`, added):
- `incidents lists a matched burst with lead time`: 4 Grok Bot threads at T, T+10, T+30, T+60 min plus incident "Delayed responses in Grok Bot" at T+38 → one burst, `leadMinutes` 38, `incident.name` set.
- `burst ahead of status page`: the same threads, ongoing, no incident → `aheadMinutes` equals now − T, `incident` null.
- `quiet incident`: an incident with no burst → in `quietIncidents`.
- `escalations rank ticket over age`: thread A 10 h with a ticket, thread B 20 h plain → A first; reasons present.
- `cluster detail 404 and 400`.
- `now includes bursts`.
**Verify:** `npx vitest run test/api.test.ts` → all passed; `npm test` passes; `npm run typecheck` exit 0
**Don't touch:** the existing `/api/now` fields' meaning, cache headers.

### Task 7: Lead-time bracket on the timeline and a burst-led headline · `native`

**Files:** Create `web/src/ui/LeadTime.tsx` · Modify `web/src/ui/Timeline.tsx` (`bursts` prop, bracket) · Modify `web/src/ui/index.ts` · Modify `web/src/pages/Now.tsx` (headline priority, pass `bursts`) · Modify `web/src/pages/Design.tsx` + `design-samples.ts` (bracket specimens: matched, ahead, never posted) · Modify `web/src/pages/Now.test.tsx`, `web/src/ui/ui.test.tsx`
**Anchor:** `web/src/ui/Timeline.tsx` (band positioning by `pct`) · `web/src/pages/Now.tsx` (`headline`)
**Uses:** `BurstView`, `NowView.bursts`
**Provides:** `LeadTime`, `Timeline` `bursts` prop, the new headline rule
**Behavior:**
- Run the `impeccable` skill (Operate, target `src/pages/Now.tsx`) first. The bracket is the contract's signature move: it must read as a measurement, not a decoration.
- **The bracket:**
  - It sits above the bars, from the burst's `startedAt` to the incident's `createdAt`, as a thin rule with end ticks in `--heat-hot`.
  - Its label sits in Geist Mono caps: "38 MIN AHEAD OF STATUS PAGE", or "ON STATUS PAGE FIRST · 12 MIN" when `leadMinutes < 0`.
  - With no incident and the burst ongoing, it is an open bracket to now labeled "AHEAD OF STATUS PAGE · 54 MIN AND COUNTING". An ended burst with no incident gets "NEVER ON STATUS PAGE".
  - When labels collide, only the newest burst's label shows; the others keep the rule and carry their label in the tooltip and the sr-only figcaption.
- **The headline:** with a burst that is ongoing or ended under 2 h ago, the headline reads `<burst.title>: <threadsInWindow> threads in 2 h`. The tail comes from `LeadTime`: hot when ahead, neutral when matched on time. Otherwise the phase-1 rule applies unchanged.
- **`LeadTime`** renders the same wording as a `SignalChip` (hot or neutral) for cards.
- **Reduced motion:** no change from phase 1. The bracket is static.
**Tests:**
- `web/src/pages/Now.test.tsx`: `headline leads with a live burst`.
- `web/src/ui/ui.test.tsx`: `Timeline draws a bracket with its lead time` (the label text is present, and the figcaption mentions the burst).
**Verify:** `npm --prefix web test` → all passed (11+); check the render in Mavi Browser at 1440 and 375 against the live dev db; `npm --prefix web run typecheck` exit 0
**Don't touch:** the bar and band rendering, keyboard roving.

### Task 8: `/incidents` page and cluster sheet · `native`

**Files:** Create `web/src/pages/Incidents.tsx`, `web/src/app/ClusterSheet.tsx`, `web/src/pages/Incidents.test.tsx` · Modify `web/src/lib/api.ts` (`getIncidents`, `useIncidents`, `getCluster`, `useCluster`) · Modify `web/src/app/nav.ts` (drop `phase` from Incidents) · Modify `web/src/main.tsx` / `web/src/app/routes.tsx` (route)
**Anchor:** `web/src/pages/Now.tsx` (loading, error and stale handling) · `web/src/app/DetailSheet.tsx` (sheet structure, focus return) · `web/src/ui/ClusterCard.tsx`
**Uses:** `IncidentsView`, `BurstView`, `ClusterView`, `ClusterCard`, `LeadTime`, `ThreadRow`, `DetailSheet`
**Provides:** the `/incidents` route, `ClusterSheet`, the incidents and cluster hooks
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/Incidents.tsx`) first; the page inherits the Now world.
- **Header:** an h1 sentence from data, e.g. "3 bursts in 7 days · 2 reached the forum before the status page". With no bursts: "No bursts in 7 days".
- **Burst cards:** a list of `ClusterCard`s, newest first. Each card carries:
  - signals "Burst · N in 2h" (hot while ongoing, warm when ended), plus `LeadTime`;
  - the matched incident as a link to its shortlink;
  - 3 samples.
  - The whole card opens `ClusterSheet`.
- **`ClusterSheet`:** title, area, thread count, the `LeadTime` chip, and every thread as a `ThreadRow`. A row click opens the thread's `DetailSheet` on top, and closing returns to the cluster sheet. Escape closes the top sheet, and focus returns to its opener.
- **"Quiet in the forum":** below the cards, each quiet incident as one line (name, time range, link).
- Loading shows skeletons in the final layout; an error shows `EmptyState` with a retry, as Now does.
**Tests** (file `web/src/pages/Incidents.test.tsx`):
- `renders bursts with lead time`.
- `empty state when no bursts`.
- `quiet incidents listed`.
**Verify:** `npm --prefix web test` → all passed; Mavi Browser check at 1440 and 375, sheet open and closed
**Don't touch:** `DetailSheet` behavior for Now.

### Task 9: `/escalations` page · `native`

**Files:** Create `web/src/pages/Escalations.tsx`, `web/src/pages/Escalations.test.tsx` · Modify `web/src/lib/api.ts` (`getEscalations`, `useEscalations`) · Modify `web/src/app/nav.ts` (drop `phase` from Escalations) · Modify `web/src/main.tsx` / `web/src/app/routes.tsx` · Modify `web/src/ui/ThreadRow.tsx` (optional `signals` prop that replaces `threadSignals` when given)
**Anchor:** `web/src/pages/Now.tsx` (the waiting list) · `web/src/ui/ThreadRow.tsx`
**Uses:** `EscalationsView`, `EscalationView`, `ThreadRow`, `DetailSheet`
**Provides:** the `/escalations` route, `ThreadRow` `signals` prop
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/Escalations.tsx`) first.
- **The h1** comes from data: "12 threads need a staff reply · 3 are part of an outage". The tail is warm, or hot when `inOutage > 0`.
- **One explanatory line**, in body text, not a kicker: "Ranked by time without a staff reply, ticket IDs, tone, replies and live outages."
- **Rows:** `ThreadRow`s whose chips are the score reasons, in order. Each row opens `DetailSheet`.
- **Empty state:** "Nobody needs escalating right now".
- **Loading and error:** as Now.
**Tests** (file `web/src/pages/Escalations.test.tsx`):
- `rows show reasons as chips`.
- `headline counts outage threads`.
**Verify:** `npm --prefix web test` → all passed; Mavi Browser check at 1440 and 375
**Don't touch:** `threadSignals` behavior on Now.

### Task 10: E2E, finish review, deploy · `native`

**Files:** Modify `test/fixtures/e2e/seed.ts` (seed a 4-thread burst with vectors, clusters assigned via `assignClusters`, and one matching incident) · Modify `e2e/now.spec.ts` (`/incidents` and `/escalations` in the 375 sweep) · Create `e2e/modules.spec.ts` · Modify this plan (as-built note)
**Anchor:** `test/fixtures/e2e/seed.ts` · `e2e/now.spec.ts`
**Uses:** everything above
**Provides:** phase 2 on prod
**Behavior:**
- Seed vectors are deterministic unit vectors (no gateway), built so that the 4 burst threads fall within `CLUSTER_MAX_DISTANCE` of each other.
- The e2e drives keyboard only: on `/incidents`, open the burst card, then a thread row, Escape twice, and focus lands back on the card.
- Run the impeccable finish review (finish reviewer subagent with captures of Now, `/incidents`, `/escalations` at 1440 and 375) and act on its disposition. Then update `web/DESIGN.md` through the documenter for the new components (`LeadTime`, the bracket, `ClusterSheet`).
- Outward, asked first with the question tool: merge `phase-2` into `main` and push. That deploys. Then check prod: `/api/health` `counts.clustered` equals the threads with vectors within 2 minutes, `/incidents` and `/escalations` render, and the gateway shows no `cursor-pulse-best` calls.
**Tests** (file `e2e/modules.spec.ts`):
- `incidents: open burst, open thread, escape back, keyboard only`.
- `escalations: reasons visible and sheet opens`.
**Verify:** `npm test` passes; `npm run e2e` → 4 passed; prod `curl -s https://cursor-pulse-production.up.railway.app/api/incidents` returns `bursts` JSON
**Don't touch:** the Railway config, gateway routes.

## As built (2026-10-27)

All 10 tasks are built on `phase-2`. Haiku did Task 5 and passed review unchanged; every other task ran native. Departures from the plan:

- **Task 3:** fixed a phase-1 detail-backlog bug and calibrated `CLUSTER_MAX_DISTANCE` at 0.65 (both covered in Task 3's note above).
- **Task 5:**
  - Extra ticket IDs fold into one chip, "T-I8096 +5". On live data, one thread carried six IDs, and six chips buried every other reason.
  - `threadSignals` on Now follows the same rule, and the detail sheet still lists every ID.
  - New test: `extra tickets fold into one chip`.
- **Task 6:**
  - `escalationCandidates` (in `src/store/threads.ts`) wasn't in Interfaces. It is the candidate query: support categories, created within 7 days, enriched, detail fetched, no accepted answer.
  - A burst is detected only over cluster threads created inside the window. Otherwise a 3-week-old cluster's first spike would hide this week's.
  - `burstsWithMembers` and `buildCluster` live in `src/incidents/view.ts`.
- **Task 7:** the burst headline leads with the cluster's area, not its title ("Grok Bot: 9 similar threads in 2 h"). Titles are users' own words and run long.
- **Task 8:**
  - `ClusterSheet` owns the open thread and renders `DetailSheet` inside its own content, so it no longer takes an `onOpenThread` prop. With sibling sheets, Radix treated the cluster sheet as the top layer, and a single Escape closed both. The cluster sheet now handles Escape by closing the thread first.
  - `ThreadRow` gained `stacked`: meta goes under the title in narrow sheets.
- **Task 9:** the headline reads "N open support threads, ranked", not "need a staff reply". Some ranked threads already have a staff reply and rank on tickets or tone instead.
- **Task 10:** the seed's burst threads have staff replies so they don't push the seeded waiting rows off Now.
- **Live check (dev data, 109 vectors):**
  - One burst: the 15-thread "Grok Bot computer frozen" cluster. It matched "Delayed responses in Grok Bot", with the forum 5 h 44 min ahead.
  - 9 quiet incidents.
  - 57 ranked escalations, 5 of them in an outage.
