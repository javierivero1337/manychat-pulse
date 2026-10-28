import type { IncidentRow } from "../store/types.js";
import type { Burst } from "./bursts.js";

const STOPWORDS = new Set(
  ("the and for with from that this not but are was were has have had its can cant can't you your our all any into " +
    "when what why how does doesnt doesn't don't dont after before since about while been being will just than then " +
    "they them their there here also only some more most very out off over under again new now get gets got")
    .split(" "),
);

/** Words every outage write-up uses; sharing one says nothing about whether it's the same outage. */
const GENERIC = new Set(
  "cursor issue issues error errors degraded elevated investigating resolved users some service services performance".split(" "),
);

/** Words that tie a status incident to a product area even when titles and incident share no other token. */
export const AREA_KEYWORDS: Record<string, string[]> = {
  "Grok Bot": ["grok"],
  Agent: ["agent", "chat", "composer"],
  Tab: ["tab", "completion", "completions", "autocomplete"],
  "Cloud agents": ["cloud agent", "background agent"],
  Bugbot: ["bugbot"],
  CLI: ["cli"],
  SDK: ["sdk", "api"],
  Models: ["model", "models", "anthropic", "openai", "gemini"],
  Billing: ["billing", "payment", "invoice"],
  Account: ["account", "login", "sign in", "authentication", "auth"],
  Extensions: ["extension", "extensions", "marketplace"],
  Plugins: ["plugin", "plugins", "mcp"],
  Integrations: ["integration", "github", "gitlab", "slack", "linear", "repository"],
  Editor: ["editor"],
  Terminal: ["terminal"],
  Performance: ["latency", "slow", "slowness"],
  "Install & update": ["download", "installer", "auto-update"],
};

export function significantTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !GENERIC.has(w)),
  );
}

function incidentText(i: IncidentRow): string {
  return [i.name, ...i.updates.map((u) => u.body)].join(" ").toLowerCase();
}

/**
 * The status incident this burst is about, if any: created within `slackMin` of the burst's span (open-ended to
 * now while it's ongoing) and sharing a significant word with the thread titles or naming the cluster's area.
 * The earliest qualifying incident wins.
 */
export function matchIncident(
  burst: Burst,
  cluster: { area: string; titles: string[] },
  incidents: IncidentRow[],
  opts: { slackMin: number; nowIso: string },
): IncidentRow | null {
  const slack = opts.slackMin * 60_000;
  const from = Date.parse(burst.startedAt) - slack;
  const to = Date.parse(burst.endedAt ?? opts.nowIso) + slack;
  const titleTokens = significantTokens(cluster.titles.join(" "));
  const keywords = AREA_KEYWORDS[cluster.area] ?? [];
  const hits = incidents.filter((i) => {
    const at = Date.parse(i.createdAt);
    if (at < from || at > to) return false;
    const text = incidentText(i);
    if ([...significantTokens(text)].some((w) => titleTokens.has(w))) return true;
    return keywords.some((k) => new RegExp(`\\b${k}\\b`).test(text));
  });
  hits.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return hits[0] ?? null;
}
