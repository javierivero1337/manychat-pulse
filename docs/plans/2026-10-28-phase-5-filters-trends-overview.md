# Phase 5: filters, Trends, and the module overview

## Spec

**Goal:** Make Pulse feel complete to a Cursor visitor. Every list can be narrowed by area, time window and text. A Trends page shows which areas are rising week over week. Now opens with a one-line summary of every module.

**Why:** Ricardo found the UI "ligero" next to the old `cursor-forum-insights`. That app had a bento overview, kanbans and a date history. Pulse has deeper data than the old app, but:
- No way to say "show me just Grok Bot this week".
- No sense of direction: what is getting worse.
- No single place that shows what every module found.

**Design:**
- **Filters (server-side, one shared shape).** Five list endpoints accept `?area=&window=&q=`:
  - `/api/escalations`, `/api/triage`, `/api/incidents`, `/api/docs-gaps`, `/api/feature-requests`.
  - **Parser:** `parseListFilter` validates them against the page's window presets. Anything invalid falls back to the default and never returns a 400.
  - **Order in every read model:**
    1. Keep items inside the window.
    2. Keep items whose text matches `q` (case-insensitive substring over title + summary, or label + member thread titles for clusters).
    3. Count by area (`areaCounts`, before the area filter, so the chips show what's there).
    4. Keep the selected area.
    5. Rank, cap, return.
  - `total` counts after filtering.
  - **Echo:** the response returns `filter` and the page's `windows`.
  - **Presets** (default first in bold):
    - Escalations, Triage, Incidents: **7d**, 24h.
    - Docs gaps: **14d**, 7d.
    - Feature requests: **90d**, 30d, 14d.
  - **Web:** a `FilterBar` sits under each page's explanation line.
    - Window segmented control.
    - Area chips sorted by count, with zero-count areas hidden.
    - A search field, debounced 250 ms.
  - **URL:** `useListFilter` keeps the state in the URL. The sidebar carries `area` and `q` (not `window`) to the other filtered pages.
  - **Empty result:** a filtered list with no rows shows an empty state with "Clear filters".
- **Headlines move to the server.** Every page's headline function moves to `src/api/headlines.ts` (pure, type-only imports).
  - Pages import them through `@api/headlines`. Now's overview uses the same functions, so the wording never drifts.
  - Headlines name the window when it isn't the default, and the area when one is selected ("4 Grok Bot bursts in 24 h").
- **Trends (`/trends`, new module, no LLM).**
  - **What's counted:** enriched support-category threads whose kind isn't `feature`, per area: this week (last 7 d) vs last week (7–14 d ago).
  - **Status:**
    - **New:** last week 0 and this week ≥ `TREND_MIN` (5).
    - **Rising:** this week ≥ 5 and ≥ 1.5 × last week.
    - **Falling:** last week ≥ 5 and this week ≤ 0.5 × last week.
    - **Quiet:** fewer than `TREND_QUIET` (3) in both weeks. Listed by name only in a footnote.
    - **Steady:** everything else.
  - **Rows:** 14 daily counts and the area's top 3 issue clusters by threads this week. The area name opens a sheet with up to 20 clusters, and each one opens the ClusterSheet.
  - **History note:** `historyFrom` (the oldest support thread) drives an honest "Comparing from <date>" line while history is short.
- **Backfill for history.**
  - `backfillStep` walks a list of targets: Feature requests 90 d (as today), then support categories 6, 8, 17 and 21 at 14 d each.
  - It still reads one list page per run, of the first target not done, and fetches at most 20 details per run across targets, for threads older than the live poll's 7 days.
  - `backfill_state` is already per category.
- **Overview on Now.**
  - **Data:** `/api/now` gains `modules` with 7 entries (Incidents, Escalations, Docs gaps, Triage, Regressions, Feature requests, Trends). Each is built from its read model with the default filter and the shared headline. Its tone is hot / warm / cool / neutral.
  - **"Across Pulse":** a hairline-ruled list between the timeline and "Waiting on staff". Each line is one link: module name, headline, a heat chip when the tone isn't neutral, and an arrow.
  - **Errors:** a module whose read model throws shows "Unavailable right now" and Now still renders.

**Out of scope:** aggregated sentiment, date history / past briefings, more than one area at once, filters on Regressions and Trends, and any LLM work.

**Done when:**
- Each of the 5 pages filters by area, window and text on prod, with counts on the chips, and a copied URL reproduces the view.
- `/trends` lists areas as New, Rising, Steady or Falling from 14 days of data once the backfill finishes.
- Now shows the 7-line overview, and each line opens its module.
- `npm test`, `npm run typecheck` and `npm run build && npm run e2e` pass.

## Plan

**Style:** no code. Signatures yes, bodies no.
**Test command:** `npm test` (root + web), `npm run typecheck`, `npm run build && npm run e2e` (e2e runs the built `dist`).
**Constraints:**
- Node 24, ESM with `.js` suffixes on relative imports, TS strict. Env is read only in `src/config.ts`. Times are ISO-8601 UTC text. No gateway call from a request handler. Drafts stay copy-only.
- `src/api/headlines.ts` and `src/api/filters.ts` import only types (from `./types.js`, `../enrich/schema.js` type `Area`, the `AREAS` constant is allowed). The web imports them as `@api/headlines` and `@api/filters`.
- Tunables are named constants: `PAGE_WINDOWS` in `src/api/filters.ts`; `TREND_DAYS = 7`, `TREND_MIN = 5`, `TREND_RISE = 1.5`, `TREND_FALL = 0.5`, `TREND_QUIET = 3`, `TREND_TOP_CLUSTERS = 3`, `TREND_SHEET_CLUSTERS = 20` in `src/trends/params.ts`; `BACKFILL_TARGETS` in `src/features/params.ts`.
- No migration this phase (`backfill_state` already keys by category).
- Web follows `web/DESIGN.md` and `web/PRODUCT.md`. Every UI task runs `impeccable` (Operate) first. The build ends with a finish review and a DESIGN.md update.
- Branch `phase-5`. Pushing `main` deploys; merge and push are asked at the end.

### Interfaces

Filters (`src/api/filters.ts`)
- `type WindowKey = "24h" | "7d" | "14d" | "30d" | "90d"`
- `type FilterPage = "escalations" | "triage" | "incidents" | "docs-gaps" | "feature-requests"`
- `type ListFilter = { area: Area | null; window: WindowKey; q: string }`
- `PAGE_WINDOWS: Record<FilterPage, WindowKey[]>` (first entry is the default): escalations/triage/incidents `["7d","24h"]`, docs-gaps `["14d","7d"]`, feature-requests `["90d","30d","14d"]`
- `WINDOW_MS: Record<WindowKey, number>`, `WINDOW_LABEL: Record<WindowKey, string>` ("24 h", "7 days", "14 days", "30 days", "90 days")
- `parseListFilter(query: Record<string, unknown>, page: FilterPage): ListFilter`: unknown area → null; window not in the page's list → its default; `q` trimmed, cut to 100 chars.
- `isDefaultFilter(f: ListFilter, page: FilterPage): boolean`
- `matchesQuery(q: string, texts: (string | null | undefined)[]): boolean`: empty q → true; else a case-insensitive substring of any text.
- `countAreas<T>(items: T[], areaOf: (t: T) => string | null): Record<string, number>`: items with null area are skipped.
- `type FilterEcho = { filter: ListFilter; windows: WindowKey[]; areaCounts: Record<string, number> }`

API types (`src/api/types.ts`)
- `EscalationsView`, `TriageView`, `IncidentsView`, `DocsGapsView`, `FeatureRequestsView` each become `… & FilterEcho`.
- `type Tone = "hot" | "warm" | "cool" | "neutral"`
- `type ModuleView = { path: string; label: string; headline: string; tone: Tone; error: boolean }`
- `NowView` gains `modules: ModuleView[]`.
- `type TrendStatus = "new" | "rising" | "steady" | "falling"`
- `type TrendClusterView = { clusterId: number; label: string; thisWeek: number }`
- `type TrendAreaView = { area: string; status: TrendStatus; thisWeek: number; lastWeek: number; changePct: number | null; daily: { day: string; count: number }[]; clusters: TrendClusterView[]; moreClusters: TrendClusterView[] }` (`clusters` = top `TREND_TOP_CLUSTERS`, `moreClusters` = the rest up to `TREND_SHEET_CLUSTERS`; `day` is `YYYY-MM-DD` UTC, 14 entries oldest first)
- `type TrendsView = { generatedAt: string; historyFrom: string | null; rows: TrendAreaView[]; quiet: string[] }`

Read models (signatures change: a trailing `filter` argument)
- `buildEscalations(db, forumBase: string, now: Date, limit: number, filter: ListFilter): EscalationsView`
- `buildTriage(db, forumBase: string, now: Date, filter: ListFilter): TriageView`
- `buildIncidents(db, forumBase: string, now: Date, filter: ListFilter): IncidentsView`
- `buildDocsGaps(db, now: Date, filter: ListFilter): DocsGapsView`
- `buildFeatureRequests(db, forumBase: string, now: Date, filter: ListFilter): FeatureRequestsView`
- `buildTrends(db, now: Date): TrendsView` (`src/trends/view.ts`)
- `buildModules(db, forumBase: string, now: Date): ModuleView[]` (`src/api/modules.ts`)

Headlines (`src/api/headlines.ts`), each `(d: <View>) => { lead: string; tail: string | null; tone: Tone }`
- `incidentsHeadline`, `escalationsHeadline`, `docsGapsHeadline`, `triageHeadline`, `regressionsHeadline`, `featureHeadline`, `trendsHeadline`
- `headlineText(h: { lead: string; tail: string | null }): string` → `lead` or `lead · tail`

Store
- `threads.ts`: `supportThreadsSince(db, opts: { sinceIso: string; categoryIds: number[] }): ThreadRecord[]` (enriched, kind ≠ feature, oldest first)
- `backfill.ts`: `backfillMissingDetail` unchanged; `backfillStep` uses `BACKFILL_TARGETS`.

Features (`src/features/params.ts`)
- `BACKFILL_TARGETS: { categoryId: number; days: number }[] = [{5,90},{6,14},{8,14},{17,14},{21,14}]`

Routes
- `GET /api/trends` → `TrendsView`
- The five list routes pass `parseListFilter(req.query, page)`.

Web
- `web/src/lib/filters.ts`: `useListFilter(page: FilterPage): [ListFilter, (next: Partial<ListFilter>) => void, () => void]` (state ↔ `URLSearchParams`; default values are left out of the URL; the third returns clear)
- `web/src/lib/api.ts`: each list hook takes a `ListFilter` (`useEscalations(filter)`, …) and appends it as query params; `getTrends`, `useTrends`.
- `web/src/ui/FilterBar.tsx`: `FilterBar({ echo: FilterEcho; onChange: (next: Partial<ListFilter>) => void; onClear: () => void })`
- `web/src/ui/DailyBars.tsx`: `DailyBars({ daily, status })`
- `web/src/pages/Trends.tsx`, `web/src/app/AreaSheet.tsx`
- `web/src/ui/ModuleIndex.tsx`: `ModuleIndex({ modules: ModuleView[] })`
- `nav.ts` gains Trends (icon `TrendingUp`) after Feature requests; Shell links to filtered pages carry `area` and `q`.

### Task 1: Shared filter core · `native`

**Files:** Create `src/api/filters.ts`, `test/filters.test.ts` · Modify `src/api/types.ts` (`FilterEcho` re-export, `Tone`)
**Behavior:**
- `parseListFilter({}, "escalations")` → `{ area: null, window: "7d", q: "" }`.
- `parseListFilter({ area: "Grok Bot", window: "24h", q: "  reset  " }, "triage")` → area "Grok Bot", window "24h", q "reset".
- Unknown area "Nope" → null. Window "90d" on escalations → "7d". An array value (repeated param) uses the first element. `q` longer than 100 → cut to 100.
- `matchesQuery("RESET", ["How to reset the bot"])` → true; `matchesQuery("", [])` → true; null texts are skipped.
- `countAreas` counts by area string and skips null.
**Tests** (`test/filters.test.ts`): `defaults per page`, `valid params kept`, `invalid params fall back`, `query match is case-insensitive`, `area counts skip null`.
**Verify:** `npx vitest run test/filters.test.ts` → 5 passed; `npm run typecheck` exit 0

### Task 2: Filters on Escalations and Triage · `haiku`

**Files:** Modify `src/escalations/view.ts`, `src/triage/view.ts`, `src/api/types.ts` (`EscalationsView`, `TriageView` gain `FilterEcho`), `src/api/server.ts` (routes parse the filter), `test/api.test.ts`
**Anchor:** `src/escalations/view.ts` (`buildEscalations`) · `src/api/server.ts:92-102` (route style) · `test/api.test.ts` (`describe("phase 4 api")`)
**Uses:** `ListFilter`, `FilterEcho`, `parseListFilter`, `PAGE_WINDOWS`, `WINDOW_MS`, `matchesQuery`, `countAreas`
**Provides:** filtered `buildEscalations`, `buildTriage`
**Behavior:**
- The window replaces `ESCALATION_DAYS` / `TRIAGE_DAYS` as the `sinceIso` (`now − WINDOW_MS[filter.window]`).
- After scoring (escalations) or the missing-fields check (triage), keep threads where `matchesQuery(filter.q, [title, enrichment.summary])`.
- `areaCounts = countAreas(kept, t => t.enrichment?.area ?? null)`.
- Then drop threads whose area ≠ `filter.area` when it is set. `total`, `inOutage` and `missingAll` count the area-filtered set. Ranking, cap and outage detection are unchanged.
- The response adds `filter` and `windows: PAGE_WINDOWS[page]`.
- Routes: `buildEscalations(db, base, now(), 50, parseListFilter(req.query as Record<string, unknown>, "escalations"))`, the same for triage.
**Tests** (`test/api.test.ts`, new `describe("phase 5 api")`):
- `escalations filter by area keeps counts`: two Grok Bot and one Agent threads, `?area=Grok%20Bot` → 2 threads, `areaCounts` `{ "Grok Bot": 2, Agent: 1 }`, `total` 2.
- `triage window 24h drops older`: one 30 h and one 3 h bug missing a version → `?window=24h` → 1 thread.
- `invalid filter falls back`: `?window=90d&area=Nope` on escalations → `filter` `{ area: null, window: "7d", q: "" }`.
- `query filters by title and summary`.
**Verify:** `npx vitest run test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** `scoreThread`, `missingFields`, `triageReply`.

### Task 3: Filters on Incidents, Docs gaps and Feature requests · `haiku`

**Files:** Modify `src/incidents/view.ts` (`buildIncidents`), `src/synth/view.ts` (`buildDocsGaps`), `src/features/view.ts`, `src/api/types.ts` (the three views gain `FilterEcho`), `src/api/server.ts`, `test/api.test.ts`
**Anchor:** the filtered `buildEscalations` from Task 2 · `test/api.test.ts` (`describe("phase 5 api")`)
**Uses:** `ListFilter`, `FilterEcho`, `parseListFilter`, `PAGE_WINDOWS`, `WINDOW_MS`, `matchesQuery`, `countAreas`, `clusterThreads`
**Provides:** filtered `buildIncidents`, `buildDocsGaps`, `buildFeatureRequests`
**Behavior:**
- **Incidents:**
  - Window → `sinceIso` for bursts and quiet incidents.
  - `q` matches a burst's title.
  - `areaCounts` by burst area; area filters bursts. Quiet incidents ignore area and q.
- **Docs gaps:**
  - The window replaces `SYNTH_ACTIVE_DAYS` as the active-since.
  - `q` matches the gap label or any member thread title (`clusterThreads`).
  - `areaCounts` by gap area before the area filter; `counts` count the filtered gaps.
- **Feature requests:**
  - The window replaces `BACKFILL_DAYS` as the active-since.
  - `q` matches the row label or any member thread title.
  - `areaCounts` before the area filter; `total` and `repeated` after.
- Routes pass `parseListFilter(req.query, "incidents" | "docs-gaps" | "feature-requests")`.
**Tests** (`test/api.test.ts`, `describe("phase 5 api")`): `incidents filter by area`, `docs gaps query matches a member title`, `feature requests window 14d drops an older ask`.
**Verify:** `npx vitest run test/api.test.ts` → all passed; `npm run typecheck` exit 0
**Don't touch:** `burstFor`, `gapScore`, the feature score formula, `docUrl`.

### Task 4: Multi-category backfill · `native`

**Files:** Modify `src/features/params.ts` (`BACKFILL_TARGETS`), `src/features/backfill.ts`, `test/backfill.test.ts`, `AGENTS.md` (one line)
**Behavior:**
- Each run reads one list page of the first target in `BACKFILL_TARGETS` whose `backfill_state.done_at` is null. It keeps topics of that category created within the target's days. The done and next-page rules are as today, per category.
- **Details:** the 20-per-run budget covers every target in order. Each target takes threads with no detail created in `[now − days, now − 7 d)`.
- When every target is done, it only fetches details. The return gains `category: number | null` (the category listed this run).
**Tests** (`test/backfill.test.ts`): `walks targets in order`, `details budget shared across targets`, `support target keeps 14 days only`; the existing 6 tests still pass.
**Verify:** `npx vitest run test/backfill.test.ts` → all passed

### Task 5: Shared headlines and the modules list · `native`

**Files:** Create `src/api/headlines.ts`, `src/api/modules.ts`, `test/headlines.test.ts` · Modify `src/api/types.ts` (`ModuleView`, `NowView.modules`), `src/api/now.ts` (`buildNow` adds `modules`), the six pages that define a headline function (`Incidents`, `Escalations`, `DocsGaps`, `Triage`, `Regressions`, `FeatureRequests`; Now keeps its own) (import from `@api/headlines` instead), their tests if wording changes
**Behavior:**
- **Wording:** each headline keeps today's wording for the default filter.
  - A selected area is named in the lead ("12 Grok Bot open support threads, ranked").
  - A non-default window replaces the fixed phrase ("1 burst in 24 h").
  - `tone`: Incidents hot when any burst hit the forum first. Escalations hot when `inOutage > 0`. Docs gaps as today. Triage warm when `total > 0`. Regressions hot when `flagged > 0`. Feature requests warm when `repeated > 0`. Trends hot when any row is new or rising. Neutral otherwise.
- **Modules:** `buildModules` calls each read model with `parseListFilter({}, page)` (Regressions and Trends with no filter), in nav order. A module that throws yields `{ headline: "Unavailable right now", tone: "neutral", error: true }`.
- **Now:** `buildNow` returns `modules: buildModules(...)`.
**Tests** (`test/headlines.test.ts`): `default wording unchanged`, `area named in the lead`, `window replaces 7 days`, `tones`, `module error does not break now`.
**Verify:** `npm test` → all passed; `npm run typecheck` exit 0

### Task 6: Trends read model and API · `haiku`

**Files:** Create `src/trends/params.ts`, `src/trends/view.ts`, `test/trends.test.ts` · Modify `src/store/threads.ts` (`supportThreadsSince`), `src/api/types.ts` (Trend types), `src/api/server.ts` (`GET /api/trends`)
**Anchor:** `src/features/view.ts` (`buildFeatureRequests`) · `src/regressions/view.ts` (grouping by area) · `test/regressions.test.ts` (the `bug` helper)
**Uses:** `supportThreadsSince`, `SUPPORT_CATEGORY_IDS`, `clustersOfKindActiveSince`, `clusterThreadsSince`, `clusterLabel`, `threadById`, the `TREND_*` constants
**Provides:** `buildTrends`, `TrendsView`, `TrendAreaView`, `TrendClusterView`, `TrendStatus`, the route
**Behavior:**
- Threads come from `supportThreadsSince(db, { sinceIso: now − 14 d, categoryIds: SUPPORT_CATEGORY_IDS })`, grouped by `enrichment.area`.
- `thisWeek` = created in the last 7 d; `lastWeek` = created 7–14 d ago.
- **Status:**
  - `new`: lastWeek 0 and thisWeek ≥ 5.
  - `rising`: lastWeek > 0, thisWeek ≥ 5 and thisWeek ≥ 1.5 × lastWeek.
  - `falling`: lastWeek ≥ 5 and thisWeek ≤ 0.5 × lastWeek.
  - Quiet (both < 3): the area name goes to `quiet`, sorted, and gets no row.
  - Otherwise `steady`.
- `changePct = lastWeek > 0 ? Math.round((thisWeek − lastWeek) / lastWeek × 100) : null`.
- `daily`: 14 UTC days ending today, oldest first, zero-filled.
- **Clusters:** issue clusters of that area active in the last 7 d, with `thisWeek = clusterThreadsSince(c, now − 7 d)` > 0, sorted by thisWeek desc. `clusters` = the first 3, `moreClusters` = the next up to 20 total. The label comes from `clusterLabel` with the representative thread's title as the fallback.
- **Order:** new and rising first by thisWeek desc, then steady by thisWeek desc, then falling by lastWeek desc.
- `historyFrom`: the oldest `created_at` among support-category threads, or null.
**Tests** (`test/trends.test.ts`): `rising needs five and half again`, `new when last week empty`, `falling needs five last week`, `quiet areas listed by name`, `daily has fourteen zero-filled days`, `top clusters by this week`.
**Verify:** `npx vitest run test/trends.test.ts` → 6 passed; `npm run typecheck` exit 0
**Don't touch:** `src/regressions/*`, `src/features/view.ts`.

### Task 7: FilterBar on the five pages · `native`

**Files:** Create `web/src/lib/filters.ts`, `web/src/ui/FilterBar.tsx`, `web/src/ui/FilterBar.test.tsx` · Modify `web/src/lib/api.ts` (hooks take a filter), `web/src/pages/{Escalations,Triage,Incidents,DocsGaps,FeatureRequests}.tsx` (+ tests), `web/src/app/Shell.tsx` (carry `area`, `q`), `web/src/pages/Design.tsx` + `design-samples.ts` (FilterBar specimen), `web/src/ui/index.ts`
**Behavior:**
- Run `impeccable` (Operate, target `src/ui/FilterBar.tsx`) first.
- **FilterBar:**
  - A window toggle group (hidden when the page has one window).
  - Area chips: an "All areas" chip plus one per area with count > 0, sorted by count desc. Each is a toggle button with `aria-pressed`, and the selected one is set in Signal White.
  - A search input with a leading icon, placeholder "Search titles and summaries", debounced 250 ms, Escape clears it.
  - It wraps on mobile; the chips scroll horizontally on one line under 640 px.
- **URL:** state lives in the URL (`?area=&window=&q=`, defaults omitted). Back/forward restores it.
- **Empty result:** a filtered empty list shows the EmptyState "Nothing matches these filters" with a secondary pill "Clear filters".
- **Sidebar:** links to the five filtered pages keep `area` and `q`.
**Tests:** `chips toggle area in the URL`, `window hidden with one option`, `search debounces`, `clear filters resets`, plus one filtered-render test per page file.
**Verify:** `npm --prefix web test` → all passed; browser check at 1440 and 375 on Escalations and Feature requests

### Task 8: Trends page · `native`

**Files:** Create `web/src/pages/Trends.tsx`, `web/src/pages/Trends.test.tsx`, `web/src/ui/DailyBars.tsx`, `web/src/app/AreaSheet.tsx` · Modify `web/src/lib/api.ts`, `web/src/app/nav.ts`, `web/src/main.tsx`, `web/src/pages/Design.tsx` + `design-samples.ts` (DailyBars specimen), `web/src/ui/index.ts`
**Anchor:** `web/src/pages/Regressions.tsx` (row grammar) · `web/src/app/ThreadListSheet.tsx` (sheet shell) · `web/src/ui/Timeline.tsx` (bar colours)
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/Trends.tsx`) first.
- **h1** from `trendsHeadline`:
  - "N areas rising this week", with a hot tail naming the top one ("Grok Bot up 75%", or "Grok Bot, new this week").
  - With none rising: "No area is rising this week".
- **Explanation:** "Support threads per area, this week against the week before. Rising means 5 or more threads and half again as many."
- **History line:** "Comparing from <date>" when `historyFrom` is under 14 days old.
- **Rows:**
  - The area name is a button, stretched over the row, that opens AreaSheet.
  - Text: "14 vs 8 · +75%", or "New this week".
  - A status chip: New or Rising hot, Falling cool, Steady neutral.
  - `DailyBars`: 14 bars, last week Bar Grey, this week hot when rising/new, cool when falling, else Bar Grey; tooltips with day and count.
  - Up to 3 cluster links as `z-10` buttons that open the ClusterSheet.
- Groups under the h2s "Rising", "Steady" and "Falling". The quiet footnote: "Quiet this week: Billing, SDK, …".
- **AreaSheet** lists `clusters` + `moreClusters`; each row opens the ClusterSheet stacked inside, with the same Escape order as ThreadListSheet.
**Tests:** `groups in status order`, `new this week copy`, `quiet footnote`.
**Verify:** `npm --prefix web test` → all passed; browser check at 1440 and 375 with the sheet open

### Task 9: Across Pulse on Now · `native`

**Files:** Create `web/src/ui/ModuleIndex.tsx` · Modify `web/src/pages/Now.tsx` (+ `Now.test.tsx`), `web/src/pages/Design.tsx` + `design-samples.ts` (ModuleIndex specimen), `web/src/ui/index.ts`
**Behavior:**
- Run `impeccable` (Operate, target `src/pages/Now.tsx`) first. The Now layout itself stays as it is (Ricardo, 2026-10-27); this only adds a section.
- **Placement:** the h2 "Across Pulse" sits between the timeline section and "Waiting on staff".
- **Each line** is one `Link`:
  - The module name (row title), then the headline in quiet text.
  - A heat chip when the tone isn't neutral. The chip words are the tail's state ("Outage", "Waiting", "Regressed", "Rising", "Repeated"), always with the dot.
  - A trailing arrow.
- **Look:** hairlines between lines and the row hover wash.
- **Mobile:** under 640 px the headline wraps under the name.
- **Errors:** an `error` module reads "Unavailable right now" in quiet text with no chip.
**Tests:** `seven module lines in nav order`, `error module text`.
**Verify:** `npm --prefix web test` → all passed; browser check at 1440 and 375

### Task 10: E2E, finish review, DESIGN.md · `native`

**Files:** Modify `test/fixtures/e2e/seed.ts` (support threads 8–12 days old so Trends has a last week; a second area in escalations), `e2e/modules.spec.ts`, `e2e/now.spec.ts` (375 sweep adds `/trends`), `web/DESIGN.md`, this plan (as-built)
**Behavior:**
- **E2E, keyboard only:**
  - `escalations: filter by area and reload keeps it`.
  - `trends: open an area, open a cluster, escape back`.
  - `now: across pulse opens a module`.
- **Finish review:** a separate reviewer agent (`/tmp/pulse-cal/finish-reviewer.md`) with captures of the five filtered pages, Trends with its sheet, and Now at 1440 and 375 in `web/.impeccable/review/p5/`. Fix until it says ship, then update DESIGN.md (FilterBar, DailyBars, Trends, ModuleIndex).
- **Outward, asked first:** merge `phase-5` to `main` and push. On prod, watch `backfill` move through categories 6, 8, 17 and 21, and `/api/trends` gain a last week.
**Tests** (`e2e/modules.spec.ts`): the three above.
**Verify:** `npm test` passes; `npm run build && npm run e2e` → 11 passed

## As built (2026-10-28)

**Who built what**
- Haiku: Task 1 (filters), Task 2 (filters on Escalations and Triage; it reported BLOCKED on the web fixtures, which were then fixed natively), Task 3 (Incidents, Docs gaps, Feature requests), Task 4 (backfill targets), Task 6 (Trends read model). Every diff was reviewed and re-verified before commit.
- Native: Tasks 5, 7, 8, 9 and 10.
- Fixes made during review:
  - Escalations' outage detection keeps its own fixed window, so a 24 h filter doesn't hide a live outage.
  - Trends groups threads with `push` instead of copying each area's array.

**Changes against the plan**
- `trendsHeadline` and the Trends module line moved from Task 5 to Task 8, because Trends had no read model until Task 6.
- `src/api/headlines.ts` imports `TREND_MIN` from `src/trends/params.ts`. That file holds constants only, so the web bundle stays zod-free. This amends the "types only" constraint.
- Headlines for a filtered list that comes up empty say what was asked for ("No recurring Grok Bot issues matching “mcp”") instead of the unfiltered empty copy ("No recurring issues analysed yet").
- Each page's description line names the selected window ("from the last 24 h"), and so does the Incidents empty title.
- Window toggle: a segmented group labelled "7D / 24H" in mono, matching the row meta ("26H"). The selected window is filled white like a selected area chip. The first build left the selected window looking the same as the others.
- `FilterBar` takes `{ echo, onChange, className }`. Clearing lives in a separate `NoMatches({ onClear })`, so the bar itself has no `onClear` prop.
- `/api/now` modules carry chip words in the web (`ModuleIndex`): Forum first, Outage, No help article / Docs out of date, Missing details, Regressed, Repeated, Rising.

**Trends honesty**
- `historyFrom`: until every support target in `BACKFILL_TARGETS` (6, 8, 17, 21) is done, it is the oldest support thread inside the 14-day window, so the page says "Comparing from <date>". Once they are done, it is the all-time minimum and the line goes away. The first build used the all-time minimum from the start. On dev, an old 2023 thread hid the note while last week was nearly empty.
- When the week before has fewer than `TREND_MIN` threads, the headline gives counts ("Grok Bot up from 1 to 26") and the row drops the percentage. On dev's partial data the first build read "Grok Bot up 2500%".

**Other fixes**
- The Timeline's lead-time label (phase 2) ran 14 px past the edge at 375 on real data ("5 h 44 min ahead of status page"). A flex row with a shrinking spacer now keeps it anchored at the bracket while it fits and slides it back inside when it doesn't.

**Verify**
- `npm test`: 166 + 46 passed. `npm run typecheck`: clean. `npm run build && npm run e2e`: 11 passed.
- Captures are in `web/.impeccable/review/p5/`.
