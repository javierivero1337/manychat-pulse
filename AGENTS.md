# AGENTS.md — Cursor Pulse

Cursor Pulse is a public, polished support co-pilot for Cursor's forum (forum.cursor.com). It shows what's on fire, what the docs say about it, and who's waiting, updated every two minutes. It is aimed at Cursor support and DevRel people, and its footer reads "Unofficial. Built on public forum data."

Forum.cursor.com gets about 120 bug threads every 48 hours, and 45 of the last 119 were about Grok Bot. Staff reply fast (median first staff reply around 1h), but 6 of 30 sampled threads got no staff reply, only 11 of 119 have an accepted answer, 10 titles carry support ticket IDs, and outages land as 5–15 duplicate threads that nobody links to the status page. The docs (cursor.com/llms.txt) are never compared against what users actually report. Cursor Pulse exists to make those comparisons visible.

The full spec and the phased plans live in `docs/plans/`. Phase 1 (platform + Now) is `docs/plans/2026-10-27-cursor-pulse.md`. Read it before changing architecture; later phases get their own plan docs.

## Rules

- Never call the gateway from a request handler. LLM work runs in the worker or the CLI. Visitors must never spend LLM money.
- Drafts are copy-only, never post to the forum. The app has no write-back to Cursor.
- Every external call (forum, status, docs, gateway) goes through an injectable function so tests never touch the network.
- Read env only in `src/config.ts`.
- Times are stored as ISO-8601 UTC text.
- No secret in git. `.env.example` lists every variable with no values.
- Relative imports use the `.js` suffix (ESM, NodeNext).

## Commands

- `npm run dev`: run the server with `tsx watch src/main.ts`.
- `npm run build`: typecheck-compile the server to `dist/`, then build the web app.
- `npm start`: run the built server (`node dist/src/main.js`).
- `npm test`: Vitest for the root, then the web tests.
- `npm run typecheck`: `tsc --noEmit` for the root, then for the web.
- `npm run e2e`: Playwright smoke tests against `npm run start` with fixtures.
- `npm run pulse -- <command>`: CLI (`pulse poll forum|status|docs`, `pulse enrich --limit N`, `pulse cluster [--rebuild]`, `pulse cluster-report [--sample N]`, `pulse docindex`, `pulse synth [--cluster N]`, `pulse backfill`, one step: 90 days of Feature requests, then 14 days of each support category).

## Env

| Name | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port (Railway sets it) |
| `DATA_DIR` | `./data` | SQLite and sqlite-vec directory (prod `/data`) |
| `GATEWAY_URL` | `https://gw.mavi.to` | Mavi gateway base URL |
| `GATEWAY_KEY` | `""` | Gateway key: `cursor-pulse-prod` on Railway, `cursor-pulse-dev-<name>` locally |
| `ROUTE_FAST` | `cursor-pulse-fast` | Gateway route for enrichment extraction |
| `ROUTE_BEST` | `cursor-pulse-best` | Gateway route for cluster breakdowns (Opus) |
| `EMBED_MODEL` | `voyage-4` | Embedding model name, stored next to each vector |
| `EMBED_DIMS` | `1024` | Embedding vector size |
| `FORUM_BASE` | `https://forum.cursor.com` | Discourse base URL |
| `STATUS_URL` | `https://status.cursor.com/api/v2/incidents.json` | Status page incidents feed |
| `DOCS_INDEX_URL` | `https://cursor.com/llms.txt` | Docs index |
| `FORUM_RPM` | `30` | Max forum requests per minute |
| `SYNTH_MAX_PER_HOUR` | `20` | Max Opus calls per hour for cluster breakdowns |
| `WORKER` | `on` | `on` runs the scheduler in-process, `off` serves the API only |
