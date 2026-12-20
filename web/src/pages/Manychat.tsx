import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, Siren } from "lucide-react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { MANYCHAT_NAV } from "@/app/nav";
import type { ModuleView } from "@api/types";
import { Shell } from "@/app/Shell";
import { formatAgeLong, hoursSince } from "@/lib/format";
import { CitedLinks, ClusterCard, DraftPanel, EmptyState, LiveDot, ModuleIndex, SignalChip, Stat, StatStrip, ThreadRow, Timeline, VerdictChip, type Tone } from "@/ui";
import { AnalysisStatus, GuideRows, IssueCards, ManychatClusterSheet, type IssueCluster } from "./ManychatAnalysis";
import type { ManychatView } from "@api/manychat";

type Topic = ManychatView["threads"][number];
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function TopicList({ topics }: { topics: Topic[] }) {
  if (!topics.length) return <p className="py-5 text-sm text-muted-foreground">No matching posts in the collected data.</p>;
  return (
    <ul className="-mx-4 divide-y">
      {topics.map((topic) => {
        const replies: { tone: Tone; text: string } = topic.answered
          ? { tone: "cool", text: "Accepted answer" }
          : { tone: topic.replies ? "neutral" : "warm", text: topic.replies ? `${topic.replies} ${topic.replies === 1 ? "reply" : "replies"}` : "No public replies" };
        return (
          <li key={topic.id} className="py-1">
            <ThreadRow external summary={topic.excerpt || "Read the original post for details."}
              signals={[replies, ...topic.channels.map((channel) => ({ tone: "neutral" as const, text: channel }))]}
              thread={{ id: topic.id, title: topic.title, url: topic.url, categoryId: topic.categoryId, category: topic.section,
                createdAt: topic.createdAt, postsCount: topic.replies + 1, hoursWithoutStaff: null, enrichment: null }} />
            {topic.circle && (
              <details className="mx-4 mb-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Read post and comments</summary>
                <p className="mt-3 whitespace-pre-wrap">{topic.circle.text}</p>
                <div className="mt-3 space-y-3 border-l border-border pl-3">
                  {topic.circle.comments.map((comment) => (
                    <div key={comment.id}>
                      <p className="text-xs text-muted-foreground">{comment.author} · {dateFormat.format(new Date(comment.createdAt))}</p>
                      <p className="mt-1 whitespace-pre-wrap">{comment.text}</p>
                    </div>
                  ))}
                  {topic.replies > topic.circle.comments.length && <p className="text-muted-foreground">More comments may be available on Circle.</p>}
                  {topic.replies === 0 && <p className="text-muted-foreground">No comments yet.</p>}
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function sourceStatus(state: ManychatView["forum"]): string {
  if (state?.lastErrorAt && (!state.lastOkAt || state.lastErrorAt > state.lastOkAt)) {
    return `Source check incomplete: ${state.lastError}`;
  }
  return state?.lastOkAt ? `Last checked ${dateFormat.format(new Date(state.lastOkAt))}` : "Waiting for the first source check.";
}

const HELP = "https://help.manychat.com/en";

function Sources({ data }: { data: ManychatView }) {
  const day = (value: string | null) => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";
  return (
    <section className="rounded-lg border bg-card p-5">
      <h2 className="text-lg font-medium">Source coverage</h2>
      <dl className="mt-4 space-y-4 text-sm">
        <div>
          <dt>Manychat forum</dt>
          <dd className="text-muted-foreground">{data.forumCoverage.inWindow} topics in window · oldest collected in window {day(data.forumCoverage.oldestInWindow)}</dd>
          <dd className="text-muted-foreground">{sourceStatus(data.forum)}</dd>
        </div>
        <div>
          <dt><a href={data.circle.url} className="underline">Circle · Ask the community</a></dt>
          <dd className="text-muted-foreground">{data.circle.coverage.total} public posts · oldest {day(data.circle.coverage.oldestStored)}</dd>
          <dd className="text-muted-foreground">{sourceStatus(data.circle.state)}</dd>
        </div>
        <div>
          <dt><a href={data.statusUrl} className="underline">Manychat Status</a></dt>
          <dd className="text-muted-foreground">{sourceStatus(data.status)}</dd>
        </div>
      </dl>
      <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t pt-4 text-xs text-muted-foreground">
        {data.sources.map((url, i) => (
          <li key={url}><a className="underline" href={url}>{["Ask and troubleshoot", "General Q&A", "Known issues tracker", "Welcome to the community"][i]}</a></li>
        ))}
      </ul>
    </section>
  );
}

function TopicGroups({ groups, docs = false }: { groups: ManychatView["recurring"]; docs?: boolean }) {
  if (!groups.length) return <p className="py-5 text-sm text-muted-foreground">No recurring themes matched this view.</p>;
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.name} className="rounded-lg border bg-card px-5 py-4">
          <h2 className="text-lg font-medium">{group.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{group.count} posts · {group.unanswered} with no replies</p>
          {docs && <div className="my-4 text-sm">
            {group.guide ? <a href={group.guide[1]} className="underline">Review guide · {group.guide[0]}</a>
              : <a href={HELP} className="underline">Look for guidance in the Manychat Help Center</a>}
            <details className="mt-2">
              <summary className="cursor-pointer">Suggested documentation review</summary>
              <div className="mt-3">
                <DraftPanel title="Draft article outline"
                  markdown={`## Troubleshoot ${group.name}\n\n- Describe the symptom and when it occurs.\n- List eligibility requirements and setup checks supported by the help center.\n- Add a reproducible test and explain what a successful result looks like.\n- Link to the official status page where it applies.`}
                  cited={group.guide ? [{ title: group.guide[0]!, url: group.guide[1]! }] : []}
                  note="Review the linked posts and official guidance before adding any fix." />
              </div>
            </details>
          </div>}
          <TopicList topics={group.posts} />
        </section>
      ))}
    </div>
  );
}

function Trends({ data, onOpen }: { data: ManychatView; onOpen: OpenIssue }) {
  const [days, setDays] = useState(90);
  const daily = data.daily.slice(-days);
  const max = Math.max(1, ...daily.map((d) => d.forum + d.circle));
  const window = data.windows.find((entry) => entry.days === days);
  const end = Date.parse(data.generatedAt);
  const start = end - days * 86_400_000;
  const previousStart = start - days * 86_400_000;
  const insights = data.ai.clusters.flatMap((cluster) => {
    if (!cluster.analysis?.summary) return [];
    const current = cluster.evidence.filter((post) => Date.parse(post.createdAt) >= start);
    if (!current.length) return [];
    const previous = days === 90 ? null : cluster.evidence.filter((post) => {
      const time = Date.parse(post.createdAt);
      return time >= previousStart && time < start;
    }).length;
    return [{ cluster, current, previous }];
  }).sort((a, b) => b.current.length - a.current.length);
  const lead = insights[0];
  return (
    <section className="space-y-8">
      <InsightHeadline page="Trends" cluster={lead?.cluster} onOpen={onOpen}
        fallback="No analyzed issues have reports in this date range."
        evidence={lead?.current}
        context={lead && `${countOf(lead.current.length, "report")} in the last ${days} days${lead.previous !== null ? ` · ${lead.previous} in the previous ${days} days` : ""}`} />
      <div className="rounded-lg border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Posts by day</h2>
          <div className="flex gap-2" aria-label="Trend window">
            {[7, 30, 90].map((n) => (
              <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}
                className="rounded-md border px-3 py-1 text-sm aria-pressed:bg-foreground aria-pressed:text-background">{n} days</button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">Forum · light bars. Circle · orange bars. {daily.reduce((sum, d) => sum + d.forum + d.circle, 0)} collected posts.</p>
        <div className="mt-4 flex h-32 items-end gap-px border-b" aria-hidden>
          {daily.map((d) => (
            <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col justify-end"
              title={`${new Date(d.day).toLocaleDateString()} · Forum ${d.forum} · Circle ${d.circle}`}>
              <span className="bg-heat-warm" style={{ height: `${d.circle / max * 100}%` }} />
              <span className="bg-foreground/65" style={{ height: `${d.forum / max * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground">
          <span>{daily[0] && new Date(daily[0].day).toLocaleDateString()}</span><span>Today</span>
        </div>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer">Daily counts</summary>
          <ul className="mt-2 max-h-52 overflow-auto text-muted-foreground">
            {daily.map((d) => <li key={d.day}>{new Date(d.day).toLocaleDateString()} · Forum {d.forum} · Circle {d.circle}</li>)}
          </ul>
        </details>
      </div>
      <section aria-labelledby="trend-insights" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="trend-insights" className="text-lg font-medium">Issue activity · last {days} days</h2>
        </div>
        <p className="text-sm text-muted-foreground">Each count is based on source posts published in the selected window.</p>
        {insights.length ? <div className="grid gap-4 lg:grid-cols-2">
          {insights.map(({ cluster, current, previous }) => (
            <ClusterCard key={cluster.id} title={cluster.label} area={cluster.area} count={current.length}
              summary={<p className="line-clamp-3">{cluster.analysis?.summary}</p>}
              signals={previous === null ? [] : [{ tone: current.length > previous ? "warm" : "neutral", text: `${previous} in prior ${days} days` }]}
              samples={current} onOpen={() => onOpen(cluster.id)} />
          ))}
        </div> : <EmptyState title="No analyzed issues in this range" />}
      </section>
      {window?.channels.map((channel) => (
        <details key={channel.name} className="rounded-lg border bg-card p-4">
          <summary className="cursor-pointer">
            {channel.name} · {channel.current} posts{channel.previous !== null && ` · ${channel.previous} in the preceding window`}
          </summary>
          <TopicList topics={channel.posts} />
        </details>
      ))}
    </section>
  );
}

const LABEL = "font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground";
const TITLE = "max-w-[28ch] text-[2.5rem] leading-[1.1] font-[450] tracking-[-0.02em] text-balance";

function sourceFresh(state: ManychatView["forum"], now: Date) {
  return !!state?.lastOkAt
    && (!state.lastErrorAt || state.lastErrorAt <= state.lastOkAt)
    && hoursSince(state.lastOkAt, now) < 10 / 60;
}

function countOf(n: number, item: string, plural = item + "s") {
  return `${n} ${n === 1 ? item : plural}`;
}

function Freshness({ data, now }: { data: ManychatView; now: Date }) {
  const sources = [["Forum", data.forum], ["Circle", data.circle.state], ["Status page", data.status]] as const;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-label="Source freshness">
      {sources.map(([name, state]) => (
        <span key={name} className="inline-flex items-center gap-1.5">
          <LiveDot fresh={sourceFresh(state, now)} label={`${name} ${sourceFresh(state, now) ? "fresh" : "not fresh"}`} />
          {name} {state?.lastOkAt ? `· ${formatAgeLong(hoursSince(state.lastOkAt, now))} ago` : "· waiting"}
        </span>
      ))}
      <AnalysisStatus ai={data.ai} />
    </div>
  );
}

function moduleIndex(data: ManychatView): ModuleView[] {
  const analyzed = data.ai.clusters.filter((cluster) => cluster.analysis);
  const gaps = analyzed.filter((cluster) => cluster.analysis?.verdict !== "covered");
  const headlines: Record<string, string> = {
    "/incidents": `${countOf(data.ai.clusters.length, "issue cluster")} · ${countOf(data.incidents.filter((notice) => !notice.resolvedAt).length, "active official notice")}`,
    "/docs-gaps": `${countOf(gaps.length, "AI finding")} to review against the guides`,
    "/feature-requests": `${countOf(data.ai.features.filter((cluster) => cluster.analysis).length, "AI request breakdown")}`,
    "/trends": `${countOf(data.coverage.total, "post")} in the 90-day sample`,
  };
  return MANYCHAT_NAV.slice(1).map(({ path, label }) => ({ path, label, headline: headlines[path]!, tone: "neutral", error: false }));
}

function Heading({ title, tail, tone = "neutral", description }: {
  title: string; tail?: string | null; tone?: Tone; description?: string;
}) {
  return <header className="flex flex-col gap-4">
    <h1 className={TITLE}>
      {title}
      {tail && <span className={`block ${tone === "hot" ? "text-heat-hot-fg" : tone === "warm" ? "text-heat-warm-fg" : "text-muted-foreground"}`}>{tail}</span>}
    </h1>
    {description && <p className="max-w-[68ch] text-sm text-muted-foreground">{description}</p>}
  </header>;
}

function InsightHeadline({
  page, cluster, fallback, onOpen, context, evidence, detailLabel, detail,
}: {
  page: string;
  cluster?: IssueCluster;
  fallback: string;
  onOpen: OpenIssue;
  context?: string;
  evidence?: IssueCluster["evidence"];
  detailLabel?: string;
  detail?: string | null;
}) {
  const result = cluster?.analysis;
  if (!cluster || !result) return <Heading title={page} description={fallback} />;
  const reports = evidence ?? cluster.evidence;
  return (
    <header className="flex flex-col items-start gap-4">
      <p className={LABEL}>{page}</p>
      <h1 className={TITLE}>{cluster.label}</h1>
      {context && <p className="text-sm font-medium tabular-nums">{context}</p>}
      {result.summary && <p className="max-w-[74ch] text-base leading-relaxed text-muted-foreground">{result.summary}</p>}
      {result.verdict && page === "Docs gaps" && <VerdictChip verdict={result.verdict} scoped />}
      {detail && <p className="max-w-[74ch] text-sm leading-relaxed text-muted-foreground">
        {detailLabel && <strong className="font-medium text-foreground">{detailLabel} </strong>}{detail}
      </p>}
      {result.verdict && page === "Docs gaps" && <CitedLinks cited={result.citations} verdict={result.verdict} />}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2 text-sm">
        <button type="button" onClick={() => onOpen(cluster.id)} className="inline-flex items-center gap-1.5 font-medium hover:underline">
          Read full analysis <ArrowRight aria-hidden className="size-4" />
        </button>
        {reports.slice(0, 2).map((report, index) => (
          <a key={report.id} href={report.url} title={report.title} target="_blank" rel="noreferrer"
            className="text-muted-foreground underline decoration-border underline-offset-2 hover:text-foreground">
            Source post {index + 1}
          </a>
        ))}
      </div>
    </header>
  );
}

const HOME_WINDOWS = {
  "48h": { label: "48 hours", days: 2, unit: "hour" },
  "7d": { label: "7 days", days: 7, unit: "day" },
  "30d": { label: "30 days", days: 30, unit: "day" },
} as const;

function NowDashboard({ data, now, onOpen }: { data: ManychatView; now: Date; onOpen: (id: number) => void }) {
  const [range, setRange] = useState<keyof typeof HOME_WINDOWS>("30d");
  const window = HOME_WINDOWS[range];
  const volume = window.unit === "hour" ? data.volume : data.daily.slice(-window.days)
    .map(({ day, forum, circle }) => ({ hour: day, count: forum + circle }));
  const volumeTotal = volume.reduce((sum, bucket) => sum + bucket.count, 0);
  const notices = data.incidents.filter((notice) => !notice.resolvedAt);
  const analyzed = data.ai.clusters.filter((cluster) => cluster.analysis);
  const featured = (analyzed.length ? analyzed : data.ai.clusters).slice(0, 2);
  const analyzedRequests = data.ai.features.filter((cluster) => cluster.analysis);
  return <div className="flex flex-col gap-12">
    <div className="space-y-4">
      <Heading title={`${countOf(volumeTotal, "new thread")} in the last ${window.label}.`}
        tail={notices.length ? `${countOf(notices.length, "active official incident")}.` : null}
        tone={notices.length ? "hot" : "warm"} />
      <Freshness data={data} now={now} />
    </div>
    <StatStrip label="Community snapshot">
      <Stat label={`New · ${range}`} value={volumeTotal} href="#timeline-title" />
      <Stat label="Incidents" value={notices.length} href="/incidents" delta="Official status page" deltaTone={notices.length ? "hot" : "neutral"} />
      <Stat label="AI breakdowns" value={analyzed.length} href="/docs-gaps" delta={`Across ${countOf(data.ai.clusters.length, "issue cluster")}`} />
      <Stat label="Requests analyzed" value={analyzedRequests.length} href="/feature-requests" />
    </StatStrip>
    <section aria-labelledby="timeline-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="timeline-title" className="text-lg font-medium">Last {window.label}</h2>
        <div role="group" aria-label="Homepage timeline window" className="flex gap-2">
          {(Object.keys(HOME_WINDOWS) as (keyof typeof HOME_WINDOWS)[]).map((key) => (
            <button key={key} type="button" aria-pressed={key === range} onClick={() => setRange(key)}
              className="rounded-full border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-foreground">
              {HOME_WINDOWS[key].label}
            </button>
          ))}
        </div>
      </div>
      <Timeline key={range} volume={volume} incidents={data.incidents} bucketUnit={window.unit}
        windowLabel={window.label} threadSource="community" statusUrl={data.statusUrl} statusName="Manychat Status" />
    </section>
    {featured.length > 0 && <section className="flex flex-col gap-4" aria-labelledby="featured-issues">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="featured-issues" className="text-lg font-medium">Recurring issues</h2>
        <Link to="/incidents" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">All issue clusters <ArrowRight className="size-3.5" aria-hidden /></Link>
      </div>
      <IssueCards clusters={featured} onOpen={onOpen} />
    </section>}
    <section aria-labelledby="modules-title" className="flex flex-col gap-3">
      <h2 id="modules-title" className="text-lg font-medium">Across Pulse</h2>
      <ModuleIndex modules={moduleIndex(data)} />
    </section>
    <section id="latest" className="scroll-mt-8 space-y-3" aria-labelledby="latest-posts">
      <h2 id="latest-posts" className="text-lg font-medium">Newest community posts</h2>
      <TopicList topics={data.threads.slice(0, 8)} />
      {data.threads.length > 8 && <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">More community posts</summary>
        <TopicList topics={data.threads.slice(8)} />
      </details>}
    </section>
    <section className="grid gap-4 md:grid-cols-2" aria-label="Public sources">
      <Sources data={data} />
      <details className="rounded-lg border bg-card p-5 self-start">
        <summary className="cursor-pointer font-medium">Collected Circle posts ({data.circleArchive.length})</summary>
        <div className="mt-3"><TopicList topics={data.circleArchive} /></div>
      </details>
    </section>
  </div>;
}

type OpenIssue = (id: number) => void;

function Incidents({ data, onOpen }: { data: ManychatView; onOpen: OpenIssue }) {
  const lead = data.ai.clusters.find((cluster) => cluster.analysis);
  const others = data.ai.clusters.filter((cluster) => cluster.id !== lead?.id);
  return <div className="space-y-10">
    <InsightHeadline page="Incidents" cluster={lead} onOpen={onOpen}
      fallback="Recurring community reports and official Manychat status notices."
      context={lead && `${countOf(lead.count, "source report")} · ${lead.area}`} />
    {others.length > 0 && <section className="space-y-4">
      <h2 className="text-lg font-medium">{lead ? "Other recurring issues" : "Recurring issues"}</h2>
      <IssueCards clusters={others} onOpen={onOpen} />
    </section>}
    <section className="space-y-4">
      <h2 className="text-lg font-medium">Official status notices</h2>
      <p className={LABEL}>{sourceStatus(data.status)}</p>
      {!data.incidents.length && <EmptyState icon={Siren} title="No notices in the status snapshot" />}
      {data.incidents.map((notice) => <article key={notice.id} className="space-y-3 rounded-lg border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a href={notice.shortlink} target="_blank" rel="noreferrer" className="font-medium hover:underline">{notice.name}</a>
          <SignalChip tone={notice.resolvedAt ? "cool" : "hot"} dot>{notice.status.toLowerCase().replaceAll("_", " ")}</SignalChip>
        </div>
        <p className={LABEL}>Opened {dateFormat.format(new Date(notice.createdAt))}</p>
        {notice.updates[0] && <p className="text-sm text-muted-foreground">{notice.updates[0].body}</p>}
        {notice.related.length > 0 && <details className="text-sm">
          <summary className="cursor-pointer">Community reports on the same topic</summary><TopicList topics={notice.related} />
        </details>}
      </article>)}
    </section>
    <section className="space-y-3"><h2 className="text-lg font-medium">Known issues tracker</h2><TopicList topics={data.issues} /></section>
    <details className="border-t pt-5">
      <summary className="cursor-pointer text-sm text-muted-foreground">Other recurring themes from keyword matching</summary>
      <div className="mt-4"><TopicGroups groups={data.recurring} /></div>
    </details>
  </div>;
}

function Docs({ data, onOpen }: { data: ManychatView; onOpen: OpenIssue }) {
  const [filter, setFilter] = useState<"all" | "review" | "covered">("all");
  const clusters = data.ai.clusters.filter(({ analysis }) => analysis && (filter === "all"
    || (filter === "covered" ? analysis.verdict === "covered" : analysis.verdict !== "covered")));
  const lead = clusters.find((cluster) => cluster.analysis?.verdict === "missing")
    ?? clusters.find((cluster) => cluster.analysis?.verdict === "stale") ?? clusters[0];
  const others = clusters.filter((cluster) => cluster.id !== lead?.id);
  return <div className="space-y-8">
    <InsightHeadline page="Docs gaps" cluster={lead} onOpen={onOpen}
      fallback="No saved guide comparison matches this view." detailLabel={lead?.analysis?.verdict === "covered" ? "What the guides cover:" : "What the guides miss:"}
      detail={lead?.analysis?.reason} />
    <section className="space-y-3">
      <h2 className="text-lg font-medium">Guide comparisons</h2>
      <div className="flex flex-wrap gap-2" aria-label="Guide findings">
        {(["all", "review", "covered"] as const).map((key) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}
            className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-accent aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-foreground">
            {key === "all" ? "All findings" : key === "review" ? "Needs review" : "Covered"}
          </button>
        ))}
      </div>
      {others.length ? <GuideRows clusters={others} onOpen={onOpen} />
        : !lead && <EmptyState icon={BookOpen} title="No saved findings in this view" />}
    </section>
    <details className="border-t pt-5">
      <summary className="cursor-pointer text-sm text-muted-foreground">Earlier documentation candidates from keyword matching</summary>
      <div className="mt-4"><TopicGroups groups={data.docs} docs /></div>
    </details>
  </div>;
}

function FeatureRequests({ data, onOpen }: { data: ManychatView; onOpen: OpenIssue }) {
  const lead = data.ai.features.find((cluster) => cluster.analysis);
  const others = data.ai.features.filter((cluster) => cluster.id !== lead?.id);
  return (
    <section className="space-y-8">
      <InsightHeadline page="Feature requests" cluster={lead} onOpen={onOpen}
        fallback="No verified feature requests are available yet." detailLabel="What users need:"
        detail={lead?.analysis?.reason} context={lead && countOf(lead.count, "source post")} />
      {others.length > 0 && <section className="space-y-4">
        <h2 className="text-lg font-medium">{lead ? "Other requests" : "Requests under review"}</h2>
        <IssueCards clusters={others} onOpen={onOpen} />
      </section>}
    </section>
  );
}

export function ManychatShell({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <Shell live={live} navigation={MANYCHAT_NAV} showDesign={false}
      brand={{ name: "Manychat", source: "Manychat Community", url: "https://community.manychat.com" }}>
      {children}
    </Shell>
  );
}

export function isManychatLive(data: ManychatView, now = new Date()): boolean {
  return [data.forum, data.circle.state, data.status].every((source) => sourceFresh(source, now));
}

export function Manychat({ data, refreshError, refresh }: { data: ManychatView; refreshError: string | null; refresh: () => void }) {
  const [syncStatus, setSyncStatus] = useState("idle");
  const [syncError, setSyncError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const response = await fetch("/api/sync", { cache: "no-store" });
        const result = await response.json() as { status: string };
        if (!cancelled) setSyncStatus((previous) => {
          if (previous === "running" && (result.status === "complete" || result.status === "partial")) refresh();
          return result.status;
        });
      } catch { /* Keep the last status until the next check. */ }
    };
    void check();
    const timer = setInterval(() => void check(), 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [refresh]);
  async function sync() {
    const password = window.prompt("Enter your sync password to run AI analysis:");
    if (password === null) return;
    setSyncError("");
    try {
      const response = await fetch("/api/sync", { method: "POST", headers: { "x-sync-password": password } });
      const result = await response.json() as { error?: string; status?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not start analysis");
      setSyncStatus(result.status ?? "running");
    } catch (error) { setSyncError(error instanceof Error ? error.message : "Could not start analysis"); }
  }
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const opener = useRef<HTMLElement | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const page = MANYCHAT_NAV.find((item) => item.path === pathname);
  useEffect(() => { document.title = `${page?.label ?? "Not found"} · Manychat Pulse`; }, [page?.label]);
  const selected: IssueCluster | null = [...data.ai.clusters, ...data.ai.features].find((cluster) => String(cluster.id) === params.get("cluster")) ?? null;
  function openCluster(id: number | null) {
    if (id !== null) opener.current = document.activeElement as HTMLElement | null;
    const next = new URLSearchParams(params);
    if (id === null) next.delete("cluster");
    else next.set("cluster", String(id));
    setParams(next, { replace: true, preventScrollReset: true });
  }
  let content;
  switch (pathname) {
    case "/": content = <NowDashboard data={data} now={now} onOpen={openCluster} />; break;
    case "/incidents": content = <Incidents data={data} onOpen={openCluster} />; break;
    case "/docs-gaps": content = <Docs data={data} onOpen={openCluster} />; break;
    case "/escalations":
    case "/triage":
    case "/regressions": return <Navigate to="/" replace />;
    case "/feature-requests": content = <FeatureRequests data={data} onOpen={openCluster} />; break;
    case "/trends": content = <Trends data={data} onOpen={openCluster} />; break;
    default: content = <EmptyState title="Nothing lives here"><Link to="/" className="underline">Back to Now</Link></EmptyState>;
  }
  return (
    <>
      <div className="flex flex-col gap-10">
        <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
          <span role="status" className="text-muted-foreground">{syncStatus === "running" ? "AI analysis running…" : syncStatus === "complete" ? "AI analysis complete" : syncStatus === "partial" ? "Sync finished with some analysis pending" : syncStatus === "failed" ? "AI analysis failed; try syncing again" : "AI analysis runs when you sync"}</span>
          <button type="button" onClick={() => void sync()} disabled={syncStatus === "running" || syncStatus === "unavailable"} className="rounded-md border px-3 py-2 font-medium hover:bg-muted disabled:opacity-50">{syncStatus === "running" ? "Syncing…" : "Sync"}</button>
          {syncError && <span role="alert" className="text-heat-warm-fg">{syncError}</span>}
        </div>
        {refreshError && <p role="status" className="text-sm text-heat-warm-fg">Could not refresh. Showing the last available data.</p>}
        {content}
      </div>
      <ManychatClusterSheet cluster={selected} opener={opener.current} onClose={() => openCluster(null)} />
    </>
  );
}
