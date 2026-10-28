# Cursor Pulse

A public support co-pilot for Cursor's forum: what's on fire, what the docs say about it, and who's waiting. Updated every two minutes. Unofficial. Built on public forum data.

See [AGENTS.md](./AGENTS.md) for architecture, commands, and env vars.

## Local dev

```bash
npm install
npm --prefix web install
cp .env.example .env
```

Set `GATEWAY_KEY` in `.env` to a personal dev key `cursor-pulse-dev-<name>`. Ask Ricardo for one.

```bash
npm run dev
```

## Deploy

`main` auto-deploys to Railway (project `cursor-pulse`, aibuildersmx workspace) from the `Dockerfile`. CI (`.github/workflows/ci.yml`) runs typecheck, tests, build and e2e on every PR and push to `main`; `main` is protected and needs the `ci` check.

- One replica only: SQLite and sqlite-vec live on the Railway volume mounted at `/data`.
- Env on Railway: `GATEWAY_KEY` (the `cursor-pulse-prod` key), `DATA_DIR=/data`, `WORKER=on`. Everything else uses the defaults in `AGENTS.md`.
- Check a deploy: `curl -s https://<domain>/api/health` shows forum and status `lastOkAt` within 5 minutes, and `counts.enriched` grows after about 10.

Local container smoke test:

```bash
docker build -t cursor-pulse .
docker run --rm -e WORKER=off -p 3000:3000 cursor-pulse   # /api/health → 200, the app at /
```

## Dev keys

Each developer gets their own gateway key, `cursor-pulse-dev-<name>`, created by Ricardo on the gateway host. Keys never go in git; put yours in `.env`.
