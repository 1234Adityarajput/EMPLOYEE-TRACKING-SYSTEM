"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { SIDEBAR_NAV_ITEMS, type NavItem } from "@/lib/navigation";

interface SidebarProps {
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
}

const SECTION_LABELS: Record<NavItem["section"], string> = {
  operations: "Workforce Ops",
  analytics: "Telemetry & Delivery",
  system: "Administration",
  foundation: "Platform Foundation",
};

const SECTION_ORDER: NavItem["section"][] = [
  "operations",
  "analytics",
  "system",
  "foundation",
];

export function Sidebar({
  open,
  collapsed,
  onClose,
  onToggleCollapse,
}: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-zinc-800/90 bg-[#0b0b0e] transition-all duration-200 lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "lg:w-[70px]" : "w-64"}`}
      >
        {/* Brand Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800/90 px-3.5">
          <Link
            href="/"
            onClick={onClose}
            className="flex min-w-0 items-center gap-2.5"
            title="Workforce360"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-violet-500/40 bg-violet-500/15 text-xs font-bold tracking-tight text-violet-300">
              W3
            </div>
            {!collapsed ? (
              <div className="truncate">
                <div className="text-sm font-semibold tracking-tight text-zinc-100">
                  Workforce360
                </div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Enterprise WFH Ops
                </div>
              </div>
            ) : null}
          </Link>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-200 lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3.5">
          {SECTION_ORDER.map((section) => {
            const items = SIDEBAR_NAV_ITEMS.filter(
              (item) => item.section === section
            );
            return (
              <div key={section}>
                {!collapsed ? (
                  <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {SECTION_LABELS[section]}
                  </div>
                ) : (
                  <div className="mx-2 my-1.5 h-px bg-zinc-800/80" />
                )}

                <nav className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const bestHref =
                      SIDEBAR_NAV_ITEMS.filter((nav) =>
                        nav.href === "/"
                          ? pathname === "/"
                          : pathname === nav.href || pathname.startsWith(`${nav.href}/`)
                      ).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? "/";
                    const isActive = item.href === bestHref;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onClose}
                        title={collapsed ? item.label : undefined}
                        className={`group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
                          collapsed ? "justify-center px-0" : ""
                        } ${
                          isActive
                            ? "border border-violet-500/30 bg-violet-500/10 text-zinc-100"
                            : "border border-transparent text-zinc-400 hover:bg-zinc-900/90 hover:text-zinc-200"
                        }`}
                      >
                        {isActive && !collapsed ? (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-violet-400" />
                        ) : null}
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            isActive
                              ? "text-violet-400"
                              : "text-zinc-500 group-hover:text-zinc-300"
                          }`}
                        />
                        {!collapsed ? (
                          <span className="truncate">{item.label}</span>
                        ) : null}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            );
          })}
        </div>

        {/* Footer Version Badge */}
        {!collapsed ? (
          <div className="shrink-0 border-t border-zinc-800/80 p-3">
            <div className="rounded-md border border-zinc-800/90 bg-zinc-950/90 px-3 py-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-zinc-300">Admin Console</span>
                <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  Phase 2
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-zinc-500">
                FastAPI foundation connected · Demo workforce telemetry active.
              </p>
            </div>
          </div>
        ) : null}
      </aside>
    </>
  );
}
