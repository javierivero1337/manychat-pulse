# Cursor Pulse

## Spec

**Goal:** a public, polished support co-pilot for Cursor's forum that shows what's on fire, what the docs say about it, and who's waiting, updated every two minutes.

**Why:** forum.cursor.com gets about 120 bug threads every 48 hours, and 45 of the last 119 were about Grok Bot. Staff reply fast (median first staff reply around 1h), but 6 of 30 sampled threads got no staff reply, only 11 of 119 have an accepted answer, 10 titles carry support ticket IDs (users escalating in public), and outages land as 5–15 duplicate threads that nobody links to the status page. The docs (cursor.com/llms.txt, 328 English `.md` pages; 331 unique URLs counting 3 translated examples) are never compared against what users actually report. This is a fresh rewrite that merges `cursor-forum-insights`, `askcursordocs` and `cursor-helpcenter` (all in `aibuildersmx`, cloned in `Sites/aibuilders/_cursor-src/`) into one product, aimed at Cursor support and DevRel people.

**Design:**

*Runtime.* One Node 24 process on Railway with a volume at `/data`, auto-deploying from `main` of `aibuildersmx/cursor-pulse`. SQLite (`better-sqlite3`) plus `sqlite-vec` in `/data/pulse.db`. The process runs the Fastify API, serves the built SPA, and runs the worker scheduler in-process.

*Sources* (independent, each retried with backoff, each recording `last_ok_at`):
- `forum`: every 2 min, Discourse JSON from `/latest.json` and per-category lists, then `/t/{id}.json` for new or changed threads. Upserts threads and posts with staff flags. A backfill CLI loads history.
- `status`: every 2 min, `status.cursor.com/api/v2/incidents.json`. Upserts incidents and their updates.
- `docs`: daily, `cursor.com/llms.txt` → fetch each `.md` and upsert by content hash.

*LLM:* only through the Mavi gateway (`https://gw.mavi.to`). `extract` uses route `cursor-pulse-fast` (Haiku 5.5: quick per-thread analysis) on `/v1/messages`, with one forced tool whose input schema is the Zod enrichment schema. `synthesize` uses route `cursor-pulse-best` (Opus 5.5: the final breakdown). `embed` uses `/v1/embeddings` with a named model (`voyage-4`, 1024 dims), and the model name is stored next to each vector. One project key, `cursor-pulse-prod`, in Railway; developers get their own `cursor-pulse-dev-*` keys.

*Pipeline:* thread in → enrich (fast extraction + embedding) → cluster (nearest open cluster above a threshold, otherwise a new one) → module read models (SQL/vector queries) → synth per cluster on material change (debounced to 30 min per cluster, global `SYNTH_MAX_PER_HOUR`). Every step is idempotent and keyed by thread id plus `prompt_version`.

*Modules:*
1. **Incidents:** an issue cluster with at least `BURST_MIN_THREADS` (4) new threads in `BURST_WINDOW_MIN` (120) is a burst. It's matched to a status incident that overlaps in time and matches by keyword or area. A burst with no incident is flagged "ahead of status page" with the minutes elapsed.
2. **Docs gaps:** for each cluster, synth greps and reads the docs and returns `covered` (with cited paths), `stale` (a doc contradicts reports) or `missing` (with a drafted article). Ranked by size × recency.
3. **Escalations:** a score built from hours without a staff reply, ticket ID present, negative sentiment, reply count, and membership in a live burst. The UI shows the reasons as chips.
4. **Triage:** threads whose kind requires fields they lack (a bug needs request ID, version and OS). A drafted "please add" reply names exactly what's missing.
5. **Regressions:** issue rate per app version against the previous version on the same product area. Flagged when it's at least 2× and has at least 3 threads.
6. **Feature requests:** feature-request clusters ranked by threads + likes + 14-day activity, labeled by synth, linked to source threads. Uses backfill for history.

*API:* read-only JSON, public, no login. Nothing a visitor does spends LLM money. Drafts are copy-only; the app never posts to the forum.

*Web:* Vite + React 19 + Tailwind 4 + shadcn (CLI 4.x) themed with Cursor tokens (`#14120b` background, `#1b1913` cards, heat `#cf2d56` / `#f54e00` / `#1f8a65`). Dark by default with a light theme. React Bits (through the shadcn registry) only for small motion: count-up, live pulse, list enter, synth shimmer, all gated by `prefers-reduced-motion`. Our own design system lives in `web/src/ui/`: `Stat`, `SignalChip`, `ThreadRow`, `ClusterCard`, `Timeline`, `DraftPanel`, `EmptyState`, `LiveDot`, shown on `/design`. Layout: a sidebar with Now plus six modules, and a right-side detail sheet for any cluster or thread. Quiet typography (sentence case; caps only for captions), AA contrast, full keyboard navigation, 375px mobile. Footer: "Unofficial. Built on public forum data."

*Errors:* a failing source never breaks the others. The UI shows staleness ("forum data 6 min old") from `last_ok_at`. An extraction that fails Zod is retried once, then `enrich_failed` (counted on `/api/health`). With the gateway down, enrichment queues and synth pauses. Forum requests are budgeted (`FORUM_RPM`, default 30) and send a real `User-Agent`.

*Repo:* `aibuildersmx/cursor-pulse`, private. `main` is protected (PR + green CI). Javier (`javierivero1337`, org admin) is invited to the Railway project. `AGENTS.md` + `CLAUDE.md`. The old three repos get archived after v1 is live.

**Out of scope:** posting to the forum or any write-back to Cursor; user accounts or login; visitor-triggered LLM runs; multi-tenant or other Discourse forums; Cursor SDK; Firecrawl and headless scraping (llms.txt makes them unnecessary); Postgres.

**Phases** (each one deployable, each with its own plan doc):
1. Platform + Now (**this plan**).
2. Clustering + Incidents + Escalations.
3. Synth + Docs gaps.
4. Triage + Regressions + Feature requests (with backfill).
5. impeccable audit + polish + archive the old repos.

Phases 2–5 each get a plan doc (`docs/plans/<date>-phase-N-*.md`) written when the previous phase ships, against the code that exists then.

**Done when (phase 1):**
- `https://<railway-domain>/` loads Now with live data. Forum, status and docs sources show `last_ok_at` within 5 min (forum, status) and 26 h (docs).
- New forum threads appear enriched (kind, area, version, OS, request ID, ticket IDs, sentiment, summary) within 5 min of posting.
- `/design` renders every design-system component in dark and light.
- A push to `main` deploys automatically. Javier can open a PR, CI runs, and a merge deploys.
- `npm test` passes; the Playwright smoke test of Now passes against `npm run start` with fixtures.
- Gateway usage for project `cursor-pulse` is visible at `/usage/summary?project=cursor-pulse`.

## Plan

**Style:** no code. Signatures yes, bodies no.
**Test command:** `npm test` (Vitest, root + `web`), `npm run typecheck`, `npm run e2e` (Playwright)
**Constraints:**
- Node 24 (`engines.node: ">=24"`), ESM, TypeScript strict, `.js` suffix on relative imports (as in `_cursor-src/cursor-forum-insights/src`).
- Deps: `fastify@5`, `@fastify/static@10`, `zod@4`, `better-sqlite3@13`, `sqlite-vec@0.1.9`, `@anthropic-ai/sdk@1`, `openai@7` (embeddings client only), `dotenv`, `vitest@5`, `tsx`, `typescript@7`.
- Web: `vite@8`, `react@19`, `tailwindcss@4` + `@tailwindcss/vite`, shadcn CLI 4.x (`npx shadcn@latest`), React Bits via the `@react-bits` shadcn registry, `motion@14`.
- Env (all read in `src/config.ts` only): `PORT`, `DATA_DIR` (default `./data`, prod `/data`), `GATEWAY_URL` (default `https://gw.mavi.to`), `GATEWAY_KEY`, `ROUTE_FAST` (`cursor-pulse-fast`), `ROUTE_BEST` (`cursor-pulse-best`), `EMBED_MODEL` (`voyage-4`), `EMBED_DIMS` (1024), `FORUM_BASE` (`https://forum.cursor.com`), `STATUS_URL` (`https://status.cursor.com/api/v2/incidents.json`), `DOCS_INDEX_URL` (`https://cursor.com/llms.txt`), `FORUM_RPM` (30), `WORKER` (`on`|`off`, default `on`).
- No secret in git. `.env.example` lists every variable with no values.
- Every external call (forum, status, docs, gateway) goes through an injectable function so tests never touch the network.
- Times are stored as ISO-8601 UTC text.
- Never call the gateway from a request handler.

### Interfaces

Config and logging
- `src/config.ts`: `export const config: Config` · `type Config = { port, dataDir, gatewayUrl, gatewayKey, routeFast, routeBest, embedModel, embedDims, forumBase, statusUrl, docsIndexUrl, forumRpm, worker }`
- `src/logger.ts`: `log(level: "info"|"warn"|"error", msg: string, data?: unknown): void` (one JSON line to stdout)

Store (`src/store/`)
- `openDb(path: string, embedDims = 1024): Db` (loads sqlite-vec, runs migrations) · `type Db = Database.Database` from better-sqlite3 (in `src/store/types.ts`, re-exported by `src/store/db.ts`)
- `migrate(db: Db, embedDims = 1024): void` · migrations in `src/store/migrations.ts` (a TS array, because tsc doesn't ship .sql; amended in Task 2)
- Row types in `src/store/types.ts`: `ThreadRow` (camelCase; `firstStaffReplyAt?: string|null` is set only by a detail fetch), `ListedTopic = Omit<ThreadRow,"firstStaffReplyAt"|"fetchedAt">`, `PostRow`, `ThreadForEnrich`, `ThreadRecord = ThreadRow & { firstStaffReplyAt: string|null; hasStaffReply: boolean; enrichment: Enrichment|null }`, `IncidentRow` (`updates: {status, body, createdAt}[]`), `DocRow`, `SourceName`, `SourceState`
- Tables: `threads(id INTEGER PK, category_id, title, slug, created_at, last_posted_at, posts_count, like_count, views, has_accepted_answer, first_staff_reply_at NULL, fetched_at)` · `posts(id INTEGER PK, thread_id, post_number, author, is_staff, created_at, text)` · `enrichments(thread_id PK, prompt_version, kind, area, app_version NULL, os NULL, model NULL, has_request_id, ticket_ids JSON, sentiment, summary, status 'ok'|'failed', error NULL, created_at)` · `vec_threads` (vec0, `embedding float[1024]`, rowid = thread id) · `incidents(id TEXT PK, name, impact, status, created_at, resolved_at NULL, updates JSON, shortlink)` · `docs(path TEXT PK, title, section, markdown, hash, fetched_at)` · `source_state(source TEXT PK, last_ok_at NULL, last_error NULL, last_error_at NULL)`
- `src/store/threads.ts`: `upsertThread(db, t: ThreadRow): void` · `upsertPosts(db, posts: PostRow[]): void` · `threadsNeedingDetail(db, list: ListedTopic[]): number[]` · `threadsNeedingEnrichment(db, promptVersion: string, limit: number, nowIso?: string): ThreadForEnrich[]` · `recentThreads(db, opts: { limit: number; sinceIso?: string }): ThreadRecord[]` · `waitingThreads(db, opts: { minHours: number; nowIso: string; limit?: number }): ThreadRecord[]` (also excludes threads with an accepted answer)
- `src/store/enrichments.ts`: `saveEnrichment(db, threadId: number, e: Enrichment, promptVersion: string): void` · `markEnrichFailed(db, threadId: number, promptVersion: string, error: string): void` · `saveEmbedding(db, threadId: number, v: Float32Array, dims = 1024): void`
- `src/store/incidents.ts`: `upsertIncident(db, i: IncidentRow): void` · `incidentsSince(db, sinceIso: string): IncidentRow[]` (also includes any unresolved incident)
- `src/store/docs.ts`: `upsertDoc(db, d: DocRow): "inserted"|"updated"|"unchanged"` · `docCount(db): number`
- `src/store/sourceState.ts`: `markOk(db, source: SourceName, atIso: string): void` · `markError(db, source: SourceName, err: string, atIso: string): void` · `getSourceStates(db): SourceState[]` · `type SourceName = "forum"|"status"|"docs"|"enrich"`

Sources (`src/sources/`)
- `type Fetcher = (url: string) => Promise<{ status: number; text: string }>` · `httpFetcher(opts: { rpm: number; userAgent: string }): Fetcher`
- `src/sources/forum.ts`: `parseTopicList(json: unknown): ListedTopic[]` · `parseTopicDetail(json: unknown): { thread: ThreadRow; posts: PostRow[] }` · `pollForum(db, fetch: Fetcher, base: string): Promise<{ listed: number; fetched: number }>`
- `src/sources/status.ts`: `parseIncidents(json: unknown): IncidentRow[]` · `pollStatus(db, fetch: Fetcher, url: string): Promise<{ upserted: number }>`
- `src/sources/docs.ts`: `parseLlmsTxt(text: string): { url: string; section: string }[]` · `pollDocs(db, fetch: Fetcher, indexUrl: string): Promise<{ inserted: number; updated: number; unchanged: number }>`

LLM (`src/llm/`)
- `src/llm/gateway.ts`: `type Llm = { extract<T>(args: { system: string; user: string; schema: z.ZodType<T>; toolName: string }): Promise<T>; embed(texts: string[]): Promise<Float32Array[]> }` · `gatewayLlm(cfg: Pick<Config, "gatewayUrl"|"gatewayKey"|"routeFast"|"embedModel"|"embedDims">): Llm` · `class LlmError extends Error { kind: "schema"|"http"|"network" }`
- `src/llm/fake.ts`: `fakeLlm(opts: { extract?: (user: string) => unknown; dims: number }): Llm`

Enrich (`src/enrich/`)
- `src/enrich/schema.ts` (created in Task 2, because the store needs the type): `EnrichmentSchema` (Zod) · `AREAS` (18 fixed areas) · `type Enrichment = { kind: "bug"|"question"|"feature"|"billing"|"other"; area: (typeof AREAS)[number]; appVersion: string|null; os: "mac"|"windows"|"linux"|"web"|"ios"|"android"|null; model: string|null; hasRequestId: boolean; ticketIds: string[]; sentiment: -2|-1|0|1|2; summary: string }` · `PROMPT_VERSION = "e1"`
- `src/enrich/prompt.ts`: `ENRICH_SYSTEM: string` · `renderThreadForEnrich(t: ThreadForEnrich): string`
- `src/enrich/run.ts`: `enrichBatch(db, llm: Llm, limit: number, embedDims = 1024): Promise<{ ok: number; failed: number }>` · `postProcess(e: Enrichment, t: ThreadForEnrich): Enrichment`

Worker
- `src/worker.ts`: `type Job = { name: SourceName; everyMs: number; run: () => Promise<unknown> }` · `type Clock = { now(); setTimeout(fn, ms); clearTimeout(h) }` · `startWorker(jobs: Job[], clock?: Clock): { stop(): Promise<void> }` (stop waits for in-flight runs; amended in Task 8)
- `src/jobs.ts`: `type Fetchers = { forum: Fetcher; status: Fetcher; docs: Fetcher }` · `sourceFetchers(config, make: (rpm) => Fetcher): Fetchers` (one rate-limit queue per source: forum `FORUM_RPM`, status and docs 60/min, so the ~6 min docs crawl never delays a forum poll) · `buildJobs(db, { config, fetchers, llm }): Job[]` · `ENRICH_LIMIT = 25`

API (`src/api/`)
- `buildServer(db: Db, opts: { webDist: string | null; forumBase: string; now?: () => Date }): FastifyInstance` (`forumBase` builds thread URLs; static only when `webDist` exists)
- `GET /api/health` → `{ ok: true, sources: SourceState[], counts: { threads, enriched, enrichFailed, docs, incidents } }`
- `GET /api/now` → `NowView = { generatedAt, sources: SourceState[], stats: { threads24h, waiting4h, activeIncidents, grokShare24h }, topArea2h: { area: string; count: number } | null, volume: { hour: string; count: number }[] (48 buckets), incidents: IncidentRow[] (last 48h), waiting: ThreadView[] (top 5 by hours waiting) }`
- `GET /api/threads?limit&since` → `{ threads: ThreadView[] }`
- `type ThreadView = { id, title, url, categoryId, createdAt, postsCount, hoursWithoutStaff: number|null, enrichment: Enrichment | null }`
- Shared types for the web: `src/api/types.ts` (imported by `web` through the `@api/types` path alias)

Entry points
- `src/main.ts` (written right after Task 9, because it needs `buildServer`): opens the db, builds the server, starts the worker when `config.worker === "on"`, listens on `config.port`
- `src/cli.ts`: `pulse poll <forum|status|docs>` · `pulse enrich [--limit N]` (dev and ops)

Web (`web/src/`)
- `ui/tokens.css` (CSS variables for both themes) · `ui/Stat.tsx`, `ui/SignalChip.tsx`, `ui/ThreadRow.tsx`, `ui/ClusterCard.tsx`, `ui/Timeline.tsx`, `ui/DraftPanel.tsx`, `ui/EmptyState.tsx`, `ui/LiveDot.tsx`, `ui/index.ts`
- `lib/api.ts`: `getNow(): Promise<NowView>` · `useNow(): { data, error, isLoading }` (polls every 60s)
- `app/Shell.tsx` (sidebar + theme toggle + footer) · `app/routes.tsx` (`/`, `/design`, and placeholder routes for the six modules) · `pages/Now.tsx` · `pages/Design.tsx` · `app/DetailSheet.tsx`

Deploy
- `Dockerfile` (node:24-slim, builds the server + web, `CMD node dist/src/main.js`) · `railway.json` (Dockerfile builder, healthcheck `/api/health`) · `.github/workflows/ci.yml` (typecheck + test + build on PR and push)

### Task 1: Repo scaffold, config, logger · `haiku`

**Files:** Create `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `.env.example`, `src/config.ts`, `src/logger.ts`, `test/config.test.ts`, `AGENTS.md`, `CLAUDE.md` (one line: `@AGENTS.md`), `README.md`
**Anchor:** `../_cursor-src/cursor-forum-insights/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/config.ts` for shape; `src/logger.ts` there writes files, ours writes JSON lines to stdout.
**Uses:** nothing.
**Provides:** `config`, `Config`, `log`.
**Behavior:**
- Scripts: `dev` (`tsx watch src/main.ts`), `build` (`tsc -p tsconfig.json && npm --prefix web run build`), `start` (`node dist/src/main.js`), `test` (`vitest run && npm --prefix web test`), `typecheck` (`tsc --noEmit -p tsconfig.json && npm --prefix web run typecheck`), `e2e` (`playwright test`), `pulse` (`tsx src/cli.ts`).
- Given no env vars, `config` has every default listed under Constraints, and `gatewayKey` is `""`.
- Given `DATA_DIR=/data`, `config.dataDir` is `/data`. Given `FORUM_RPM=abc`, loading config throws `Error("FORUM_RPM must be a positive integer")`.
- `log("info","x",{a:1})` writes exactly one line to stdout that parses as JSON with keys `t`, `level`, `msg`, `data`.
- `.gitignore` covers `node_modules`, `dist`, `data`, `.env`, `web/dist`, `test-results`, `playwright-report`.
- `AGENTS.md`: what the app is (two paragraphs from the Spec Goal + Why), the commands, the env table, the rule "never call the gateway from a request handler", and "drafts are copy-only, never post to the forum".
**Tests** (file `test/config.test.ts`):
- `defaults`: empty env → `forumRpm` 30, `embedDims` 1024, `routeFast` "cursor-pulse-fast".
- `bad rpm`: `FORUM_RPM=abc` → throws with that exact message.
**Verify:** `npx vitest run test/config.test.ts` → 2 passed.
**Don't touch:** `../_cursor-src/**`.

### Task 2: Store with migrations and sqlite-vec · `native`

**Files:** Create `src/store/db.ts`, `src/store/migrations/001_init.sql`, `src/store/threads.ts`, `src/store/enrichments.ts`, `src/store/incidents.ts`, `src/store/docs.ts`, `src/store/sourceState.ts`, `src/store/types.ts`, `test/store.test.ts`
**Uses:** `config`.
**Provides:** every name under Interfaces → Store.
**Behavior:**
- `openDb(":memory:")` loads sqlite-vec and creates every table; `select vec_version()` returns a string.
- Migrations are recorded in `schema_migrations(version)`, and running `migrate` twice is a no-op.
- `upsertThread` with the same id updates mutable columns and never duplicates the row.
- `threadsNeedingDetail` returns ids that are new or whose listed `last_posted_at` / `posts_count` differ from the stored values.
- `threadsNeedingEnrichment` returns threads with no enrichment for `promptVersion`, plus `failed` rows older than 1 h, newest first, up to `limit`.
- `waitingThreads` returns threads with no staff post, created at least `minHours` before `nowIso`, ordered by age, oldest first.
- `saveEmbedding` with a vector whose length isn't `embedDims` throws `Error("embedding has N dims, expected 1024")`.
- `upsertDoc` returns `unchanged` when the hash matches.
**Tests** (file `test/store.test.ts`): `migrates idempotently`, `vec loaded`, `upsert thread no dup`, `needs detail on change`, `needs enrichment includes stale failed`, `waiting excludes staff-replied`, `embedding dim check`, `doc unchanged by hash`.
**Verify:** `npx vitest run test/store.test.ts` → 8 passed.

### Task 3: Fetcher and forum source · `haiku`

**Files:** Create `src/sources/fetcher.ts`, `src/sources/forum.ts`, `test/forum.test.ts`, `test/fixtures/forum/latest.json`, `test/fixtures/forum/topic.json`, `test/fixtures/forum/topic-staff.json`
**Anchor:** `../_cursor-src/cursor-forum-insights/src/fetchForum.ts` (`normalizeTopicList`, `normalizeTopicDetail`, `stripHtml`) and `../_cursor-src/cursor-forum-insights/test/fetchForum.test.ts`.
**Uses:** `Fetcher`, `upsertThread`, `upsertPosts`, `threadsNeedingDetail`, `markOk`, `markError`, `ThreadRow`, `PostRow`, `ListedTopic`.
**Provides:** `httpFetcher`, `parseTopicList`, `parseTopicDetail`, `pollForum`.
**Behavior:**
- Fixtures are real payloads: run `curl -sL https://forum.cursor.com/latest.json`, then pick one `/t/{id}.json` with no staff post and one with a staff post (`post.staff === true`). Save them trimmed to at most 5 topics and 5 posts each.
- `httpFetcher` waits so that no more than `rpm` requests start in any 60 s window, follows redirects, and sends `User-Agent: cursor-pulse (+https://github.com/aibuildersmx/cursor-pulse)`.
- `parseTopicList` skips pinned topics and maps `id, title, slug, category_id, created_at, last_posted_at, posts_count, like_count, views, has_accepted_answer`.
- `parseTopicDetail` maps posts with `is_staff = staff || admin || moderator`, `text` = HTML stripped, and sets `thread.first_staff_reply_at` to the `created_at` of the first staff post after post 1, otherwise null.
- `pollForum` fetches `/latest.json`, upserts the listed fields, fetches detail only for `threadsNeedingDetail` (at most 40 per poll), then `markOk(db,"forum",now)`.
- Error: a non-200 on `/latest.json` → `markError(db,"forum","HTTP <status>",now)` and resolves `{ listed: 0, fetched: 0 }` without throwing. A non-200 on one detail → that thread is skipped and the rest continue.
**Tests** (file `test/forum.test.ts`): `parses list skipping pinned`, `staff flag and first staff reply`, `no staff → null`, `poll fetches only changed details` (fake Fetcher counts calls), `latest 500 marks error`.
**Verify:** `npx vitest run test/forum.test.ts` → 5 passed.
**Don't touch:** `src/store/**`.

### Task 4: Status source · `haiku`

**Files:** Create `src/sources/status.ts`, `test/status.test.ts`, `test/fixtures/status/incidents.json`
**Anchor:** `src/sources/forum.ts` (from Task 3): same poll/parse split and error handling.
**Uses:** `Fetcher`, `upsertIncident`, `markOk`, `markError`, `IncidentRow`.
**Provides:** `parseIncidents`, `pollStatus`.
**Behavior:**
- Fixture: `curl -sL https://status.cursor.com/api/v2/incidents.json`, trimmed to 6 incidents.
- `parseIncidents` maps `id, name, impact, status, created_at, resolved_at, shortlink`. `updates` is a JSON array of `{ status, body, created_at }` from `incident_updates`.
- `pollStatus` upserts every incident and calls `markOk(db,"status",now)`. A non-200 calls `markError` and resolves `{ upserted: 0 }`.
**Tests** (file `test/status.test.ts`): `parses 6 incidents`, `resolved_at null when unresolved`, `500 marks error`.
**Verify:** `npx vitest run test/status.test.ts` → 3 passed.

### Task 5: Docs source from llms.txt · `haiku`

**Files:** Create `src/sources/docs.ts`, `test/docs.test.ts`, `test/fixtures/docs/llms.txt`, `test/fixtures/docs/page.md`
**Anchor:** `src/sources/status.ts` (from Task 4).
**Uses:** `Fetcher`, `upsertDoc`, `markOk`, `markError`, `DocRow`.
**Provides:** `parseLlmsTxt`, `pollDocs`.
**Behavior:**
- Fixture: the first 40 lines of `curl -sL https://cursor.com/llms.txt` plus one real `.md` page.
- `parseLlmsTxt` returns every `https://cursor.com/...md` URL with the nearest preceding `## ` heading as `section`.
- `pollDocs` fetches each page (through the same rate-limited Fetcher), sets `title` from the first `# ` line (or else the URL's last path segment), `path` from the URL path, and `hash` as the sha256 of the body. It returns the counts from `upsertDoc`.
- Error: an index fetch failure → `markError(db,"docs",...)` and zero counts. A single page failure is skipped.
**Tests** (file `test/docs.test.ts`): `parses urls with sections`, `title from heading`, `second poll unchanged`, `index 404 marks error`.
**Verify:** `npx vitest run test/docs.test.ts` → 4 passed.

### Task 6: Gateway LLM client · `native`

**Files:** Create `src/llm/gateway.ts`, `src/llm/fake.ts`, `test/llm.test.ts`
**Uses:** `config`, `Config`.
**Provides:** `Llm`, `gatewayLlm`, `fakeLlm`, `LlmError`.
**Behavior:**
- `extract` calls `@anthropic-ai/sdk` with `baseURL = gatewayUrl`, `apiKey = gatewayKey`, `model = routeFast`, one tool named `toolName` whose `input_schema` is the JSON Schema of `schema` (`z.toJSONSchema`), `tool_choice` forced to that tool, `max_tokens` 1024. The tool input is parsed with `schema`, and a parse failure throws `LlmError` kind `schema`.
- `embed` calls `openai` embeddings with `baseURL = gatewayUrl + "/v1"`, `model = embedModel`, in batches of at most 64 inputs, and returns `Float32Array`s. A dimension mismatch against `embedDims` throws `LlmError` kind `schema`.
- An HTTP 4xx or 5xx becomes `LlmError` kind `http`, with the status in the message. Connection failures become `network`.
- Live check (done 2026-10-27 with key 65 `cursor-pulse-dev-ricardo`, Keychain service `mavi-gateway`): forced tool use works on route `fast` (answered by claude-haiku-5-5) and `voyage-4` returns 1024 dims. **Gotcha:** the gateway returned the tool input wrapped as `{ "input": "<JSON string>" }`. `extract` must accept both shapes: when the block input is an object whose only key is `input` with a string value, JSON.parse that string and then validate; otherwise validate the object. Test `extract unwraps stringified input` covers it. Until Task 13 creates `cursor-pulse-fast`, dev uses `ROUTE_FAST=fast`.
**Tests** (file `test/llm.test.ts`, against a local Fastify stub of the gateway): `extract returns parsed tool input`, `extract schema mismatch → LlmError schema`, `embed batches 130 into 3 calls`, `embed dim mismatch`, `500 → LlmError http`, `extract unwraps stringified input`, `extract coerces stringified values` (the route also stringified top-level values such as `"true"`, `"-1"` and `'["T-I8096"]'`; on a first validation failure, `coerceJsonStrings` parses JSON-literal strings and validates once more). Measured: ~8 s per extraction on `fast`.
**Verify:** `npx vitest run test/llm.test.ts` → 7 passed.

### Task 7: Enrichment · `native`

**Files:** Create `src/enrich/schema.ts`, `src/enrich/prompt.ts`, `src/enrich/run.ts`, `test/enrich.test.ts`, `test/fixtures/enrich/threads.json` (8 real threads covering bug-with-request-id, bug-missing-fields, Grok Bot outage, billing, feature request, question, ticket ID in title, Spanish-language thread)
**Uses:** `Llm`, `threadsNeedingEnrichment`, `saveEnrichment`, `markEnrichFailed`, `saveEmbedding`, `markOk`, `markError`.
**Provides:** `EnrichmentSchema`, `Enrichment`, `PROMPT_VERSION`, `ENRICH_SYSTEM`, `renderThreadForEnrich`, `enrichBatch`.
**Behavior:**
- `renderThreadForEnrich` includes the title, category name, the first post (at most 4,000 chars) and up to 3 later non-staff posts (at most 800 chars each).
- `ticketIds` are extracted deterministically with the regex `\bT-[A-Z]?\d{3,}\b` and merged with the model's list, deduplicated.
- `enrichBatch` extracts each thread, then embeds `title + "\n" + summary` for every successful extraction in a single `embed` call, and saves both. A schema failure is retried once; a second failure calls `markEnrichFailed`. A `network`/`http` error stops the batch and calls `markError(db,"enrich",...)`.
- Live check: run `npm run pulse -- enrich --limit 8` against the dev db with a dev key and read all 8 results. Adjust the prompt until kind, area, version, OS and request-ID detection are right on all 8, then record a ✓/✗ table in this doc.
**Tests** (file `test/enrich.test.ts`, with `fakeLlm`): `saves enrichment and embedding`, `regex ticket ids merged`, `retry then failed`, `network error stops batch`, `render truncates`.
**Verify:** `npx vitest run test/enrich.test.ts` → 7 passed.

**Live check result (2026-10-27, route `fast` = Haiku 5.5, 8 real threads, ~66 s per batch, 4 runs):**

| Case (thread) | kind | area | version / OS | request ID | tickets | Notes |
|---|---|---|---|---|---|---|
| bug-with-agent-id (175885) | ✓ bug | ~ Agent / Cloud agents (varies) | ✓ 3.27.6 / mac | ✓ false (it's a `bc-` agent id) | ✓ | fixture first mislabeled as having a request ID |
| bug-missing-fields (166449) | ✓ bug | ✓ Install & update | ✓ null / windows | ✓ | ✓ | |
| grok-bot-outage (175846) | ✓ bug | ✓ Grok Bot | ✓ | ✓ | ✓ T-I8096 (in a reply) | |
| billing (156458) | ✓ billing (rule) | ✓ Billing | ✓ | ✓ | ✓ | model flips billing/question; deterministic rule fixes it |
| feature-request (174277) | ✓ feature | ✓ Grok Bot | ✓ mac ("MacOS" in post) | ✓ | ✓ | |
| question (176372) | ✓ question | ✓ Plugins (after enum) | ✓ | ✓ | ✓ | free text said "Cursor Plugins", then "Marketplace" |
| ticket-in-title (175787) | ✓ bug | ✓ Grok Bot (after enum) | ✓ | ✓ true (regex) | ✓ T-I8096 | model missed "Request ID: …"; regex catches it |
| spanish (75835) | ✓ bug (after prompt rule) | ✓ Agent | ✓ | ✓ | ✓ | summary written in English as asked |

Changes this caused (amended): `area` is now `z.enum(AREAS)` (18 values incl. "Other") instead of free text; `postProcess(e, t)` in `src/enrich/run.ts` merges regex ticket IDs, regex request IDs (UUID after "request id"; `bc-` agent ids excluded) and forces kind `billing` when area is Billing; `enrichedWithoutEmbedding(db, limit)` in `src/store/enrichments.ts` lets a later batch backfill vectors after an embed failure; `categoryName(id)` in `src/sources/categories.ts` names categories in the prompt.

### Task 8: Worker scheduler and entry points · `native`

**Files:** Create `src/worker.ts`, `src/main.ts`, `src/cli.ts`, `test/worker.test.ts`
**Uses:** `pollForum`, `pollStatus`, `pollDocs`, `enrichBatch`, `httpFetcher`, `gatewayLlm`, `openDb`, `buildServer`, `config`, `log`.
**Provides:** `Job`, `startWorker`, the `main` and `pulse` CLIs.
**Behavior:**
- Jobs: forum every 120 s, status every 120 s, docs every 24 h, enrich every 60 s (limit 25). Each job runs once on start, staggered 5 s apart.
- A job never overlaps itself; a tick that finds it still running is skipped and logged.
- A job that throws is logged. Its next run backs off as 1×, 2×, 4× its interval, capped at 8×, and resets after a success.
- `stop()` clears every timer, and the process handles SIGTERM by stopping the worker and closing Fastify and the db within 10 s.
- `pulse poll forum|status|docs` and `pulse enrich --limit N` run one job against `DATA_DIR` and print the result as JSON.
**Tests** (file `test/worker.test.ts`, fake clock): `runs each job on start staggered`, `no overlap`, `backoff doubles and caps`, `backoff resets on success`, `stop clears timers`.
**Verify:** `npx vitest run test/worker.test.ts` → 5 passed.

**Result (2026-10-27):** CLI smoke against live sources from an empty `DATA_DIR`: status 50 incidents, forum 29 threads (all detail-fetched, 18 with a staff reply), docs 328 pages in 28 sections. Two bugs found and fixed: the OpenAI client threw at construction with no `GATEWAY_KEY` (now lazy, so sources run without a key, test `missing key fails only on use`), and one shared fetcher queue let the docs crawl block forum polls (now `sourceFetchers`).

### Task 9: API · `haiku`

**Files:** Create `src/api/server.ts`, `src/api/types.ts`, `src/api/now.ts`, `test/api.test.ts`
**Anchor:** `../_cursor-src/cursor-forum-insights/src/server.ts` (Fastify + `@fastify/static` + SPA fallback) and `../_cursor-src/cursor-forum-insights/test/server.test.ts` (`app.inject`).
**Uses:** `Db`, `getSourceStates`, `recentThreads`, `waitingThreads`, `incidentsSince`, `docCount`.
**Provides:** `buildServer`, `NowView`, `ThreadView`, `GET /api/health`, `GET /api/now`, `GET /api/threads`.
**Behavior:**
- `/api/now` computes `threads24h` (created in the last 24 h), `waiting4h` (`waitingThreads` with `minHours` 4), `activeIncidents` (`resolved_at` null), `grokShare24h` (share of the last 24 h's threads whose title or enrichment area matches `/grok/i`, rounded to 2 decimals), `topArea2h` (the enrichment `area` with the most threads created in the last 2 h, ties broken alphabetically, null when there are none), `volume` (48 hourly buckets ending at the current hour, zero-filled), `incidents` (last 48 h) and `waiting` (top 5).
- `opts.now` overrides the clock in tests.
- `/api/threads` clamps `limit` to 1–200 (default 50). A `since` that isn't ISO → 400 `{ error: "since must be ISO-8601" }`.
- With `webDist` set, any non-`/api` GET returns `index.html`. Unknown `/api/*` → 404 JSON.
- Responses set `cache-control: public, max-age=30`.
**Tests** (file `test/api.test.ts`, in-memory db seeded through store functions): `health counts`, `now stats with fixed clock`, `topArea2h picks busiest area`, `volume has 48 zero-filled buckets`, `threads limit clamp`, `bad since 400`, `spa fallback`.
**Verify:** `npx vitest run test/api.test.ts` → 7 passed.

**Amended after review:** "waiting on staff" only counts support categories (`SUPPORT_CATEGORY_IDS = [6, 8, 17, 21]` in `src/sources/categories.ts`: bug reports, help, account & billing, support), passed to `waitingThreads(..., { categoryIds })`. Real data showed showcase and event posts in the waiting list. `src/main.ts` written after this task; smoke: boots, `/api/health` and `/api/now` serve live data, SIGTERM shuts down cleanly.
**Don't touch:** `src/store/**`, `src/sources/**`.

### Task 10: Web scaffold, theme and shadcn · `native`

**Files:** Create `web/` (Vite React TS), `web/package.json`, `web/vite.config.ts` (proxy `/api` to `:3000`, alias `@api/types`), `web/components.json`, `web/src/ui/tokens.css`, `web/src/app/Shell.tsx`, `web/src/app/routes.tsx`, `web/src/main.tsx`, `web/vitest.config.ts`
**Uses:** `NowView`, `ThreadView` (type-only).
**Provides:** `Shell`, the route table, the theme system.
**Behavior:**
- `npx shadcn@latest init` with Tailwind 4. Add `button`, `card`, `badge`, `sheet`, `tooltip`, `skeleton`, `separator`, `tabs`, `toggle-group`, `scroll-area`, `sidebar`. Register `@react-bits` in `components.json`.
- `tokens.css` maps shadcn variables to Cursor tokens for dark (default) and light, with heat colors `--heat-hot #cf2d56`, `--heat-warm #f54e00`, `--heat-cool #1f8a65`. Every text/background pair passes AA, checked with a small contrast script in `web/scripts/contrast.mjs`.
- Theme follows `prefers-color-scheme` on first visit, has a toggle in the sidebar footer, and persists in `localStorage`.
- Sidebar items: Now, Incidents, Docs gaps, Escalations, Triage, Regressions, Feature requests, then Design. The six module routes render `EmptyState` with "Arrives in phase N".
- Footer line: "Unofficial. Built on public forum data from forum.cursor.com."
**Tests:** `web/src/app/Shell.test.tsx`: `renders nav items`, `theme toggle persists`.
**Verify:** `npm --prefix web test` → 2 passed; `npm --prefix web run build` exits 0; `node web/scripts/contrast.mjs` reports all pairs ≥ 4.5.

### Task 11: Design system and /design · `native`

**Files:** Create `web/src/ui/Stat.tsx`, `SignalChip.tsx`, `ThreadRow.tsx`, `ClusterCard.tsx`, `Timeline.tsx`, `DraftPanel.tsx`, `EmptyState.tsx`, `LiveDot.tsx`, `index.ts`, `web/src/pages/Design.tsx`, `web/src/ui/ui.test.tsx`
**Uses:** shadcn primitives from Task 10, React Bits count-up and animated list from `@react-bits`, `motion`.
**Provides:** the design-system components and `/design`.
**Behavior:**
- Before building, run the `impeccable` skill to set direction (hierarchy, type scale, spacing, motion rules), and save that direction as `web/DESIGN.md`.
- `Stat`: label, value, optional delta and sparkline (inline SVG); count-up on mount unless reduced motion.
- `SignalChip`: a reason pill with tone `hot|warm|cool|neutral`.
- `ThreadRow`: title, category, age, enrichment chips; the whole row is a link and opens the detail sheet.
- `Timeline`: a 48 h axis, thread volume bars, incident spans overlaid; each bar is focusable and has a tooltip.
- `DraftPanel`: rendered markdown, a copy button (with "Copied" state), cited docs list.
- `EmptyState`, `LiveDot` (pulses only while data is fresh).
- `/design` shows every component in every state (loading, empty, error, normal) and has a theme switch.
- Reduced motion: no transform or opacity animation runs; count-up shows the final value.
**Tests** (file `web/src/ui/ui.test.tsx`): `Stat shows final value under reduced motion`, `DraftPanel copies to clipboard`, `ThreadRow is a link with accessible name`, `Timeline bars are focusable`.
**Verify:** `npm --prefix web test` → 6 passed (2 from Task 10 + 4).

**As built (2026-10-27):** React Bits `CountUp` only; `AnimatedList` was skipped because it ships its own palette and Hugeicons, which are off-world. Count-up also skips hidden tabs (no animation frames there). The Timeline is one tab stop with arrow/Home/End roving focus instead of 48 tab stops. `ThreadView` gained `category` (the name, resolved server-side). `EmptyState` has `tone="error"`. DESIGN.md is written at the impeccable finish after Task 12, not before Task 11.

### Task 12: Now page and detail sheet · `native`

**Files:** Create `web/src/lib/api.ts`, `web/src/pages/Now.tsx`, `web/src/app/DetailSheet.tsx`, `web/src/pages/Now.test.tsx`, `e2e/now.spec.ts`, `playwright.config.ts`, `test/fixtures/e2e/seed.ts`
**Uses:** `NowView`, `ThreadView`, `/api/now`, the design-system components.
**Provides:** `getNow`, `useNow`, the Now page, `DetailSheet`.
**Behavior:**
- Headline sentence built from data. Clusters arrive in phase 2, so in phase 1 the headline names the enrichment `area` with the most threads in the last 2 h, e.g. "Grok Bot: 9 threads in the last 2 h · 1 active incident".
- Four `Stat`s: threads in 24 h, waiting over 4 h, active incidents, Grok share. Then the `Timeline` (48 h), then the waiting list (5 `ThreadRow`s).
- Staleness: when any source's `last_ok_at` is more than 10 min old (docs: 26 h), show an inline notice "Forum data 14 min old" and stop `LiveDot`.
- Loading shows skeletons in the final layout; an error shows `EmptyState` with a retry.
- Clicking a `ThreadRow` opens `DetailSheet` with the enrichment, the first post and a link to the forum; Escape closes it and returns focus.
- E2E: `playwright.config.ts` starts `npm run start` with `WORKER=off` and a db seeded by `test/fixtures/e2e/seed.ts`.
**Tests:** `web/src/pages/Now.test.tsx`: `renders stats from fixture`, `stale notice when forum old`. `e2e/now.spec.ts`: `now loads, opens and closes a thread sheet, keyboard only`, `375px has no horizontal scroll`.
**Verify:** `npm --prefix web test` → 8 passed; `npm run e2e` → 2 passed.

### Task 13: Docker, CI, gateway routes, repo, Railway · `native`

**Files:** Create `Dockerfile`, `.dockerignore`, `railway.json`, `.github/workflows/ci.yml` · Modify `README.md` (deploy and dev-key sections) · Modify the live gateway's `routes.yaml` (host `mavi-ai`, `~/gw.mavi.to/current/config/routes.yaml`, which is NOT the copy on host `mavi`): in the apps section, add `cursor-pulse-fast` with the same candidates as tier `fast` (Haiku 5.5, per-thread analysis) and `cursor-pulse-best` with the same candidates as tier `best` (Opus 5.5, final breakdown and synthesis). Ricardo's rule: Haiku for quick analysis, Opus for the final breakdown
**Uses:** everything above.
**Provides:** a live deploy.
**Behavior:**
- `docker build .` then `docker run -e WORKER=off -p 3000:3000` serves `/api/health` 200 and the SPA.
- CI runs `npm ci`, `npm --prefix web ci`, `npm run typecheck`, `npm test`, `npm run build` on PRs and on pushes to `main`.
- Outward steps, each asked for first with the question tool:
  1. Gateway on `mavi-ai`: add the two routes (back up routes.yaml first, as the existing `.bak-*` files do), reload, and create key `cursor-pulse-prod` (`pnpm -s cli keys create cursor-pulse-prod --project cursor-pulse` in `~/gw.mavi.to/current`) plus `cursor-pulse-dev-javier`. Ricardo's dev key already exists (id 65).
  2. `gh repo create aibuildersmx/cursor-pulse --private`, push `main`, protect `main` (PR required, `ci` check required, no force push).
  3. Railway: create project `cursor-pulse` in the aibuildersmx workspace, connect the GitHub repo with auto-deploy on `main`, add a volume at `/data`, set env vars, generate a domain, invite Javier.
- After the first deploy: `/api/health` shows forum and status `last_ok_at` within 5 min, and `/usage/summary?project=cursor-pulse` on the gateway shows spend.
**Verify:** `curl -s https://<domain>/api/health` → `ok: true`, with forum and status within 5 min and `counts.enriched > 0` after 10 min.

**As built (2026-10-28, Task 13):** Gateway routes `cursor-pulse-fast`/`-best` live on mavi-ai in `shared/config/routes.yaml` (backup `routes.yaml.bak-cursorpulse-*`); the gateway restarts with a SIGTERM to its tsx process (supervisor, Mavi Fleet, restarts it). Keys 66 `cursor-pulse-prod` (Railway) and 67 `cursor-pulse-dev-javier`, both in Keychain service `mavi-gateway`. Repo `aibuildersmx/cursor-pulse` (private); branch protection is not available on the org's free plan for private repos, so `main` is unprotected. Railway project `cursor-pulse` in workspace AIBM, volume at `/data`, `RAILWAY_RUN_UID=0` so the `node` user's image can write the root-owned volume, domain `cursor-pulse-production.up.railway.app`. The Railway CLI can't invite members; Javier is added from the dashboard.

