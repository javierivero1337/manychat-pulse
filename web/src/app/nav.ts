import {
  Activity,
  BookOpenCheck,
  GitCompareArrows,
  Hourglass,
  Lightbulb,
  ListChecks,
  Palette,
  Siren,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { path: string; label: string; icon: LucideIcon; phase?: number; blurb?: string };

/** Sidebar order. Modules carry the phase they ship in; until then their route shows what they will do. */
export const NAV: NavItem[] = [
  { path: "/", label: "Now", icon: Activity },
  {
    path: "/incidents", label: "Incidents", icon: Siren,
    blurb: "Bursts of similar threads matched to status.cursor.com, including the ones the status page hasn't posted yet.",
  },
  {
    path: "/escalations", label: "Escalations", icon: Hourglass,
    blurb: "Threads ranked by time without a staff reply, ticket IDs, tone and live incidents, with the reasons shown.",
  },
  {
    path: "/docs-gaps", label: "Docs gaps", icon: BookOpenCheck,
    blurb: "Each recurring issue checked against the help center: covered, stale, or missing, with a drafted fix.",
  },
  {
    path: "/triage", label: "Triage", icon: ListChecks,
    blurb: "Bug reports missing a request ID, version or OS, with a reply asking for exactly what's missing.",
  },
  {
    path: "/regressions", label: "Regressions", icon: GitCompareArrows,
    blurb: "Issue rates per app version against the one before, so a bad release shows up by area.",
  },
  {
    path: "/feature-requests", label: "Feature requests", icon: Lightbulb,
    blurb: "Duplicate requests merged into one ask, ranked by threads, likes and recent activity.",
  },
  {
    path: "/trends", label: "Trends", icon: TrendingUp,
    blurb: "Support threads per area this week against the week before, with the issues driving each one.",
  },
];

export const DESIGN_NAV: NavItem = { path: "/design", label: "Design system", icon: Palette };

export const MANYCHAT_NAV = NAV.filter(({ path }) =>
  ["/", "/incidents", "/docs-gaps", "/feature-requests", "/trends"].includes(path),
);
