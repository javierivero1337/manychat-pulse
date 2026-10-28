import { categoryName } from "../sources/categories.js";
import type { ThreadForEnrich } from "../store/types.js";

const FIRST_POST_MAX = 4000;
const REPLY_MAX = 800;
const REPLIES = 3;

export const ENRICH_SYSTEM = `You classify threads from forum.cursor.com, the community forum of Cursor (the AI code editor) and its products (Grok Bot, cloud agents, Bugbot, the CLI, the SDK).
Read the thread and call the tool once. Rules:
- kind: "bug" = something broken or misbehaving, including a plea for help because something did not work as it should; "question" = how-to, or asking how something works when nothing is broken; "feature" = a request for something new or changed; "billing" = anything about plans, charges, invoices, usage limits or refunds, and it wins over "bug" and "question" when money or the plan is the subject; "other" = announcements, showcases, events, discussion.
- area: one of the listed values. "Grok Bot" covers the bots and their computer (the bot box, its shell, browser and desktop), even when called a cloud or shared computer; "Cloud agents" is only Cursor's background/cloud coding agents. "Plugins" includes the marketplace and publishing. "Agent" is the in-editor agent and chat, including checkpoints. Use "Other" when nothing fits.
- appVersion: the Cursor or Grok Bot version the user states (e.g. "0.68.1", "2.4.21"), else null. Never guess.
- os: the user's operating system if stated or obvious from paths or shortcuts, else null.
- model: an AI model the user names (e.g. "Claude Sonnet 5.5", "Grok 4.7", "Composer 2.5"), else null.
- hasRequestId: true if any post contains a Cursor request ID (a UUID, usually labeled "Request ID"). An agent id like "bc-<uuid>" is not a request ID.
- ticketIds: support ticket IDs such as "T-I8096"; [] if none.
- sentiment: the author's tone: -2 angry or blocked for days, -1 frustrated, 0 neutral, 1 positive, 2 delighted.
- summary: one plain-English sentence on what the user reports or asks, even if the thread is in another language.
Values must be real JSON types: booleans, numbers, arrays and null, not strings.`;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

export function renderThreadForEnrich(t: ThreadForEnrich): string {
  const [first, ...rest] = t.posts;
  const replies = rest.filter((p) => !p.isStaff).slice(0, REPLIES);
  const parts = [`Title: ${t.title}`, `Category: ${categoryName(t.categoryId)}`, "", `First post:`, clip(first?.text ?? "", FIRST_POST_MAX)];
  for (const r of replies) parts.push("", `Reply from ${r.author}:`, clip(r.text, REPLY_MAX));
  return parts.join("\n");
}
