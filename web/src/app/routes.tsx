import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { EmptyState } from "@/ui/EmptyState";
import { DESIGN_NAV, NAV, type NavItem } from "./nav";

function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Cursor Forum Pulse`;
  }, [title]);
}

/** A module that ships in a later phase: says what it will show and when. */
function Upcoming({ item }: { item: NavItem }) {
  usePageTitle(item.label);
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="text-2xl font-semibold">{item.label}</h1>
      <EmptyState icon={item.icon} title={`Arrives in phase ${item.phase}`}>
        <p>{item.blurb}</p>
      </EmptyState>
    </section>
  );
}

function NotFound() {
  usePageTitle("Not found");
  const { pathname } = useLocation();
  return (
    <EmptyState title="Nothing lives here">
      <p>
        <code className="font-mono text-xs">{pathname}</code> isn't a Pulse page. Pick one from the sidebar.
      </p>
    </EmptyState>
  );
}

/** Route table. `pages` maps a path to its shipped page; modules without one show their phase until they ship. */
export function AppRoutes({ now, design, pages = {} }: { now: React.ReactNode; design: React.ReactNode; pages?: Record<string, React.ReactNode> }) {
  return (
    <Routes>
      <Route path="/" element={now} />
      <Route path={DESIGN_NAV.path} element={design} />
      {Object.entries(pages).map(([path, el]) => (
        <Route key={path} path={path} element={el} />
      ))}
      {NAV.filter((n) => n.phase).map((n) => (
        <Route key={n.path} path={n.path} element={<Upcoming item={n} />} />
      ))}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export { usePageTitle };
