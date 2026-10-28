import type { Enrichment } from "../enrich/schema.js";
import type { ThreadRecord } from "../store/types.js";

export type Reason = { tone: "hot" | "warm" | "neutral"; text: string };

const HOUR_MS = 3_600_000;

function age(hours: number): string {
  return hours < 48 ? `${Math.round(hours)}h` : `${Math.round(hours / 24)}d`;
}

/** Escalation score for one thread: waiting without a staff reply, ticket ids, sentiment, busy silence, outages. */
export function scoreThread(t: ThreadRecord, ctx: { nowIso: string; outageThreadIds: Set<number> }): { score: number; reasons: Reason[] } {
  if (t.enrichment === null) return { score: 0, reasons: [] };
  const e: Enrichment = t.enrichment;

  const hours = (Date.parse(ctx.nowIso) - Date.parse(t.createdAt)) / HOUR_MS;
  let score = 0;
  const reasons: Reason[] = [];

  if (!t.hasStaffReply && hours >= 4) {
    score += Math.min(hours / 24, 3) * 2;
    reasons.push({ tone: hours >= 24 ? "hot" : "warm", text: "No staff reply · " + age(hours) });
  }

  // One chip however many tickets: a thread quoting six IDs would otherwise bury every other reason.
  const [ticket, ...moreTickets] = e.ticketIds;
  if (ticket) {
    score += 3;
    reasons.push({ tone: "warm", text: moreTickets.length ? `${ticket} +${moreTickets.length}` : ticket });
  }

  if (e.sentiment === -2) {
    score += 2;
    reasons.push({ tone: "hot", text: "Frustrated" });
  } else if (e.sentiment === -1) {
    score += 1;
    reasons.push({ tone: "neutral", text: "Unhappy" });
  }

  if (t.postsCount >= 4 && !t.hasStaffReply) {
    score += 1;
    reasons.push({ tone: "neutral", text: `${t.postsCount - 1} replies, no answer` });
  }

  if (ctx.outageThreadIds.has(t.id)) {
    score += 2;
    reasons.push({ tone: "hot", text: "Part of an outage" });
  }

  return { score: Math.round(score * 10) / 10, reasons };
}
