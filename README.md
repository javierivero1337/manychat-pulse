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
