import type { BurstView } from "@api/types";
import { formatMinutes } from "@/lib/format";
import { SignalChip, type Tone } from "./SignalChip";

/**
 * How a burst relates to the status page, in words: the forum was first (hot), the status page was first or
 * caught it in time (neutral), or it never posted (neutral, stated plainly).
 */
export function leadTime(b: BurstView): { tone: Extract<Tone, "hot" | "neutral">; text: string } {
  if (b.leadMinutes !== null) {
    return b.leadMinutes > 0
      ? { tone: "hot", text: `${formatMinutes(b.leadMinutes)} ahead of status page` }
      : { tone: "neutral", text: `On status page first · ${formatMinutes(b.leadMinutes)}` };
  }
  if (b.aheadMinutes !== null) return { tone: "hot", text: `Ahead of status page · ${formatMinutes(b.aheadMinutes)} and counting` };
  return { tone: "neutral", text: "Never on status page" };
}

export function LeadTime({ burst }: { burst: BurstView }) {
  const l = leadTime(burst);
  return (
    <SignalChip tone={l.tone} dot={l.tone === "hot"}>
      {l.text}
    </SignalChip>
  );
}
