import { upsertIncident } from "../store/incidents.js";
import { markError, markOk } from "../store/sourceState.js";
import type { Db, IncidentRow } from "../store/types.js";
import type { Fetcher } from "./fetcher.js";

interface RawUpdate {
  status: string;
  body: string;
  created_at: string;
}

interface RawIncident {
  id: string;
  name: string;
  impact: string;
  status: string;
  created_at: string;
  resolved_at?: string | null;
  shortlink?: string;
  incident_updates?: RawUpdate[];
}

export function parseIncidents(json: unknown): IncidentRow[] {
  const raw: RawIncident[] = (json as { incidents?: RawIncident[] })?.incidents ?? [];
  return raw.map((i) => ({
    id: i.id,
    name: i.name,
    impact: i.impact,
    status: i.status,
    createdAt: i.created_at,
    resolvedAt: i.resolved_at ?? null,
    updates: (i.incident_updates ?? [])
      .map((u) => ({ status: u.status, body: u.body, createdAt: u.created_at }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    shortlink: i.shortlink ?? "",
  }));
}

export async function pollStatus(db: Db, fetch: Fetcher, url: string): Promise<{ upserted: number }> {
  let incidents: IncidentRow[];
  try {
    const res = await fetch(url);
    if (res.status !== 200) {
      markError(db, "status", `HTTP ${res.status}`, new Date().toISOString());
      return { upserted: 0 };
    }
    incidents = parseIncidents(JSON.parse(res.text));
  } catch (err) {
    markError(db, "status", err instanceof Error ? err.message : String(err), new Date().toISOString());
    return { upserted: 0 };
  }

  for (const i of incidents) upsertIncident(db, i);
  markOk(db, "status", new Date().toISOString());
  return { upserted: incidents.length };
}
