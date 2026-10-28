import type { ClusterRow, Db, SynthRow, Verdict } from "./types.js";

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

function toCluster(r: Record<string, unknown>): ClusterRow {
  return {
    id: r.id as number,
    area: r.area as string,
    createdAt: r.created_at as string,
    lastThreadAt: r.last_thread_at as string,
    threadCount: r.thread_count as number,
    representativeThreadId: r.representative_thread_id as number,
    status: r.status as ClusterRow["status"],
  };
}

/**
 * Clusters due a breakdown, most threads first: big enough, active recently, and either never synthesized, on an
 * older prompt version, failed, or grown since; and not attempted within the debounce (longer for failed ones).
 * `minThreads`, `activeDays`, `debounceMin` and `retryFailedMin` come from params; `clusterId` limits it to one.
 */
export function clustersNeedingSynth(
  db: Db,
  opts: {
    promptVersion: string;
    nowIso: string;
    limit: number;
    minThreads: number;
    activeDays: number;
    debounceMin: number;
    retryFailedMin: number;
    clusterId?: number;
  },
): ClusterRow[] {
  const now = Date.parse(opts.nowIso);
  const iso = (ms: number) => new Date(ms).toISOString();
  const rows = db
    .prepare(
      `SELECT c.* FROM clusters c LEFT JOIN cluster_synth s ON s.cluster_id = c.id
       WHERE c.thread_count >= @minThreads AND c.last_thread_at >= @activeSince
         AND (@clusterId IS NULL OR c.id = @clusterId)
         AND (s.cluster_id IS NULL OR (
           (s.prompt_version != @pv OR s.status = 'failed' OR c.thread_count > s.thread_count_at)
           AND (@clusterId IS NOT NULL OR s.attempted_at < CASE WHEN s.status = 'failed' THEN @retryBefore ELSE @debounceBefore END)
         ))
       ORDER BY c.thread_count DESC, c.last_thread_at DESC LIMIT @limit`,
    )
    .all({
      minThreads: opts.minThreads,
      activeSince: iso(now - opts.activeDays * DAY_MS),
      clusterId: opts.clusterId ?? null,
      pv: opts.promptVersion,
      retryBefore: iso(now - opts.retryFailedMin * MIN_MS),
      debounceBefore: iso(now - opts.debounceMin * MIN_MS),
      limit: opts.limit,
    }) as Record<string, unknown>[];
  return rows.map(toCluster);
}

export function saveSynth(db: Db, row: SynthRow): void {
  db.prepare(
    `INSERT INTO cluster_synth (cluster_id, prompt_version, status, thread_count_at, label, summary, verdict, reason, cited,
       article, reply, error, attempted_at)
     VALUES (@clusterId, @promptVersion, @status, @threadCountAt, @label, @summary, @verdict, @reason, @cited, @article,
       @reply, @error, @attemptedAt)
     ON CONFLICT(cluster_id) DO UPDATE SET prompt_version = excluded.prompt_version, status = excluded.status,
       thread_count_at = excluded.thread_count_at, label = excluded.label, summary = excluded.summary,
       verdict = excluded.verdict, reason = excluded.reason, cited = excluded.cited, article = excluded.article,
       reply = excluded.reply, error = excluded.error, attempted_at = excluded.attempted_at`,
  ).run({ ...row, cited: JSON.stringify(row.citedPaths), error: row.error?.slice(0, 500) ?? null });
}

export function getSynth(db: Db, clusterId: number): SynthRow | null {
  const r = db.prepare("SELECT * FROM cluster_synth WHERE cluster_id = ?").get(clusterId) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    clusterId: r.cluster_id as number,
    promptVersion: r.prompt_version as string,
    status: r.status as SynthRow["status"],
    threadCountAt: r.thread_count_at as number,
    label: r.label as string | null,
    summary: r.summary as string | null,
    verdict: r.verdict as Verdict | null,
    reason: r.reason as string | null,
    citedPaths: r.cited ? (JSON.parse(r.cited as string) as string[]) : [],
    article: r.article as string | null,
    reply: r.reply as string | null,
    error: r.error as string | null,
    attemptedAt: r.attempted_at as string,
  };
}

/** Records one Opus call, for the hourly cap. */
export function recordSynthCall(db: Db, atIso: string): void {
  db.prepare("INSERT INTO synth_calls (at) VALUES (?)").run(atIso);
}

/** Opus calls made at or after `sinceIso`. */
export function synthAttemptsSince(db: Db, sinceIso: string): number {
  return (db.prepare("SELECT count(*) AS n FROM synth_calls WHERE at >= ?").get(sinceIso) as { n: number }).n;
}

export function synthCounts(db: Db): { synthesized: number; synthFailed: number } {
  const n = (status: string) =>
    (db.prepare("SELECT count(*) AS n FROM cluster_synth WHERE status = ?").get(status) as { n: number }).n;
  return { synthesized: n("ok"), synthFailed: n("failed") };
}
