import type { ManychatView } from "@api/manychat";
import type { ListFilter } from "@api/filters";
import { apiQuery } from "./filters";
import type { ClusterView, DocsGapsView, EscalationsView, FeatureRequestsView, IncidentsView, NowView, RegressionsView, SourceState, ThreadDetailView, TrendsView, TriageView } from "@api/types";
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

export const getNow = (signal?: AbortSignal) => getJson<NowView & { manychat?: ManychatView }>("/api/now", signal);
export const getThread = (id: number, signal?: AbortSignal) => getJson<ThreadDetailView>(`/api/threads/${id}`, signal);
export const getIncidents = (signal?: AbortSignal, f?: ListFilter) => getJson<IncidentsView>(`/api/incidents${apiQuery(f)}`, signal);
export const getEscalations = (signal?: AbortSignal, f?: ListFilter) => getJson<EscalationsView>(`/api/escalations${apiQuery(f)}`, signal);
export const getFeatureRequests = (signal?: AbortSignal, f?: ListFilter) =>
  getJson<FeatureRequestsView>(`/api/feature-requests${apiQuery(f)}`, signal);
export const getRegressions = (signal?: AbortSignal) => getJson<RegressionsView>("/api/regressions", signal);
export const getTriage = (signal?: AbortSignal, f?: ListFilter) => getJson<TriageView>(`/api/triage${apiQuery(f)}`, signal);
export const getDocsGaps = (signal?: AbortSignal, f?: ListFilter) => getJson<DocsGapsView>(`/api/docs-gaps${apiQuery(f)}`, signal);
export const getTrends = (signal?: AbortSignal) => getJson<TrendsView>("/api/trends", signal);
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

export type NowState = PollState<NowView & { manychat?: ManychatView }>;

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
/** A filtered list endpoint: refetches when the filter changes, and keeps the last data on screen meanwhile. */
function useFiltered<T>(get: (signal: AbortSignal, f?: ListFilter) => Promise<T>, f: ListFilter | undefined, intervalMs: number) {
  const key = apiQuery(f);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the filter's identity
  const bound = useCallback((signal: AbortSignal) => get(signal, f), [get, key]);
  return usePoll(bound, intervalMs);
}

export const useIncidents = (f?: ListFilter, intervalMs = POLL_MS) => useFiltered(getIncidents, f, intervalMs);
export const useEscalations = (f?: ListFilter, intervalMs = POLL_MS) => useFiltered(getEscalations, f, intervalMs);
export const useFeatureRequests = (f?: ListFilter, intervalMs = POLL_MS) => useFiltered(getFeatureRequests, f, intervalMs);
export const useRegressions = (intervalMs = POLL_MS) => usePoll(getRegressions, intervalMs);
export const useTrends = (intervalMs = POLL_MS) => usePoll(getTrends, intervalMs);
export const useTriage = (f?: ListFilter, intervalMs = POLL_MS) => useFiltered(getTriage, f, intervalMs);
export const useDocsGaps = (f?: ListFilter, intervalMs = POLL_MS) => useFiltered(getDocsGaps, f, intervalMs);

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
