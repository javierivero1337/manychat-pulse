import type { ManychatView } from "@api/manychat";
import { ArrowUpRight } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDayHour } from "@/lib/format";
import { CitedLinks, ClusterCard, DraftPanel, EmptyState, GapRow, SignalChip, VerdictChip } from "@/ui";
import { GUIDE_VERDICT } from "@/ui/VerdictChip";

export type IssueCluster = ManychatView["ai"]["clusters"][number];

export function AnalysisStatus({ ai }: { ai: ManychatView["ai"] }) {
  const issue = [ai.clusterState, ai.state].some((source) =>
    source?.lastErrorAt && (!source.lastOkAt || source.lastErrorAt > source.lastOkAt));
  if (issue) return <SignalChip tone="warm" dot>Latest analysis incomplete</SignalChip>;
  if (!ai.enabled) return <SignalChip>AI worker off</SignalChip>;
  if ([...ai.clusters, ...ai.features].some((cluster) => cluster.analysis)) return null;
  return <SignalChip>Analysis pending</SignalChip>;
}

export function IssueCards({ clusters, onOpen }: { clusters: IssueCluster[]; onOpen: (id: number) => void }) {
  if (!clusters.length) return <EmptyState title="No matching analysis in this view" />;
  const ordered = [...clusters].sort((a, b) => Number(!!b.analysis) - Number(!!a.analysis));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {ordered.map((cluster) => (
        <ClusterCard key={cluster.id} title={cluster.label} area={cluster.area} count={cluster.count}
          summary={cluster.analysis?.summary && <p className="line-clamp-3">{cluster.analysis.summary}</p>}
          signals={cluster.analysis?.verdict ? [GUIDE_VERDICT[cluster.analysis.verdict]]
            : cluster.kind === "feature" && cluster.analysis ? [{ tone: "cool", text: "AI request analysis" }]
            : [{ tone: "neutral", text: "Analysis pending" }]}
          samples={cluster.evidence}
          onOpen={() => onOpen(cluster.id)}
        />
      ))}
    </div>
  );
}

export function GuideRows({ clusters, onOpen }: {
  clusters: IssueCluster[]; onOpen: (id: number) => void;
}) {
  const analyzed = clusters.filter((cluster) => cluster.analysis?.verdict);
  if (!analyzed.length) return <EmptyState title="No saved AI analysis yet" />;
  return (
    <ul className="-mx-4 divide-y">
      {analyzed.map((cluster) => {
        const result = cluster.analysis!;
        return (
          <GapRow key={cluster.id} scoped onOpen={onOpen} gap={{
            clusterId: cluster.id, area: cluster.area, label: cluster.label, lastThreadAt: cluster.lastThreadAt,
            threadCount: cluster.count, verdict: result.verdict!, reason: result.reason ?? "",
            cited: result.citations, hasArticle: !!result.article, score: 0,
          }} />
        );
      })}
    </ul>
  );
}

export function ManychatClusterSheet({ cluster, onClose, opener }: {
  cluster: IssueCluster | null; onClose: () => void; opener: HTMLElement | null;
}) {
  const result = cluster?.analysis;
  const feature = cluster?.kind === "feature";
  const note = feature
    ? "Generated from public requests. Review before copying."
    : "Generated from public reports and selected Manychat guides. Review before copying.";
  return (
    <Sheet open={cluster !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          if (!opener || !document.contains(opener)) return;
          event.preventDefault();
          opener.focus();
        }}
      >
        {cluster && <>
          <SheetHeader className="gap-3 border-b p-6 pr-12">
            <SheetTitle className="text-lg leading-snug font-medium text-balance">{cluster.label}</SheetTitle>
            <SheetDescription className="font-mono text-xs uppercase tracking-wider">
              {cluster.area} · {cluster.count} reports · since {formatDayHour(cluster.firstThreadAt)}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-6 border-b p-6">
            {result ? <>
              <section aria-labelledby="cluster-analysis">
                <h3 id="cluster-analysis" className="mb-2 text-sm font-medium">{feature ? "Request breakdown" : "Issue breakdown"}</h3>
                <p className="text-sm leading-relaxed">{result.summary}</p>
                {feature && result.reason && <p className="mt-3 text-sm text-muted-foreground"><strong>User need:</strong> {result.reason}</p>}
                <p className="mt-2 font-mono text-xs text-muted-foreground">
                  Based on {result.threadCountAt} reports · {formatDayHour(result.attemptedAt)}
                </p>
              </section>
              {result.verdict && <section aria-label="Guide comparison" className="space-y-2">
                <VerdictChip verdict={result.verdict} scoped />
                <p className="text-sm text-muted-foreground">{result.reason}</p>
                <CitedLinks cited={result.citations} verdict={result.verdict} />
              </section>}
              {result.article && <DraftPanel title="Drafted help article" markdown={result.article} note={note} />}
              {result.reply && <DraftPanel title="Suggested reply" markdown={result.reply} cited={result.citations} note={note} />}
            </> : <p className="text-sm text-muted-foreground">These reports were grouped by similarity. The AI write-up is pending.</p>}
          </div>
          <section className="p-6">
            <h3 className="mb-2 text-sm font-medium">{feature ? "Posts behind this request" : "Reports behind this issue"}</h3>
            <ul className="divide-y">
              {cluster.evidence.map((report) => <li key={report.id} className="py-2">
                <a href={report.url} target="_blank" rel="noreferrer" className="inline-flex items-baseline gap-1.5 text-sm hover:underline">
                  {report.title}<ArrowUpRight aria-hidden className="size-3 shrink-0" />
                </a>
                <p className="mt-0.5 text-xs text-muted-foreground">{report.section} · {formatDayHour(report.createdAt)}</p>
              </li>)}
            </ul>
          </section>
        </>}
      </SheetContent>
    </Sheet>
  );
}
