import type { Verdict } from "@api/types";
import { SignalChip, type Tone } from "./SignalChip";

/** Missing is waiting on a writer (warm); stale is docs telling users something untrue (hot); covered is fine (cool). */
export const VERDICT: Record<Verdict, { tone: Tone; text: string }> = {
  missing: { tone: "warm", text: "No help article" },
  stale: { tone: "hot", text: "Docs out of date" },
  covered: { tone: "cool", text: "Covered by the docs" },
};

export function VerdictChip({ verdict }: { verdict: Verdict }) {
  const v = VERDICT[verdict];
  return (
    <SignalChip tone={v.tone} dot>
      {v.text}
    </SignalChip>
  );
}
