# Cursor Pulse · Phase 4: Triage, Regressions, Feature requests

## Spec

**Goal:** ship the last three modules.
- **Triage:** bug reports missing what support needs, each with a ready "please add" reply.
- **Regressions:** app versions whose bug rate jumped against the version before, per product area.
- **Feature requests:** duplicate asks merged into one, ranked, labeled by Opus, with history from a 90-day backfill.

**Why:**
- Support's first reply to most bug threads asks for the same three things: the version, the OS and a request ID. 25 of 68 dev bug threads have no version, and 56 have no request ID.
- Nobody lines versions up against each other, so a bad release shows only as "lots of Agent threads this week".
- Feature requests (about 10 a day in their category) repeat for months. The forum shows each one as its own thread, with its own handful of likes.

**Design:**

*Triage (no LLM; computed on read).*
- **Which threads:** bug threads (`kind = "bug"`) in the support categories from the last 7 days, with no staff reply, that lack at least one field their area needs.
- **Required fields** come from a fixed table in `src/triage/rules.ts`:
  - **Request ID** for the AI-request areas: Agent, Tab, Models, Cloud agents, Bugbot, CLI.
  - **App version** for every area except Billing, Account and Other.
  - **OS** for the desktop and device areas: Agent, Tab, Editor, Terminal, Extensions, Install & update, Performance, Grok Bot, CLI.
  - A field counts as present when the enrichment has it (`appVersion`, `os`, `hasRequestId`). The request-ID check already includes the regex post-processing.
- **The reply** is a fixed template, not a model draft:
  - One thank-you line.
  - One bullet per missing field, saying how to find it. The how-to wording is taken verbatim from cursor.com's "Reporting a bug" and "Agent troubleshooting" help pages (`/help/troubleshooting/reporting-bugs.md`, `/help/troubleshooting/agent-issues.md`). Grok Bot threads ask for "the Grok Bot app version and your device" with no location, because the docs don't say where it is.
  - A link to the reporting page.
  - It is cited like any draft, and copy-only.
- **Order:** most missing fields first, then oldest.

*Regressions (no LLM; computed on read).*
- **Version lines:**
  - The enrichment's `appVersion` is parsed as `major.minor[.patch]`. Anything else is skipped and counted as unparsed (e.g. `2026.10.22-27dcf5f`).
  - A line is `area` + `major.minor`, compared only within the same area and major. That keeps Grok Bot 0.77 (desktop) and 1.18 (iOS), and Agent 3.x and 2.x, apart.
- **Window:** bug threads from the last `REGRESSION_DAYS` (21).
- **The comparison:** for each (area, major), take the newest minor line L that has threads and the next lower minor P that has threads.
  - L's rate is its threads per day since its first report, at least 1 day.
  - P's rate is its threads per day from its first report in the window up to L's first report, at least 1 day.
  - A pair is **flagged** when L has at least `REGRESSION_MIN_THREADS` (3) threads and its rate is at least `REGRESSION_RATIO` (2) times P's.
  - With no P in the window, the row says "No earlier version to compare" and is never flagged.
- **Honesty line, shown on the page:** "Rates are reported threads per day, not crash rates. Pulse can't see how many people run each version."

*Feature clusters and backfill.*
- **Cluster kind:**
  - Clusters gain a `kind`: `feature` when the founding thread's enrichment kind is `feature`, else `issue`.
  - A thread only joins clusters of its own kind.
  - Feature clusters never close for quietness, so a request asked again after a month joins the earlier ask. Issue clusters keep phase 2's 14-day close.
  - Migration 4 sets `kind` for existing clusters from their representative thread's enrichment. No re-clustering, so no write-up is lost.
- **Backfill** (worker job `backfill`, every 5 min; forum fetcher, so the same 30 req/min queue):
  - It walks the Feature requests category (`/c/5.json?order=created&page=N`, oldest-created pages last), one list page per run, until it reaches threads older than `BACKFILL_DAYS` (90).
  - Each run also fetches details for up to `BACKFILL_DETAILS` (20) backfilled threads that have none, newest first.
  - Enrichment and clustering then pick them up as usual (Haiku, about 900 threads, once).
  - Progress lives in `backfill_state` (category, next page, done flag), so a restart resumes where it stopped.
  - The job marks `backfill` ok or errored like every source.
  - At 30 list pages plus about 900 details, the backfill finishes in roughly 4 hours on prod.
- **Opus write-ups for feature clusters:**
  - **Which clusters:** feature clusters with 2 or more threads and a thread in the last `BACKFILL_DAYS`.
  - **How:** the same synth job and the same hourly cap. Issue clusters go first, then feature clusters, sharing `SYNTH_BATCH`.
  - **Prompt:** a feature prompt with its own version (`f1`) and tool schema.
    - `label` names the ask.
    - `summary` covers what users want and why, and any workaround they mention.
    - `docs.verdict` is `covered` (a docs page shows it is already possible, cited) or `missing` (no page does).
    - `reply` acknowledges the ask, links the page when it is covered, and never promises a roadmap.
  - **Storage:** the same `cluster_synth` row, with `article` always null. Docs gaps ignores feature clusters, since a missing feature isn't a docs gap.
- **Ranking:**
  - Feature clusters with a thread in the last 90 days are ranked by `score = threads + likes / 5 + 2 × threads in the last 14 days`, where likes are summed across member threads.
  - A single-thread cluster still ranks, titled by its thread.
  - The page shows the top 40.

*API (read-only).*
- `GET /api/triage` → `TriageView`.
- `GET /api/regressions` → `RegressionsView`.
- `GET /api/feature-requests` → `FeatureRequestsView`.
- `ClusterView` gains `kind`. `SynthView` gains `kind`, so the sheet names the verdict right: "Already possible" (cool) or "Not in the docs" (neutral) for features.
- Health counts gain `backfilled` (threads in category 5 older than 7 days).

*Web.*
- **`/triage`:**
  - **Headline:** "N bug reports are missing details", with the tail "M have none of them" (warm).
  - **Rows:** Thread rows whose chips name each gap ("Needs request ID", "Needs version", "Needs OS").
  - **Opening a row:** the detail sheet, which gains a "Suggested reply" Draft panel (the template) above the posts.
- **`/regressions`:**
  - **Headline:** "N versions doubled their bug rate" (hot tail), or "No version stands out" when nothing is flagged.
  - **Rows:** one per (area, major) pair: area, "3.27 vs 3.26", both rates as numbers, and a two-bar ratio mark (previous in Bar Grey, newest in hot when flagged, else Bar Grey). Flagged rows come first.
  - **Opening a row:** a sheet listing the newest line's threads (the cluster-sheet shell, fed by `/api/regressions` data, so no new endpoint).
  - **Footer:** the honesty line and the unparsed count.
- **`/feature-requests`:**
  - **Headline:** "N requests asked more than once".
  - **Ranked rows:** a mono rank column (the Escalations pattern), the label, mono meta (threads · likes · last ask), the verdict chip when written, and an "Asked N times in 14 days" chip when it is more than 1.
  - **Opening a row:** the cluster sheet. Its breakdown shows the summary, the verdict and the suggested reply, with no article.
  - **Backfill note:** while the backfill runs, one quiet line says how far back history reaches so far.
- **Nav:** all three drop their "soon" badge. Run impeccable (Operate) per page, then the finish review and the DESIGN.md update.

*Errors:*
- **Backfill:** a list-page failure marks `backfill` errored and retries the same page next run. A detail failure is skipped and retried later.
- **Feature synth:** follows the phase-3 rules (retry a schema failure once, a gateway error stops the batch).
- **Reads:** the read models need no network.

**Out of scope:**
- Posting the triage reply anywhere.
- An LLM-written triage reply (the template is deterministic and grounded).
- Install-base-weighted regression rates.
- Backfilling bug categories.
- Merging feature clusters by hand.
- Re-clustering existing data.
- Cross-major version comparison.

**Done when:**
- **Triage:** on prod, `/triage` lists recent bug threads missing fields, and each reply names exactly the missing ones and links the reporting page (HTTP 200).
- **Regressions:** `/regressions` lists the (area, major) pairs from prod data, with the flag rule applied, and shows the honesty line.
- **Backfill:** `/api/health` shows `backfill` ok and `backfilled` growing to the 90-day count.
- **Feature requests:** `/feature-requests` ranks merged asks with Opus labels, and covered ones cite a real docs page.
- **Docs gaps:** lists issue clusters only.
- **Budget:** `synthLastHour ≤ 20` throughout.
- **Tests:** `npm test` and `npm run e2e` pass.

## Plan

**Style:** no code. Signatures yes, bodies no.
**Test command:** `npm test` (Vitest, root + `web`), `npm run typecheck`, `npm run build && npm run e2e` (e2e runs the built `dist`)
**Constraints:**
- Everything from the phase 1–3 Constraints still holds:
  - Node 24, ESM with `.js` suffixes, TS strict.
  - Env is read only in `src/config.ts`.
  - Times are ISO-8601 UTC text.
  - External calls are injectable.
  - No gateway call from a request handler.
  - Drafts are copy-only.
- Triage and regressions use no LLM. Feature write-ups use `Llm.synthesize` through `synthBatch`, inside the existing `SYNTH_MAX_PER_HOUR` cap.
- **Tunables** are named constants:
  - `src/triage/rules.ts`: `TRIAGE_DAYS = 7`, `REQUIRED_FIELDS`.
  - `src/regressions/params.ts`: `REGRESSION_DAYS = 21`, `REGRESSION_MIN_THREADS = 3`, `REGRESSION_RATIO = 2`.
  - `src/features/params.ts`: `BACKFILL_DAYS = 90`, `BACKFILL_DETAILS = 20`, `FEATURE_CATEGORY_ID = 5`, `FEATURE_RECENT_DAYS = 14`, `FEATURE_LIMIT = 40`.
- **Migrations:** append version 4; never edit 1–3.
- **Backfill:** uses `fetchers.forum` (the 30 req/min queue). It never fetches more than 1 list page and `BACKFILL_DETAILS` details per run.
- **Web:** follows `web/DESIGN.md` and `web/PRODUCT.md`. Every UI task runs `impeccable` (Operate) first. The build ends with the finish review and a DESIGN.md update.
- **Branch:** work on `phase-4`. Pushing `main` deploys, and that is asked for at the end.

### Interfaces

Store (`src/store/`)
- Migration 4 `phase4`:
  - `ALTER TABLE clusters ADD COLUMN kind TEXT NOT NULL DEFAULT 'issue' CHECK (kind IN ('issue','feature'))`, then `UPDATE clusters SET kind = 'feature'` where the representative thread's enrichment `kind = 'feature'`.
  - `CREATE TABLE backfill_state (category_id INTEGER PRIMARY KEY, next_page INTEGER NOT NULL, done_at TEXT)`.
- `types.ts`:
  - `ClusterRow` gains `kind: ClusterKind`, with `type ClusterKind = "issue" | "feature"`.
  - `Unclustered` gains `kind: ClusterKind` (from the enrichment).
  - `SourceName` gains `"backfill"`.
- `clusters.ts`:
  - `nearestOpenClusters(db, v, k, kind: ClusterKind)`: issue → open clusters of kind issue; feature → any cluster of kind feature.
  - `createCluster` stores `t.kind`.
  - `closeQuietClusters` only closes `kind = 'issue'`.
  - `clustersOfKindActiveSince(db, kind: ClusterKind, sinceIso: string): ClusterRow[]`.
  - `clusterLikes(db, clusterId: number): number`.
  - `clusterThreadsSince(db, clusterId: number, sinceIso: string): number`.
- `backfill.ts`:
  - `getBackfill(db, categoryId: number): { nextPage: number; doneAt: string | null }` (default `{ nextPage: 0, doneAt: null }`).
  - `setBackfill(db, categoryId: number, nextPage: number, doneAt: string | null): void`.
  - `backfillMissingDetail(db, categoryId: number, sinceIso: string, beforeIso: string, limit: number): number[]` (threads in the category created in `[sinceIso, beforeIso)` with no detail, newest first).
  - `backfilledCount(db, categoryId: number, beforeIso: string): number`.
- `synth.ts`: `clustersNeedingSynth` opts gain `kind: ClusterKind`.
- `threads.ts`: `triageCandidates(db, opts: { sinceIso: string; categoryIds: number[] }): ThreadRecord[]` (enriched bug threads, no staff reply, oldest first) · `bugsWithVersionSince(db, sinceIso: string): ThreadRecord[]` (enriched bug threads with a non-null app version).

Features (`src/features/`)
- `params.ts` (the constants above)
- `backfill.ts`: `backfillStep(db, fetch: Fetcher, base: string, now: Date): Promise<{ listed: number; fetched: number; done: boolean }>`
- `view.ts`: `buildFeatureRequests(db, forumBase: string, now: Date): FeatureRequestsView`

Synth (`src/synth/`)
- `schema.ts`: `FEATURE_PROMPT_VERSION = "f1"`, `FeatureSynthSchema` (zod: `label` 1–80, `summary`, `docs: { verdict: "covered" | "missing", citedPaths: string[], reason }`, `reply`), `type FeatureSynth`.
- `prompt.ts`: `FEATURE_SYSTEM: string` (rendering reuses `renderClusterForSynth`).
- `run.ts`:
  - `validateFeatureSynth(s: FeatureSynth, candidates: DocCandidate[]): FeatureSynth`. It drops unknown paths; `covered` with none left → `LlmError("schema", "no valid citation")`.
  - `synthBatch` handles issue clusters, then feature clusters (`minThreads` `SYNTH_MIN_THREADS`, `activeDays` `BACKFILL_DAYS`).
- `view.ts`: `buildDocsGaps` reads only `kind = 'issue'` clusters. `synthView` adds `kind`.

Triage (`src/triage/`)
- `rules.ts`:
  - `TRIAGE_DAYS`.
  - `type Area = (typeof AREAS)[number]` (re-exported from `src/enrich/schema.ts`).
  - `type TriageField = "requestId" | "version" | "os"`.
  - `REQUIRED_FIELDS: Record<Area, TriageField[]>`.
  - `missingFields(e: Enrichment): TriageField[]`.
- `reply.ts`:
  - `REPORTING_URL = "https://cursor.com/help/troubleshooting/reporting-bugs"`.
  - `AGENT_ISSUES_URL = "https://cursor.com/help/troubleshooting/agent-issues"`.
  - `triageReply(missing: TriageField[], area: Area): { markdown: string; cited: CitedDocView[] }`.
- `view.ts`: `buildTriage(db, forumBase: string, now: Date): TriageView`

Regressions (`src/regressions/`)
- `params.ts` (the constants above)
- `version.ts`: `parseVersion(v: string): { major: number; minor: number } | null` · `lineOf(v: string): string | null` (`"3.27"`)
- `view.ts`: `buildRegressions(db, forumBase: string, now: Date): RegressionsView`

API types (`src/api/types.ts`)
- `TriageThreadView = ThreadView & { missing: TriageField[]; reply: { markdown: string; cited: CitedDocView[] } }`
- `TriageView = { generatedAt: string; total: number; missingAll: number; threads: TriageThreadView[] }`
- `RegressionView = { area: string; major: number; line: string; previous: string | null; threads: number; previousThreads: number; rate: number; previousRate: number | null; ratio: number | null; flagged: boolean; firstSeenAt: string; samples: ThreadView[] }`
- `RegressionsView = { generatedAt: string; windowDays: number; flagged: number; unparsed: number; rows: RegressionView[] }`
- `FeatureRequestView = { clusterId: number; label: string; labeled: boolean; area: string; threadCount: number; likes: number; recentThreads: number; lastThreadAt: string; verdict: "covered" | "missing" | null; score: number }`
- `FeatureRequestsView = { generatedAt: string; total: number; repeated: number; historyFrom: string | null; backfillDone: boolean; rows: FeatureRequestView[] }`
- `ClusterView.kind: ClusterKind` · `SynthView.kind: ClusterKind` · `HealthView.counts.backfilled: number`
- Routes: `GET /api/triage`, `GET /api/regressions`, `GET /api/feature-requests`

Worker and CLI
- `src/jobs.ts`: `{ name: "backfill", everyMs: 300_000, run: () => backfillStep(db, fetchers.forum, config.forumBase, new Date()) }`
- `src/cli.ts`: `pulse backfill` (one step) · `pulse synth` unchanged (covers both kinds)

Web (`web/src/`)
- `lib/api.ts`: `getTriage`, `useTriage`, `getRegressions`, `useRegressions`, `getFeatureRequests`, `useFeatureRequests`
- `ui/VerdictChip.tsx`: `VerdictChip({ verdict, kind = "issue" })` (feature: covered → "Already possible" cool, missing → "Not in the docs" neutral)
- `ui/RatioMark.tsx`: `RatioMark({ rate, previousRate, flagged })`
- `app/DetailSheet.tsx`: gains `extra?: ReactNode` (rendered under the header)
- `app/ThreadListSheet.tsx`: `ThreadListSheet({ title, meta, description, threads, onClose })` (the cluster-sheet shell for a plain thread list)
- `pages/Triage.tsx`, `pages/Regressions.tsx`, `pages/FeatureRequests.tsx`; `app/nav.ts` drops `phase` from all three; `main.tsx` routes them

### Task 1: Cluster kind (migration 4) · `native`

**Files:** Modify `src/store/migrations.ts` (version 4) · Modify `src/store/types.ts` · Modify `src/store/clusters.ts` · Modify `src/cluster/assign.ts` · Modify `test/clusters.test.ts`, `test/cluster-assign.test.ts`, `test/store.test.ts` (migration count 4)
**Anchor:** `src/store/clusters.ts` (`nearestOpenClusters`, `createCluster`) · `test/cluster-assign.test.ts` (`seed`)
**Uses:** `ClusterRow`, `Unclustered`
**Provides:** migration 4, `ClusterKind`, the kind-aware `nearestOpenClusters`/`createCluster`/`closeQuietClusters`, `clustersOfKindActiveSince`, `clusterLikes`, `clusterThreadsSince`
**Behavior:**
- **`unclusteredThreads`** returns `kind`: `feature` when the enrichment kind is `feature`, else `issue`.
- **`assignClusters`:**
  - A feature thread joins the nearest feature cluster within `maxDistance`, closed or open. An issue thread joins only open issue clusters.
  - A thread never joins a cluster of the other kind, even when it is nearer.
- **`closeQuietClusters`** leaves feature clusters open.
- **Migration 4** marks a cluster `feature` when its representative thread's enrichment kind is `feature`.
- **`clusterLikes`** sums `like_count` over the members. **`clusterThreadsSince`** counts members created at or after `sinceIso`.
**Tests:**
- `feature thread skips nearer issue cluster`: an issue cluster at distance 0.1 and a feature cluster at 0.3 → it joins the feature one.
- `feature cluster stays open and joinable after 30 days`.
- `issue clusters still close after 14 days`.
- `migration marks existing feature clusters`.
- `likes and recent counts`.
**Verify:** `npx vitest run test/clusters.test.ts test/cluster-assign.test.ts test/store.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** `CLUSTER_MAX_DISTANCE`, `joinCluster`'s centroid math.

### Task 2: Feature-request backfill job · `native`

**Files:** Create `src/features/params.ts`, `src/features/backfill.ts`, `src/store/backfill.ts`, `test/backfill.test.ts`, `test/fixtures/forum/category-5-page-*.json` (2 small real pages, trimmed) · Modify `src/store/types.ts` (`"backfill"`), `src/store/sourceState.ts` (SOURCES), `src/jobs.ts`, `src/cli.ts`, `src/api/server.ts` + `types.ts` (health `backfilled`), `web/src/pages/Now.tsx` (`SOURCE_LABEL.backfill = "History"`), `test/api.test.ts` (sources length) · Modify `AGENTS.md` (CLI list)
**Anchor:** `src/sources/forum.ts` (`pollForum`: page loop, `parseTopicList`, `parseTopicDetail`, markOk/markError) · `test/forum.test.ts` (fake fetcher)
**Uses:** `parseTopicList`, `parseTopicDetail`, `upsertThread`, `upsertPosts`, `getBackfill`, `setBackfill`, `backfillMissingDetail`
**Provides:** `backfillStep`, the store functions, the job, `pulse backfill`, health `backfilled`
**Behavior:**
- **Not done yet:**
  - Fetch `${base}/c/${FEATURE_CATEGORY_ID}.json?order=created&page=${nextPage}` and upsert its topics.
  - If the oldest topic on the page was created before `now − BACKFILL_DAYS`, or there is no `more_topics_url`, set `doneAt`. Else advance `nextPage`.
- **Every run:** fetch details for `backfillMissingDetail(category 5, now − BACKFILL_DAYS, now − 7 days, BACKFILL_DETAILS)`. Threads newer than 7 days are the forum job's backlog.
- **A non-200 list page** marks `backfill` errored and keeps `nextPage`. A failed detail is skipped.
- **When done and no detail is missing,** the step makes no requests and returns `{ listed: 0, fetched: 0, done: true }`.
**Tests:**
- `walks pages and stops past 90 days`.
- `resumes from stored page`.
- `list error keeps page and marks error`.
- `details only for older backfilled threads`.
- `done makes no requests`.
**Verify:** `npx vitest run test/backfill.test.ts test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** `pollForum`, `BACKLOG_DAYS`.

### Task 3: Triage rules, reply and read model · `native`

**Files:** Create `src/triage/rules.ts`, `src/triage/reply.ts`, `src/triage/view.ts`, `test/triage.test.ts` · Modify `src/store/threads.ts` (`triageCandidates`), `src/api/types.ts`, `src/api/server.ts` (`/api/triage`), `test/api.test.ts`
**Anchor:** `src/escalations/view.ts` (`buildEscalations`) · `src/escalations/score.ts` (reason tones) · `src/store/threads.ts` (`escalationCandidates`)
**Uses:** `SUPPORT_CATEGORY_IDS`, `toThreadView`, `AREAS`
**Provides:** `TRIAGE_DAYS`, `TriageField`, `REQUIRED_FIELDS`, `missingFields`, `REPORTING_URL`, `AGENT_ISSUES_URL`, `triageReply`, `triageCandidates`, `buildTriage`, `TriageThreadView`, `TriageView`, the route
**Behavior:**
- **`missingFields`** returns the area's required fields that the enrichment lacks, in the order requestId, version, os.
- **`triageReply`:**
  - It thanks the user once, then gives one bullet per missing field.
  - **Request ID** (doc wording): "Click the **...** menu at the bottom of the response and select **Copy Request ID**".
  - **Version:** for Cursor areas, "**Cursor > About Cursor** on macOS or **Help > About** on Windows/Linux". For Grok Bot, "the Grok Bot app version and the device you use it on".
  - **OS:** "your operating system and its version".
  - It ends with a line linking `REPORTING_URL`. It cites `REPORTING_URL`, plus `AGENT_ISSUES_URL` when a request ID is missing.
- **`buildTriage`:**
  - Takes threads with at least one missing field, sorted by missing count (descending), then oldest first.
  - `total` is that count. `missingAll` counts the threads missing every required field. The list is capped at 50.
**Tests:**
- `agent bug without anything needs all three`.
- `billing needs nothing`.
- `grok bot needs version and os, not request id`.
- `reply names only missing fields and cites agent issues only for request id`.
- `staff-replied threads are excluded`.
- Plus `test/api.test.ts`: `triage ranks most missing first`.
**Verify:** `npx vitest run test/triage.test.ts test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** enrichment prompt or schema.

### Task 4: Regressions read model · `native`

**Files:** Create `src/regressions/params.ts`, `src/regressions/version.ts`, `src/regressions/view.ts`, `test/regressions.test.ts` · Modify `src/store/threads.ts` (`bugsWithVersionSince`), `src/api/types.ts`, `src/api/server.ts` (`/api/regressions`), `test/api.test.ts`
**Anchor:** `src/escalations/view.ts` · `src/incidents/view.ts` (`buildIncidents` shape)
**Uses:** `bugsWithVersionSince`, `toThreadView`, `parseVersion`, `lineOf`
**Provides:** `parseVersion`, `lineOf`, `buildRegressions`, `RegressionView`, `RegressionsView`, the route
**Behavior:**
- **Parsing:**
  - `parseVersion("3.27.12")` → `{3, 27}`. `parseVersion("0.77")` → `{0, 77}`.
  - `parseVersion("2026.10.22-27dcf5f")` → null. Any major of 1000 or more is null too, so date versions are never treated as semver.
- **Grouping:** bugs from the last `REGRESSION_DAYS`, grouped by (area, major, minor). For each (area, major), L is the highest minor and P the next lower minor present.
- **Rates:**
  - `rate = threads(L) / max(1, days(now − firstSeen(L)))`.
  - `previousRate = threads(P created before firstSeen(L)) / max(1, days(firstSeen(L) − firstSeen(P)))`.
  - `ratio = rate / previousRate`, rounded to 1 decimal. Rates are rounded to 2.
- **`flagged`** = `threads(L) ≥ REGRESSION_MIN_THREADS && ratio ≥ REGRESSION_RATIO`.
- **Rows:** only pairs where L has at least 2 threads, flagged first, then by `threads` descending. `samples` holds the newest 5 threads of L.
- **`unparsed`** counts bug threads in the window whose version didn't parse.
**Tests:**
- `parses semver lines and rejects date builds`.
- `flags a doubled rate with 3+ threads`.
- `no previous line → never flagged, ratio null`.
- `grok bot 0.x and 1.x never compared`.
- `previous rate only counts before the new line appeared`.
- Plus `test/api.test.ts`: `regressions route`.
**Verify:** `npx vitest run test/regressions.test.ts test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** enrichment.

### Task 5: Feature write-ups in the synth job · `native`

**Files:** Modify `src/synth/schema.ts`, `src/synth/prompt.ts`, `src/synth/run.ts`, `src/store/synth.ts` (`kind` filter), `src/synth/view.ts` (docs gaps issue-only; `kind` on `SynthView`), `src/incidents/view.ts` (`ClusterView.kind`), `src/api/types.ts`, `test/synth.test.ts`, `test/api.test.ts`
**Anchor:** `src/synth/run.ts` (`synthBatch`, `validateSynth`) · `src/synth/prompt.ts` (`SYNTH_SYSTEM`)
**Uses:** `clustersNeedingSynth`, `docCandidates`, `renderClusterForSynth`, `docIndexReady`
**Provides:** `FEATURE_PROMPT_VERSION`, `FeatureSynthSchema`, `FeatureSynth`, `FEATURE_SYSTEM`, `validateFeatureSynth`, kind-aware `synthBatch`, `ClusterView.kind`, `SynthView.kind`
**Behavior:**
- **`synthBatch`:**
  - It first takes due issue clusters (unchanged rules), then due feature clusters (`kind = 'feature'`, `minThreads` `SYNTH_MIN_THREADS`, active within `BACKFILL_DAYS`, prompt version `FEATURE_PROMPT_VERSION`).
  - Both share the per-run `SYNTH_BATCH` and the hourly budget.
- **Saving a feature result:** `verdict` covered|missing, `article` null.
- **`FEATURE_SYSTEM`:**
  - Names the label rule (name the ask in sentence case, under 80 characters).
  - Sets the summary to what users want, why, and the workarounds they mention.
  - Defines covered as "a listed page shows it is already possible"; anything else is missing.
  - The reply never promises a roadmap or a date.
- **Docs gaps** lists only issue clusters.
- **`clusterLabel`** keeps working for both kinds.
**Tests:**
- `feature clusters synthesized after issues within budget`.
- `feature covered needs a citation`.
- `feature result stores no article`.
- `docs gaps excludes feature clusters`.
**Verify:** `npx vitest run test/synth.test.ts test/api.test.ts` → all passed; `npm test` passes
**Don't touch:** `SYNTH_PROMPT_VERSION`, the issue prompt.

### Task 6: Calibrate the feature prompt on dev · `native`

**Files:** Modify `src/synth/prompt.ts` (wording only) · Modify this plan (as-built)
**Behavior:**
- On the dev db, run `pulse backfill` until done (dev key, local). Then run `pulse enrich` and `pulse cluster` until caught up.
- Synthesize the 3 largest feature clusters with `pulse synth --cluster N` (3 Opus calls, more only if the prompt changes).
- Read each output against its threads:
  - The label names the ask.
  - A "covered" verdict truly cites a page where the feature exists.
  - The reply promises nothing.
- Tune the prompt and bump `FEATURE_PROMPT_VERSION` if needed. Check every cited URL with `curl -sI` for a 200, and record the results.
**Verify:** `npm test` passes; three dev feature clusters have `ok` rows
**Don't touch:** prod.

### Task 7: Feature requests read model and API · `haiku`

**Files:** Create `src/features/view.ts` · Modify `src/api/types.ts` (`FeatureRequestView`, `FeatureRequestsView`), `src/api/server.ts` (`GET /api/feature-requests`), `test/api.test.ts`
**Anchor:** `src/synth/view.ts` (`buildDocsGaps`: per-cluster loop, score, sort) · `test/api.test.ts` (`describe("phase 3 api")`, `seedCluster`, `synth`)
**Uses:** `clustersOfKindActiveSince`, `clusterLikes`, `clusterThreadsSince`, `getSynth`, `threadById`, `getBackfill`, `FEATURE_CATEGORY_ID`, `BACKFILL_DAYS`, `FEATURE_RECENT_DAYS`, `FEATURE_LIMIT`
**Provides:** `buildFeatureRequests`, `FeatureRequestView`, `FeatureRequestsView`, the route
**Behavior:**
- **Rows:** every feature cluster from `clustersOfKindActiveSince(db, "feature", now − BACKFILL_DAYS days)` becomes a row.
  - `label` is the `ok` synth's label (`labeled: true`), else the representative thread's title (`labeled: false`).
  - `verdict` is the synth verdict, or null.
  - `likes = clusterLikes`, `recentThreads = clusterThreadsSince(now − FEATURE_RECENT_DAYS days)`.
  - `score = threadCount + likes / 5 + 2 × recentThreads`, rounded to 1 decimal.
- **Order:** by `score` descending, then `lastThreadAt` descending, capped at `FEATURE_LIMIT`.
- **Totals:** `total` = all rows before the cap. `repeated` = rows with `threadCount ≥ 2`.
- **History:** `historyFrom` = the oldest `created_at` among threads in category `FEATURE_CATEGORY_ID` (null if none). `backfillDone` = `getBackfill(db, FEATURE_CATEGORY_ID).doneAt !== null`.
**Tests** (file `test/api.test.ts`, new `describe("phase 4 api")`):
- `feature requests rank by score`: clusters (3 threads, 0 likes, all recent) and (1 thread, 50 likes, old) → scores 9 and 11 → the second first.
- `unlabeled cluster uses thread title`: no synth → `labeled: false`, the label equals the thread title.
- `issue clusters are not listed`.
**Verify:** `npx vitest run test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** `src/synth/view.ts`, `buildDocsGaps`.

### Task 8: Triage page · `native`

**Files:** Create `web/src/pages/Triage.tsx`, `web/src/pages/Triage.test.tsx` · Modify `web/src/app/DetailSheet.tsx` (`extra`), `web/src/lib/api.ts`, `web/src/app/nav.ts`, `web/src/main.tsx`
**Anchor:** `web/src/pages/Escalations.tsx` · `web/src/ui/DraftPanel.tsx`
**Uses:** `TriageView`, `ThreadRow` (`signals`), `DetailSheet`, `DraftPanel`
**Provides:** `/triage`, `DetailSheet.extra`, `getTriage`, `useTriage`
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/Triage.tsx`) first.
- **h1:** "N bug reports are missing details", with the warm tail "M have none of them" when M > 0. With none: "Every recent bug report has what support needs".
- **Explanation line:** "Bug reports from the last 7 days with no staff reply, checked for the request ID, version and OS their area needs."
- **Rows:** `ThreadRow` with chips "Needs request ID", "Needs version" and "Needs OS" (warm).
- **Opening a row:** a click opens `DetailSheet`, with `extra` = `DraftPanel` "Suggested reply" (the template, its cited links, and the note "A template built from cursor.com's bug-reporting help. Copy it, check it, post it yourself.").
**Tests:**
- `headline counts threads`.
- `chips name each missing field`.
- `empty state`.
**Verify:** `npm --prefix web test` → all passed; Mavi Browser check at 1440 and 375 with the sheet open
**Don't touch:** the Escalations page.

### Task 9: Regressions page · `native`

**Files:** Create `web/src/pages/Regressions.tsx`, `web/src/pages/Regressions.test.tsx`, `web/src/ui/RatioMark.tsx`, `web/src/app/ThreadListSheet.tsx` · Modify `web/src/lib/api.ts`, `web/src/app/nav.ts`, `web/src/main.tsx`, `web/src/ui/index.ts`, `web/src/pages/Design.tsx` + `design-samples.ts` (RatioMark specimen)
**Anchor:** `web/src/pages/Escalations.tsx` · `web/src/app/ClusterSheet.tsx` (sheet shell, Escape and focus handling) · `web/src/ui/Timeline.tsx` (bar colours, tooltips)
**Uses:** `RegressionsView`, `RegressionView`, `ThreadRow`, `SignalChip`
**Provides:** `/regressions`, `RatioMark`, `ThreadListSheet`, `getRegressions`, `useRegressions`
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/Regressions.tsx`) first.
- **h1:** "N versions doubled their bug rate" with a hot tail naming the top one ("Agent 3.27 at 3.1×"). With none flagged: "No version stands out".
- **Rows:** a button-row per pair, with:
  - the area (row title) and the mono line `3.27 vs 3.26`;
  - the rates as text ("1.4 a day vs 0.4 a day");
  - `RatioMark`: two horizontal bars scaled to the larger rate, previous in Bar Grey, newest hot when flagged, else Bar Grey;
  - a chip, "3.5× · flagged" (hot) or "No earlier version to compare" (neutral).
- **Opening a row:** `ThreadListSheet` with the newest line's sample threads.
- **Footer:** the honesty line, plus "N bug reports gave a version Pulse couldn't read" when `unparsed > 0`.
**Tests:**
- `flagged rows first with ratio chip`.
- `no previous line copy`.
- `honesty line present`.
**Verify:** `npm --prefix web test` → all passed; browser check at 1440 and 375
**Don't touch:** `Timeline`.

### Task 10: Feature requests page · `native`

**Files:** Create `web/src/pages/FeatureRequests.tsx`, `web/src/pages/FeatureRequests.test.tsx` · Modify `web/src/ui/VerdictChip.tsx` (`kind`), `web/src/app/ClusterSheet.tsx` (feature breakdown: no article panel, feature verdict words), `web/src/lib/api.ts`, `web/src/app/nav.ts`, `web/src/main.tsx`, `web/src/pages/Design.tsx` (feature verdict specimens)
**Anchor:** `web/src/pages/Escalations.tsx` (`RankedList`) · `web/src/ui/GapRow.tsx`
**Uses:** `FeatureRequestsView`, `ClusterSheet`, `VerdictChip`
**Provides:** `/feature-requests`, `VerdictChip` `kind`, `getFeatureRequests`, `useFeatureRequests`
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/FeatureRequests.tsx`) first.
- **h1:** "N requests asked more than once" (N = `repeated`), with the warm tail "the top one N times" (the top row's `threadCount`). With none repeated: "No request asked twice yet".
- **Ranked rows:** the mono rank column, then the label button (stretched, opening `ClusterSheet`). Under it, the mono meta `area · N threads · L likes · last <age>` and chips:
  - the verdict, when present ("Already possible" cool or "Not in the docs" neutral);
  - "Asked N times in 14 days" (warm) when `recentThreads ≥ 2`;
  - "Not labeled yet" (neutral) when `labeled` is false and `threadCount ≥ 2`.
- **Backfill note:** while `backfillDone` is false, a quiet line reads "History so far reaches back to <date>; Pulse is still loading 90 days."
- **Cluster sheet for a feature cluster:** the verdict chip uses the feature words, there is no "Drafted help article" panel, and "Suggested reply" stays.
**Tests:**
- `ranked with rank column`.
- `backfill note while loading`.
- `feature verdict words`.
**Verify:** `npm --prefix web test` → all passed; browser check at 1440 and 375 with the sheet open
**Don't touch:** Docs gaps page.

### Task 11: E2E, finish review, deploy · `native`

**Files:** Modify `test/fixtures/e2e/seed.ts` (a triage-able bug, two Agent version lines that flag, a feature cluster with a synth row, a `backfill_state` row), `e2e/modules.spec.ts`, `e2e/now.spec.ts` (375 sweep adds the three routes), `web/DESIGN.md`, this plan (as-built)
**Behavior:**
- **E2E, keyboard only:**
  - `/triage`: open the row, see "Needs version", copy the reply, Escape back to the row.
  - `/regressions`: the flagged row shows its ratio chip, and opening it lists its threads.
  - `/feature-requests`: open the top ask; the sheet shows "Already possible" and no article panel.
- **Finish review:** captures of all three pages and their sheets at 1440 and 375, in `web/.impeccable/review/p4/`. Fix until the reviewer says ship, then update DESIGN.md.
- **Outward, asked first:**
  - Merge `phase-4` to `main` and push.
  - On prod: watch the `backfill` source go ok and `backfilled` grow; `synthLastHour ≤ 20`; `curl -sI` the two triage doc URLs and every feature citation for 200.
**Tests** (file `e2e/modules.spec.ts`): `triage: open, copy reply, escape back` · `regressions: flagged row opens its threads` · `feature requests: open ask shows feature breakdown`
**Verify:** `npm test` passes; `npm run build && npm run e2e` → 8 passed; the prod checks above
**Don't touch:** Railway config, gateway routes.

## As built (2026-10-28)

All 11 tasks built on `phase-4`. Task 7 went to Haiku and passed review unchanged. The rest ran native.

**Deviations from the plan**
- `Unclustered.kind` is optional and defaults to `"issue"`, so phase 1–3 callers and fixtures didn't change.
- Incident bursts (`burstsWithMembers`) read issue clusters only. A feature cluster that grows fast is not an outage.
- `SynthView.kind` comes from the cluster's own `kind`, not from the stored prompt version. Bumping `FEATURE_PROMPT_VERSION` would otherwise have turned older feature rows into issues until they were rewritten.
- The Feature requests headline tail is "the most asked N times": the largest `threadCount` among the rows, not rank 1's. Score weighs likes and recent asks, so rank 1 often has fewer threads (on dev, rank 1 had 2 threads and the most asked had 5).
- The `ThreadListSheet` copies the cluster sheet's shell (Escape closes the thread first, then the list) instead of sharing a component with it.

**Backfill**
- On dev, category 5 listed 21 pages (660 threads, back to 2026-07-30 plus two older ones from the live poll). Some list and detail fetches hit intermittent 429s. A failed list page keeps its cursor and a failed detail stays missing, and both are retried on the next run (every 5 min in prod). Getting every detail on dev took about 60 single-step runs.
- Enrich is sequential at about 8 s per thread, so a full 90-day backfill costs about 660 Haiku calls and takes about 1.5 h for the worker to catch up after deploy.

**Calibration (Task 6), on a partial backfill**
- It ran with 320 of 660 feature threads enriched (Ricardo's call: don't wait). Clusters were small (largest 5, 5, 4 threads), so prod's ranking will look different once the backfill is enriched.
- `f1` on clusters 103 (move chats between workspaces), 197 (permanent chat delete) and 156 (per-device Grok Bot notifications): all three were `ok` with verdict `missing`, labels named the ask, and the citations were real.
- Two `f1` faults:
  - Every reply claimed an action the staff member may not have taken ("I've logged your request", "passed it along as feedback").
  - Replies ran about 200 words.
- `f2` adds "At most 150 words" and "Never claim an action the staff member may not have taken". Re-run on the same three clusters: 132–144 words, no claimed actions, and each ends with a question. 6 Opus calls in total.
- Every cited URL returned 200 (`curl -sL`): agent/projects, configuration/worktrees, agent/agents-window, agent/tools/search, help/troubleshooting/install-issues (it does document "Delete Old Chats"), help/ai-features/side-chats, release-notes, cloud-agent/security, grok-bot/settings, help/grok-bot/mobile, help/grok-bot/how-to, help/ai-features/multi-agent.

**Observation for Ricardo (no code change)**
- On dev, Regressions flagged Agent 3.27 at 2.1× against a single 3.26 report. The previous rate has a 1-day floor, so a single report just before the new line appeared reads as 1.0 a day. A minimum on `previousThreads` (2 or 3) would make the flag sturdier. That is a product call.

**Finish review**
- Captures are in `web/.impeccable/review/p4/`: triage, regressions and feature-requests (pages and sheets at 1440 and 375), the synthesized feature sheet, and /design `#ratio` and `#docs-gap`.
- Fixed from the captures:
  - The Feature requests meta overflowed by 15px at 375 (now `nowrap` only from 768px).
  - The headline tail (see above).
  - The feature cluster sheet header read "same problem" (now "same request").
  - The Regressions footer rule now spans the column.
- The review was a self-review inside a worker fork, which can't spawn the separate finish-reviewer agent. The main session should decide whether to run the independent reviewer before merge.

**As built (2026-10-28, Ricardo's call before merge):** `REGRESSION_MIN_PREVIOUS = 3`. A pair is only flagged when the previous line has 3+ reports before the newer one appeared; below that the row says "Too few reports on 3.26 to compare". On dev, Agent 3.27 had been flagged at 2.1× against a single 3.26 report. Prod moved to the Railway project `aibm` the same day; the public URL is https://pulse.javierivero.com (also cursor-pulse.up.railway.app).

**Parallel enrich (added after the as-built, asked by Ricardo)**
- `enrichBatch` now runs a worker pool (`ENRICH_CONCURRENCY = 6`) and loops embeddings up to 4 × 64 per batch, so vectors keep up. A gateway error stops new work, and extractions already in flight finish and are saved. The CLI takes `pulse enrich --concurrency N` (1–32).
- Measured on dev against gw.mavi.to:

  | Concurrency | Result | Rate |
  |---|---|---|
  | 1 (before) | sequential | about 8 s per thread |
  | 6 | 53 threads in 112 s | about 2.1 s per thread |
  | 10 | 33 threads in 48 s | about 1.5 s per thread, no errors |
  | 20 | nginx 502 within 3 s | none |

- 20 is too much for the gateway. The worker stays at 6, since it shares the gateway with the synth job and other bots. A one-off catch-up from the CLI can use 10.
- At 6, the worker's 25-thread batch takes about 50 s, which fits its 60 s interval: about 25 threads a minute against about 7 before. The 90-day backfill should enrich in about 30 min instead of 1.5 h.
