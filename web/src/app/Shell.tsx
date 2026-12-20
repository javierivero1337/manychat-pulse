import { Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { carriedQuery, FILTER_PAGES } from "@/lib/filters";
import { useTheme } from "@/lib/theme";
import { LiveDot } from "@/ui/LiveDot";
import { DESIGN_NAV, NAV, type NavItem } from "./nav";

function Wordmark({ live, name }: { live?: boolean; name: string }) {
  return (
    <span className="flex items-center gap-2 px-2 py-1.5">
      <LiveDot fresh={!!live} label={live ? "Data is fresh" : "Data is not fresh"} />
      <span className="text-[0.9375rem] tracking-[-0.01em] text-sidebar-foreground">
        <span className="font-normal">{name}</span> <span className="font-bold">Pulse</span>
      </span>
    </span>
  );
}

function NavEntry({ item }: { item: NavItem }) {
  const { pathname, search } = useLocation();
  const { setOpenMobile } = useSidebar();
  const active = item.path === "/" ? pathname === "/" : pathname.startsWith(item.path);
  // Area and search follow you between the filtered pages; the window is per page, so it stays behind.
  const to = FILTER_PAGES[item.path] && FILTER_PAGES[pathname] ? `${item.path}${carriedQuery(search)}` : item.path;
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
        <NavLink to={to} end={item.path === "/"} onClick={() => setOpenMobile(false)}>
          <Icon aria-hidden strokeWidth={1.75} />
          <span>{item.label}</span>
        </NavLink>
      </SidebarMenuButton>
      {item.phase && (
        <SidebarMenuBadge className="font-mono text-[0.625rem] font-normal uppercase tracking-[0.08em] text-muted-foreground" aria-label={`arrives in phase ${item.phase}`}>
          soon
        </SidebarMenuBadge>
      )}
    </SidebarMenuItem>
  );
}

function ThemeToggle() {
  const [theme, , toggle] = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <Button variant="ghost" size="sm" onClick={toggle} className="justify-start gap-2 text-muted-foreground" aria-label={`Switch to ${next} theme`}>
      {theme === "dark" ? <Sun aria-hidden strokeWidth={1.75} /> : <Moon aria-hidden strokeWidth={1.75} />}
      {theme === "dark" ? "Light theme" : "Dark theme"}
    </Button>
  );
}

const CURSOR_BRAND = { name: "Cursor Forum", source: "forum.cursor.com", url: "https://forum.cursor.com" };

function Attribution({ brand }: { brand: typeof CURSOR_BRAND }) {
  return <>Unofficial. Built on public forum data from{" "}
    <a className="underline hover:text-foreground" href={brand.url} target="_blank" rel="noreferrer">{brand.source}</a>.
  </>;
}

/** App frame: sidebar navigation, the main column, and the unofficial line. `live` lights the wordmark dot. */
export function Shell({
  children, live, brand = CURSOR_BRAND, showDesign = true, navigation = NAV,
}: { children: ReactNode; live?: boolean; brand?: typeof CURSOR_BRAND; showDesign?: boolean; navigation?: NavItem[] }) {
  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <Wordmark live={live} name={brand.name} />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navigation.map((item) => (
                    <NavEntry key={item.path} item={item} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            {showDesign && <SidebarGroup className="mt-auto">
              <SidebarGroupLabel>Project</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <NavEntry item={DESIGN_NAV} />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>}
          </SidebarContent>
          <SidebarFooter className="gap-3 group-data-[collapsible=icon]:hidden">
            <ThemeToggle />
            <p className="px-2 pb-1 text-xs leading-relaxed text-muted-foreground">
              <Attribution brand={brand} />
            </p>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger aria-label="Open navigation" />
            <span className="text-sm tracking-[-0.01em]">
              {brand.name} <span className="font-bold">Pulse</span>
            </span>
          </header>
          <main id="main" className="mx-auto w-full max-w-6xl px-5 py-8 md:px-10 md:py-12">
            {children}
          </main>
          {/* The sidebar (and its unofficial line) is a drawer on phones, so the line repeats here. */}
          <footer className="border-t px-5 py-6 text-xs leading-relaxed text-muted-foreground md:hidden">
            <Attribution brand={brand} />
          </footer>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
