/** Bug reports from this many days back feed the version comparison. */
export const REGRESSION_DAYS = 21;
/** A newer line needs at least this many reports to be flagged. */
export const REGRESSION_MIN_THREADS = 3;
/** Flag when the newer line's report rate is at least this multiple of the previous line's. */
export const REGRESSION_RATIO = 2;
