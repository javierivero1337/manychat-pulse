/** The 18 fixed areas a thread is filed under. Zod-free so the web can import it. */
export const AREAS = [
  "Grok Bot", "Agent", "Tab", "Cloud agents", "Bugbot", "CLI", "SDK", "Models", "Billing", "Account",
  "Extensions", "Plugins", "Integrations", "Editor", "Terminal", "Performance", "Install & update", "Other",
] as const;

export type Area = (typeof AREAS)[number];
