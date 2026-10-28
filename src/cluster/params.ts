/** Tunables for clustering, bursts and escalations. Constants, not env: changing one is a code review, not a deploy flag. */

/** Max L2 distance (unit vectors) from a cluster centroid for a thread to join it. Calibrated in phase-2 Task 3. */
export const CLUSTER_MAX_DISTANCE = 0.62;
/** A cluster stops taking threads once its newest thread is this many days old. */
export const CLUSTER_OPEN_DAYS = 14;
/** Threads assigned per worker run. */
export const CLUSTER_BATCH = 200;

/** A burst is at least this many cluster threads created inside one window of this many minutes. */
export const BURST_MIN_THREADS = 4;
export const BURST_WINDOW_MIN = 120;
/** How far before a burst's start or after its end a status incident may be created and still match it. */
export const INCIDENT_MATCH_SLACK_MIN = 120;

/** Escalations look at support threads created in the last this-many days. */
export const ESCALATION_DAYS = 7;
