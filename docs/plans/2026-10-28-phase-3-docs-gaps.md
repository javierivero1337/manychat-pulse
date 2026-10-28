# Cursor Pulse · Phase 3: Opus synthesis per cluster, Docs gaps

## Spec

**Goal:** for every recurring issue (a cluster of 2 or more threads), Opus writes a label, a short breakdown, a verdict on whether cursor.com's docs cover it (covered, stale or missing, citing real doc pages), a drafted help article when they don't, and a suggested staff reply. `/docs-gaps` ranks those issues by size × recency, and the cluster sheet shows the whole breakdown.

**Why:** the claim nobody else can make is "this recurring issue has no help article." Pulse has the threads (phase 1), groups them (phase 2) and holds all 328 docs pages, but never compares them. Clusters are also still titled by a user's raw thread title ("Grok Bot computer frozen since Oct 22, 1:45 PM ET, all commands time out"), which reads like a forum post, not a support console. Phase 3 is where Ricardo's rule pays off: Haiku did the quick per-thread analysis, and Opus does the final breakdown, once per cluster, only when the cluster changed.

**Design:**

*Docs index (worker job `docindex`, every 10 min).*
- Each doc's markdown is split into chunks: first at `##`/`###` headings, then packed paragraph by paragraph up to `CHUNK_MAX_CHARS` (1500). A chunk under 200 characters merges into its neighbour, and a doc gets at most 60 chunks. Every chunk carries its doc title and heading path ("Grok Bot › Troubleshooting › Reset").
- Chunks are embedded with the same model as threads. The embedded text is `title › heading` plus the chunk text, and vectors go into `vec_doc_chunks`.
- The job only touches docs whose `hash` differs from the hash their chunks were built from, or that have no chunks. Their old chunks and vectors are deleted, then rebuilt. Each run embeds at most 640 chunks (10 batches); the first full index (about 3,000 chunks, roughly 1.1 M tokens of embeddings) finishes over a few runs.
- A gateway error stops the run and marks `docindex` as errored. Chunks already saved stay saved.

*Retrieval (no LLM).*
- For a cluster, query `vec_doc_chunks` with the cluster centroid: KNN 24.
- Keep the best 2 chunks per doc and the best 6 docs, capped at 9,000 characters of excerpts in total. Each candidate has a path, title, URL and its excerpts.
- The doc URL is `https://cursor.com` plus the path without `.md` (`/docs/agent/overview.md` → `https://cursor.com/docs/agent/overview`).

*Synthesis (worker job `synth`, every 5 min, route `cursor-pulse-best` = Opus 5.5).*
- **Which clusters:**
  - Eligible: at least `SYNTH_MIN_THREADS` (2) threads, a thread within the last 14 days, and either no `ok` synth for the current `SYNTH_PROMPT_VERSION` or more threads now than when last synthesized.
  - Debounce: none attempted in the last 30 minutes. A failed one is retried after 1 hour.
  - Order: most threads first.
- **Budget:** at most `SYNTH_BATCH` (5) per run and `SYNTH_MAX_PER_HOUR` (env, default 20) across all runs, counted from the `cluster_synth.attempted_at` rows of the last hour.
- **Input, one forced tool call:**
  - The cluster's area and thread count.
  - Up to 12 threads, newest first: title, enrichment summary, app version, OS, age, and whether staff replied. The first post (clipped to 1,200 characters) of the 3 newest. The first staff reply of any thread, clipped to 800.
  - The doc candidates with their excerpts.
- **Output, `SynthSchema`:**
  - `label`: under 80 characters, sentence case, naming the problem rather than quoting a user.
  - `summary`: 2–3 sentences: what users hit, since when, what they tried, and what staff said if they replied.
  - `docs`: `verdict` (`covered` = a page tells users how to resolve or understand this; `stale` = a page says something the reports contradict; `missing` = no page addresses it), `citedPaths` (only candidate paths) and a one-sentence `reason`.
  - `article`: help-article markdown when the verdict is missing or stale, else null. Only claims the threads or docs support; anything unconfirmed is marked as such.
  - `reply`: a suggested staff reply to the newest thread without a staff reply, citing docs when covered.
- **Validation after the model:**
  - Cited paths that aren't candidates are dropped.
  - `covered` or `stale` with no valid citation left is a schema failure.
  - `missing` or `stale` with no article is a schema failure.
  - A schema failure is retried once, then recorded as failed. A gateway http/network error stops the run and marks `synth` errored.
- **Storage:** results go to `cluster_synth`, one row per cluster, overwritten. It holds `thread_count_at` so "changed" can be computed.

*Read models and API (read-only; visitors never trigger synth).*
- `GET /api/docs-gaps`:
  - Lists synthesized clusters with a thread in the last 14 days, ranked by `threadCount × 0.5^(daysSinceLastThread / 7)`.
  - Each carries its verdict, reason, cited docs (title and URL) and whether a drafted article exists, plus counts per verdict.
  - `pending` counts eligible clusters with no synth yet.
- `ClusterView` gains `synth`: label, summary, verdict, reason, cited, article, reply, when it was written and from how many threads.
- Wherever a cluster has an `ok` synth, its label replaces the representative thread title: `BurstView.title`, `ClusterView.title`, and the `/docs-gaps` rows.
- `/api/health` counts `docChunks`, `synthesized`, `synthFailed` and `synthLastHour`.

*Web.*
- **`/docs-gaps`:**
  - **h1:** a data-written sentence, e.g. "14 recurring issues · 6 have no help article", with the tail in warm.
  - **Explanation:** one body-text line on how the verdict is made.
  - **Ranked rows:** missing and stale first, then a hairline and "Covered by the docs".
  - **Row contents:** each row shows the label, a mono meta line (area · N threads · last thread age), the verdict chip (Missing = warm, Stale = hot, Covered = cool), the reason and the cited doc links.
  - **Behaviour:** clicking a row opens the cluster sheet. A footnote counts issues still waiting for analysis.
- **Cluster sheet:**
  - Gains a breakdown section above the threads: summary, verdict chip with reason and cited links, a `DraftPanel` "Drafted help article" (when present) and a `DraftPanel` "Suggested reply".
  - Each panel carries the note "Drafted by Opus from N threads and the docs. Check it before you use it."
  - With no synth yet: "Breakdown pending. Pulse writes one when a cluster has 2 or more threads."
- **Nav:** Docs gaps drops its "soon" badge.

*Errors:*
- `docindex` and `synth` record `source_state` like the other jobs. `SourceName` gains `"docindex"` and `"synth"`, which the staleness check ignores.
- With the gateway down, synth pauses and everything already written stays readable.
- A doc that disappears from llms.txt keeps its chunks, matching the docs table, which never deletes.

**Out of scope:**
- Letting Opus browse the docs with tools. It gets retrieved excerpts in one call.
- Keyword or FTS search.
- Synth for single-thread clusters.
- Editing drafts in the app, or posting anything anywhere.
- Triage, regressions and feature requests (phase 4).
- Merging or relabelling clusters by hand.

**Done when:**
- On prod, `/docs-gaps` lists every eligible cluster with a verdict. Every cited link opens a real cursor.com docs page (HTTP 200), and every missing or stale issue has a drafted article that copies with one click.
- The cluster sheet on `/incidents` and `/docs-gaps` shows the label, summary, verdict and drafts. Burst cards use the label.
- `/api/health` shows `synthLastHour ≤ 20`, and `docChunks` covers all 328 docs.
- `npm test` and `npm run e2e` pass.
- No request handler calls the gateway: synth and docindex run only in the worker and the CLI.

## Plan

**Style:** no code. Signatures yes, bodies no.
**Test command:** `npm test` (Vitest, root + `web`), `npm run typecheck`, `npm run e2e` (Playwright)
**Constraints:**
- Everything from the phase-1 and phase-2 Constraints still holds: Node 24, ESM with `.js` suffixes, TS strict, env read only in `src/config.ts`, ISO-8601 UTC text times, injectable external calls, and no gateway call from a request handler.
- Opus only through `Llm.synthesize` (route `config.routeBest`, `cursor-pulse-best`). Haiku stays on `Llm.extract`. Embeddings use `Llm.embed`.
- Tunables are named constants in `src/synth/params.ts`: `CHUNK_MAX_CHARS = 1500`, `CHUNK_MIN_CHARS = 200`, `CHUNKS_PER_DOC_MAX = 60`, `DOCINDEX_MAX_CHUNKS_PER_RUN = 640`, `RETRIEVE_K = 24`, `RETRIEVE_DOCS = 6`, `RETRIEVE_CHUNKS_PER_DOC = 2`, `RETRIEVE_MAX_CHARS = 9000`, `SYNTH_MIN_THREADS = 2`, `SYNTH_ACTIVE_DAYS = 14`, `SYNTH_DEBOUNCE_MIN = 30`, `SYNTH_RETRY_FAILED_MIN = 60`, `SYNTH_BATCH = 5`, `SYNTH_THREADS_MAX = 12`. `SYNTH_MAX_PER_HOUR` is env (default 20), read in `src/config.ts`.
- Migrations: append version 3; never edit versions 1–2.
- vec0: KNN is `WHERE embedding MATCH ? AND k = ?` ordered by `distance`. Rowids are bound as BigInt. vec0 has no upsert, so delete then insert.
- Web follows the shipped world: `web/DESIGN.md`, `web/PRODUCT.md`, and the surface brief. Every UI task runs `impeccable` (Operate) before editing, and the build ends with the finish review and a DESIGN.md update.
- Work on branch `phase-3`. Pushing `main` deploys; it is asked for at the end.

### Interfaces

Config (`src/config.ts`)
- `Config.synthMaxPerHour: number` from env `SYNTH_MAX_PER_HOUR` (default 20, positive integer). Added to `.env.example` (no value) and the AGENTS.md env table.

LLM (`src/llm/`)
- `Llm.synthesize<T>(args: { system: string; user: string; schema: z.ZodType<T>; toolName: string }): Promise<T>`: one forced tool call on `routeBest` with `max_tokens` 4096 and a 180 s timeout. Same unwrap/coerce/validate path and the same `LlmError` kinds as `extract`.
- `gatewayLlm(cfg)`: `cfg` gains `routeBest`.
- `fakeLlm(opts)`: `opts` gains `synthesize?: (user: string) => unknown` (same validation behaviour as `extract`).

Store (`src/store/`)
- Migration 3 `synth`:
  - `doc_chunks(id INTEGER PK AUTOINCREMENT, path TEXT NOT NULL REFERENCES docs(path), ord INTEGER NOT NULL, heading TEXT NOT NULL, text TEXT NOT NULL, doc_hash TEXT NOT NULL)` plus index `doc_chunks_path(path)`
  - `vec_doc_chunks` (vec0, `embedding float[${dims}]`, rowid = chunk id)
  - `cluster_synth(cluster_id INTEGER PK REFERENCES clusters(id), prompt_version TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('ok','failed')), thread_count_at INTEGER NOT NULL, label TEXT, summary TEXT, verdict TEXT CHECK (verdict IN ('covered','stale','missing')), reason TEXT, cited TEXT, article TEXT, reply TEXT, error TEXT, attempted_at TEXT NOT NULL)`
- `src/store/types.ts`:
  - `SourceName` gains `"docindex" | "synth"`
  - `type DocChunk = { id: number; path: string; ord: number; heading: string; text: string; docHash: string }`
  - `type Verdict = "covered" | "stale" | "missing"`
  - `type SynthRow = { clusterId: number; promptVersion: string; status: "ok" | "failed"; threadCountAt: number; label: string | null; summary: string | null; verdict: Verdict | null; reason: string | null; citedPaths: string[]; article: string | null; reply: string | null; error: string | null; attemptedAt: string }`
- `src/store/docChunks.ts`:
  - `docsNeedingIndex(db, limit: number): DocRow[]`
  - `replaceDocChunks(db, path: string, docHash: string, chunks: { ord: number; heading: string; text: string }[]): number[]` (returns new chunk ids)
  - `saveChunkEmbedding(db, chunkId: number, v: Float32Array, dims: number): void`
  - `chunksWithoutEmbedding(db, limit: number): (DocChunk & { title: string })[]`
  - `nearestChunks(db, v: Float32Array, k: number): { chunk: DocChunk; title: string; distance: number }[]`
  - `docChunkCount(db): number`
- `src/store/synth.ts`:
  - `clustersNeedingSynth(db, opts: { promptVersion: string; nowIso: string; limit: number }): ClusterRow[]`
  - `saveSynth(db, row: SynthRow): void`
  - `getSynth(db, clusterId: number): SynthRow | null`
  - `synthAttemptsSince(db, sinceIso: string): number`
  - `synthCounts(db): { synthesized: number; synthFailed: number }`
  - `clusterCentroid(db, clusterId: number): Float32Array | null` (lives in `src/store/clusters.ts`)

Docs index (`src/synth/`)
- `params.ts`: the constants in Constraints
- `chunk.ts`: `chunkMarkdown(title: string, markdown: string): { ord: number; heading: string; text: string }[]`
- `docindex.ts`: `indexDocs(db, llm: Llm, dims: number, nowIso: string): Promise<{ docs: number; chunks: number }>`
- `retrieve.ts`:
  - `type DocCandidate = { path: string; title: string; url: string; excerpts: string[] }`
  - `docUrl(path: string): string`
  - `docCandidates(db, clusterId: number): DocCandidate[]`

Synth (`src/synth/`)
- `schema.ts`: `SYNTH_PROMPT_VERSION = "s1"`, `SynthSchema` (zod: `label` string 1–80, `summary` string, `docs: { verdict: enum, citedPaths: string[], reason: string }`, `article: string | null`, `reply: string`), `type Synth = z.infer<typeof SynthSchema>`
- `prompt.ts`: `SYNTH_SYSTEM: string` · `renderClusterForSynth(input: { area: string; threadCount: number; threads: SynthThread[]; docs: DocCandidate[] }): string` · `type SynthThread = { title: string; summary: string | null; appVersion: string | null; os: string | null; ageHours: number; staffReplied: boolean; firstPost: string | null; staffReply: string | null }`
- `run.ts`:
  - `validateSynth(s: Synth, candidates: DocCandidate[]): Synth` (throws `LlmError("schema", …)` per the validation rules)
  - `synthBatch(db, llm: Llm, opts: { maxPerHour: number; nowIso: string }): Promise<{ ok: number; failed: number; skippedBudget: number }>`

API (`src/api/types.ts`, `src/api/server.ts`, `src/synth/view.ts`)
- `CitedDocView = { title: string; url: string }`
- `SynthView = { label: string; summary: string; verdict: Verdict; reason: string; cited: CitedDocView[]; article: string | null; reply: string; createdAt: string; threadCountAt: number }`
- `ClusterView` gains `synth: SynthView | null`
- `DocsGapView = { clusterId: number; label: string; area: string; threadCount: number; lastThreadAt: string; verdict: Verdict; reason: string; cited: CitedDocView[]; hasArticle: boolean; score: number }`
- `DocsGapsView = { generatedAt: string; counts: { missing: number; stale: number; covered: number; pending: number }; gaps: DocsGapView[] }`
- `HealthView.counts` gains `docChunks`, `synthesized`, `synthFailed`, `synthLastHour`
- `synthView(db, clusterId: number): SynthView | null` · `buildDocsGaps(db, now: Date): DocsGapsView`
- Route `GET /api/docs-gaps` → `DocsGapsView`

Worker and CLI
- `src/jobs.ts`:
  - `{ name: "docindex", everyMs: 600_000, run: () => indexDocs(...) }`
  - `{ name: "synth", everyMs: 300_000, run: () => synthBatch(...) }`
  - Both after `cluster`.
- `src/cli.ts`: `pulse docindex` · `pulse synth [--cluster N]` (`--cluster` synthesizes that one cluster now, ignoring debounce but not the hourly budget)

Web (`web/src/`)
- `lib/api.ts`: `getDocsGaps()`, `useDocsGaps()`
- `ui/VerdictChip.tsx`: `VerdictChip({ verdict }: { verdict: Verdict })` (Missing warm, Stale hot, Covered cool; words always)
- `ui/GapRow.tsx`: `GapRow({ gap, onOpen }: { gap: DocsGapView; onOpen: (clusterId: number) => void })`
- `app/ClusterSheet.tsx`: adds the breakdown section from `ClusterView.synth`
- `pages/DocsGaps.tsx`; `app/nav.ts` drops `phase` from Docs gaps; `main.tsx` routes `/docs-gaps`

### Task 1: `Llm.synthesize` on the best route · `haiku`

**Files:** Modify `src/llm/gateway.ts` (add `synthesize`, share the tool-call path with `extract`; `cfg` gains `routeBest`) · Modify `src/llm/fake.ts` (add `synthesize`) · Modify `test/llm.test.ts` · Modify every `gatewayLlm(` caller to pass `routeBest` (`src/main.ts`, `src/cli.ts`; `config` already has `routeBest`)
**Anchor:** `src/llm/gateway.ts` (`extract`) · `test/llm.test.ts` (`extract returns parsed tool input`, the `stub` helper)
**Uses:** `Config.routeBest`, `LlmError`, `unwrapToolInput`, `coerceJsonStrings`
**Provides:** `Llm.synthesize`, `fakeLlm` `synthesize` option
**Behavior:**
- `synthesize` sends one `messages.create` with `model: cfg.routeBest`, `max_tokens: 4096`, the given system and user, one tool named `toolName` with the schema's JSON Schema, and `tool_choice` forced to it.
- It uses a separate Anthropic client with a 180 s timeout (`extract` keeps 120 s).
- The response handling is identical to `extract`: find the tool_use block, unwrap, validate, coerce on second pass, else `LlmError("schema")`. HTTP errors are `LlmError("http")` and connection errors `LlmError("network")`.
- Move the shared steps into one private function used by both, so `extract` behaves exactly as before.
- `fakeLlm({ synthesize })` validates the returned value with the caller's schema like `extract`. A returned `Error` is thrown. With no `synthesize` option it validates `{}` (so it fails schema).
**Tests** (file `test/llm.test.ts`):
- `synthesize uses the best route`: the stub records `body.model` and `body.max_tokens` → `"best"` and `4096`; returns the parsed input.
- `synthesize schema mismatch → LlmError schema`.
**Verify:** `npx vitest run test/llm.test.ts` → all passed (10); `npm run typecheck` exit 0
**Don't touch:** `extract`'s route, max_tokens or timeout; `embed`.

### Task 2: Migration 3, chunker and doc-chunk store · `native`

**Files:** Modify `src/store/migrations.ts` (append version 3) · Modify `src/store/types.ts` · Create `src/synth/params.ts`, `src/synth/chunk.ts`, `src/store/docChunks.ts`, `test/docchunks.test.ts` · Modify `test/store.test.ts` (migration count 3)
**Anchor:** `src/store/clusters.ts` (vec0 handling, `toVector`) · `src/store/enrichments.ts` (`saveEmbedding`)
**Uses:** `DocRow`, `upsertDoc`
**Provides:** migration 3, `DocChunk`, `Verdict`, `SynthRow`, `SourceName` additions, `chunkMarkdown`, every `docChunks.ts` function
**Behavior:**
- **`chunkMarkdown`:**
  - Splits at lines starting `## ` or `### ` and tracks the heading path (`Title › H2 › H3`). Content before the first heading uses the title alone.
  - Within a section, packs blank-line-separated paragraphs up to `CHUNK_MAX_CHARS`. A single paragraph longer than that is hard-split at the nearest sentence end before the limit.
  - A chunk under `CHUNK_MIN_CHARS` merges into the previous chunk of the same doc.
  - Returns at most `CHUNKS_PER_DOC_MAX`, with `ord` from 0.
- `docsNeedingIndex(limit)` returns docs with no chunks, or whose chunks' `doc_hash` differs from `docs.hash`, ordered by path.
- `replaceDocChunks` deletes the doc's old chunks and their vectors, then inserts the new ones, in one transaction.
- `chunksWithoutEmbedding` returns chunks with no row in `vec_doc_chunks`, oldest id first, with the doc title.
- `nearestChunks` is a vec0 KNN over `vec_doc_chunks`, joined to `doc_chunks` and `docs` for title.
**Tests** (file `test/docchunks.test.ts`):
- `chunks split at headings with heading path`: a doc with `## A` / `### B` → headings `"T › A"`, `"T › A › B"`.
- `long section packs to max`: 5 paragraphs of 700 chars → 3 chunks, each ≤ 1500.
- `tiny tail merges`: final 50-char paragraph merges into the previous chunk.
- `needs index on hash change`: index a doc, then change its hash with `upsertDoc` → returned again.
- `replace drops old vectors`: replace a doc's chunks → old chunk ids gone from `vec_doc_chunks`.
**Verify:** `npx vitest run test/docchunks.test.ts test/store.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** migrations 1–2, `pollDocs`.

### Task 3: Doc index job and CLI · `native`

**Files:** Create `src/synth/docindex.ts` · Modify `src/jobs.ts` (add `docindex`) · Modify `src/cli.ts` (`pulse docindex`) · Modify `src/store/sourceState.ts` (`SOURCES` adds `docindex`, `synth`) · Modify `src/api/server.ts` + `src/api/types.ts` (health `docChunks`) · Modify `web/src/pages/Now.tsx` (`SOURCE_LABEL` adds `docindex: "Docs index"`, `synth: "Breakdowns"`) · Modify `test/api.test.ts` (sources length) · Create `test/docindex.test.ts`
**Anchor:** `src/enrich/run.ts` (`enrichBatch`: batch, `LlmError` stop, `markOk`/`markError`) · `src/cluster/assign.ts`
**Uses:** `docsNeedingIndex`, `chunkMarkdown`, `replaceDocChunks`, `chunksWithoutEmbedding`, `saveChunkEmbedding`, `docChunkCount`, `Llm.embed`
**Provides:** `indexDocs`, the `docindex` job, `pulse docindex`, health `docChunks`
**Behavior:**
- Rechunk every doc from `docsNeedingIndex(1000)` (chunking is local and cheap).
- Then embed `chunksWithoutEmbedding` in batches of 64, up to `DOCINDEX_MAX_CHUNKS_PER_RUN`. The embedded text is `${heading}\n${text}`.
- Returns `{ docs: rechunked, chunks: embedded }` and marks `docindex` ok.
- Error: a `LlmError` stops embedding, keeps saved work, marks `docindex` errored with the message, and returns the counts so far.
**Tests** (file `test/docindex.test.ts`, `fakeLlm`):
- `indexes new docs and embeds chunks`: 2 docs → chunks > 0, every chunk has a vector.
- `second run is a no-op`: → `{ docs: 0, chunks: 0 }`.
- `embed failure keeps chunks and marks error`: embed throws → chunks exist, `docindex` `lastError` set.
**Verify:** `npx vitest run test/docindex.test.ts test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** the docs job interval, `pollDocs`.

### Task 4: Retrieval · `native`

**Files:** Create `src/synth/retrieve.ts`, `test/retrieve.test.ts` · Modify `src/store/clusters.ts` (`clusterCentroid`)
**Anchor:** `src/store/clusters.ts` (`nearestOpenClusters`)
**Uses:** `clusterCentroid`, `nearestChunks`, the params
**Provides:** `DocCandidate`, `docUrl`, `docCandidates`
**Behavior:**
- `docUrl("/docs/agent/overview.md")` → `"https://cursor.com/docs/agent/overview"`, and `docUrl("/docs.md")` → `"https://cursor.com/docs"`.
- `docCandidates`:
  - Reads the centroid and takes `nearestChunks(RETRIEVE_K)`.
  - Groups by path, keeping the docs in order of their best chunk, at most `RETRIEVE_CHUNKS_PER_DOC` chunks each and `RETRIEVE_DOCS` docs.
  - Each excerpt is `heading` plus text, and docs stop being added once the running total would pass `RETRIEVE_MAX_CHARS`.
  - A cluster with no centroid → `[]`.
**Tests** (file `test/retrieve.test.ts`):
- `doc url drops md`.
- `groups chunks by doc in rank order`: 3 docs with known vectors → order and ≤ 2 excerpts each.
- `respects char cap`.
**Verify:** `npx vitest run test/retrieve.test.ts` → 3 passed
**Don't touch:** cluster assignment.

### Task 5: Synth schema, prompt and batch · `native`

**Files:** Create `src/synth/schema.ts`, `src/synth/prompt.ts`, `src/synth/run.ts`, `src/store/synth.ts`, `test/synth.test.ts` · Modify `src/config.ts` + `.env.example` + `AGENTS.md` (`SYNTH_MAX_PER_HOUR`) · Modify `src/jobs.ts` (add `synth`) · Modify `src/cli.ts` (`pulse synth [--cluster N]`) · Modify `src/api/server.ts` + `types.ts` (health `synthesized`, `synthFailed`, `synthLastHour`)
**Anchor:** `src/enrich/run.ts` (retry-once-then-failed, stop on http/network) · `src/enrich/prompt.ts` (system prompt style, `clip`)
**Uses:** `Llm.synthesize`, `docCandidates`, `clusterThreads`, `threadPosts`, `clustersNeedingSynth`, `saveSynth`, `synthAttemptsSince`, the params
**Provides:** `SYNTH_PROMPT_VERSION`, `SynthSchema`, `Synth`, `SYNTH_SYSTEM`, `renderClusterForSynth`, `SynthThread`, `validateSynth`, `synthBatch`, the store functions, the job, the CLI, the health counts
**Behavior:**
- `clustersNeedingSynth` returns clusters meeting all of these, most threads first, up to `limit`:
  - `thread_count ≥ SYNTH_MIN_THREADS`;
  - `last_thread_at` within `SYNTH_ACTIVE_DAYS`;
  - no synth row, or `prompt_version` differs, or (`status = 'ok'` and `thread_count > thread_count_at`), or `status = 'failed'`;
  - and the last attempt is older than `SYNTH_DEBOUNCE_MIN` (`SYNTH_RETRY_FAILED_MIN` for failed rows).
- `synthBatch`:
  - The budget is `maxPerHour − synthAttemptsSince(now − 1 h)`, capped at `SYNTH_BATCH`. Eligible clusters beyond it count as `skippedBudget`.
  - For each cluster: build the input (threads newest first up to `SYNTH_THREADS_MAX`, first posts for the 3 newest, the first staff reply of each thread) with `docCandidates`, then call `synthesize`, then `validateSynth`.
  - A schema failure is retried once, then saved `failed` with the error.
  - On success, save `ok` with `thread_count_at` = current `thread_count`.
  - An http/network `LlmError` stops the batch, marks `synth` errored, and leaves the cluster's row unchanged (no attempt recorded), so the debounce doesn't hide a gateway outage.
- `validateSynth`:
  - Drop `citedPaths` that aren't candidate paths.
  - `covered`/`stale` with none left → `LlmError("schema", "no valid citation")`.
  - `missing`/`stale` with a null or blank `article` → `LlmError("schema", "article required")`.
  - Trim the label to 80.
- `SYNTH_SYSTEM` names the product and the audience (Cursor support), defines the three verdicts exactly as in the Spec, and says: cite only listed paths; never invent product behaviour, settings or fixes; and mark a workaround "reported by users, not confirmed by Cursor" unless staff said it.
**Tests** (file `test/synth.test.ts`, `fakeLlm` with `synthesize`, docs indexed with `fakeLlm` embeddings):
- `synthesizes eligible clusters only`: one 3-thread cluster and one 1-thread cluster → 1 ok row.
- `no re-synth without change`: second run → `{ ok: 0 }`; add a member and move the clock past 30 min → re-synthesized with the new `threadCountAt`.
- `invalid citation dropped, covered without citation fails`: two bad answers → a `failed` row with "no valid citation".
- `missing needs an article`.
- `hourly budget`: `maxPerHour` 1 with two eligible → ok 1, skippedBudget 1.
- `gateway error stops and records nothing`.
**Verify:** `npx vitest run test/synth.test.ts` → 6 passed; `npm test` passes; `npm run typecheck` exit 0
**Don't touch:** `enrichBatch`, `Llm.extract`.

### Task 6: Calibrate the synth on real clusters · `native`

**Files:** Modify `src/synth/prompt.ts` (wording only) · Modify this plan (as-built: the outputs read and what changed)
**Uses:** `pulse docindex`, `pulse synth --cluster N`
**Behavior:**
- On the dev db (`/tmp/pulse-dev`, dev key `cursor-pulse-dev-ricardo`), run `pulse docindex` until it returns `chunks: 0`.
- Synthesize the 3 largest clusters with `pulse synth --cluster N` (3 Opus calls, more only if the prompt changes).
- Read each output against its threads and cited docs:
  - Does the label name the problem?
  - Do the cited pages actually address it?
  - Is the verdict defensible?
  - Does the article invent nothing?
- Adjust the prompt, bump `SYNTH_PROMPT_VERSION` if the shape changed, and record the before/after in the as-built note.
- Each cited URL is checked with `curl -sI` for HTTP 200.
**Tests:** none new.
**Verify:** `npm test` passes; three dev clusters have `ok` synth rows whose cited URLs return 200
**Don't touch:** prod.

### Task 7: Read models and API · `native`

**Files:** Create `src/synth/view.ts` · Modify `src/api/types.ts` · Modify `src/api/server.ts` (`/api/docs-gaps`) · Modify `src/incidents/view.ts` (`ClusterView.synth`; synth label as title for bursts and clusters) · Modify `test/api.test.ts`
**Anchor:** `src/incidents/view.ts` (`buildIncidents`) · `src/escalations/view.ts`
**Uses:** `getSynth`, `docUrl`, `clustersNeedingSynth`, the docs table for titles
**Provides:** `CitedDocView`, `SynthView`, `DocsGapView`, `DocsGapsView`, `synthView`, `buildDocsGaps`, the route
**Behavior:**
- `synthView` returns null unless the row is `ok`. Each cited path maps to `{ title: docs.title, url: docUrl(path) }`, and paths no longer in docs are skipped.
- `buildDocsGaps`:
  - Takes every `ok` synth whose cluster has `last_thread_at` within `SYNTH_ACTIVE_DAYS`, with score `threadCount × 0.5^(days/7)` rounded to 2 decimals.
  - Sorts by verdict group (missing, stale, then covered), then by score descending.
  - Counts per verdict. `pending` = eligible clusters (`thread_count ≥ SYNTH_MIN_THREADS`, active) with no `ok` synth.
- `BurstView.title` and `ClusterView.title` use the synth label when present.
**Tests** (file `test/api.test.ts`, added):
- `docs gaps ranks missing first then score`.
- `docs gaps counts pending`.
- `cluster detail carries synth with doc urls`.
- `burst title uses synth label`.
**Verify:** `npx vitest run test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** escalation scoring.

### Task 8: `/docs-gaps` page and the cluster-sheet breakdown · `native`

**Files:** Create `web/src/pages/DocsGaps.tsx`, `web/src/pages/DocsGaps.test.tsx`, `web/src/ui/VerdictChip.tsx`, `web/src/ui/GapRow.tsx` · Modify `web/src/app/ClusterSheet.tsx` (breakdown section) · Modify `web/src/lib/api.ts`, `web/src/app/nav.ts`, `web/src/main.tsx`, `web/src/ui/index.ts` · Modify `web/src/pages/Design.tsx` + `design-samples.ts` (VerdictChip, GapRow and a breakdown specimen)
**Anchor:** `web/src/pages/Escalations.tsx` (page shell, loading/error, ranked list, weak-tail divider) · `web/src/ui/ThreadRow.tsx` (row link pattern) · `web/src/ui/DraftPanel.tsx`
**Uses:** `DocsGapsView`, `DocsGapView`, `ClusterView.synth`, `DraftPanel`, `ClusterSheet`
**Provides:** `VerdictChip`, `GapRow`, the `/docs-gaps` route, the breakdown section
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/DocsGaps.tsx`) first.
- **h1** from data: `${total} recurring issues` plus the tail `${missing} have no help article` (warm) when missing > 0. With no gaps: "No recurring issues analysed yet".
- **Explanation line:** "Each issue is 2 or more similar threads. Opus reads them against cursor.com's docs and says whether a page covers it."
- **Rows:**
  - `GapRow` is one button-like link per gap: label, mono meta (`area · N threads · last <age>`), `VerdictChip`, reason, and cited doc links. Cited links stay their own targets.
  - Covered rows sit below a hairline titled "Covered by the docs".
  - Clicking a row opens `ClusterSheet`.
- **Footnote** when `pending > 0`: "N more waiting for a breakdown."
- **`ClusterSheet` breakdown** (when `synth` exists), above the threads:
  - summary paragraph;
  - verdict chip, reason, and cited links;
  - `DraftPanel` "Drafted help article" (if `article`) and `DraftPanel` "Suggested reply", each with the Opus note and the cited docs.
  - Without synth: the pending line from the Spec.
- **Nav:** Docs gaps drops `phase`.
**Tests** (file `web/src/pages/DocsGaps.test.tsx`):
- `headline counts missing`.
- `covered below the divider`.
- `pending footnote`.
- Plus `web/src/ui/ui.test.tsx`: `VerdictChip says its verdict in words`.
**Verify:** `npm --prefix web test` → all passed; Mavi Browser check at 1440 and 375 on dev data with the sheet open
**Don't touch:** the Incidents and Escalations layouts.

### Task 9: E2E, finish review, deploy · `native`

**Files:** Modify `test/fixtures/e2e/seed.ts` (a synth row for the seeded cluster, docs and chunks for two cited pages) · Modify `e2e/now.spec.ts` (`/docs-gaps` in the 375 sweep) · Modify `e2e/modules.spec.ts` (docs-gaps flow) · Modify `web/DESIGN.md` · Modify this plan (as-built)
**Anchor:** `test/fixtures/e2e/seed.ts` · `e2e/modules.spec.ts`
**Uses:** everything above
**Provides:** phase 3 on prod
**Behavior:**
- The seed writes the synth row directly, with no gateway.
- E2E, keyboard only: on `/docs-gaps`, open the seeded issue, see its verdict and the drafted article, press "Copy draft" (clipboard permission granted in the test context), Escape → focus back on the row.
- Finish review: the reviewer gets captures of `/docs-gaps` and the sheet with a breakdown at 1440 and 375. Fix until it says ship, then update DESIGN.md (VerdictChip, GapRow, breakdown section).
- **Outward, asked first:** merge `phase-3` into `main` and push. Then on prod, watch `docChunks` grow across docindex runs to cover every doc, and `synthLastHour ≤ 20`, check `/docs-gaps` renders with verdicts, and `curl -sI` every cited URL for 200.
**Tests** (file `e2e/modules.spec.ts`):
- `docs gaps: open issue, copy draft, escape back`.
**Verify:** `npm test` passes; `npm run e2e` → 5 passed; the prod checks above
**Don't touch:** the Railway config, gateway routes.

## As built

**Deviations**
- **Hourly cap:** it counts rows in a `synth_calls` table (added to migration 3, one row per Opus call, schema retries included), not `cluster_synth.attempted_at`. `cluster_synth` keeps one row per cluster, so it would undercount re-synths and retries.
- **`resetClusters`:** it now deletes `cluster_synth` too. The foreign key requires it, and cluster ids change on a rebuild.
- **`clustersNeedingSynth`:** it takes the params (`minThreads`, `activeDays`, `debounceMin`, `retryFailedMin`) and an optional `clusterId`. `synthBatch` takes an optional `clusterId` for `pulse synth --cluster N`, which also accepts a single-thread cluster.
- **Staleness:** the web staleness check already skips sources missing from `STALE_AFTER_MS`, so `docindex` and `synth` needed no change there.

- **Docs-index gate:** `synthBatch` does nothing until the docs index is complete (`docIndexReady`: chunks exist, no doc needs re-chunking, every chunk has a vector). On a fresh volume, synth would otherwise run on partial retrieval and mark covered issues as missing.

**Task 6 calibration (dev db, 2026-10-27)**
- **Docs index:** 328 docs → 4,422 chunks. It took 7 `pulse docindex` runs at 640 chunks each.
- **Retrieval:** checked by hand before any Opus call. For all three clusters (14 Grok Bot computer frozen, 15 threads; 10 Teams trigger, 2; 47 bot titles merged, 2), the top candidates were the pages a support person would open.
- **Prompt s1 (3 calls):**
  - 14 → missing. The recovery pages cover only Reconnecting and Retry/Reset, not the stuck host service or the "saved credential" error.
  - 10 → missing.
  - 47 → stale, citing edit-bot and settings, which still describe titles that staff say are retired.
  - Every label named the problem, and nothing was invented: fixes were attributed to staff, and unknowns were stated.
  - Two misses: summaries ran 4–5 sentences, and "missing" cited nothing, so a reader couldn't see what had been compared.
- **Prompt s2:**
  - Summary capped at 3 sentences and 70 words.
  - "missing" now cites the closest pages it checked.
  - Re-ran cluster 14 (1 call): it cited computer-recovery, how-to and faqs, and the summary came out at 3 sentences.
- **URLs:** every cited and candidate URL returned HTTP 200 (`https://cursor.com/help/...` and `/docs/...`).

**Task 8–9 (UI, finish review)**
- **Additions beyond the plan:**
  - `CitedLinks`: a missing verdict says "Closest pages checked:", stale and covered say "Cites:".
  - An "Article drafted" chip on gap rows.
  - `DocsGapsView.freshness` and a freshness line under the h1.
  - Draft markdown headings start at h4. A draft's `#` had produced a second h1, which broke the e2e strict h1 locator.
- **Finish review:**
  - Round 1, verdict fix. The group heading was wrong for stale rows. The page had no freshness line. Draft headings had no scale step. The /design specimen sat in a card, so the draft panels inside were nested cards. The DraftPanel header squeezed its title.
  - Round 2, verdict fix. Two headings in a row stacked with no gap.
  - Round 3: ship. The reviewer suggested a stat strip for the per-verdict counts; I declined it to keep one headline per page.
- **Captures:** `web/.impeccable/review/p3/`.
