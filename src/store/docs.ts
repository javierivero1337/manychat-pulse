import type { Db, DocRow } from "./types.js";

export function upsertDoc(db: Db, d: DocRow): "inserted" | "updated" | "unchanged" {
  const prev = db.prepare("SELECT hash FROM docs WHERE path = ?").get(d.path) as { hash: string } | undefined;
  if (prev?.hash === d.hash) return "unchanged";
  db.prepare(
    `INSERT INTO docs (path, title, section, markdown, hash, fetched_at) VALUES (@path, @title, @section, @markdown, @hash, @fetchedAt)
     ON CONFLICT(path) DO UPDATE SET title = excluded.title, section = excluded.section, markdown = excluded.markdown,
       hash = excluded.hash, fetched_at = excluded.fetched_at`,
  ).run(d);
  return prev ? "updated" : "inserted";
}

export function docCount(db: Db): number {
  return (db.prepare("SELECT count(*) AS n FROM docs").get() as { n: number }).n;
}
