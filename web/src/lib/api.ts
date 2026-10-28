import type {
  ClusterView,
  DocsGapsView,
  EscalationsView,
  FeatureRequestsView,
  IncidentsView,
  NowView,
  SourceState,
  RegressionsView,
  ThreadDetailView,
  TriageView,
} from "@api/types";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { signal, headers: { accept: "application/json" } });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("Pulse API unreachable", null);
  }
  if (!res.ok) throw new ApiError(`Pulse API answered ${res.status}`, res.status);
  return (await res.json()) as T;
}

export const getNow = (signal?: AbortSignal) => getJson<NowView>("/api/now", signal);
export const getThread = (id: number, signal?: AbortSignal) => getJson<ThreadDetailView>(`/api/threads/${id}`, signal);
export const getIncidents = (signal?: AbortSignal) => getJson<IncidentsView>("/api/incidents", signal);
export const getEscalations = (signal?: AbortSignal) => getJson<EscalationsView>("/api/escalations", signal);
export const getFeatureRequests = (signal?: AbortSignal) => getJson<FeatureRequestsView>("/api/feature-requests", signal);
export const getRegressions = (signal?: AbortSignal) => getJson<RegressionsView>("/api/regressions", signal);
export const getTriage = (signal?: AbortSignal) => getJson<TriageView>("/api/triage", signal);
export const getDocsGaps = (signal?: AbortSignal) => getJson<DocsGapsView>("/api/docs-gaps", signal);
export const getCluster = (id: number, signal?: AbortSignal) => getJson<ClusterView>(`/api/clusters/${id}`, signal);

export const POLL_MS = 60_000;

/** Max healthy age per source. Forum and status poll every 2 min; docs refresh daily. */
const STALE_AFTER_MS: Partial<Record<SourceState["source"], number>> = {
  forum: 10 * 60_000,
  status: 10 * 60_000,
  docs: 26 * 3_600_000,
};

export type Staleness = { source: SourceState["source"]; ageMs: number | null };

/** Sources past their healthy age (or never fetched), worst first. `enrich` is not a data source and is skipped. */
export function staleSources(sources: SourceState[], now: Date = new Date()): Staleness[] {
  const out: Staleness[] = [];
  for (const s of sources) {
    const limit = STALE_AFTER_MS[s.source];
    if (limit === undefined) continue;
    const ageMs = s.lastOkAt ? now.getTime() - Date.parse(s.lastOkAt) : null;
    if (ageMs === null || ageMs > limit) out.push({ source: s.source, ageMs });
  }
  return out.sort((a, b) => (b.ageMs ?? Infinity) - (a.ageMs ?? Infinity));
}

/** Live means the 2-minute sources (forum, status) are current; a day-old docs crawl doesn't stop the pulse. */
export function isLive(sources: SourceState[], now: Date = new Date()): boolean {
  return !staleSources(sources, now).some((s) => s.source === "forum" || s.source === "status");
}

export type PollState<T> = {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  refresh: () => void;
};

export type NowState = PollState<NowView>;

/**
 * An endpoint polled every minute while the tab is visible. A failed poll keeps the last good data and reports the
 * error next to it, so the page never blanks out on a blip.
 */
function usePoll<T>(get: (signal: AbortSignal) => Promise<T>, intervalMs: number): PollState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const ctrl = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    try {
      const next = await get(c.signal);
      setData(next);
      setError(null);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof ApiError ? e : new ApiError(String(e), null));
    } finally {
      if (!c.signal.aborted) setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    void load();
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = setInterval(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      ctrl.current?.abort();
    };
  }, [load, intervalMs]);

  const refresh = useCallback(() => {
    setLoading(true);
    void load();
  }, [load]);

  return { data, error, loading, refresh };
}

export const useNow = (intervalMs = POLL_MS): NowState => usePoll(getNow, intervalMs);
export const useIncidents = (intervalMs = POLL_MS) => usePoll(getIncidents, intervalMs);
export const useEscalations = (intervalMs = POLL_MS) => usePoll(getEscalations, intervalMs);
export const useFeatureRequests = (intervalMs = POLL_MS) => usePoll(getFeatureRequests, intervalMs);
export const useRegressions = (intervalMs = POLL_MS) => usePoll(getRegressions, intervalMs);
export const useTriage = (intervalMs = POLL_MS) => usePoll(getTriage, intervalMs);
export const useDocsGaps = (intervalMs = POLL_MS) => usePoll(getDocsGaps, intervalMs);

/** One cluster for the cluster sheet; `id` null means closed. */
export function useCluster(id: number | null): { data: ClusterView | null; error: ApiError | null } {
  const [state, setState] = useState<{ id: number | null; data: ClusterView | null; error: ApiError | null }>({
    id: null,
    data: null,
    error: null,
  });
  useEffect(() => {
    if (id === null) return;
    const c = new AbortController();
    getCluster(id, c.signal).then(
      (data) => setState({ id, data, error: null }),
      (e) => {
        if ((e as Error).name !== "AbortError") setState({ id, data: null, error: e instanceof ApiError ? e : new ApiError(String(e), null) });
      },
    );
    return () => c.abort();
  }, [id]);
  return state.id === id ? { data: state.data, error: state.error } : { data: null, error: null };
}

/** One thread's detail for the sheet; `id` null means closed. */
export function useThread(id: number | null): { data: ThreadDetailView | null; error: ApiError | null } {
  const [state, setState] = useState<{ id: number | null; data: ThreadDetailView | null; error: ApiError | null }>({
    id: null,
    data: null,
    error: null,
  });
  useEffect(() => {
    if (id === null) return;
    const c = new AbortController();
    getThread(id, c.signal).then(
      (data) => setState({ id, data, error: null }),
      (e) => {
        if ((e as Error).name !== "AbortError") setState({ id, data: null, error: e instanceof ApiError ? e : new ApiError(String(e), null) });
      },
    );
    return () => c.abort();
  }, [id]);
  return state.id === id ? { data: state.data, error: state.error } : { data: null, error: null };
}
