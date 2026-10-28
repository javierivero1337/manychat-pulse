---
name: Cursor Forum Pulse
description: Unofficial mission-control console over forum.cursor.com. Neutral near-black, hue only for state.
colors:
  ground: "#0a0a0a"
  panel: "#141414"
  popover: "#1a1a1a"
  raised: "#1f1f1f"
  sidebar: "#000000"
  sidebar-active: "#1a1a1a"
  hairline: "#242424"
  input-stroke: "#2e2e2e"
  text: "#f0f0f2"
  text-quiet: "#a3a3a3"
  primary: "#ffffff"
  on-primary: "#0a0a0a"
  mark: "#5c5c5c"
  heat-hot: "#e0406a"
  heat-hot-fg: "#f0718f"
  heat-hot-wash: "#2e1219"
  heat-warm: "#f55a10"
  heat-warm-fg: "#ff8a4f"
  heat-warm-wash: "#2e1a0f"
  heat-cool: "#23a077"
  heat-cool-fg: "#4fc296"
  heat-cool-wash: "#10241c"
  focus-ring: "#ff7a3d"
  selection: "#4a2410"
typography:
  headline:
    fontFamily: "'Figtree Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 450
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  number:
    fontFamily: "'Figtree Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 450
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "'tnum'"
  page-title:
    fontFamily: "'Figtree Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 500
    letterSpacing: "-0.01em"
  section-title:
    fontFamily: "'Figtree Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 500
    letterSpacing: "-0.01em"
  row-title:
    fontFamily: "'Figtree Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
  body:
    fontFamily: "'Figtree Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 400
    letterSpacing: "0.08em"
  mono-meta:
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    fontFeature: "'tnum'"
rounded:
  bar: "2px"
  sm: "9.6px"
  md: "12.8px"
  lg: "16px"
  xl: "22.4px"
  full: "9999px"
spacing:
  chip-gap: "6px"
  stack-tight: "10px"
  md: "16px"
  card: "20px"
  lg: "24px"
  xl: "32px"
  section: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.full}"
    height: "32px"
    padding: "0 10px"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.full}"
    height: "28px"
    padding: "0 10px"
  button-ghost:
    textColor: "{colors.text-quiet}"
    rounded: "{rounded.md}"
    height: "28px"
    padding: "0 10px"
  signal-chip-hot:
    backgroundColor: "{colors.heat-hot-wash}"
    textColor: "{colors.heat-hot-fg}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 10px"
  signal-chip-warm:
    backgroundColor: "{colors.heat-warm-wash}"
    textColor: "{colors.heat-warm-fg}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 10px"
  signal-chip-cool:
    backgroundColor: "{colors.heat-cool-wash}"
    textColor: "{colors.heat-cool-fg}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 10px"
  signal-chip-neutral:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text-quiet}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 10px"
  panel-card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card}"
  thread-row:
    textColor: "{colors.text}"
    typography: "{typography.row-title}"
    rounded: "{rounded.xl}"
    padding: "14px 16px"
  nav-item:
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "8px"
  nav-item-active:
    backgroundColor: "{colors.sidebar-active}"
    textColor: "{colors.text}"
  tooltip:
    backgroundColor: "{colors.text}"
    textColor: "{colors.ground}"
    typography: "{typography.mono-meta}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  detail-sheet:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.text}"
    width: "32rem"
    padding: "24px"
---

# Design System: Cursor Forum Pulse

## Overview

**Creative North Star: "The Support Room Console"**

Pulse is a mission-control console, after x.ai and spacex.com, and clearly unofficial. It is dark by default: a near-black ground, panels a few grey steps up, a pure-black sidebar, cool white text, and hairlines doing the structural work. The grey is neutral all the way through. Hue shows up only to carry state: hot for an outage or something that needs action, warm for waiting or degraded, cool for resolved, covered or live. A Cursor support person should be able to read the screen in a minute and know what's on fire and who's waiting.

Density is calm, not crowded. One page leads with a single data-written headline sentence, then an inline strip of numbers split by hairlines, a full-width 48-hour bar timeline, and plain rows. Nothing sits in a grid of identical KPI cards, and nothing is a hero metric. Words do the meaning and colour adds emphasis, so every state still reads in greyscale. A neutral paper light theme mirrors every token (values in `.impeccable/design.json`, live in `src/ui/tokens.css`).

The `/design` route (`src/pages/Design.tsx`) is the living specimen page. Every component appears there in every state it ships with.

**Key Characteristics:**
- Neutral near-black ground with tonal steps instead of shadows.
- Three heat hues, used only for state. Each comes as a base mark, a text-safe `-fg` and a chip `-wash`.
- Figtree at 400 to 500 for words and numbers. Geist Mono in uppercase with wide tracking for data labels, IDs and timestamps.
- Sentence-case headings, generous radii, pill-shaped chips and action buttons.
- Honest freshness: a live dot that pulses only while data is fresh.

## Colors

The palette is all neutral greys, and the only hue in it comes from three heat states.

### Primary
- **Signal White** (`primary`): filled primary buttons, such as "Open on forum.cursor.com" in the detail sheet. On light paper it inverts to near-black.

### Neutral
- **Console Black** (`ground`): the page ground. It also sets the `theme-color` meta.
- **Panel Grey** (`panel`): card and draft-panel surfaces.
- **Popover Grey** (`popover`): the detail sheet and popovers, one step above panel.
- **Raised Grey** (`raised`): secondary buttons, neutral chips, skeletons and row hover (at 60 to 70% opacity).
- **Void Sidebar** (`sidebar`): the navigation column, pure black. `sidebar-active` marks the current route.
- **Hairline** (`hairline`): every divider and border, including the stat strip rules, card strokes and the sheet edge.
- **Input Stroke** (`input-stroke`): outline controls and the scrollbar thumb.
- **Cool White** (`text`): body copy, numbers and titles.
- **Quiet Grey** (`text-quiet`): meta, labels, summaries and the unofficial line.
- **Bar Grey** (`mark`): timeline bars at rest and the stale live dot. Hover and focus lift a bar to `text`.

### State (heat)
- **Hot Rose** (`heat-hot`, `heat-hot-fg`, `heat-hot-wash`): outages, frustration, and docs that say something the reports contradict (the "Docs out of date" verdict). Timeline bars that overlap an incident, incident squares, the "Frustrated" chip, the headline tail when incidents are active, and the error icon. Incident bands behind the bars use the wash value (`--band`).
- **Warm Ember** (`heat-warm`, `heat-warm-fg`, `heat-warm-wash`): waiting and degraded. Timeline bars inside a forum burst window (hot still wins where an incident overlaps), waits of 4 h or more, ticket IDs, the stale-source notices, a "Missing" request ID, a recurring issue with no help article (the "No help article" verdict, and the Docs gaps headline tail), and the headline tail when people are waiting.
- **Cool Jade** (`heat-cool`, `heat-cool-fg`, `heat-cool-wash`): resolved, covered and live, including the "Covered by the docs" verdict. The pulsing live dot and good-news deltas ("None active", "Everyone has a reply").
- **Ember Ring** (`focus-ring`): the 2px focus outline on every focusable element. `selection` is its dim cousin for text selection.

### Named Rules
**The State-Only Hue Rule.** A colour that isn't neutral grey always means hot, warm or cool. No decorative hue, no brand tint, no gradient.

**The Three-Variant Rule.** Each heat colour is used in its matching variant: the base for marks and dots, `-fg` for text on ground or panel, `-wash` for chip grounds. Never set text in the base hue. `scripts/contrast.mjs` checks these pairs for WCAG AA in both themes.

**The Words Carry It Rule.** A chip or a coloured line always says its state in words ("No staff reply · 7h", "None active"). Colour is never the only signal.

## Typography

**Display Font:** Figtree Variable (with ui-sans-serif, system-ui)
**Body Font:** Figtree Variable
**Label/Mono Font:** Geist Mono Variable (with ui-monospace)

**Character:** Figtree is set soft and slightly tight, the open stand-in for X's xVf. Geist Mono in spaced capitals gives the SpaceX telemetry label. The sans carries everything a person reads. The mono is limited to machine facts.

### Hierarchy
- **Headline** (450, 2.5rem, line-height 1.1, -0.02em): the one data-written sentence on Now, capped at 28ch with balanced wrapping. Its second line takes the heat `-fg` colour of the state it names.
- **Page title** (500, 1.5rem, -0.01em): titles of secondary pages such as Design system.
- **Number** (450, 2rem, line-height 1, -0.02em, tabular): stat values, which count up once on load. Cluster counts use the same face at 1.5rem.
- **Section title** (500, 1.125rem): "Last 48 hours", "Waiting on staff", and the detail-sheet title.
- **Row title** (500, 0.9375rem): thread and card titles. One line on desktop, two on mobile.
- **Body** (400, 0.875rem, line-height 1.625): summaries, sheet posts and empty-state copy. Drafts are capped at 68ch.
- **Label** (Geist Mono 400, 0.6875rem, +0.08em, uppercase): stat labels, thread category · area · age, timeline axis, units such as "threads", and the sidebar "soon" badge (0.625rem).
- **Mono meta** (Geist Mono 400, 0.75rem, tabular, not uppercase): incident time ranges and bar tooltips.

### Named Rules
**The Sentence Case Rule.** Every heading is in sentence case. Uppercase belongs only to the mono label.

**The Machine Facts Rule.** Geist Mono is for things a system emits: IDs, timestamps, categories, axis ticks and units. A heading or a sentence never goes in mono.

**The Tabular Rule.** Counts, times and versions use tabular figures (`.tabular`, `table`, `time`, `tabular-nums`) so they line up.

## Layout

The shell is a left sidebar (wordmark, Now plus seven modules, a "Project" group with Design system, the theme toggle and the unofficial line), with a main column of at most 72rem. The main column has 20px side padding and 32px top padding on mobile, and 40px and 48px from 768px. On phones the sidebar becomes a drawer behind a 48px top bar, and the unofficial line repeats in a footer.

Page sections stack at a 48px gap. Inside a section the gaps run 12 to 20px between title and content, and 6px between chips. The stat strip is a single row between top and bottom hairlines, with 24px vertical padding. It has four cells split by vertical hairlines with 24px cell padding (the first cell is flush). Below 768px it becomes two columns with no dividers. Thread rows bleed 16px into the gutter (`-mx-4`) so their hover ground lines up with the text column. The timeline is full width and 160px tall. Its 48 bars sit 2px apart.

Breakpoints: 640px (the detail sheet stops being full width and caps at 32rem), 768px (stat strip goes to four columns, thread rows to a two-column grid, sidebar persists), 1024px (cluster cards pair up).

## Elevation & Depth

Pulse is flat and tonal. Depth comes from stepping grey (ground, then panel, then popover, then raised) and from hairlines. Shadows don't. The only shadow in the shipped build is the shadcn default under the slide-in detail sheet. It sits over a 10% black scrim with a light backdrop blur. Hover shows itself as a tonal wash (raised grey at 60 to 70%), never as a lift.

### Shadow Vocabulary
- **Sheet lift** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): only on the detail sheet, which is the one floating surface.

### Named Rules
**The Hairline Not Shadow Rule.** A surface separates from another by a grey step or a 1px hairline. When something needs to stand out, give it a brighter grey, not a drop shadow.

## Shapes

Radii are generous and come from one 1rem base: 2px for timeline bars and incident squares, about 10px for incident bands, about 13px for nav items, tooltips and swatches, 16px for cards and stat hover targets, and about 22px for thread-row hover grounds. Chips, the live dot and action buttons in content are full pills. The live dot is an 8px circle, and its fresh state adds an expanding ring. Borders are always 1px hairlines. Lucide icons use a 1.75 stroke throughout.

## Components

### Buttons
- **Shape:** action buttons in content are pills (`rounded-full`, 9999px). The shadcn base is 16px at 32px tall.
- **Primary:** Signal White fill with Console Black text, 32px tall, 10px side padding, 14px medium. Hover drops it to 80% opacity, and press nudges it down 1px.
- **Secondary:** a Raised Grey pill, 28px tall (small), for "Copy draft" and "Try again". Hover mixes in 5% foreground.
- **Ghost:** transparent with quiet text. Used for the sidebar theme toggle. Hover gets a raised wash.
- **Focus:** the global 2px Ember Ring outline at a 2px offset.

### Chips (Signal chip)
- **Style:** a 24px pill with 10px side padding and 12px text. The ground is the tone's wash and the text is its `-fg`. Hot, warm and cool chips lead with a 6px dot in the base hue. Neutral chips ("No request ID") are Raised Grey with quiet text and no dot.
- **Use:** the reasons a thread or cluster is shown, in the order support scans them: wait, ticket IDs, missing request ID, frustration.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** Panel Grey with a 1px hairline.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Internal Padding:** 20px, with 16px between parts. A hairline top rule separates the sample list in cluster cards and the citations in draft panels.
- **Cluster card:** the title sits top left with the area as a mono label under it. The count leads top right as a number with a mono "threads" unit under it.
- **Draft panel:** a title with a secondary pill "Copy draft" button (the header wraps rather than squeezing the title), markdown prose capped at 68ch, and an optional "Cites" list. It is copy-only.
- **Draft prose:** the panel title is an h3, so markdown headings render from h4 down and never add a second h1 to the page. h4 is 1.0625rem at 600, h5/h6 0.9375rem at 600, -0.01em tracking. A heading gets 1.5em above and 0.5em below, and a heading straight after another heading gets 1.25em so a title and its first section never read as one heading.

### Navigation
- **Style:** sidebar menu items are 32px tall with 13px radius, 14px Figtree and a 16px icon. Hover and active states use `sidebar-active`, and active is set in medium weight. Modules that haven't shipped carry a mono uppercase "soon" badge (none since phase 4; the pattern stays for later modules). The sidebar collapses to icons with tooltips. On mobile it is a drawer.
- **Wordmark:** "Cursor Forum **Pulse**" at 15px with -0.01em tracking. "Pulse" is bold, and the live dot sits beside it. No Cursor, X or SpaceX marks.

### Stat strip (signature)
These are inline numbers in a hairline-ruled row, not cards. Each cell has a mono label (with a north-east arrow when it links out), the number, and an optional one-line note in the heat `-fg` tone. The whole cell is a link, and hover gives it a raised wash. Values count up once over 1.1s with expo easing, but not under reduced motion or in a hidden tab.

### Timeline (signature)
**Lead-time bracket.** This is the signature move. A forum burst draws a hairline bracket in a 28px strip above the bars.
- **Span:** from the burst's first thread to the status incident's creation. With no incident yet the bracket is open-ended to now (no right leg). A burst the status page never posted spans the burst itself in Bar Grey.
- **Colour:** Hot Rose when the forum was first. Bar Grey when the status page was first or never posted.
- **Legs:** a 1px drop line marks the burst start inside the chart, and a 2px-radius hot square marks the incident end.
- **Label:** only the newest burst is labelled, in Geist Mono 12px. It anchors at the bracket's edge and slides back inside the chart when it would run off a narrow screen. It is not uppercased, so units stay "5 h 44 min". From 640px it adds the leg times ("08:49 forum → 14:33 status page").
- **Incident list:** the matched incident carries "matched · forum 5 h 44 min ahead" in hot `-fg`.
- **Words:** the same wording comes from one function (`leadTime`) everywhere: the bracket, the LeadTime chip, the Now headline and the cluster sheet.

It shows 48 hourly bars of new threads. Bars are Bar Grey, or Hot Rose where they overlap a status incident. Incidents also show as hot-wash bands behind the bars. There are three mono axis ticks (start, middle, "Now"). Below the chart, up to three incidents are listed as hot squares with mono time ranges. The bar group is a single tab stop, and the arrow keys, Home and End move between bars, each with an inverted tooltip (cool-white ground, black mono text).

### Thread row
One link per thread, with no border at rest. Hover adds a raised wash with a 22px radius. The row title sits over a one-line quiet summary, with mono meta right-aligned on desktop and a row of chips under both. A thread that hasn't been analyzed yet shows an italic quiet note in place of the summary. A plain click opens the detail sheet. A modified click opens the forum.

### Detail sheet
It slides in from the right and is full width on phones, capped at 32rem from 640px. The ground is Popover Grey. It has a 24px-padded header (title, mono meta line, summary, chips) and a hairline under it. Below that comes a facts grid (8rem keys in quiet text). Posts are capped at 20rem with a fade mask. A pill primary button ends the sheet. Escape returns focus to the row that opened it. A page can pass `extra` content, which sits under the facts grid and above the posts. Triage uses it for its suggested reply.

### Lead time chip
It is a Signal chip carrying `leadTime(burst)`. It is hot with a dot when the forum was first ("40 min ahead of status page", "Ahead of status page · 1 h 12 min and counting"), and neutral when it wasn't ("On status page first · 12 min", "Never on status page").

### Burst card and cluster sheet
- **Burst card:** a Cluster card with `onOpen`. The title is the button, stretched over the card with an `::after` inset, and links inside stay their own targets at `z-10`. Hover and focus-within get a 40% accent wash.
- **Card contents:** the signals are "Burst · N of them within 2 h" (hot while live, warm once ended) plus the LeadTime chip. The summary is the mono time span and the matched incident link.
- **Layout:** one burst takes a 48rem column; two or more pair up from 1024px.
- **Cluster sheet:** it matches the detail sheet in width, ground and header. It lists every thread as a stacked Thread row (meta under the title).
- **Stacking:** a row opens the detail sheet inside the cluster sheet's content so Radix stacks them. Escape closes the thread first, then the cluster, and focus returns to the row, then the card.

### Ranked list (Escalations)
- **Rows:** each row is a 3rem mono column (the rank in 14px foreground, the score under it in the label style) followed by a Thread row whose chips are the score reasons.
- **Weak tail:** rows whose reasons are all neutral (tone or replies only) sit below a hairline with a quiet "Ranked on tone or replies only" heading.
- **Tickets:** several ticket IDs fold into one chip ("T-I8096 +5") here and in every thread row.

### Docs gaps (verdicts, gap row, breakdown)
- **Verdict chip:** a Signal chip with a dot that always says the verdict in words. "No help article" is warm (it waits on a writer), "Docs out of date" is hot (the docs tell users something untrue), "Covered by the docs" is cool.
- **Gap row:** the Thread row grammar for a recurring issue. The Opus label is the button, stretched over the row with an `::after` inset, and opens the cluster sheet. Under it sit one quiet reason line and the mono meta (area · N threads · age, right-aligned on desktop, under the reason on mobile). Last comes a row with the verdict chip, a neutral "Article drafted" chip, and the cited doc links, which stay their own targets at `z-10`. A missing verdict labels its links "Closest pages checked:", because they are what Opus compared, not proof. Stale and covered verdicts say "Cites:".
- **Page:** the data-written h1 ("3 recurring issues" plus the warm tail "2 have no help article") with a freshness line under it. The line has a Live dot that is fresh while the synth job ran cleanly in the last 15 minutes, plus "Latest breakdown N ago". Missing and stale rows sit under "Missing or out of date". Covered rows go below a hairline headed "Covered by the docs". A quiet footnote counts issues still waiting for a breakdown.
- **Breakdown:** the top of the cluster sheet, flat on the sheet ground under a hairline, with no card. It holds the summary in body text, the verdict chip with its reason and cited links, then a "Drafted help article" Draft panel (missing and stale only) and a "Suggested reply" Draft panel. Citations live once, in the verdict block, so the article panel carries no Cites list. Each panel ends with "Drafted by Opus from N threads and the docs. Check it before you use it." With no breakdown yet, one quiet line says when one will come.

### Triage
- **Page:** the h1 reads "N bug reports are missing details", with the warm tail "M have none of them". With none it reads "Every recent bug report has what support needs". An explanation line follows: last 7 days, no staff reply, checked for what each area needs.
- **Rows:** plain Thread rows whose chips are only the missing fields, all warm: "Needs request ID", "Needs version", "Needs OS". The most missing come first.
- **Sheet:** the detail sheet with a "Suggested reply" Draft panel as `extra`. The reply is a deterministic template, it cites cursor.com's bug-reporting help, and its note says "A template built from cursor.com's bug-reporting help. Copy it, check it, post it yourself."

### Regressions (ratio mark, regression row, thread list sheet)
- **Ratio mark:** two 6px bars, 8rem wide, with 2px radius, scaled to the larger rate. The newest version is on top, hot when flagged and Bar Grey otherwise. The earlier version is underneath in Bar Grey. With no earlier version, the lower bar is a dashed Bar Grey outline. It is decorative (`aria-hidden`), because the rates are always written out. It hides below 768px.
- **Regression row:** the GapRow grammar. The area is the stretched button. Under it sits the mono line "3.27 vs 3.26", then the rates as text ("2.1 a day vs 1.0 a day", with two decimals only under 0.1), then the ratio mark on desktop. The chips are "N× · flagged" (hot), "No earlier version to compare" (neutral) or "N× the earlier rate" (neutral), plus a neutral "N reports".
- **Page:** the h1 reads "N versions doubled their bug rate", with a hot tail naming the first flagged row ("Agent 3.27 at 2.1×"). With none flagged it reads "No version stands out". Flagged rows sort first, then by reports. A footer under a hairline carries the honesty line ("Rates are reported threads per day, not crash rates…") and, when present, the count of versions Pulse couldn't read.
- **Thread list sheet:** the cluster sheet's shell (width, header, stacking, Escape order) for a set of threads that isn't a cluster. Here it holds the newest line's sample reports.

### Feature requests
- **Page:** the h1 reads "N requests asked more than once", with the warm tail "the most asked N times" (the largest thread count, which isn't always rank 1). With none it reads "No request asked twice yet". While the 90-day backfill is still loading, a quiet line says how far back history reaches.
- **Rows:** the Escalations ranked list grammar: a 3rem mono column (rank, score), then the label as a stretched button that opens the cluster sheet, the mono meta (area · threads · likes · age), and chips. The chips are the feature verdict, "Asked N times in 14 days" (warm, from 2), and "Not labeled yet" (neutral, for repeated asks without a write-up).
- **Feature verdict words:** "Already possible" (cool, a listed page shows it) and "Not in the docs" (neutral, no dot), because a missing feature isn't a docs failure. They come from `FEATURE_VERDICT`, and `VerdictChip` takes `kind="feature"`.
- **Cluster sheet for a feature:** the same breakdown with the feature words, no "Drafted help article" panel, and the "Suggested reply" panel kept. Feature clusters never appear on Docs gaps.

### Filter bar
- **Where:** the header of every list page (Escalations, Triage, Incidents, Docs gaps, Feature requests), under the explanation line. One server-side filter, kept in the URL (`area`, `window`, `q`; defaults left out), so a copied link reproduces the view. Sidebar links between filtered pages carry `area` and `q`, never the window.
- **Window toggle:** a segmented outline group of 28px items in Geist Mono uppercase ("7D", "24H", "90D"), matching the rows' age meta. The selected window is filled Signal White with Console Black text, like a selected chip. Each page has its own presets, first is the default: Escalations, Triage, Incidents 7D · 24H; Docs gaps 14D · 7D; Feature requests 90D · 30D · 14D. It hides when a page has one window.
- **Search:** a 32px pill input with a leading search icon and a clear button; it waits 250 ms after typing, and Escape clears it. Under 640px it takes its own full-width row.
- **Area chips:** "All areas" first, then areas busiest first with mono counts. Counts come from the server before the area filter, so each chip says what it would give. The selected chip is Signal White; others are Raised Grey with quiet text. An area with no threads is hidden unless it is the selected one. Under 640px the chips scroll sideways inside the gutter with a 20px trailing fade; from 640px they wrap.
- **Words:** headlines name a selected area and a non-default window ("24 open Grok Bot support threads, ranked", "18 requests asked more than once in 30 days"), and the explanation line names the window. A filtered list that comes up empty says what was asked for in the h1 and shows **No matches**: "Nothing matches these filters", one sentence naming the filter ("No titles or summaries contain “zzzz” in the last 7 days."), only the ways out that exist on that page ("Try all areas or the last 7 days."), and a secondary "Clear filters" pill.

### Trends (trend row, daily bars, area sheet)
- **Page:** the h1 reads "N areas rising this week", with a hot tail naming the top one ("Grok Bot up 75%", or "Bugbot, new this week"). With none rising it reads "No area is rising this week". When the week before had fewer than 5 threads, the tail gives counts instead of a percentage ("Grok Bot up from 1 to 26"). Rows group under "Rising" (new and rising), "Steady" and "Falling". A quiet line says "Comparing from <date>" while the 14-day backfill is still loading, and a footer under a hairline lists the quiet areas.
- **Trend row:** the GapRow grammar on a fixed four-column grid from 768px (name 13rem, count 9rem, bars, chip), so every row's numbers and bars line up. The area name is the stretched button that opens the area sheet. The count uses the Number face at 1.5rem with a quiet "vs 8 · +75%" beside it (the percentage only when the week before had 5 or more). The status chip says "New this week" or "Rising" (hot), "Falling" (cool) or "Steady" (neutral, no dot). Up to three cluster pills (Raised Grey, label truncated, mono count) sit under it as their own `z-10` buttons and open the cluster sheet, then "+N more".
- **Daily bars:** 14 daily bars, 9.5rem wide and 32px tall, 2px apart with a 6px gap between the weeks. The week before is Bar Grey. This week is Hot Rose when rising or new, Cool Jade when falling, and Bar Grey when steady. The first row of each group labels the halves "Before" and "This week" in 10px mono. Decorative (`aria-hidden`): the row writes the counts out.
- **Area sheet:** the thread-list sheet's shell. The header holds the area, the mono "26 this week · 1 the week before", and a sentence, then one row per issue cluster with threads this week (label and mono count), busiest first. A row opens the cluster sheet stacked inside, and Escape closes the cluster, then the area, returning focus each time.

### Across Pulse (module index)
- **Where:** on Now, between "Last 48 hours" and "Waiting on staff", under the h2 "Across Pulse". The Now layout above it is unchanged.
- **Lines:** one link per module in nav order, split by hairlines, with the row hover wash. The module name (row title, 10rem column from 640px), then its headline in quiet text (the same function the page uses, under the default filter), a heat chip when the tone isn't neutral, and a trailing arrow that nudges 2px on hover. Under 640px the headline wraps under the name and the chip drops below it.
- **Chip words:** Forum first (Incidents), Outage (Escalations), No help article or Docs out of date (Docs gaps), Missing details (Triage), Regressed (Regressions), Repeated (Feature requests), Rising (Trends).
- **Errors:** a module whose read model failed reads "Unavailable right now" in quiet text with no chip; the rest of Now still loads.

### Live dot and empty states
- **Live dot:** an 8px Cool Jade dot with a ring that expands in 2s cycles (`cubic-bezier(0.16,1,0.3,1)`) only while data is fresh. When data is stale it becomes a still Bar Grey dot next to the real data age.
- **Empty state:** left-aligned and capped at 28rem. It has an optional 20px icon, a 16px medium title and quiet body text. The error tone uses a hot `-fg` warning icon and `role="alert"`, and offers a secondary pill to retry.

## Do's and Don'ts

### Do:
- **Do** keep every non-neutral colour tied to a state (hot, warm or cool), in the matching `-fg` or `-wash` variant.
- **Do** separate surfaces with grey steps (`ground`, `panel`, `popover`, `raised`) and 1px hairlines.
- **Do** set IDs, timestamps, categories and axis ticks in Geist Mono, 0.6875rem, +0.08em, uppercase.
- **Do** write headings in sentence case at weight 450 to 500 with negative tracking.
- **Do** make action buttons and chips full pills.
- **Do** show the real data age next to the live dot, and let the dot pulse only while data is fresh.
- **Do** honour `prefers-reduced-motion`: count-ups show final values, and the ring and transitions stop.

### Don't:
- **Don't** lay numbers out as a grid of same-size KPI cards or build a hero metric. Use the hairline stat strip.
- **Don't** use a decorative hue, gradient or brand tint anywhere.
- **Don't** set text in a base heat hue. Use its `-fg` variant.
- **Don't** add drop shadows to cards or rows. The detail sheet is the only lifted surface.
- **Don't** use the Cursor, X or SpaceX logos or marks.
- **Don't** set headings or sentences in mono or in all caps.
