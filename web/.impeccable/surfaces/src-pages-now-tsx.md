---
version: 1
slug: "src-pages-now-tsx"
primary_target: "src/pages/Now.tsx"
related_targets: ["src/app/Shell.tsx"]
---

# Now (and the app shell)

Scope: the Now page plus the shared shell (sidebar, detail sheet). Mode: Operate.
Audience: a Cursor support/community/DevRel person opening a shared link on a desktop browser, skimming for a minute.
Job: know what's on fire, what the docs say, and who's waiting, without a tour.

## Direction contract

THESIS: One support-room screen that answers "what's on fire, who's waiting" in a sentence and a timeline. It refuses the analytics default: no grid of same-size KPI cards, no hero metric.

OWN-WORLD: Mission control after x.ai and spacex.com. Neutral near-black ground #0a0a0a, panels #141414, a pure-black sidebar, cool white text #f0f0f2, hairlines #242424, generous radii with pill buttons. No hue except state: hot #e0406a = outage/needs action, warm #f55a10 = waiting/degraded (and the single accent), cool #23a077 = resolved/covered. Dark by default; a neutral paper light theme exists. Figtree (closest open match to X's xVf) for UI at 400/450–500 with -0.01em tracking; Geist Mono uppercase with wide tracking for eyebrows, IDs, timestamps, versions and counts (the SpaceX label). Sentence-case headings. Wordmark "Cursor Forum **Pulse**" (Pulse bold, Ricardo 2026-10-27), never the Cursor, X or SpaceX marks.

STORY: The visitor reads one data-written sentence, sees the 48h shape of forum volume against status incidents, then the oldest threads still waiting on staff, and opens any thread in a side sheet without losing their place.

FIRST VIEWPORT: Left sidebar (wordmark, Now plus six modules, Design, theme toggle, unofficial line). Main column: headline sentence (h1-sized, sentence case) with a freshness line under it; one inline strip of four numbers separated by hairlines (not cards); full-width 48h timeline; "Waiting on staff" rows below.

FORM: Brief-pinned world (x.ai/SpaceX mission control, unofficial; re-pinned by Ricardo 2026-10-27); no direction roll. The signature move is the lead-time bracket on the timeline ("38 min ahead of status page"), with incident bands in phase 1 and the bracket in phase 2. seed: none (skipped: no composition roll was run. Ricardo, 2026-10-27: "the Now layout is fine as is, no layout options needed")

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
