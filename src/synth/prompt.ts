import type { DocCandidate } from "./retrieve.js";

const FIRST_POST_MAX = 1200;
const STAFF_REPLY_MAX = 800;

export type SynthThread = {
  title: string;
  summary: string | null;
  appVersion: string | null;
  os: string | null;
  ageHours: number;
  staffReplied: boolean;
  firstPost: string | null;
  staffReply: string | null;
};

export const SYNTH_SYSTEM = `You write the support breakdown of one recurring issue on forum.cursor.com, the community forum of Cursor (the AI code editor) and its products (Grok Bot, cloud agents, Bugbot, the CLI, the SDK). The reader works in Cursor support or DevRel.
You get a group of similar forum threads and excerpts of the cursor.com docs pages most related to them. Call the tool once.
- label: name the problem in under 80 characters, sentence case, the way a support lead would title a ticket ("Grok Bot computer stops responding to commands"). Never copy a user's title, dates or exclamation marks.
- summary: at most 3 sentences and 70 words. What users hit, since when, what they tried, and what staff said if they replied.
- docs.verdict:
  - "covered": a listed page tells users how to resolve or understand this issue.
  - "stale": a listed page says something the reports contradict (a setting that no longer exists, a limit that changed, steps that no longer work).
  - "missing": no listed page addresses it. A page about the same feature that doesn't address this problem is still "missing".
- docs.citedPaths: the paths of the listed pages that back the verdict, exactly as written. For "covered" and "stale" at least one. For "missing", the closest pages you checked that fall short, so a reader can see what was compared. Never a path that isn't listed.
- docs.reason: one sentence a reader can check against the cited page.
- article: when the verdict is "missing" or "stale", a short help article in markdown (a title line starting with "# ", what's happening, what to try, what to send support). Else null.
- reply: a reply a Cursor staff member could post on the newest thread marked [no staff reply] (or the newest thread if every one has a reply). Plain, kind, specific; link the cited pages with their full URLs when covered.
Never invent product behaviour, settings, versions, limits or fixes. Use only what the threads and the excerpts say. A workaround that only users reported is written as "reported by users, not confirmed by Cursor" unless a staff reply in the threads confirmed it. If nothing is known to work, say so and ask for the details support would need.`;

export const FEATURE_SYSTEM = `You write the breakdown of one recurring feature request on forum.cursor.com, the community forum of Cursor (the AI code editor) and its products (Grok Bot, cloud agents, Bugbot, the CLI, the SDK). The reader works in Cursor support, DevRel or product.
You get a group of similar feature-request threads and excerpts of the cursor.com docs pages most related to them. Call the tool once.
- label: name the ask in under 80 characters, sentence case, the way a product lead would title it ("Per-project model defaults for Agent"). Never copy a user's title, dates or exclamation marks.
- summary: at most 3 sentences and 70 words. What users want, why they want it, and the workarounds they mention.
- docs.verdict:
  - "covered": a listed page shows it is already possible (a setting, a command, a documented workflow that does what they ask).
  - "missing": anything else, including a page about the same feature that doesn't do what they ask.
- docs.citedPaths: the paths of the listed pages that back the verdict, exactly as written. For "covered" at least one. For "missing", the closest pages you checked, so a reader can see what was compared. Never a path that isn't listed.
- docs.reason: one sentence a reader can check against the cited page.
- reply: a reply a Cursor staff member could post on the newest thread marked [no staff reply] (or the newest thread if every one has a reply). Plain, kind, specific. When covered, explain how to do it today and link the cited pages with their full URLs. When missing, thank them, restate the ask in one line, and mention a workaround only if one in the threads or excerpts works. At most 150 words.
Never promise a roadmap, a release or a date, and never say the team is working on it. Never claim an action the staff member may not have taken ("I've logged this", "I've passed it along", "filed as a request"); end with thanks or a question instead. Never invent product behaviour, settings, versions or limits. Use only what the threads and the excerpts say. A workaround that only users reported is written as "reported by users, not confirmed by Cursor".`;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

function age(h: number): string {
  return h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`;
}

export function renderClusterForSynth(input: {
  area: string;
  threadCount: number;
  threads: SynthThread[];
  docs: DocCandidate[];
}): string {
  const parts = [`Area: ${input.area}`, `Threads in this group: ${input.threadCount} (showing ${input.threads.length}, newest first)`, ""];
  input.threads.forEach((t, i) => {
    const meta = [age(t.ageHours), t.appVersion && `version ${t.appVersion}`, t.os, t.staffReplied ? "staff replied" : "[no staff reply]"]
      .filter(Boolean)
      .join(" · ");
    parts.push(`## Thread ${i + 1}: ${t.title}`, meta);
    if (t.summary) parts.push(`Summary: ${t.summary}`);
    if (t.firstPost) parts.push("First post:", clip(t.firstPost, FIRST_POST_MAX));
    if (t.staffReply) parts.push("Staff reply:", clip(t.staffReply, STAFF_REPLY_MAX));
    parts.push("");
  });
  parts.push("# Docs pages");
  if (input.docs.length === 0) parts.push("(none found)");
  for (const d of input.docs) {
    parts.push("", `## ${d.title}`, `path: ${d.path}`, `url: ${d.url}`, ...d.excerpts.map((e) => `---\n${e}`));
  }
  return parts.join("\n");
}
