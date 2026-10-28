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
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useTheme } from "@/lib/theme";
import { LiveDot } from "@/ui/LiveDot";
import { DESIGN_NAV, NAV, type NavItem } from "./nav";

function Wordmark({ live }: { live?: boolean }) {
  return (
    <span className="flex items-center gap-2 px-2 py-1.5">
      <LiveDot fresh={!!live} label={live ? "Data is fresh" : "Data is not fresh"} />
      <span className="text-[0.9375rem] font-medium tracking-[-0.01em] text-sidebar-foreground">Pulse</span>
      <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">forum.cursor.com</span>
    </span>
  );
}

function NavEntry({ item }: { item: NavItem }) {
  const { pathname } = useLocation();
  const active = item.path === "/" ? pathname === "/" : pathname.startsWith(item.path);
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
        <NavLink to={item.path} end={item.path === "/"}>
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

/** App frame: sidebar navigation, the main column, and the unofficial line. `live` lights the wordmark dot. */
export function Shell({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <Wordmark live={live} />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {NAV.map((item) => (
                    <NavEntry key={item.path} item={item} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup className="mt-auto">
              <SidebarGroupLabel>Project</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <NavEntry item={DESIGN_NAV} />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="gap-3 group-data-[collapsible=icon]:hidden">
            <ThemeToggle />
            <p className="px-2 pb-1 text-xs leading-relaxed text-muted-foreground">
              Unofficial. Built on public forum data from{" "}
              <a className="underline hover:text-sidebar-foreground" href="https://forum.cursor.com" target="_blank" rel="noreferrer">
                forum.cursor.com
              </a>
              . Not affiliated with Cursor.
            </p>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger aria-label="Open navigation" />
            <span className="text-sm font-semibold">Pulse</span>
          </header>
          <main id="main" className="mx-auto w-full max-w-6xl px-5 py-8 md:px-10 md:py-12">
            {children}
          </main>
          {/* The sidebar (and its unofficial line) is a drawer on phones, so the line repeats here. */}
          <footer className="border-t px-5 py-6 text-xs leading-relaxed text-muted-foreground md:hidden">
            Unofficial. Built on public forum data from{" "}
            <a className="underline hover:text-foreground" href="https://forum.cursor.com" target="_blank" rel="noreferrer">
              forum.cursor.com
            </a>
            . Not affiliated with Cursor.
          </footer>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
