import type { Db, IncidentRow } from "./types.js";

export function upsertIncident(db: Db, i: IncidentRow): void {
  db.prepare(
    `INSERT INTO incidents (id, name, impact, status, created_at, resolved_at, updates, shortlink)
     VALUES (@id, @name, @impact, @status, @createdAt, @resolvedAt, @updates, @shortlink)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, impact = excluded.impact, status = excluded.status,
       resolved_at = excluded.resolved_at, updates = excluded.updates, shortlink = excluded.shortlink`,
  ).run({ ...i, updates: JSON.stringify(i.updates) });
}

/** Incidents created since `sinceIso`, plus any still unresolved, newest first. */
export function incidentsSince(db: Db, sinceIso: string): IncidentRow[] {
  const rows = db
    .prepare("SELECT * FROM incidents WHERE created_at >= ? OR resolved_at IS NULL ORDER BY created_at DESC")
    .all(sinceIso) as Record<string, string | null>[];
  return rows.map((r) => ({
    id: r.id!,
    name: r.name!,
    impact: r.impact!,
    status: r.status!,
    createdAt: r.created_at!,
    resolvedAt: r.resolved_at ?? null,
    updates: JSON.parse(r.updates!),
    shortlink: r.shortlink!,
  }));
}
