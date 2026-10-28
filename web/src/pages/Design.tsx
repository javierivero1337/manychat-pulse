import type { ListFilter } from "@api/filters";
import { useState, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePageTitle } from "@/app/routes";
import { useTheme } from "@/lib/theme";
import {
  ClusterCard,
  DailyBars,
  DraftPanel,
  EmptyState,
  FilterBar,
  GapRow,
  LeadTime,
  LiveDot,
  ModuleIndex,
  NoMatches,
  RatioMark,
  SignalChip,
  Stat,
  StatSkeleton,
  StatStrip,
  ThreadRow,
  ThreadRowSkeleton,
  Timeline,
  TimelineSkeleton,
  VerdictChip,
} from "@/ui";
import { Breakdown } from "@/app/ClusterSheet";
import { RegressionRow } from "./Regressions";
import { TrendRow } from "./Trends";
import {
  SAMPLE_BURST_AHEAD,
  SAMPLE_TRENDS,
  SAMPLE_MODULES,
  SAMPLE_BURST_MATCHED,
  SAMPLE_BURST_NEVER,
  SAMPLE_CLUSTER,
  SAMPLE_DRAFT,
  SAMPLE_GAPS,
  SAMPLE_INCIDENTS, SAMPLE_NOW, SAMPLE_REGRESSIONS, SAMPLE_THREADS, SAMPLE_UNENRICHED, SAMPLE_VOLUME } from "./design-samples";

const SWATCHES: { name: string; token: string; use: string }[] = [
  { name: "Ground", token: "--background", use: "Page" },
  { name: "Panel", token: "--card", use: "Cards, drafts" },
  { name: "Sidebar", token: "--sidebar", use: "Navigation" },
  { name: "Hairline", token: "--border", use: "Dividers" },
  { name: "Text", token: "--foreground", use: "Body, numbers" },
  { name: "Quiet text", token: "--muted-foreground", use: "Meta, labels" },
  { name: "Hot", token: "--heat-hot", use: "Outage, needs action" },
  { name: "Warm", token: "--heat-warm", use: "Waiting, degraded, accent" },
  { name: "Cool", token: "--heat-cool", use: "Resolved, covered, live" },
];

const TYPE: { name: string; className: string; sample: string; spec: string }[] = [
  { name: "Headline", className: "text-[2.5rem] leading-[1.1] font-[450] tracking-[-0.02em]", sample: "12 threads waiting on staff", spec: "Figtree 40/44 · 450" },
  { name: "Page title", className: "text-2xl font-medium tracking-[-0.01em]", sample: "Escalations", spec: "Figtree 24 · 500" },
  { name: "Number", className: "text-[2rem] leading-none font-[450] tracking-[-0.02em] tabular-nums", sample: "118", spec: "Figtree 32 · 450 · tabular" },
  { name: "Row title", className: "text-[0.9375rem] font-medium", sample: "Cursor completely broken after trying to update", spec: "Figtree 15 · 500" },
  { name: "Body", className: "text-sm leading-relaxed", sample: "The app won't start after an update on Windows.", spec: "Figtree 14/23 · 400" },
  { name: "Label", className: "font-mono text-[0.6875rem] tracking-[0.08em] uppercase", sample: "Bug reports · Grok Bot · 6h", spec: "Geist Mono 11 · +0.08em · caps" },
];

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6 border-t pt-10">
      <div className="flex max-w-[60ch] flex-col gap-1.5">
        <h2 id={id} className="text-lg font-medium">
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** One specimen of a component in a given state, captioned underneath. */
function Specimen({ state, children, className }: { state: string; children: ReactNode; className?: string }) {
  return (
    <figure className={className}>
      {children}
      <figcaption className="mt-3 text-xs text-muted-foreground">{state}</figcaption>
    </figure>
  );
}

function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={theme}
      onValueChange={(v) => v && setTheme(v as "light" | "dark")}
      aria-label="Theme"
    >
      <ToggleGroupItem value="dark" className="px-3">Dark</ToggleGroupItem>
      <ToggleGroupItem value="light" className="px-3">Light</ToggleGroupItem>
    </ToggleGroup>
  );
}

/** A live filter bar with sample counts; changes stay on this page. */
function FilterBarSpecimen() {
  const [filter, setFilter] = useState<ListFilter>({ area: null, window: "7d", q: "" });
  return (
    <FilterBar
      echo={{ filter, windows: ["7d", "24h"], areaCounts: { "Grok Bot": 45, Agent: 18, Tab: 9, Billing: 6, CLI: 3 } }}
      onChange={(next) => setFilter((f) => ({ ...f, ...next }))}
    />
  );
}

export function Design() {
  usePageTitle("Design system");
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex max-w-[60ch] flex-col gap-2">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Design system</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Every Pulse component in every state it ships with. Data on this page is sample data; the live pages read the
            forum.
          </p>
        </div>
        <ThemeSwitch />
      </header>

      <Section id="color" title="Color" description="Neutral ground and panels; hue only for state. Each heat color has a text-safe and a wash variant for chips.">
        <ul className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
          {SWATCHES.map((s) => (
            <li key={s.token} className="flex items-center gap-3">
              <span aria-hidden className="size-9 shrink-0 rounded-md border" style={{ background: `var(${s.token})` }} />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{s.name}</span>
                <span className="block text-xs text-muted-foreground">{s.use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="type" title="Type" description="Figtree for words and numbers, Geist Mono in caps for labels, IDs and times. Headings stay in sentence case.">
        <dl className="flex flex-col divide-y">
          {TYPE.map((t) => (
            <div key={t.name} className="flex flex-col gap-2 py-5">
              <dt className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <span className="text-sm text-muted-foreground">{t.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{t.spec}</span>
              </dt>
              <dd className={t.className}>{t.sample}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="stat" title="Stat" description="A number in the Now strip. Counts up once on load; under reduced motion it shows the final value at once.">
        <Specimen state="Normal">
          <StatStrip label="Sample stats">
            <Stat label="New · 24h" value={118} />
            <Stat label="Waiting 4h+" value={12} delta="+3 since 9:00" deltaTone="warm" />
            <Stat label="Incidents" value={1} delta="Cloud agents" deltaTone="hot" />
            <Stat label="Grok Bot share" value={38} suffix="%" delta="45 of 119 threads" />
          </StatStrip>
        </Specimen>
        <Specimen state="Loading">
          <StatStrip label="Loading stats">
            <StatSkeleton />
            <StatSkeleton />
            <StatSkeleton />
            <StatSkeleton />
          </StatStrip>
        </Specimen>
      </Section>

      <Section id="chips" title="Signal chip" description="Why something is shown. Color marks state; the words carry the meaning, so it reads in grayscale too.">
        <div className="flex flex-wrap gap-2">
          <SignalChip tone="hot" dot>No staff reply · 27h</SignalChip>
          <SignalChip tone="warm" dot>No staff reply · 6h</SignalChip>
          <SignalChip tone="warm" dot>T-I8096</SignalChip>
          <SignalChip tone="cool" dot>Covered by docs</SignalChip>
          <SignalChip>No request ID</SignalChip>
        </div>
      </Section>

      <Section id="live" title="Live dot" description="Pulses only while the data is fresh. Stale data gets a still grey dot and an honest age.">
        <div className="flex flex-wrap gap-8 text-sm">
          <span className="flex items-center gap-2.5">
            <LiveDot fresh /> Forum data 1 min old
          </span>
          <span className="flex items-center gap-2.5 text-muted-foreground">
            <LiveDot fresh={false} /> Forum data 38 min old
          </span>
        </div>
      </Section>

      <Section id="timeline" title="Timeline" description="New threads per hour over 48 hours, with status-page incidents as bands. Tab in once, then use the arrow keys.">
        <Specimen state="Normal">
          <Timeline volume={SAMPLE_VOLUME} incidents={SAMPLE_INCIDENTS} />
        </Specimen>
        <Specimen state="Lead-time bracket: the forum saw it 40 min before the status page">
          <Timeline volume={SAMPLE_VOLUME} incidents={SAMPLE_INCIDENTS.slice(0, 1)} bursts={[SAMPLE_BURST_MATCHED]} />
        </Specimen>
        <div className="grid gap-10 md:grid-cols-2">
          <Specimen state="Open bracket: live burst, status page silent">
            <Timeline volume={SAMPLE_VOLUME} incidents={[]} bursts={[SAMPLE_BURST_AHEAD]} height={96} />
          </Specimen>
          <Specimen state="Never on the status page">
            <Timeline volume={SAMPLE_VOLUME} incidents={[]} bursts={[SAMPLE_BURST_NEVER]} height={96} />
          </Specimen>
        </div>
        <div className="grid gap-10 md:grid-cols-2">
          <Specimen state="Loading">
            <TimelineSkeleton height={96} />
          </Specimen>
          <Specimen state="Quiet: no incidents in the window">
            <Timeline volume={SAMPLE_VOLUME.map((b) => ({ ...b, count: Math.round(b.count / 2) }))} incidents={[]} height={96} />
          </Specimen>
        </div>
      </Section>

      <Section id="lead-time" title="Lead time" description="How a burst relates to the status page, in words. Hot when the forum was first.">
        <div className="flex flex-wrap gap-1.5">
          <LeadTime burst={SAMPLE_BURST_MATCHED} />
          <LeadTime burst={SAMPLE_BURST_AHEAD} />
          <LeadTime burst={SAMPLE_BURST_NEVER} />
          <LeadTime burst={{ ...SAMPLE_BURST_MATCHED, leadMinutes: -12 }} />
        </div>
      </Section>

      <Section id="filter-bar" title="Filter bar" description="One filter for every list: window, search, then areas busiest first. Counts come from the server before the area filter, so each chip says what it would give.">
        <Specimen state="Normal">
          <FilterBarSpecimen />
        </Specimen>
        <div className="grid gap-10 md:grid-cols-2">
          <Specimen state="A page with one window: no toggle">
            <FilterBar echo={{ filter: { area: "Agent", window: "7d", q: "" }, windows: ["7d"], areaCounts: { Agent: 4, Tab: 2 } }} onChange={() => {}} />
          </Specimen>
          <Specimen state="Filtered to nothing">
            <NoMatches echo={{ filter: { area: "Agent", window: "24h", q: "mcp" }, windows: ["7d", "24h"], areaCounts: {} }} onClear={() => {}} />
          </Specimen>
        </div>
      </Section>

      <Section id="thread-row" title="Thread row" description="One link per thread. A click opens the detail sheet; cmd-click opens the forum thread.">
        <Specimen state="Normal">
          <div className="-mx-4 flex flex-col">
            {SAMPLE_THREADS.map((t) => (
              <ThreadRow key={t.id} thread={t} now={SAMPLE_NOW} />
            ))}
          </div>
        </Specimen>
        <div className="grid gap-10 md:grid-cols-2">
          <Specimen state="Not analyzed yet: no summary or chips">
            <div className="-mx-4">
              <ThreadRow thread={SAMPLE_UNENRICHED} now={SAMPLE_NOW} />
            </div>
          </Specimen>
          <Specimen state="Loading">
            <div className="-mx-4">
              <ThreadRowSkeleton />
            </div>
          </Specimen>
        </div>
      </Section>

      <Section id="cluster" title="Cluster card" description="A group of similar threads: a burst, a recurring issue or one merged feature request. The count leads.">
        <div className="grid gap-4 lg:grid-cols-2">
          <ClusterCard
            title="Grok Bot computers frozen, commands time out"
            area="Grok Bot"
            count={14}
            summary="Users report every bot on a computer timing out at once. Started 1:45 PM ET, 38 min before the status page posted."
            signals={[
              { tone: "hot", text: "Burst · 14 in 2h" },
              { tone: "warm", text: "3 tickets" },
            ]}
            samples={SAMPLE_THREADS.slice(0, 1).map((t) => ({ title: t.title, url: t.url }))}
          />
          <ClusterCard
            title="Publishing plugin updates"
            area="Plugins"
            count={4}
            summary="Plugin authors can't find how to ship a new version. The help center has no page on it."
            signals={[{ tone: "warm", text: "Missing from docs" }]}
          />
        </div>
      </Section>

      <Section id="docs-gap" title="Docs gap row" description="A recurring issue and what the docs say about it. The label opens the cluster sheet; cited pages stay their own links.">
        <div className="flex flex-wrap gap-1.5">
          <VerdictChip verdict="missing" />
          <VerdictChip verdict="stale" />
          <VerdictChip verdict="covered" />
        </div>
        <Specimen state="Feature requests use their own words: already possible, or simply not in the docs.">
          <div className="flex flex-wrap gap-1.5">
            <VerdictChip verdict="covered" kind="feature" />
            <VerdictChip verdict="missing" kind="feature" />
          </div>
        </Specimen>
        <ul className="-mx-4 mt-4 flex flex-col">
          {SAMPLE_GAPS.map((g) => (
            <GapRow key={g.clusterId} gap={g} onOpen={() => {}} now={SAMPLE_NOW} />
          ))}
        </ul>
      </Section>

      <Section id="breakdown" title="Breakdown" description="Opus's write-up at the top of the cluster sheet: summary, verdict with its pages, then the copy-only drafts.">
        <div className="-mx-5 max-w-lg bg-popover sm:mx-0">
          <Breakdown cluster={SAMPLE_CLUSTER} />
        </div>
      </Section>

      <Section id="ratio" title="Ratio mark and regression row" description="A version's bug rate against the one before, scaled to the larger. The newest bar turns hot only when flagged; the rates are always written out.">
        <div className="flex flex-wrap gap-10">
          <Specimen state="Flagged · 3.5×">
            <RatioMark rate={1.4} previousRate={0.4} flagged />
          </Specimen>
          <Specimen state="Not flagged · 1.3×">
            <RatioMark rate={0.4} previousRate={0.3} flagged={false} />
          </Specimen>
          <Specimen state="No earlier version">
            <RatioMark rate={0.5} previousRate={null} flagged={false} />
          </Specimen>
        </div>
        <ul className="-mx-4 mt-4 flex flex-col">
          {SAMPLE_REGRESSIONS.map((r) => (
            <RegressionRow key={r.area} row={r} onOpen={() => {}} />
          ))}
        </ul>
      </Section>

      <Section id="modules" title="Across Pulse" description="One link per module on Now, with its headline under the default filter. A chip names the state when the tone isn't neutral; a module that failed says so in quiet text.">
        <Specimen state="Normal, with one module unavailable">
          <ModuleIndex modules={SAMPLE_MODULES} />
        </Specimen>
      </Section>

      <Section id="trends" title="Daily bars and trend row" description="Fourteen days per area: the week before in Bar Grey, a gap, then this week in the state's hue. Hot when rising or new, cool when falling, grey when steady. The counts are always written out beside it.">
        <div className="flex flex-wrap gap-10">
          {SAMPLE_TRENDS.map((r) => (
            <Specimen key={r.area} state={`${r.status[0]!.toUpperCase()}${r.status.slice(1)}`}>
              <DailyBars daily={r.daily} status={r.status} labelled />
            </Specimen>
          ))}
        </div>
        <ul className="-mx-4 mt-4 flex flex-col">
          {SAMPLE_TRENDS.map((r, i) => (
            <TrendRow key={r.area} row={r} onOpen={() => {}} onCluster={() => {}} labelled={i === 0} />
          ))}
        </ul>
      </Section>

      <Section id="draft" title="Draft panel" description="A drafted reply or doc fix. Copy-only: Pulse never posts to the forum.">
        <DraftPanel
          title="Suggested reply"
          markdown={SAMPLE_DRAFT}
          cited={[{ title: "Grok Bot troubleshooting", url: "https://cursor.com/docs" }]}
          note="Drafted by Opus from the thread and the docs. Check it before you send it."
          className="max-w-2xl"
        />
      </Section>

      <Section id="empty" title="Empty and error" description="Empty states say what will be here. Errors name the problem and the way out.">
        <div className="grid gap-8 md:grid-cols-2">
          <Specimen state="Empty">
            <EmptyState title="Nobody is waiting on staff" className="py-0">
              <p>Every support thread from the last 48 hours has a staff reply. This list fills when one goes 4 hours without one.</p>
            </EmptyState>
          </Specimen>
          <Specimen state="Error">
            <EmptyState
              tone="error"
              className="py-0"
              title="Can't reach the Pulse API"
              action={
                <Button variant="secondary" size="sm" className="rounded-full">
                  <RotateCw aria-hidden strokeWidth={1.75} /> Try again
                </Button>
              }
            >
              <p>The last data loaded 12 minutes ago and is shown as is. Pulse retries every minute.</p>
            </EmptyState>
          </Specimen>
        </div>
      </Section>
    </div>
  );
}
