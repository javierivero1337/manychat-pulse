import type { CitedDocView } from "../api/types.js";
import type { Area, TriageField } from "./rules.js";

export const REPORTING_URL = "https://cursor.com/help/troubleshooting/reporting-bugs";
export const AGENT_ISSUES_URL = "https://cursor.com/help/troubleshooting/agent-issues";

/** How-to wording is taken from cursor.com's "Reporting a bug" and "Agent troubleshooting" pages; nothing beyond them. */
function line(field: TriageField, area: Area): string {
  if (field === "requestId") {
    return "**Request ID:** click the **...** menu at the bottom of the response and select **Copy Request ID**.";
  }
  if (field === "version") {
    if (area === "Grok Bot") return "**App version:** the Grok Bot app version you're on.";
    if (area === "CLI") return "**CLI version:** the version of the Cursor CLI you're running.";
    return "**Cursor version:** **Cursor > About Cursor** on macOS, or **Help > About** on Windows/Linux.";
  }
  if (area === "Grok Bot") return "**Device:** the device you use Grok Bot on and its OS version.";
  return "**Operating system:** Mac, Windows or Linux, plus the version.";
}

/** A deterministic "please add" reply naming exactly what's missing. Copy-only, like every draft. */
export function triageReply(missing: TriageField[], area: Area): { markdown: string; cited: CitedDocView[] } {
  const markdown = [
    "Thanks for the report. To look into it, could you add:",
    "",
    ...missing.map((f) => `- ${line(f, area)}`),
    "",
    `The [bug reporting guide](${REPORTING_URL}) lists everything that helps.`,
  ].join("\n");
  const cited: CitedDocView[] = [{ title: "Reporting a bug", url: REPORTING_URL }];
  if (missing.includes("requestId")) cited.push({ title: "Agent troubleshooting", url: AGENT_ISSUES_URL });
  return { markdown, cited };
}
