"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Clock,
  Coffee,
  Laptop,
  ListTodo,
  PauseCircle,
  RefreshCw,
  Timer,
  Users,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { AppUsageSummary } from "@/components/dashboard/AppUsageSummary";
import { AttendanceOverview } from "@/components/dashboard/AttendanceOverview";
import { RecentActivityTimeline } from "@/components/dashboard/RecentActivityTimeline";
import { WorkforceActivityChart } from "@/components/charts/WorkforceActivityChart";
import { LiveWorkforceTable } from "@/components/tables/LiveWorkforceTable";
import { PremiumMetricCard } from "@/components/premium/ChampagneComponents";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { DataSourceBanner } from "@/components/ui/DataSourceBanner";
import { analyticsService } from "@/lib/analytics-service";
import { monitoringApi } from "@/lib/monitoring-service";
import { workforceService } from "@/lib/workforce-service";
import type {
  AnalyticsDatePreset,
  AnalyticsOverviewResponse,
} from "@/types/analytics-reporting";
import type {
  ActivityTimeframe,
  AppUsageEntry,
  AttendanceSummary,
  EmployeeStatusRow,
  RecentActivityEvent,
  WorkforceActivityPoint,
} from "@/types/dashboard";
import type {
  LiveEmployeeBoardItem,
  MonitoringKpiOverview,
} from "@/types/live-monitoring";

const DASHBOARD_PRESETS: { value: AnalyticsDatePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "this_month", label: "This Month" },
];

function formatMinutesLabel(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

function mapLiveEmployeeToRow(item: LiveEmployeeBoardItem): EmployeeStatusRow {
  const statusMap: Record<
    LiveEmployeeBoardItem["status"],
    EmployeeStatusRow["status"]
  > = {
    active: "Active",
    idle: "Idle",
    on_break: "On Break",
    offline: "Offline",
    not_started: "Offline",
  };
  const conn = item.device?.connection_status;
  const deviceStatus: EmployeeStatusRow["deviceStatus"] =
    conn === "connected"
      ? "Connected"
      : conn === "idle"
        ? "Idle Sleep"
        : "Offline";

  return {
    id: item.employee_id,
    employeeCode: item.employee_code,
    name: item.full_name,
    email: item.email,
    roleTitle: item.designation || "Team Member",
    department: item.department_name || "Unassigned",
    status: statusMap[item.status] ?? "Offline",
    workStartTime: item.session_started_at
      ? new Date(item.session_started_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—",
    activeDurationMinutes: Math.round((item.active_seconds || 0) / 60),
    currentApp: item.current_application || "No foreground telemetry",
    deviceStatus,
    deviceHost: item.device?.device_name || "Unregistered",
    productivityScore:
      item.total_session_seconds > 0
        ? Math.min(
            100,
            Math.round((item.active_seconds / item.total_session_seconds) * 100)
          )
        : 0,
    locationLabel: item.device?.os_name || "Windows Desktop",
  };
}

export default function AdminDashboardPage() {
  const {
    authToken,
    currentUser,
    isDemoMode,
    loading: healthLoading,
    refresh,
    openAuthModal,
  } = useSystemTelemetry();

  const [datePreset, setDatePreset] = useState<AnalyticsDatePreset>("today");
  const [timeframe, setTimeframe] = useState<ActivityTimeframe>("today");

  // Demo fallback state
  const [demoAttendance, setDemoAttendance] =
    useState<AttendanceSummary | null>(null);
  const [demoEmployees, setDemoEmployees] = useState<EmployeeStatusRow[]>([]);
  const [demoApps, setDemoApps] = useState<AppUsageEntry[]>([]);
  const [demoEvents, setDemoEvents] = useState<RecentActivityEvent[]>([]);
  const [demoSeries, setDemoSeries] = useState<
    Record<ActivityTimeframe, WorkforceActivityPoint[]>
  >({
    today: [],
    "7d": [],
    "30d": [],
  });

  // Live backend state
  const [liveOverview, setLiveOverview] =
    useState<MonitoringKpiOverview | null>(null);
  const [liveAnalytics, setLiveAnalytics] =
    useState<AnalyticsOverviewResponse | null>(null);
  const [liveBoard, setLiveBoard] = useState<LiveEmployeeBoardItem[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);

  const useLiveBackend = Boolean(authToken && !isDemoMode);

  useEffect(() => {
    let active = true;
    async function loadDemo() {
      const [attEnv, empEnv, appEnv, evtEnv, todayEnv, w7Env, d30Env] =
        await Promise.all([
          workforceService.getAttendanceSummary(),
          workforceService.getLiveEmployees(),
          workforceService.getAppUsageSummary(),
          workforceService.getRecentActivity(),
          workforceService.getWorkforceActivity("today"),
          workforceService.getWorkforceActivity("7d"),
          workforceService.getWorkforceActivity("30d"),
        ]);
      if (!active) return;
      setDemoAttendance(attEnv.data);
      setDemoEmployees(empEnv.data);
      setDemoApps(appEnv.data);
      setDemoEvents(evtEnv.data);
      setDemoSeries({
        today: todayEnv.data,
        "7d": w7Env.data,
        "30d": d30Env.data,
      });
    }
    void loadDemo();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!useLiveBackend || !authToken) {
      setLiveOverview(null);
      setLiveAnalytics(null);
      setLiveBoard([]);
      return;
    }

    let cancelled = false;
    async function loadLive() {
      setLoadingLive(true);
      try {
        const [mon, board, analytics] = await Promise.all([
          monitoringApi.getOverview(authToken!),
          monitoringApi.listEmployees(authToken!, { page: 1, page_size: 20 }),
          analyticsService.getOverview(authToken!, { date_range: datePreset }),
        ]);
        if (cancelled) return;
        setLiveOverview(mon);
        setLiveBoard(board.items ?? []);
        setLiveAnalytics(analytics);
      } catch {
        // Keep partial/empty state transparently without fabricating metrics
      } finally {
        if (!cancelled) setLoadingLive(false);
      }
    }
    void loadLive();
    return () => {
      cancelled = true;
    };
  }, [useLiveBackend, authToken, datePreset]);

  const greetingName = currentUser?.full_name
    ? currentUser.full_name.split(" ")[0]
    : "Admin";

  const kpiCards = useMemo(() => {
    if (useLiveBackend && liveOverview) {
      const findKpi = (keywords: string[]) =>
        liveAnalytics?.kpis.find((k) =>
          keywords.some((kw) => k.key.toLowerCase().includes(kw))
        );
      const workHrs = findKpi(["working_hours", "total_working"]);
      const activeHrs = findKpi(["active_hours", "total_active"]);
      const overdueKpi = findKpi(["overdue_tasks"]);
      const completedKpi = findKpi(["completed_tasks"]);

      return [
        {
          label: "Total Employees",
          value: String(liveOverview.total_employees),
          subtitle: `${liveOverview.not_started_employees} not started shift`,
          trend: "Directory",
          trendPositive: true,
          icon: Users,
          accent: "gold" as const,
        },
        {
          label: "Currently Working",
          value: String(liveOverview.active_work_sessions),
          subtitle: `${liveOverview.active_pct.toFixed(0)}% active session ratio`,
          trend: "Live DB",
          trendPositive: true,
          icon: Laptop,
          accent: "sage" as const,
        },
        {
          label: "Active Employees",
          value: String(liveOverview.currently_active),
          subtitle: "Eligible OS interaction detected",
          trend: `${liveOverview.active_pct.toFixed(0)}%`,
          trendPositive: true,
          icon: Activity,
          accent: "sage" as const,
        },
        {
          label: "Idle Employees",
          value: String(liveOverview.currently_idle),
          subtitle: `Threshold ${Math.round(liveOverview.default_idle_threshold_seconds / 60)}m`,
          trend: `${liveOverview.idle_pct.toFixed(0)}%`,
          trendPositive: liveOverview.currently_idle === 0,
          icon: PauseCircle,
          accent: "gold" as const,
        },
        {
          label: "Employees On Break",
          value: String(liveOverview.on_break),
          subtitle: "Explicit declared break intervals",
          trend: `${liveOverview.break_pct.toFixed(0)}%`,
          trendPositive: true,
          icon: Coffee,
          accent: "rose" as const,
        },
        {
          label: "Total Working Hours",
          value: workHrs ? workHrs.formatted_value : "0.0h",
          subtitle: workHrs?.comparison_label || "Selected period tracked",
          trend:
            workHrs?.change_percent !== null && workHrs?.change_percent !== undefined
              ? `${workHrs.change_percent >= 0 ? "+" : ""}${workHrs.change_percent}%`
              : "Period",
          trendPositive: workHrs?.trend_is_positive ?? true,
          icon: Clock,
          accent: "info" as const,
        },
        {
          label: "Total Active Hours",
          value: activeHrs ? activeHrs.formatted_value : "0.0h",
          subtitle: activeHrs?.comparison_label || "Excludes idle & break time",
          trend:
            activeHrs?.change_percent !== null &&
            activeHrs?.change_percent !== undefined
              ? `${activeHrs.change_percent >= 0 ? "+" : ""}${activeHrs.change_percent}%`
              : "Period",
          trendPositive: activeHrs?.trend_is_positive ?? true,
          icon: Timer,
          accent: "sage" as const,
        },
        {
          label: "Pending / Overdue Tasks",
          value: overdueKpi ? overdueKpi.formatted_value : "0",
          subtitle: completedKpi
            ? `${completedKpi.formatted_value} completed in window`
            : "From Tasks & Projects ledger",
          trend: overdueKpi?.comparison_label || "Tasks",
          trendPositive: overdueKpi ? overdueKpi.value === 0 : true,
          icon: ListTodo,
          accent: "rose" as const,
        },
      ];
    }

    const total = demoEmployees.length || 14;
    const active = demoEmployees.filter((e) => e.status === "Active").length;
    const idle = demoEmployees.filter((e) => e.status === "Idle").length;
    const onBreak = demoEmployees.filter((e) => e.status === "On Break").length;
    return [
      {
        label: "Total Employees",
        value: String(total),
        subtitle: "Demo directory sample",
        trend: "DEMO",
        trendPositive: true,
        icon: Users,
        accent: "gold" as const,
      },
      {
        label: "Currently Working",
        value: String(active + onBreak + idle),
        subtitle: "Active shift sessions (Demo)",
        trend: "DEMO",
        trendPositive: true,
        icon: Laptop,
        accent: "sage" as const,
      },
      {
        label: "Active Employees",
        value: String(active),
        subtitle: "Interactive desktop focus (Demo)",
        trend: "+6.4%",
        trendPositive: true,
        icon: Activity,
        accent: "sage" as const,
      },
      {
        label: "Idle Employees",
        value: String(idle),
        subtitle: "Above idle threshold (Demo)",
        trend: "Watch",
        trendPositive: false,
        icon: PauseCircle,
        accent: "gold" as const,
      },
      {
        label: "Employees On Break",
        value: String(onBreak),
        subtitle: "Declared lunch/tea breaks (Demo)",
        trend: "Policy OK",
        trendPositive: true,
        icon: Coffee,
        accent: "rose" as const,
      },
      {
        label: "Total Working Hours",
        value: "94.2h",
        subtitle: "Demo cumulative tracked hours",
        trend: "+4.1%",
        trendPositive: true,
        icon: Clock,
        accent: "info" as const,
      },
      {
        label: "Total Active Hours",
        value: "81.6h",
        subtitle: "Demo net active time",
        trend: "+3.8%",
        trendPositive: true,
        icon: Timer,
        accent: "sage" as const,
      },
      {
        label: "Pending Tasks",
        value: "18",
        subtitle: "Demo sprint task queue",
        trend: "3 due today",
        trendPositive: true,
        icon: ListTodo,
        accent: "rose" as const,
      },
    ];
  }, [useLiveBackend, liveOverview, liveAnalytics, demoEmployees]);

  const tableEmployees = useMemo(() => {
    if (useLiveBackend) {
      return liveBoard.map(mapLiveEmployeeToRow);
    }
    return demoEmployees;
  }, [useLiveBackend, liveBoard, demoEmployees]);

  const chartSeries = useMemo(() => {
    if (useLiveBackend && liveAnalytics) {
      const pts: WorkforceActivityPoint[] = liveAnalytics.daily_trends.map(
        (pt) => ({
          label: pt.label,
          active: Math.round(pt.active_hours * 10) / 10,
          idle: Math.round(pt.idle_hours * 10) / 10,
          onBreak: Math.round(pt.break_hours * 10) / 10,
        })
      );
      return {
        today: pts,
        "7d": pts,
        "30d": pts,
      };
    }
    return demoSeries;
  }, [useLiveBackend, liveAnalytics, demoSeries]);

  const effectiveAttendance: AttendanceSummary | null = useMemo(() => {
    if (useLiveBackend && liveOverview) {
      const totalScheduled = Math.max(1, liveOverview.total_employees);
      const present =
        liveOverview.currently_active +
        liveOverview.currently_idle +
        liveOverview.on_break;
      const absent = liveOverview.offline_employees;
      return {
        totalScheduled,
        present,
        absent,
        lateArrivals: 0,
        onLeave: liveOverview.not_started_employees,
        attendanceRatePct: Math.round((present / totalScheduled) * 100),
      };
    }
    return demoAttendance;
  }, [useLiveBackend, liveOverview, demoAttendance]);

  const effectiveEvents: RecentActivityEvent[] = useMemo(() => {
    if (useLiveBackend && liveBoard.length > 0) {
      return liveBoard.slice(0, 6).map((item) => ({
        id: item.employee_id,
        type:
          item.status === "on_break"
            ? "break_started"
            : item.session_status === "active"
              ? "session_started"
              : "employee_login",
        employeeName: item.full_name,
        employeeCode: item.employee_code,
        department: item.department_name,
        timestampLabel: item.last_heartbeat_at
          ? new Date(item.last_heartbeat_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "No sync yet",
        detail: `${
          item.current_application || "Desktop agent"
        } · ${formatMinutesLabel(item.total_session_seconds)} tracked`,
      }));
    }
    return demoEvents;
  }, [useLiveBackend, liveBoard, demoEvents]);

  return (
    <div className="space-y-7">
      {/* Editorial Hero Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[#E9DED2] bg-[#FAF7F2] px-6 py-5 shadow-[0_4px_20px_-6px_rgba(73,58,52,0.08)] lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B88B72]">
              Executive Workforce Command
            </span>
            <Badge variant={useLiveBackend ? "emerald" : "amber"} dot>
              {useLiveBackend ? "LIVE POSTGRESQL TELEMETRY" : "DEMO PREVIEW MODE"}
            </Badge>
          </div>
          <h2 className="font-heading mt-1.5 text-2xl font-bold tracking-tight text-[#352C28] sm:text-3xl">
            Good Morning, {greetingName}
          </h2>
          <p className="mt-1 text-xs text-[#776B63] sm:text-sm">
            Here&rsquo;s your workforce overview for today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E9DED2] bg-[#F5EFE6] p-1">
            {DASHBOARD_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setDatePreset(preset.value)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  datePreset === preset.value
                    ? "bg-[#C99591] text-white shadow-xs"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E9DED2] bg-[#E6D8CA] px-3 py-2 text-xs font-medium text-[#352C28] transition hover:bg-[#DECBB8]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingLive || healthLoading ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>

          {!authToken ? (
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#C99591] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#B98283]"
            >
              <span>Connect Live DB</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Live API & Data Transparency Notice */}
      <DataSourceBanner />

      {/* 8 KPI Overview Cards */}
      <section aria-label="Key workforce indicators">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((kpi) => (
            <PremiumMetricCard
              key={kpi.label}
              label={kpi.label}
              value={kpi.value}
              subtitle={kpi.subtitle}
              trend={kpi.trend}
              trendPositive={kpi.trendPositive}
              icon={kpi.icon}
              accent={kpi.accent}
            />
          ))}
        </div>
      </section>

      {/* Live Workforce Snapshot Strip */}
      <Card>
        <CardHeader
          title="Live Workforce Overview"
          subtitle="Real-time headcount posture across active sessions, breaks, idle thresholds, and Windows desktop sync."
          action={
            <div className="flex items-center gap-3">
              {liveOverview?.last_synced_at ? (
                <span className="font-mono text-[11px] text-[#776B63]">
                  Last Sync:{" "}
                  {new Date(liveOverview.last_synced_at).toLocaleTimeString()}
                </span>
              ) : null}
              <Link
                href="/live-monitoring"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#B88B72] hover:text-[#493A34]"
              >
                <span>Open Live Board</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          }
        />
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: "Currently Working",
              count: liveOverview
                ? liveOverview.currently_active
                : demoEmployees.filter((e) => e.status === "Active").length,
              dot: "bg-[#54856D]",
              tone: "border-[#54856D]/25 bg-[#54856D]/8 text-[#3E6B55]",
            },
            {
              label: "Idle Threshold",
              count: liveOverview
                ? liveOverview.currently_idle
                : demoEmployees.filter((e) => e.status === "Idle").length,
              dot: "bg-[#C59653]",
              tone: "border-[#C59653]/30 bg-[#C59653]/10 text-[#8C6429]",
            },
            {
              label: "On Declared Break",
              count: liveOverview
                ? liveOverview.on_break
                : demoEmployees.filter((e) => e.status === "On Break").length,
              dot: "bg-[#C99591]",
              tone: "border-[#C99591]/35 bg-[#C99591]/12 text-[#7A4B49]",
            },
            {
              label: "Offline / Ended",
              count: liveOverview
                ? liveOverview.offline_employees +
                  liveOverview.not_started_employees
                : demoEmployees.filter((e) => e.status === "Offline").length,
              dot: "bg-[#A89789]",
              tone: "border-[#E9DED2] bg-white text-[#776B63]",
            },
          ].map((tile) => (
            <div
              key={tile.label}
              className={`flex items-center justify-between rounded-xl border px-4 py-3 ${tile.tone}`}
            >
              <div className="flex items-center gap-2.5 text-xs font-medium">
                <span className={`h-2.5 w-2.5 rounded-full ${tile.dot}`} />
                <span>{tile.label}</span>
              </div>
              <span className="font-heading text-lg font-bold">
                {tile.count}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* Working Hours & Activity Chart + Attendance Summary */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <WorkforceActivityChart
            timeframe={timeframe}
            onTimeframeChange={setTimeframe}
            seriesByTimeframe={chartSeries}
            badgeLabel={useLiveBackend ? "LIVE DB" : "DEMO DATA"}
          />
        </div>
        {effectiveAttendance ? (
          <AttendanceOverview
            summary={effectiveAttendance}
            badgeLabel={useLiveBackend ? "LIVE DB" : "DEMO DATA"}
          />
        ) : null}
      </div>

      {/* Live Workforce Table */}
      <LiveWorkforceTable
        employees={tableEmployees}
        initialPageSize={6}
        badgeLabel={useLiveBackend ? "LIVE DB" : "DEMO DATA"}
        subtitle={
          useLiveBackend
            ? "Live employee work sessions, foreground application indicators, and Windows endpoint synchronization."
            : "Demo workforce preview — sign in to inspect live PostgreSQL employee telemetry."
        }
      />

      {/* Application Usage & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <AppUsageSummary
          apps={demoApps}
          badgeLabel={useLiveBackend ? "DEMO SUMMARY" : "DEMO DATA"}
        />
        <RecentActivityTimeline
          events={effectiveEvents}
          badgeLabel={
            useLiveBackend && liveBoard.length > 0 ? "LIVE DB" : "DEMO DATA"
          }
        />
      </div>
    </div>
  );
}
