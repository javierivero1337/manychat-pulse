# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: someone at Cursor in support, community or DevRel who gets a link (DM or email) and opens it in a desktop browser. They skim it for about a minute and may share it internally. They know the forum, the products (Grok Bot, Agent, cloud agents, Bugbot) and the jargon better than we do.

Secondary: Ricardo and Javier Rivero, who build and present it. Mobile must work (375px), but it isn't the main scene.

## Product Purpose

Cursor Pulse is a read-only support co-pilot over forum.cursor.com. Every two minutes it answers three questions: what's on fire, what the docs say about it, and who's waiting on Cursor. Success is a Cursor person thinking, within 60 seconds, "these people understand our support problem."

## Positioning

It joins three public sources nobody joins today: forum threads (enriched one by one), the status page, and the docs (`cursor.com/llms.txt`). With that join it can claim things a forum dashboard can't, such as "this outage showed up in the forum 38 minutes before the status page" or "this recurring issue has no help article."

## Operating Context

- Data: public Discourse JSON from forum.cursor.com, status.cursor.com incidents, and 328 English docs pages.
- Updates: forum and status every 2 min, docs daily. Each thread is analyzed by Haiku; Opus writes the per-cluster breakdowns (later phases).
- Modules: Now, Incidents, Docs gaps, Escalations, Triage, Regressions, Feature requests, Trends. All eight ship as of phase 5, with a shared area/window/search filter on the five lists.
- Drafts (replies, articles) are copy-only. The app never posts to the forum and has no login.

## Capabilities and Constraints

- Public, no accounts. Nothing a visitor does triggers model spend.
- Staleness is shown honestly ("forum data 6 min old") instead of hidden.
- Vocabulary: thread, staff reply, request ID, ticket ID (e.g. T-I8096), area (one of 18 fixed areas), incident, cluster, burst.
- Stack: Vite + React 19 + Tailwind 4 + shadcn (radix-nova) + React Bits, served by the Fastify app.

## Brand Commitments

- Mission-control look after x.ai and spacex.com, clearly unofficial: neutral near-black ground `#0a0a0a`, panels `#141414`, a black sidebar, cool white text, no hue except state (heat colors `#e0406a` / `#f55a10` / `#23a077`, one orange accent). Dark by default; a light theme exists. Never the Cursor, X or SpaceX logos or marks.
- Type: Figtree (open, OFL), the closest open match to X's proprietary xVf, at weight 400 for body and 450–500 for headings with -0.01em tracking. Geist Mono, set in uppercase with wide tracking, for eyebrows, counts and timestamps (the SpaceX label pattern). Headings stay in sentence case.
- Wordmark: "Cursor Forum **Pulse**" in Figtree, "Pulse" bold (set by Ricardo 2026-10-27).
- A visible "Unofficial. Built on public forum data from forum.cursor.com." line (no "Not affiliated" sentence, per Ricardo).
- Voice: plain, specific, numbers first, no hype.

## Evidence on Hand

Real, live forum data (2026-10-27 sample): about 120 bug threads per 48 h, 45 of 119 about Grok Bot, 6 of 30 with no staff reply, a median of about 1 h to the first staff reply, 10 titles carrying ticket IDs, and status incidents almost daily. No testimonials, endorsements or Cursor quotes exist. Never imply Cursor uses or endorses this.

## Product Principles

1. Every number links to the threads behind it.
2. Say the uncomfortable thing plainly: waiting time, outages ahead of the status page, missing docs.
3. Honest freshness: show data age, never fake liveness.
4. Draft, don't act: suggest replies and articles, never post.
5. Respect a minute: the first screen has to land without a tour.

## Accessibility & Inclusion

WCAG AA contrast in both themes, full keyboard operation (sheet focus returns on Escape), and `prefers-reduced-motion` fully honored.
