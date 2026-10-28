import { z } from "zod";

/** Bump when the prompt or schema changes: clusters synthesized under an older version get a new breakdown. */
export const SYNTH_PROMPT_VERSION = "s2";

export const SynthSchema = z.object({
  label: z.string().min(1).describe("Under 80 characters, sentence case, names the problem; never a quote of a user's title"),
  summary: z.string().min(1).describe("At most 3 sentences, 70 words: what users hit, since when, what they tried, what staff said if they replied"),
  docs: z.object({
    verdict: z.enum(["covered", "stale", "missing"]),
    citedPaths: z.array(z.string()).describe("Paths of the listed docs that support the verdict; only listed paths"),
    reason: z.string().min(1).describe("One sentence on why this verdict"),
  }),
  article: z.string().nullable().describe("Help-article markdown when the verdict is missing or stale, else null"),
  reply: z.string().min(1).describe("Markdown reply a Cursor staff member could post on the newest thread without a staff reply"),
});

export type Synth = z.infer<typeof SynthSchema>;

/** Bump when the feature prompt or schema changes. */
export const FEATURE_PROMPT_VERSION = "f2";

export const FeatureSynthSchema = z.object({
  label: z.string().min(1).describe("Under 80 characters, sentence case, names the ask; never a quote of a user's title"),
  summary: z.string().min(1).describe("At most 3 sentences, 70 words: what users want, why, and the workarounds they mention"),
  docs: z.object({
    verdict: z.enum(["covered", "missing"]),
    citedPaths: z.array(z.string()).describe("Paths of the listed docs that support the verdict; only listed paths"),
    reason: z.string().min(1).describe("One sentence on why this verdict"),
  }),
  reply: z.string().min(1).describe("Markdown reply a Cursor staff member could post on the newest thread without a staff reply"),
});

export type FeatureSynth = z.infer<typeof FeatureSynthSchema>;
