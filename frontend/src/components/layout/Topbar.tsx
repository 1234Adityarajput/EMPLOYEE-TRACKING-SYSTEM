"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  FolderKanban,
  KeyRound,
  Laptop,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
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
  isDemoMode?: boolean;
  wsNotifStatus?: "connected" | "reconnecting" | "offline";
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteNotification?: (id: string) => void;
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
  isDemoMode = false,
  wsNotifStatus = "offline",
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onDeleteNotification,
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
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E9DED2] bg-[#FAF7F2]/95 px-4 backdrop-blur-sm lg:px-7">
      {/* Left: Mobile Trigger + Title & Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-[10px] border border-[#E9DED2] bg-white p-1.5 text-[#776B63] hover:bg-[#E8D9C7]/45 hover:text-[#352C28] lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#776B63]">
            {routeMeta.breadcrumb}
          </div>
          <h1 className="font-heading truncate text-sm font-semibold tracking-tight text-[#352C28] sm:text-base">
            {routeMeta.label}
          </h1>
        </div>
      </div>

      {/* Right: Global Search, Date, Backend Status, Notifications, Profile */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Global Search */}
        <div ref={searchRef} className="relative hidden md:block">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A59A91]" />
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
            className="h-9 w-56 rounded-[10px] border border-[#E9DED2] bg-white pl-8.5 pr-3 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:w-72 focus:border-[#D5B9A9] focus:outline-none transition-all"
          />

          {searchOpen && searchQuery.trim().length > 0 ? (
            <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-2 shadow-[0_16px_40px_-14px_rgba(73,58,52,0.2)]">
              {!hasResults ? (
                <div className="px-3 py-4 text-center text-xs text-[#776B63]">
                  No matches found for &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {searchResults.pages.length > 0 ? (
                    <div>
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#A59A91]">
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
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[#352C28] hover:bg-[#E8D9C7]/60"
                        >
                          <span>{page.label}</span>
                          <span className="text-[10px] text-[#776B63]">
                            {page.href}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.employees.length > 0 ? (
                    <div>
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#A59A91]">
                        <span>Employees</span>
                        <span className="text-[#C59653]">DEMO</span>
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
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[#352C28] hover:bg-[#E8D9C7]/60"
                        >
                          <span>{emp.name}</span>
                          <span className="font-mono text-[10px] text-[#776B63]">
                            {emp.employeeCode} · {emp.department}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.apps.length > 0 ? (
                    <div>
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#A59A91]">
                        <span>Applications</span>
                        <span className="text-[#C59653]">DEMO</span>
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
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[#352C28] hover:bg-[#E8D9C7]/60"
                        >
                          <span>{app.appName}</span>
                          <span className="text-[10px] text-[#776B63]">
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
        <div className="hidden items-center gap-1.5 rounded-[10px] border border-[#E9DED2] bg-white px-3 py-1.5 text-xs text-[#776B63] xl:flex">
          <Calendar className="h-3.5 w-3.5 text-[#A89789]" />
          <span>{formattedDate}</span>
        </div>

        {/* Help Center Link */}
        <Link
          href="/connectivity"
          title="Platform Help & API Diagnostics"
          aria-label="Platform Help & API Diagnostics"
          className="hidden h-9 w-9 items-center justify-center rounded-[10px] border border-[#E9DED2] bg-white text-[#776B63] transition-colors hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/45 hover:text-[#352C28] sm:inline-flex"
        >
          <span className="text-xs font-semibold">?</span>
        </Link>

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
            className="relative rounded-[10px] border border-[#E9DED2] bg-white p-2 text-[#776B63] transition-colors hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/45 hover:text-[#352C28]"
            aria-label="Toggle notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C99591] px-1 text-[10px] font-semibold text-white">
                {unreadCount}
              </span>
            ) : null}
          </button>

          {notifOpen ? (
            <div className="absolute right-0 mt-2 w-96 rounded-2xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_20px_50px_-14px_rgba(73,58,52,0.22)]">
              <div className="flex items-center justify-between border-b border-[#E9DED2] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-heading text-xs font-semibold text-[#352C28]">
                    Notification Center
                  </span>
                  {isDemoMode ? (
                    <Badge variant="amber">DEMO</Badge>
                  ) : currentUser ? (
                    <Badge
                      variant={
                        wsNotifStatus === "connected" ? "emerald" : "purple"
                      }
                    >
                      {wsNotifStatus === "connected" ? "LIVE WS" : "LIVE SYNC"}
                    </Badge>
                  ) : (
                    <Badge variant="neutral">SIGN IN</Badge>
                  )}
                </div>
                {notifications.length > 0 ? (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B88B72] hover:text-[#493A34]"
                  >
                    <Check className="h-3 w-3" />
                    <span>Mark all read</span>
                  </button>
                ) : null}
              </div>

              <div className="max-h-80 divide-y divide-[#E9DED2]/70 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-[#776B63]">
                    {currentUser
                      ? "No notifications yet. Real-time events appear here."
                      : "Sign in or enable Demo Mode to view notifications."}
                  </div>
                ) : (
                  notifications.map((item) => {
                    const cat = item.category || "";
                    const IconComp = cat.includes("task") || cat.includes("project")
                      ? FolderKanban
                      : cat.includes("leave") || cat.includes("shift") || cat.includes("attendance") || cat.includes("late") || cat.includes("correction")
                        ? Clock
                        : cat.includes("agent") || cat.includes("device") || cat.includes("screenshot")
                          ? Laptop
                          : AlertTriangle;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[#E8D9C7]/45 ${
                          !item.read ? "bg-[#C99591]/10" : ""
                        }`}
                      >
                        <IconComp
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            item.severity === "critical"
                              ? "text-[#BB6666]"
                              : item.severity === "warning"
                                ? "text-[#C59653]"
                                : "text-[#B88B72]"
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onMarkNotificationRead(item.id);
                            setNotifOpen(false);
                            router.push(item.targetHref);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="truncate text-xs font-medium text-[#352C28]">
                              {item.title}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                  item.severity === "critical"
                                    ? "bg-[#BB6666]/15 text-[#9E4E4E]"
                                    : item.severity === "warning"
                                      ? "bg-[#C59653]/15 text-[#9C7234]"
                                      : "bg-[#B88B72]/15 text-[#8A614A]"
                                }`}
                              >
                                {item.severity}
                              </span>
                              {!item.read ? (
                                <span className="h-1.5 w-1.5 rounded-full bg-[#C99591]" />
                              ) : null}
                            </div>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-[#776B63]">
                            {item.description}
                          </p>
                          <span className="mt-1 block text-[10px] text-[#A59A91]">
                            {item.timestampLabel}
                          </span>
                        </button>
                        {onDeleteNotification && !item.isMandatory ? (
                          <button
                            type="button"
                            onClick={() => onDeleteNotification(item.id)}
                            className="mt-0.5 rounded p-1 text-[#A59A91] hover:bg-[#E8D9C7]/60 hover:text-[#BB6666]"
                            title="Delete notification"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[#E9DED2] px-3.5 py-2.5 text-xs">
                <Link
                  href="/notifications"
                  onClick={() => setNotifOpen(false)}
                  className="font-medium text-[#B88B72] hover:text-[#493A34]"
                >
                  View all notifications →
                </Link>
                <div className="flex items-center gap-3">
                  <Link
                    href="/alerts"
                    onClick={() => setNotifOpen(false)}
                    className="text-[#776B63] hover:text-[#352C28]"
                  >
                    Alerts
                  </Link>
                  <Link
                    href="/notifications/preferences"
                    onClick={() => setNotifOpen(false)}
                    className="text-[#776B63] hover:text-[#352C28]"
                  >
                    Preferences
                  </Link>
                </div>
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
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28] transition-colors hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/40"
            aria-label="Open admin profile menu"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#C99591]/25 text-[10px] font-semibold text-[#493A34]">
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
            <ChevronDown className="h-3.5 w-3.5 text-[#776B63]" />
          </button>

          {profileOpen ? (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#E9DED2] bg-[#FAF7F2] p-1.5 shadow-[0_20px_50px_-14px_rgba(73,58,52,0.22)]">
              <div className="border-b border-[#E9DED2] px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <UserCircle2 className="h-4 w-4 text-[#B88B72]" />
                  <div className="min-w-0">
                    <div className="truncate font-heading text-xs font-semibold text-[#352C28]">
                      {currentUser ? currentUser.full_name : "Unauthenticated Session"}
                    </div>
                    <div className="truncate text-[11px] text-[#A59A91]">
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
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-[#BB6666] hover:bg-[#E8D9C7]/50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded px-2.5 py-1.5 text-[#B88B72] hover:bg-[#E8D9C7]/50"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Login Page</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onOpenAuthModal();
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-[#352C28] hover:bg-[#E8D9C7]/50"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#776B63]" />
                      <span>Quick Sign In Modal</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onRefresh();
                    setProfileOpen(false);
                  }}
                  disabled={loading}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-[#352C28] hover:bg-[#E8D9C7]/50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  <span>Probe Backend API</span>
                </button>
                <Link
                  href="/settings"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded px-2.5 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/50"
                >
                  <Settings className="h-3.5 w-3.5 text-[#776B63]" />
                  <span>Workspace Settings</span>
                </Link>
                <Link
                  href="/security"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded px-2.5 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/50"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#54856D]" />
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
