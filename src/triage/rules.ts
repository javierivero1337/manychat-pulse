import type { Area, Enrichment } from "../enrich/schema.js";

export type { Area };

/** Bug reports from this many days back are triaged. */
export const TRIAGE_DAYS = 7;

export type TriageField = "requestId" | "version" | "os";

const R: TriageField = "requestId";
const V: TriageField = "version";
const O: TriageField = "os";

/**
 * What support needs before it can act, per area. Request IDs only exist for AI requests; OS matters where the app
 * runs on the user's machine or device.
 */
export const REQUIRED_FIELDS: Record<Area, TriageField[]> = {
  "Grok Bot": [V, O],
  Agent: [R, V, O],
  Tab: [R, V, O],
  "Cloud agents": [R, V],
  Bugbot: [R, V],
  CLI: [R, V, O],
  SDK: [V],
  Models: [R, V],
  Billing: [],
  Account: [],
  Extensions: [V, O],
  Plugins: [V],
  Integrations: [V],
  Editor: [V, O],
  Terminal: [V, O],
  Performance: [V, O],
  "Install & update": [V, O],
  Other: [],
};

/** The area's required fields this report lacks, in the order requestId, version, os. */
export function missingFields(e: Enrichment): TriageField[] {
  const has: Record<TriageField, boolean> = { requestId: e.hasRequestId, version: e.appVersion !== null, os: e.os !== null };
  return REQUIRED_FIELDS[e.area].filter((f) => !has[f]);
}
