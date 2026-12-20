import type { Db, SourceName, SourceState } from "./types.js";

const SOURCES: SourceName[] = ["forum", "status", "docs", "enrich", "cluster", "docindex", "synth", "backfill"];

export function markOk(db: Db, source: SourceName, atIso: string): void {
  db.prepare(
    `INSERT INTO source_state (source, last_ok_at) VALUES (?, ?)
     ON CONFLICT(source) DO UPDATE SET last_ok_at = excluded.last_ok_at`,
  ).run(source, atIso);
}

export function markError(db: Db, source: SourceName, err: string, atIso: string): void {
  db.prepare(
    `INSERT INTO source_state (source, last_error, last_error_at) VALUES (?, ?, ?)
     ON CONFLICT(source) DO UPDATE SET last_error = excluded.last_error, last_error_at = excluded.last_error_at`,
  ).run(source, err.slice(0, 500), atIso);
}

/** Every known source, in a fixed order, including ones that never ran (all nulls). */
export function getSourceStates(db: Db): SourceState[] {
  const rows = db.prepare("SELECT * FROM source_state").all() as Record<string, string | null>[];
  const by = new Map(rows.map((r) => [r.source, r]));
  return SOURCES.map((source) => {
    const r = by.get(source);
    return {
      source,
      lastOkAt: r?.last_ok_at ?? null,
      lastError: r?.last_error ?? null,
      lastErrorAt: r?.last_error_at ?? null,
    };
  });
}

export function getCircleState(db: Db): SourceState {
  const row = db.prepare("SELECT * FROM source_state WHERE source = 'circle'").get() as Record<string, string | null> | undefined;
  return {
    source: "circle", lastOkAt: row?.last_ok_at ?? null,
    lastError: row?.last_error ?? null, lastErrorAt: row?.last_error_at ?? null,
  };
}
