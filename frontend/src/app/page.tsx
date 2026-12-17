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
import { Card, CardHeader } from "@/components/ui/Card";
import { analyticsService } from "@/lib/analytics-service";
import { monitoringApi } from "@/lib/monitoring-service";
import { usageApi } from "@/lib/usage-service";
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
    refresh,
    openAuthModal,
  } = useSystemTelemetry();

  const [datePreset, setDatePreset] = useState<AnalyticsDatePreset>("today");
  const [timeframe, setTimeframe] = useState<ActivityTimeframe>("today");

  // Live workspace state
  const [liveOverview, setLiveOverview] =
    useState<MonitoringKpiOverview | null>(null);
  const [liveAnalytics, setLiveAnalytics] =
    useState<AnalyticsOverviewResponse | null>(null);
  const [liveBoard, setLiveBoard] = useState<LiveEmployeeBoardItem[]>([]);
  const [liveApps, setLiveApps] = useState<AppUsageEntry[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);

  const useLiveBackend = Boolean(authToken);

  const loadLiveDashboard = useMemo(
    () => async () => {
      if (!authToken) {
        setLiveOverview(null);
        setLiveAnalytics(null);
        setLiveBoard([]);
        setLiveApps([]);
        return;
      }
      setLoadingLive(true);
      try {
        const [mon, board, analytics, appList] = await Promise.all([
          monitoringApi.getOverview(authToken),
          monitoringApi.listEmployees(authToken, { page: 1, page_size: 20 }),
          analyticsService.getOverview(authToken, { date_range: datePreset }),
          usageApi
            .listApps(authToken, {
              date_range:
                datePreset === "this_month" || datePreset === "previous_month"
                  ? "30d"
                  : datePreset,
              page: 1,
              page_size: 6,
            })
            .catch(() => null),
        ]);
        setLiveOverview(mon);
        setLiveBoard(board.items ?? []);
        setLiveAnalytics(analytics);
        if (appList?.items) {
          const totalSec = appList.items.reduce((acc, a) => acc + (a.total_duration_seconds || 0), 0) || 1;
          setLiveApps(
            appList.items.map((a) => ({
              id: a.application_id ?? a.application_name,
              appName: a.application_name,
              category: a.category_label || "Application",
              durationMinutes: Math.round((a.total_duration_seconds || 0) / 60),
              usagePercent: Math.round(((a.total_duration_seconds || 0) / totalSec) * 1000) / 10,
              activeUsersCount: a.employee_count,
              classification:
                a.classification === "productive"
                  ? "Productive"
                  : a.classification === "unproductive"
                    ? "Unproductive"
                    : "Neutral",
            }))
          );
        } else {
          setLiveApps([]);
        }
      } catch {
        // Keep clean empty state when request fails without showing dummy data
      } finally {
        setLoadingLive(false);
      }
    },
    [authToken, datePreset]
  );

  useEffect(() => {
    void loadLiveDashboard();
  }, [loadLiveDashboard]);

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
          trend: "Active",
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

    return [
      {
        label: "Total Employees",
        value: "0",
        subtitle: "Employee directory count",
        trend: "Directory",
        trendPositive: true,
        icon: Users,
        accent: "gold" as const,
      },
      {
        label: "Currently Working",
        value: "0",
        subtitle: "Active shift sessions",
        trend: "0%",
        trendPositive: true,
        icon: Laptop,
        accent: "sage" as const,
      },
      {
        label: "Active Employees",
        value: "0",
        subtitle: "Eligible desktop activity",
        trend: "0%",
        trendPositive: true,
        icon: Activity,
        accent: "sage" as const,
      },
      {
        label: "Idle Employees",
        value: "0",
        subtitle: "Above idle threshold",
        trend: "0%",
        trendPositive: true,
        icon: PauseCircle,
        accent: "gold" as const,
      },
      {
        label: "Employees On Break",
        value: "0",
        subtitle: "Declared lunch/tea breaks",
        trend: "0%",
        trendPositive: true,
        icon: Coffee,
        accent: "rose" as const,
      },
      {
        label: "Total Working Hours",
        value: "0.0h",
        subtitle: "Cumulative tracked hours",
        trend: "Period",
        trendPositive: true,
        icon: Clock,
        accent: "info" as const,
      },
      {
        label: "Total Active Hours",
        value: "0.0h",
        subtitle: "Net active time",
        trend: "Period",
        trendPositive: true,
        icon: Timer,
        accent: "sage" as const,
      },
      {
        label: "Pending / Overdue Tasks",
        value: "0",
        subtitle: "From Tasks & Projects ledger",
        trend: "Tasks",
        trendPositive: true,
        icon: ListTodo,
        accent: "rose" as const,
      },
    ];
  }, [useLiveBackend, liveOverview, liveAnalytics]);

  const tableEmployees = useMemo(() => {
    if (useLiveBackend) {
      return liveBoard.map(mapLiveEmployeeToRow);
    }
    return [];
  }, [useLiveBackend, liveBoard]);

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
    return { today: [], "7d": [], "30d": [] };
  }, [useLiveBackend, liveAnalytics]);

  const effectiveAttendance: AttendanceSummary = useMemo(() => {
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
    return {
      totalScheduled: 0,
      present: 0,
      absent: 0,
      lateArrivals: 0,
      onLeave: 0,
      attendanceRatePct: 0,
    };
  }, [useLiveBackend, liveOverview]);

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
          : "No activity yet",
        detail: `${
          item.current_application || "Desktop agent"
        } · ${formatMinutesLabel(item.total_session_seconds)} tracked`,
      }));
    }
    return [];
  }, [useLiveBackend, liveBoard]);

  return (
    <div className="space-y-7">
      {/* Editorial Hero Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[#E9DED2] bg-[#FAF7F2] px-6 py-5 shadow-[0_4px_20px_-6px_rgba(73,58,52,0.08)] lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B88B72]">
              Executive Workforce Command
            </span>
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
            onClick={() => {
              void refresh();
              void loadLiveDashboard();
            }}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E9DED2] bg-[#E6D8CA] px-3 py-2 text-xs font-medium text-[#352C28] transition hover:bg-[#DECBB8]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingLive ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>

          {!authToken ? (
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#C99591] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#B98283]"
            >
              <span>Sign In</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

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

      {/* Workforce Snapshot Strip */}
      <Card>
        <CardHeader
          title="Workforce Overview"
          subtitle="Headcount posture across active sessions, breaks, idle thresholds, and desktop activity."
          action={
            <div className="flex items-center gap-3">
              <Link
                href="/live-monitoring"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#B88B72] hover:text-[#493A34]"
              >
                <span>Open Monitoring</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          }
        />
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: "Currently Working",
              count: liveOverview ? liveOverview.currently_active : 0,
              dot: "bg-[#54856D]",
              tone: "border-[#54856D]/25 bg-[#54856D]/8 text-[#3E6B55]",
            },
            {
              label: "Idle Threshold",
              count: liveOverview ? liveOverview.currently_idle : 0,
              dot: "bg-[#C59653]",
              tone: "border-[#C59653]/30 bg-[#C99591]/10 text-[#8C6429]",
            },
            {
              label: "On Declared Break",
              count: liveOverview ? liveOverview.on_break : 0,
              dot: "bg-[#C99591]",
              tone: "border-[#C99591]/35 bg-[#C99591]/12 text-[#7A4B49]",
            },
            {
              label: "Offline / Ended",
              count: liveOverview
                ? liveOverview.offline_employees +
                  liveOverview.not_started_employees
                : 0,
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
          />
        </div>
        <AttendanceOverview summary={effectiveAttendance} />
      </div>

      {/* Workforce Table */}
      <LiveWorkforceTable
        employees={tableEmployees}
        initialPageSize={6}
        subtitle="Employee work sessions, active applications, and desktop activity."
      />

      {/* Application Usage & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <AppUsageSummary apps={liveApps} />
        <RecentActivityTimeline events={effectiveEvents} />
      </div>
    </div>
  );
}
