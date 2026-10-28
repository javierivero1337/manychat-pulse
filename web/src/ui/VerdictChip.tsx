import type { ClusterKind, Verdict } from "@api/types";
import { SignalChip, type Tone } from "./SignalChip";

/** Missing is waiting on a writer (warm); stale is docs telling users something untrue (hot); covered is fine (cool). */
export const VERDICT: Record<Verdict, { tone: Tone; text: string }> = {
  missing: { tone: "warm", text: "No help article" },
  stale: { tone: "hot", text: "Docs out of date" },
  covered: { tone: "cool", text: "Covered by the docs" },
};

/** For a feature request: already possible is good news (cool); not in the docs is just the state of things (neutral). */
export const FEATURE_VERDICT: Record<"covered" | "missing", { tone: Tone; text: string }> = {
  covered: { tone: "cool", text: "Already possible" },
  missing: { tone: "neutral", text: "Not in the docs" },
};

export function VerdictChip({ verdict, kind = "issue" }: { verdict: Verdict; kind?: ClusterKind }) {
  const v = kind === "feature" && verdict !== "stale" ? FEATURE_VERDICT[verdict] : VERDICT[verdict];
  return (
    <SignalChip tone={v.tone} dot={v.tone !== "neutral"}>
      {v.text}
    </SignalChip>
  );
}
