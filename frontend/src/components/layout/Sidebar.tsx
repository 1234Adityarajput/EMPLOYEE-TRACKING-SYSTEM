"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  LogIn,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { SIDEBAR_NAV_ITEMS, type NavItem } from "@/lib/navigation";
import { useSystemTelemetry } from "@/components/layout/AppShell";

interface SidebarProps {
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
}

const SECTION_LABELS: Record<NavItem["section"], string> = {
  operations: "Workforce Operations",
  analytics: "Productivity & Reports",
  system: "Administration & Policy",
  foundation: "Platform & Agent Bridge",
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
  const { currentUser, isDemoMode, openAuthModal } = useSystemTelemetry();

  const groupedSections = useMemo(
    () =>
      SECTION_ORDER.map((section) => ({
        section,
        label: SECTION_LABELS[section],
        items: SIDEBAR_NAV_ITEMS.filter((item) => item.section === section),
      })),
    []
  );

  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});

  const toggleSection = (section: NavItem["section"]) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  const userInitials = currentUser?.full_name
    ? currentUser.full_name
        .split(" ")
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "AD";

  return (
    <>
      {open ? (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-[#352C28]/45 backdrop-blur-[2px] lg:hidden"
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#5C4941] bg-[#493A34] text-[#FAF7F2] transition-all duration-200 lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "lg:w-[76px]" : "lg:w-[264px]"} w-[264px]`}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#5C4941] px-4">
          <Link
            href="/"
            onClick={onClose}
            className="flex min-w-0 items-center gap-3"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#B88B72]/50 bg-[#5A4840] text-xs font-bold tracking-tight text-[#F5EFE6] shadow-sm">
              W3
            </div>
            {!collapsed ? (
              <div className="truncate">
                <div className="font-heading text-sm font-semibold tracking-tight text-[#FAF7F2]">
                  Workforce360
                </div>
                <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#D5B9A9]">
                  Champagne Royale
                </div>
              </div>
            ) : null}
          </Link>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded-lg p-1.5 text-[#D5B9A9] transition-colors hover:bg-[#5A4840] hover:text-[#FAF7F2] lg:inline-flex"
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
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-[#D5B9A9] hover:bg-[#5A4840] hover:text-[#FAF7F2] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {groupedSections.map((group) => {
            const hasActiveChild = group.items.some((item) => {
              if (item.href === "/") return pathname === "/";
              const hasMoreSpecificMatch = SIDEBAR_NAV_ITEMS.some(
                (other) =>
                  other.href !== item.href &&
                  other.href.startsWith(`${item.href}/`) &&
                  (pathname === other.href || pathname.startsWith(`${other.href}/`))
              );
              return (
                pathname === item.href ||
                (pathname.startsWith(`${item.href}/`) && !hasMoreSpecificMatch)
              );
            });

            const isGroupCollapsed =
              !collapsed && Boolean(collapsedSections[group.section]) && !hasActiveChild;

            return (
              <div key={group.section}>
                {!collapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(group.section)}
                    className="mb-1.5 flex w-full items-center justify-between px-2.5 py-1 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-[#D5B9A9]/80 transition-colors hover:text-[#FAF7F2]"
                  >
                    <span>{group.label}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="h-3 w-3 opacity-70" />
                    ) : (
                      <ChevronDown className="h-3 w-3 opacity-70" />
                    )}
                  </button>
                ) : (
                  <div className="mx-2 my-2 h-px bg-[#5C4941]" />
                )}

                {!isGroupCollapsed ? (
                  <nav className="space-y-0.5">
                    {group.items.map((item) => {
                      const hasMoreSpecificMatch = SIDEBAR_NAV_ITEMS.some(
                        (other) =>
                          other.href !== item.href &&
                          other.href.startsWith(`${item.href}/`) &&
                          (pathname === other.href ||
                            pathname.startsWith(`${other.href}/`))
                      );
                      const isActive =
                        item.href === "/"
                          ? pathname === "/"
                          : pathname === item.href ||
                            (pathname.startsWith(`${item.href}/`) &&
                              !hasMoreSpecificMatch);

                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onClose}
                          title={collapsed ? item.label : undefined}
                          className={`group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-all ${
                            isActive
                              ? "border border-[#B88B72]/45 bg-[#5A4840] text-[#FAF7F2] shadow-xs"
                              : "border border-transparent text-[#E8D9C7]/85 hover:bg-[#5A4840]/60 hover:text-[#FAF7F2]"
                          } ${collapsed ? "justify-center px-2" : ""}`}
                        >
                          {isActive ? (
                            <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#B88B72]" />
                          ) : null}
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors ${
                              isActive
                                ? "text-[#B88B72]"
                                : "text-[#D5B9A9]/80 group-hover:text-[#C99591]"
                            }`}
                          />
                          {!collapsed ? (
                            <span className="truncate">{item.label}</span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </nav>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* User Profile & Platform Footer */}
        <div className="shrink-0 border-t border-[#5C4941] p-3">
          {!collapsed ? (
            <div className="rounded-xl border border-[#5C4941] bg-[#3E302B] p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#B88B72]/50 bg-[#5A4840] text-[11px] font-semibold text-[#FAF7F2]">
                  {userInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#FAF7F2]">
                    {currentUser ? currentUser.full_name : "Executive Console"}
                  </div>
                  <div className="truncate text-[10px] text-[#D5B9A9]">
                    {currentUser
                      ? `${currentUser.role.replace(/_/g, " ")}`
                      : isDemoMode
                        ? "Demo Preview Session"
                        : "Authentication Required"}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                    currentUser
                      ? "bg-[#54856D]/25 text-[#CFE3D7] border border-[#54856D]/45"
                      : "bg-[#C99591]/20 text-[#F5EFE6] border border-[#C99591]/35"
                  }`}
                >
                  {currentUser ? "Live" : "Guest"}
                </span>
              </div>

              {!currentUser ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#C99591] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#B98283]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In to Backend</span>
                </button>
              ) : (
                <div className="mt-2 flex items-center justify-between border-t border-[#5C4941] pt-2 text-[10px] text-[#D5B9A9]">
                  <span>Enterprise Suite v1.0</span>
                  <span className="font-mono text-[#B88B72]">TLS + JWT</span>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={currentUser ? undefined : openAuthModal}
              title={
                currentUser
                  ? `${currentUser.full_name} (${currentUser.role})`
                  : "Sign In to Backend"
              }
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#B88B72]/50 bg-[#5A4840] text-xs font-semibold text-[#FAF7F2]"
            >
              {userInitials}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
