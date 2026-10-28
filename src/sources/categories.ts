/** forum.cursor.com category ids → names (from /site.json, 2026-10-27). Unknown ids render as "Other". */
export const CATEGORY_NAMES: Record<number, string> = {
  4: "General",
  5: "Feature requests",
  6: "Bug reports",
  7: "Feedback",
  8: "Help",
  9: "Showcase",
  10: "Featured discussions",
  11: "Announcements",
  15: "Events",
  16: "Meta",
  17: "Account & billing",
  18: "Built with Cursor",
  19: "Built for Cursor",
  20: "Guides",
  21: "Support",
  22: "Ideas",
  23: "Extension verification",
  25: "Asia",
  26: "Europe",
  27: "North America",
  28: "South America",
  29: "Africa",
  30: "Oceania",
};

export function categoryName(id: number): string {
  return CATEGORY_NAMES[id] ?? "Other";
}

/** Categories where a user is waiting on Cursor staff: bug reports, help, account & billing, support. */
export const SUPPORT_CATEGORY_IDS = [6, 8, 17, 21];
