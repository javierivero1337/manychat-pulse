# Manychat Pulse

An unofficial support dashboard for the public Manychat forum and its Circle community, adapted from [Cursor Pulse](https://github.com/aibuildersmx/cursor-pulse). It shows community activity, recurring issues, official status notices, possible documentation gaps, feature requests, and trends.

## Run locally

Use Node.js 24 or later. From a fresh checkout:

```bash
npm ci
npm --prefix web ci
cp .env.example .env
npm run build
npm run pulse -- backfill
npm start
```

Open [Manychat Pulse](http://localhost:3001). The backfill collects up to 90 days of forum topics and all public pages exposed by the Circle Ask the community space. It deduplicates overlapping listings and stores data in `./data/manychat`. Repeating the backfill updates the same records.

The worker refreshes the public forum, Circle, and status feeds every two minutes. The homepage opens to 30 days of activity, with 7-day and 48-hour alternatives. This setting does not change the 90-day backfill window.

## Enable analysis

Put your Cursor SDK key in the ignored local `.env` as `CURSOR_API_KEY`. The SDK uses `composer-2.5` by default; set `CURSOR_MODEL` if your account uses a different model. The Cursor option takes precedence when both Cursor and Mavi credentials are set. The existing Mavi gateway remains an option for databases already analyzed with it.

The dashboard, database, and multilingual embedding inference run on your machine. The first embedding run downloads and caches a pinned model under `data/manychat/models`. For guide comparisons and drafts, the tool-free Cursor SDK run sends selected public post excerpts to Cursor's hosted inference. Review and copy drafts from the dashboard.

After adding the key, restart the app to enable the worker, or run one manual batch from the project directory:

```bash
FORUM_BASE=https://community.manychat.com npm run pulse -- analyze --limit 25
```

To prepare local clusters and the guide index without hosted inference or a key:

```bash
FORUM_BASE=https://community.manychat.com npm run pulse -- analyze --local-only --limit 200
```

Issue clusters and copyable drafts appear in Incidents and Docs gaps. Feature requests shows AI-screened product suggestions, and Trends shows AI issue summaries backed by the selected date range. Comparisons use a small collection of reviewed summaries of official guides, so a missing result means no answer was found in that collection. Use the same embedding provider for an initialized database because vectors from different models cannot be compared.

If an AI response fails validation, the worker attempts one corrected response when the hourly budget permits and retains an earlier successful draft. To retry only failed clusters before their usual cooldown:

```bash
npm run pulse -- analyze --retry-failed
```

## Checks

```bash
npm run typecheck
npm test
```

The original Cursor mode is still available when `FORUM_BASE` is set to `https://forum.cursor.com`. Its architecture and conventions are documented in [AGENTS.md](./AGENTS.md).
