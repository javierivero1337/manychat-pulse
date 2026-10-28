import { z } from "zod";

/** Bump when the prompt or schema changes: threads enriched under an older version get re-enriched. */
export const PROMPT_VERSION = "e1";

/** Fixed product areas so read models can group by area across runs. "Other" when nothing fits. */
export const AREAS = [
  "Grok Bot", "Agent", "Tab", "Cloud agents", "Bugbot", "CLI", "SDK", "Models", "Billing", "Account",
  "Extensions", "Plugins", "Integrations", "Editor", "Terminal", "Performance", "Install & update", "Other",
] as const;

export type Area = (typeof AREAS)[number];

export const EnrichmentSchema = z.object({
  kind: z.enum(["bug", "question", "feature", "billing", "other"]),
  area: z.enum(AREAS),
  appVersion: z.string().nullable().describe("Cursor or Grok Bot app version the user reports, e.g. '0.68.1', else null"),
  os: z.enum(["mac", "windows", "linux", "web", "ios", "android"]).nullable(),
  model: z.string().nullable().describe("AI model named by the user, else null"),
  hasRequestId: z.boolean().describe("True if the thread includes a Cursor request ID (a UUID the app shows for a failed request)"),
  ticketIds: z.array(z.string()).describe("Support ticket IDs like T-I8096"),
  sentiment: z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]),
  summary: z.string().min(1).describe("One sentence, plain English, what the user reports or asks"),
});

export type Enrichment = z.infer<typeof EnrichmentSchema>;
