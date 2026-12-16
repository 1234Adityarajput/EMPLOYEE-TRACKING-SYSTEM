"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  KeyRound,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  UserCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { DEMO_APP_USAGE, DEMO_EMPLOYEES } from "@/lib/demo-data";
import { getRouteMeta, SIDEBAR_NAV_ITEMS } from "@/lib/navigation";
import type { HealthResponse, ProbeResult, UserRead } from "@/types/api";
import type { NotificationItem } from "@/types/dashboard";

interface TopbarProps {
  onMenuClick: () => void;
  healthProbe: ProbeResult<HealthResponse> | null;
  loading: boolean;
  onRefresh: () => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  currentUser: UserRead | null;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export function Topbar({
  onMenuClick,
  healthProbe,
  loading,
  onRefresh,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  currentUser,
  onOpenAuthModal,
  onSignOut,
}: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const routeMeta = getRouteMeta(pathname);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const formattedDate = useMemo(() => {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date());
  }, []);

  // Close popovers on outside click or Escape key
  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { pages: [], employees: [], apps: [] };

    return {
      pages: SIDEBAR_NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
      ).slice(0, 4),
      employees: DEMO_EMPLOYEES.filter(
        (emp) =>
          emp.name.toLowerCase().includes(q) ||
          emp.employeeCode.toLowerCase().includes(q) ||
          emp.department.toLowerCase().includes(q)
      ).slice(0, 4),
      apps: DEMO_APP_USAGE.filter((app) =>
        app.appName.toLowerCase().includes(q)
      ).slice(0, 3),
    };
  }, [searchQuery]);

  const hasResults =
    searchResults.pages.length > 0 ||
    searchResults.employees.length > 0 ||
    searchResults.apps.length > 0;

  const unreadCount = notifications.filter((n) => !n.read).length;
  const apiOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 bg-[#0b0b0e]/95 px-4 backdrop-blur-sm lg:px-7">
      {/* Left: Mobile Trigger + Title & Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-md border border-zinc-800 p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <div className="text-[11px] font-medium text-zinc-500">
            {routeMeta.breadcrumb}
          </div>
          <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
            {routeMeta.label}
          </h1>
        </div>
      </div>

      {/* Right: Global Search, Date, Backend Status, Notifications, Profile */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Global Search */}
        <div ref={searchRef} className="relative hidden md:block">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search employees, pages, apps..."
            aria-label="Global search"
            className="h-8.5 w-56 rounded-md border border-zinc-800 bg-zinc-950/90 pl-8 pr-3 text-xs text-zinc-200 placeholder:text-zinc-500 focus:w-72 focus:border-violet-500/60 focus:outline-none transition-all"
          />

          {searchOpen && searchQuery.trim().length > 0 ? (
            <div className="absolute right-0 mt-2 w-80 rounded-lg border border-zinc-800 bg-[#111114] p-2 shadow-2xl">
              {!hasResults ? (
                <div className="px-3 py-4 text-center text-xs text-zinc-500">
                  No matches found for &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {searchResults.pages.length > 0 ? (
                    <div>
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Pages
                      </div>
                      {searchResults.pages.map((page) => (
                        <button
                          key={page.href}
                          type="button"
                          onClick={() => {
                            router.push(page.href);
                            setSearchOpen(false);
                            setSearchQuery("");
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-zinc-200 hover:bg-zinc-900"
                        >
                          <span>{page.label}</span>
                          <span className="text-[10px] text-zinc-500">
                            {page.href}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.employees.length > 0 ? (
                    <div>
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        <span>Employees</span>
                        <span className="text-amber-400">DEMO</span>
                      </div>
                      {searchResults.employees.map((emp) => (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            router.push(`/employees?q=${encodeURIComponent(emp.name)}`);
                            setSearchOpen(false);
                            setSearchQuery("");
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-zinc-200 hover:bg-zinc-900"
                        >
                          <span>{emp.name}</span>
                          <span className="font-mono text-[10px] text-zinc-400">
                            {emp.employeeCode} · {emp.department}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.apps.length > 0 ? (
                    <div>
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        <span>Applications</span>
                        <span className="text-amber-400">DEMO</span>
                      </div>
                      {searchResults.apps.map((app) => (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => {
                            router.push("/app-usage");
                            setSearchOpen(false);
                            setSearchQuery("");
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-zinc-200 hover:bg-zinc-900"
                        >
                          <span>{app.appName}</span>
                          <span className="text-[10px] text-zinc-400">
                            {app.classification}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Date Display */}
        <div className="hidden items-center gap-1.5 rounded-md border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5 text-xs text-zinc-400 xl:flex">
          <Calendar className="h-3.5 w-3.5 text-zinc-500" />
          <span>{formattedDate}</span>
        </div>

        {/* Live Backend Status Pill */}
        <Link
          href="/connectivity"
          className="hidden sm:inline-flex"
          title="Inspect live FastAPI & PostgreSQL health"
        >
          <Badge
            variant={!healthProbe ? "neutral" : apiOnline ? "emerald" : "rose"}
            dot
          >
            {!healthProbe
              ? "API..."
              : apiOnline
                ? dbReady
                  ? `API + DB (${healthProbe.latencyMs}ms)`
                  : `API Up · DB Off`
                : "API Offline"}
          </Badge>
        </Link>

        {/* Notifications Dropdown */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            className="relative rounded-md border border-zinc-800 bg-zinc-900/90 p-2 text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-800"
            aria-label="Toggle notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-semibold text-white">
                {unreadCount}
              </span>
            ) : null}
          </button>

          {notifOpen ? (
            <div className="absolute right-0 mt-2 w-80 rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl">
              <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-100">
                    Notifications
                  </span>
                  <Badge variant="amber">DEMO</Badge>
                </div>
                <button
                  type="button"
                  onClick={onMarkAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-[11px] text-violet-400 hover:text-violet-300"
                >
                  <Check className="h-3 w-3" />
                  <span>Mark all read</span>
                </button>
              </div>

              <div className="max-h-72 divide-y divide-zinc-800/70 overflow-y-auto">
                {notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onMarkNotificationRead(item.id);
                      setNotifOpen(false);
                      router.push(item.targetHref);
                    }}
                    className={`w-full px-3.5 py-2.5 text-left transition-colors hover:bg-zinc-900/70 ${
                      !item.read ? "bg-violet-500/5" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-100">
                        {item.title}
                      </span>
                      {!item.read ? (
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {item.description}
                    </p>
                    <span className="mt-1 block text-[10px] text-zinc-500">
                      {item.timestampLabel}
                    </span>
                  </button>
                ))}
              </div>

              <div className="border-t border-zinc-800 px-3.5 py-2 text-center">
                <Link
                  href="/alerts"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs font-medium text-violet-400 hover:text-violet-300"
                >
                  View all alerts
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        {/* Admin Profile Dropdown */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            className="inline-flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 text-xs text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800"
            aria-label="Open admin profile menu"
          >
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-600/25 text-[10px] font-semibold text-violet-300">
              {currentUser
                ? currentUser.full_name
                    .split(" ")
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()
                : "AD"}
            </div>
            <span className="hidden font-medium sm:inline">
              {currentUser ? currentUser.full_name.split(" ")[0] : "Admin"}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
          </button>

          {profileOpen ? (
            <div className="absolute right-0 mt-2 w-64 rounded-lg border border-zinc-800 bg-[#111114] p-1.5 shadow-2xl">
              <div className="border-b border-zinc-800 px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <UserCircle2 className="h-4 w-4 text-violet-400" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-zinc-100">
                      {currentUser ? currentUser.full_name : "Unauthenticated Session"}
                    </div>
                    <div className="truncate text-[11px] text-zinc-500">
                      {currentUser
                        ? `${currentUser.email} (${currentUser.role})`
                        : "Sign in to edit PostgreSQL records"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="py-1 text-xs">
                {currentUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      setProfileOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-rose-300 hover:bg-zinc-900"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenAuthModal();
                    }}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-violet-300 hover:bg-zinc-900"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Sign In / Admin Setup</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onRefresh();
                    setProfileOpen(false);
                  }}
                  disabled={loading}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-zinc-300 hover:bg-zinc-900"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  <span>Probe Backend API</span>
                </button>
                <Link
                  href="/settings"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-900"
                >
                  <Settings className="h-3.5 w-3.5 text-zinc-400" />
                  <span>Workspace Settings</span>
                </Link>
                <Link
                  href="/security"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-900"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Security Posture</span>
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
