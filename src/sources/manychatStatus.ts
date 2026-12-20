import type { Fetcher } from "./fetcher.js";
import type { Db } from "../store/types.js";
import { upsertIncident } from "../store/incidents.js";
import { markError, markOk } from "../store/sourceState.js";

export const MANYCHAT_STATUS = "https://status.manychat.com";
type Notice = {
  id: string; name: string; started: string; status?: string; impact: string;
  url: string; resolved?: string; lastUpdate?: { message: string; createdAt: string };
};

export async function pollManychatStatus(db: Db, fetch: Fetcher) {
  const at = new Date().toISOString();
  try {
    const response = await fetch(MANYCHAT_STATUS + "/v3/summary.json");
    if (response.status !== 200) throw new Error(`Manychat status HTTP ${response.status}`);
    const feed = JSON.parse(response.text) as { activeIncidents: Notice[]; recentlyResolvedIncidents?: Notice[] };
    const notices = [...feed.activeIncidents, ...(feed.recentlyResolvedIncidents ?? [])];
    db.transaction(() => {
      // The public summary is a snapshot, not a complete incident history.
      db.prepare("DELETE FROM incidents WHERE shortlink LIKE ?").run(MANYCHAT_STATUS + "/%");
      for (const notice of notices) {
        if (new URL(notice.url).origin !== MANYCHAT_STATUS) throw new Error("Unexpected incident link");
        const status = notice.status ?? (notice.resolved ? "RESOLVED" : "UNKNOWN");
        upsertIncident(db, {
          id: notice.id, name: notice.name, impact: notice.impact, status,
          createdAt: new Date(notice.started).toISOString(),
          resolvedAt: notice.resolved ? new Date(notice.resolved).toISOString() : null,
          shortlink: notice.url,
          updates: notice.lastUpdate ? [{
            status, body: notice.lastUpdate.message, createdAt: new Date(notice.lastUpdate.createdAt).toISOString(),
          }] : [],
        });
      }
      markOk(db, "status", at);
    })();
    return { upserted: notices.length };
  } catch (error) {
    markError(db, "status", error instanceof Error ? error.message : String(error), at);
    throw error;
  }
}
