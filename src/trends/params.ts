/** Trends compares the last TREND_DAYS with the TREND_DAYS before them. */
export const TREND_DAYS = 7;
/** Minimum threads this week for an area to count as new or rising (or last week for falling). */
export const TREND_MIN = 5;
/** This week must reach this multiple of last week to be rising. */
export const TREND_RISE = 1.5;
/** This week at or below this multiple of last week is falling. */
export const TREND_FALL = 0.5;
/** An area with fewer than this in both weeks is quiet and gets no row. */
export const TREND_QUIET = 3;
/** Issue clusters shown per area on the Trends row. */
export const TREND_TOP_CLUSTERS = 3;
/** Issue clusters listed per area in total, the rest behind "more". */
export const TREND_SHEET_CLUSTERS = 20;
