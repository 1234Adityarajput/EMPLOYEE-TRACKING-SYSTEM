"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Edit3,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import { phase12Service } from "@/lib/phase12-service";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  NotificationDashboardAnalytics,
  NotificationDeliveryRead,
  NotificationRead12,
  NotificationTemplateRead,
} from "@/types/phase12";

export default function NotificationsDashboardPage() {
  const {
    healthProbe,
    authToken,
    currentUser,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoDepartments,
    demoEmployees,
    notifications: appNotifs,
    wsNotifStatus,
    refreshNotifications,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<"overview" | "templates" | "deliveries">("overview");
  const [dateRange, setDateRange] = useState("30d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [empFilter, setEmpFilter] = useState("");
  const [readFilter, setReadFilter] = useState<"" | "true" | "false">("");
  const [page, setPage] = useState(1);

  const [analytics, setAnalytics] = useState<NotificationDashboardAnalytics | null>(null);
  const [liveNotifs, setLiveNotifs] = useState<NotificationRead12[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplateRead[]>([]);
  const [deliveries, setDeliveries] = useState<NotificationDeliveryRead[]>([]);
  const [loading, setLoading] = useState(false);

  // Template edit modal
  const [editingTpl, setEditingTpl] = useState<NotificationTemplateRead | null>(null);
  const [tplSubj, setTplSubj] = useState("");
  const [tplHtml, setTplHtml] = useState("");
  const [tplText, setTplText] = useState("");
  const [tplActive, setTplActive] = useState(true);
  const [savingTpl, setSavingTpl] = useState(false);

  // Test email form
  const [testEmail, setTestEmail] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);
  const isPrivileged = currentUser?.role === "admin" || currentUser?.role === "manager";

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [anRes, listRes, deptRes, empRes, tplRes, delRes] = await Promise.all([
        phase12Service.getAnalytics(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? customStart : undefined,
          end_date: dateRange === "custom" ? customEnd : undefined,
          department_id: deptFilter || undefined,
          employee_id: empFilter || undefined,
        }),
        phase12Service.listNotifications(authToken, {
          scope_mode: isPrivileged ? "scoped" : "personal",
          date_range: dateRange,
          start_date: dateRange === "custom" ? customStart : undefined,
          end_date: dateRange === "custom" ? customEnd : undefined,
          priority: priorityFilter || undefined,
          category: categoryFilter || undefined,
          department_id: deptFilter || undefined,
          employee_id: empFilter || undefined,
          is_read: readFilter === "" ? "" : readFilter === "true",
          page,
          page_size: 15,
        }),
        employeeApi.listDepartments(authToken, { page_size: 100 }).catch(() => ({ items: [] })),
        employeeApi.listEmployees(authToken, { page_size: 100 }).catch(() => ({ items: [] })),
        isPrivileged ? phase12Service.listTemplates(authToken).catch(() => []) : Promise.resolve([]),
        phase12Service.listDeliveryHistory(authToken).catch(() => []),
      ]);
      setAnalytics(anRes);
      setLiveNotifs(listRes.items);
      setTotal(listRes.total);
      setTotalPages(listRes.total_pages);
      setDepartments(deptRes.items);
      setEmployees(empRes.items);
      setTemplates(tplRes);
      setDeliveries(delRes);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load notifications",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    backendOnline,
    dbReady,
    isPrivileged,
    dateRange,
    customStart,
    customEnd,
    priorityFilter,
    categoryFilter,
    deptFilter,
    empFilter,
    readFilter,
    page,
    pushToast,
  ]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLive();
    }
  }, [canUseLiveApi, isDemoMode, fetchLive]);

  async function handleMarkRead(id: string) {
    if (!authToken) return;
    try {
      await phase12Service.markRead(authToken, id);
      await Promise.all([fetchLive(), refreshNotifications()]);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Action failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function handleMarkAllRead() {
    if (!authToken) return;
    await phase12Service.markAllRead(authToken);
    pushToast({ type: "success", title: "All notifications marked read" });
    await Promise.all([fetchLive(), refreshNotifications()]);
  }

  async function handleDelete(id: string) {
    if (!authToken) return;
    try {
      await phase12Service.deleteNotification(authToken, id);
      pushToast({ type: "success", title: "Notification deleted" });
      await Promise.all([fetchLive(), refreshNotifications()]);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Cannot delete notification",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !editingTpl) return;
    setSavingTpl(true);
    try {
      await phase12Service.updateTemplate(authToken, editingTpl.id, {
        subject_template: tplSubj,
        html_body_template: tplHtml,
        text_body_template: tplText,
        is_active: tplActive,
      });
      pushToast({ type: "success", title: "Email template updated" });
      setEditingTpl(null);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save template",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleSendTestEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !testEmail.trim()) return;
    setSendingTest(true);
    try {
      const res = await phase12Service.sendTestEmail(authToken, testEmail.trim());
      pushToast({
        type: res.delivery.status === "delivered" ? "success" : "info",
        title: `Email status: ${res.delivery.status}`,
        message: res.delivery.last_error || res.delivery.provider_response || undefined,
      });
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Test email failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSendingTest(false);
    }
  }

  async function handleRetryDelivery(id: string) {
    if (!authToken) return;
    try {
      const res = await phase12Service.retryDelivery(authToken, id);
      pushToast({
        type: res.status === "delivered" ? "success" : "info",
        title: `Retry status: ${res.status}`,
        message: res.last_error || undefined,
      });
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Retry failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  const depts = isDemoMode ? demoDepartments : departments;
  const emps = isDemoMode ? demoEmployees : employees;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
              Notifications & Real-Time Communication
            </h1>
            <Badge
              variant={
                isDemoMode
                  ? "amber"
                  : canUseLiveApi
                    ? wsNotifStatus === "connected"
                      ? "emerald"
                      : "purple"
                    : "neutral"
              }
              dot
            >
              {isDemoMode
                ? "DEMO MODE"
                : canUseLiveApi
                  ? wsNotifStatus === "connected"
                    ? "WebSocket Live"
                    : "PostgreSQL Live"
                  : "Sign-In Required"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            Centralized notification KPIs, real-time analytics, email templates,
            and SMTP delivery history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/alerts"
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Alert Management
          </Link>
          <Link
            href="/notifications/history"
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Notification History
          </Link>
          <Link
            href="/notifications/preferences"
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Preferences
          </Link>
          {canUseLiveApi && !isDemoMode ? (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark All Read</span>
            </button>
          ) : null}
        </div>
      </div>

      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-amber-500/30 bg-amber-500/5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-3">
              <WifiOff className="mt-0.5 h-5 w-5 text-amber-400" />
              <div>
                <div className="font-semibold text-zinc-100">
                  Connect to FastAPI + PostgreSQL for Live Notifications
                </div>
                <p className="mt-1 text-zinc-400">
                  Real notifications, WebSocket streaming, and SMTP email delivery logs
                  require an authenticated session.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {backendOnline && dbReady ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 font-medium text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 font-medium text-amber-200"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* 6 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Notifications</span>
            <Bell className="h-4 w-4 text-zinc-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-50">
            {isDemoMode ? appNotifs.length : (analytics?.total_notifications ?? 0)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Unread</span>
            <Bell className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-violet-300">
            {isDemoMode
              ? appNotifs.filter((n) => !n.read).length
              : (analytics?.unread_notifications ?? 0)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Critical Alerts</span>
            <ShieldAlert className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-rose-400">
            {isDemoMode
              ? appNotifs.filter((n) => n.severity === "critical").length
              : (analytics?.critical_alerts ?? 0)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Pending Alerts</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-400">
            {analytics?.pending_alerts ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Resolved Alerts</span>
            <Check className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-emerald-400">
            {analytics?.resolved_alerts ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Delivered Today</span>
            <Mail className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-50">
            {analytics?.notifications_delivered_today ?? 0}
          </div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-3 text-xs">
        {(
          [
            ["overview", "Dashboard & Inbox"],
            ["templates", "Email Templates"],
            ["deliveries", "Email Delivery History"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-md border px-3.5 py-2 font-medium ${
              tab === k
                ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-6">
          {/* Analytics Row */}
          {analytics && !isDemoMode ? (
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-4 text-xs">
                <div className="mb-3 font-semibold text-zinc-200">
                  Daily Notification & Alert Volume
                </div>
                <div className="space-y-1.5">
                  {analytics.daily_trends.slice(-7).map((pt) => (
                    <div key={pt.date} className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px] text-zinc-400">
                        <span>{pt.label}</span>
                        <span>
                          {pt.notifications} notif · {pt.alerts} alerts
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-900">
                        <div
                          className="h-full rounded-full bg-violet-500"
                          style={{
                            width: `${Math.min(100, (pt.notifications + pt.alerts) * 12)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-4 text-xs">
                <div className="mb-3 font-semibold text-zinc-200">
                  Severity & Department Breakdown
                </div>
                <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                  {analytics.priority_distribution.map((p) => (
                    <div
                      key={p.priority}
                      className="rounded border border-zinc-800 bg-zinc-950/60 p-2"
                    >
                      <div className="text-[10px] uppercase text-zinc-500">
                        {p.priority}
                      </div>
                      <div className="mt-1 font-mono text-base font-semibold text-zinc-100">
                        {p.count}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  {analytics.department_distribution.slice(0, 4).map((d) => (
                    <div
                      key={d.department}
                      className="flex justify-between rounded border border-zinc-800/70 bg-zinc-950/60 px-2.5 py-1"
                    >
                      <span className="text-zinc-300">{d.department}</span>
                      <span className="font-mono text-amber-300">{d.count}</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-4 text-xs">
                <div className="mb-3 font-semibold text-zinc-200">
                  Frequent Alert & Notification Types
                </div>
                <div className="space-y-1.5">
                  {(analytics.frequent_alert_types.length > 0
                    ? analytics.frequent_alert_types
                    : analytics.category_distribution
                  )
                    .slice(0, 6)
                    .map((c) => (
                      <div
                        key={c.category}
                        className="flex justify-between rounded border border-zinc-800/70 bg-zinc-950/60 px-2.5 py-1"
                      >
                        <span className="truncate text-zinc-300">
                          {c.category.replace(/_/g, " ")}
                        </span>
                        <span className="font-mono text-emerald-400">{c.count}</span>
                      </div>
                    ))}
                </div>
              </Card>
            </div>
          ) : null}

          {/* Filters & Inbox */}
          <Card>
            <CardHeader
              title="Centralized Notification Feed"
              subtitle="Filter by timeframe, priority, category, department, employee, or read state."
            />
            <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/50 px-5 py-3 text-xs">
              <select
                value={dateRange}
                onChange={(e) => {
                  setDateRange(e.target.value);
                  setPage(1);
                }}
                className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
              >
                <option value="today">Today</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="custom">Custom Range</option>
              </select>
              {dateRange === "custom" ? (
                <>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-zinc-200"
                  />
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-zinc-200"
                  />
                </>
              ) : null}
              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
              >
                <option value="">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
              </select>
              <select
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
              >
                <option value="">All Departments</option>
                {depts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={empFilter}
                onChange={(e) => {
                  setEmpFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8.5 max-w-[180px] rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
              >
                <option value="">All Employees</option>
                {emps.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name}
                  </option>
                ))}
              </select>
              <select
                value={readFilter}
                onChange={(e) => {
                  setReadFilter(e.target.value as "" | "true" | "false");
                  setPage(1);
                }}
                className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
              >
                <option value="">Read & Unread</option>
                <option value="false">Unread Only</option>
                <option value="true">Read Only</option>
              </select>
              <input
                type="text"
                placeholder="Category code..."
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-8.5 w-36 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
              />
            </div>

            <div className="divide-y divide-zinc-800/60">
              {loading ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  Loading notifications...
                </div>
              ) : isDemoMode ? (
                appNotifs.map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-zinc-100">{n.title}</span>
                        <Badge variant="amber">DEMO</Badge>
                      </div>
                      <p className="mt-0.5 text-zinc-400">{n.description}</p>
                    </div>
                    <Link href={n.targetHref} className="text-violet-400 hover:text-violet-300">
                      Open →
                    </Link>
                  </div>
                ))
              ) : liveNotifs.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  No notifications match the selected filters.
                </div>
              ) : (
                liveNotifs.map((n) => (
                  <div
                    key={n.id}
                    className={`flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs ${
                      !n.is_read ? "bg-violet-500/5" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-zinc-100">{n.title}</span>
                        <Badge
                          variant={
                            n.priority === "critical"
                              ? "rose"
                              : n.priority === "warning"
                                ? "amber"
                                : "purple"
                          }
                        >
                          {n.priority}
                        </Badge>
                        <Badge variant="neutral">{n.category.replace(/_/g, " ")}</Badge>
                        {n.is_mandatory ? <Badge variant="purple">MANDATORY</Badge> : null}
                        {!n.is_read ? <Badge variant="emerald">UNREAD</Badge> : null}
                      </div>
                      <p className="text-zinc-400">{n.message}</p>
                      <div className="font-mono text-[11px] text-zinc-500">
                        {new Date(n.created_at).toLocaleString()} ·{" "}
                        {n.employee_name || n.recipient_email || "System"} ·{" "}
                        {n.department_name || "Organization"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {n.action_url ? (
                        <Link
                          href={n.action_url}
                          onClick={() => {
                            if (!n.is_read && n.recipient_user_id === currentUser?.id) {
                              void handleMarkRead(n.id);
                            }
                          }}
                          className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-violet-300 hover:bg-zinc-900"
                        >
                          Open
                        </Link>
                      ) : null}
                      {!n.is_read && n.recipient_user_id === currentUser?.id ? (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-emerald-400 hover:bg-zinc-900"
                          title="Mark Read"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {!n.is_mandatory || currentUser?.role === "admin" ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(n.id)}
                          className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-rose-400 hover:bg-zinc-900"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>

            {!isDemoMode && total > 0 ? (
              <div className="flex items-center justify-between border-t border-zinc-800 px-5 py-3 text-xs text-zinc-400">
                <span>
                  {total} record(s) · Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      ) : tab === "templates" ? (
        <Card>
          <CardHeader
            title="HTML & Text Email Notification Templates"
            subtitle="Customize Workforce360 branded email templates for leave, attendance, task, and critical tracking events."
          />
          <div className="divide-y divide-zinc-800/60">
            {templates.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-zinc-100">{t.name}</span>
                    <Badge variant="neutral">{t.code}</Badge>
                    <Badge variant={t.is_active ? "emerald" : "neutral"}>
                      {t.is_active ? "Active" : "Disabled"}
                    </Badge>
                    {t.is_mandatory ? <Badge variant="purple">Mandatory</Badge> : null}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-400">
                    Subject: {t.subject_template}
                  </div>
                </div>
                {currentUser?.role === "admin" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTpl(t);
                      setTplSubj(t.subject_template);
                      setTplHtml(t.html_body_template);
                      setTplText(t.text_body_template);
                      setTplActive(t.is_active);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-zinc-200 hover:bg-zinc-900"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit Template</span>
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {currentUser?.role === "admin" ? (
            <Card className="p-4">
              <form
                onSubmit={(e) => void handleSendTestEmail(e)}
                className="flex flex-wrap items-center gap-3 text-xs"
              >
                <span className="font-semibold text-zinc-200">Verify SMTP Delivery:</span>
                <input
                  type="email"
                  required
                  placeholder="recipient@company.com"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  className="h-9 w-72 rounded-md border border-zinc-800 bg-zinc-950 px-3 text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={sendingTest}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 font-medium text-white hover:bg-violet-500 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingTest ? "Sending..." : "Send Test Email"}</span>
                </button>
              </form>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title="Delivery & Retry Audit History"
              subtitle="Honest delivery status across In-App, WebSocket, and configured SMTP email channels."
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                    <th className="px-5 py-3 font-medium">Channel</th>
                    <th className="px-4 py-3 font-medium">Recipient</th>
                    <th className="px-4 py-3 font-medium">Subject</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Attempts</th>
                    <th className="px-4 py-3 font-medium">Details / Error</th>
                    <th className="px-5 py-3 text-right font-medium">Retry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {deliveries.map((d) => (
                    <tr key={d.id} className="hover:bg-zinc-900/40">
                      <td className="px-5 py-3 uppercase text-zinc-300">{d.channel}</td>
                      <td className="px-4 py-3 font-mono text-zinc-200">
                        {d.recipient_email || "—"}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">{d.subject || "—"}</td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            d.status === "delivered" || d.status === "sent"
                              ? "emerald"
                              : d.status === "failed"
                                ? "rose"
                                : "amber"
                          }
                        >
                          {d.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {d.attempt_count}/{d.max_attempts}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-zinc-400">
                        {d.last_error || d.provider_response || "—"}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {d.channel === "email" &&
                        d.status !== "delivered" &&
                        d.attempt_count < d.max_attempts ? (
                          <button
                            type="button"
                            onClick={() => void handleRetryDelivery(d.id)}
                            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-200 hover:bg-zinc-900"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Retry</span>
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Edit Template Modal */}
      {editingTpl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-zinc-800 bg-[#111114] p-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                Edit Template · {editingTpl.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveTemplate(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-zinc-300">Subject Template</label>
                <input
                  type="text"
                  required
                  value={tplSubj}
                  onChange={(e) => setTplSubj(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-300">HTML Body Template</label>
                <textarea
                  rows={6}
                  required
                  value={tplHtml}
                  onChange={(e) => setTplHtml(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-300">Plain Text Fallback</label>
                <textarea
                  rows={3}
                  required
                  value={tplText}
                  onChange={(e) => setTplText(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-100"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-zinc-300">
                <input
                  type="checkbox"
                  checked={tplActive}
                  onChange={(e) => setTplActive(e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
                <span>Template Active</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTpl(null)}
                  className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTpl}
                  className="rounded-md bg-violet-600 px-4 py-1.5 font-medium text-white"
                >
                  {savingTpl ? "Saving..." : "Save Template"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
