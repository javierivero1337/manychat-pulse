/** The forum's Feature requests category (under Ideas). */
export const FEATURE_CATEGORY_ID = 5;
/** How far back the feature-request backfill reaches, and how long a feature cluster counts as active. */
export const BACKFILL_DAYS = 90;
/**
 * What the backfill loads, in order: 90 days of Feature requests, then 14 days of each support category (bug reports,
 * help, account & billing, support) so Trends has a week to compare against from day one.
 */
export const BACKFILL_TARGETS: { categoryId: number; days: number }[] = [
  { categoryId: FEATURE_CATEGORY_ID, days: BACKFILL_DAYS },
  { categoryId: 6, days: 14 },
  { categoryId: 8, days: 14 },
  { categoryId: 17, days: 14 },
  { categoryId: 21, days: 14 },
];
/** Thread details the backfill fetches per run, on top of one list page. */
export const BACKFILL_DETAILS = 20;
/** "Asked again recently" window for ranking. */
export const FEATURE_RECENT_DAYS = 14;
/** Rows on the Feature requests page. */
export const FEATURE_LIMIT = 40;
