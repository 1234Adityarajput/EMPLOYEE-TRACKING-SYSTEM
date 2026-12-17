"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarOff,
  Clock,
  Download,
  KeyRound,
  RefreshCw,
  UserCheck,
  Users,
  UserX,
  WifiOff,
} from "lucide-react";
import { AttendanceChartsPanel } from "@/components/attendance/AttendanceChartsPanel";
import { AttendanceRecordsTable } from "@/components/attendance/AttendanceRecordsTable";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { attendanceApi } from "@/lib/attendance-service";
import { employeeApi } from "@/lib/employee-service";
import type {
  AttendanceDashboardSummary,
  AttendanceRecordItem,
  AttendanceStatus,
  DatePreset,
  DepartmentAttendanceComparisonItem,
  TrendRange,
} from "@/types/attendance-management";
import type {
  DepartmentRead,
  EmployeeListItem,
} from "@/types/employee-management";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolvePresetDates(
  preset: DatePreset,
  customStart: string,
  customEnd: string
): { start: string; end: string } {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === "yesterday") {
    const y = new Date(now);
    y.setUTCDate(y.getUTCDate() - 1);
    return { start: iso(y), end: iso(y) };
  }
  if (preset === "this_week") {
    const day = now.getUTCDay();
    const diff = day === 0 ? 6 : day - 1;
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - diff);
    return { start: iso(start), end: iso(now) };
  }
  if (preset === "this_month") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { start: iso(start), end: iso(now) };
  }
  if (preset === "custom") {
    return {
      start: customStart || iso(now),
      end: customEnd || iso(now),
    };
  }
  return { start: iso(now), end: iso(now) };
}

export default function AttendancePage() {
  const {
    healthProbe,
    authToken,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoEmployees,
    demoDepartments,
    demoAttendance,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  // Date & trend controls
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [customStart, setCustomStart] = useState(todayIso);
  const [customEnd, setCustomEnd] = useState(todayIso);
  const [trendRange, setTrendRange] = useState<TrendRange>("7d");

  // Table filter controls
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | "">("");
  const [sortBy, setSortBy] = useState("attendance_date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Live API state
  const [liveSummary, setLiveSummary] =
    useState<AttendanceDashboardSummary | null>(null);
  const [liveRecords, setLiveRecords] = useState<AttendanceRecordItem[]>([]);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentRead[]>([]);
  const [liveEmployees, setLiveEmployees] = useState<EmployeeListItem[]>([]);
  const [liveDeptComparison, setLiveDeptComparison] = useState<
    DepartmentAttendanceComparisonItem[]
  >([]);
  const [liveTotal, setLiveTotal] = useState(0);
  const [liveTotalPages, setLiveTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const { start: activeStart, end: activeEnd } = useMemo(
    () => resolvePresetDates(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  const fetchLiveAttendance = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    setBackendError(null);
    try {
      const [sumRes, listRes, deptRes, empRes, analyticsRes] = await Promise.all([
        attendanceApi.getSummary(authToken, {
          preset: datePreset,
          start_date: activeStart,
          end_date: activeEnd,
          trend_range: trendRange,
          department_id: departmentFilter || undefined,
          employee_id: employeeFilter || undefined,
        }),
        attendanceApi.listAttendance(authToken, {
          search,
          department_id: departmentFilter || undefined,
          employee_id: employeeFilter || undefined,
          status: statusFilter || undefined,
          start_date: activeStart,
          end_date: activeEnd,
          sort_by: sortBy,
          sort_order: sortOrder,
          page,
          page_size: pageSize,
        }),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        employeeApi.listEmployees(authToken, { page_size: 100 }),
        attendanceApi
          .getAnalytics(authToken, {
            date_range: "custom",
            start_date: activeStart,
            end_date: activeEnd,
            department_id: departmentFilter || undefined,
            employee_id: employeeFilter || undefined,
          })
          .catch(() => ({ department_comparison: [] })),
      ]);
      setLiveSummary(sumRes);
      setLiveRecords(listRes.items);
      setLiveTotal(listRes.total);
      setLiveTotalPages(listRes.total_pages);
      setLiveDepartments(deptRes.items);
      setLiveEmployees(empRes.items);
      setLiveDeptComparison(analyticsRes.department_comparison ?? []);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Failed to load attendance data."
      );
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    backendOnline,
    dbReady,
    datePreset,
    activeStart,
    activeEnd,
    trendRange,
    search,
    departmentFilter,
    employeeFilter,
    statusFilter,
    sortBy,
    sortOrder,
    page,
    pageSize,
  ]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLiveAttendance();
    }
  }, [canUseLiveApi, isDemoMode, fetchLiveAttendance]);

  // Demo Mode calculation
  const demoComputed = useMemo(() => {
    const rangeRecords = demoAttendance.filter(
      (r) => r.attendance_date >= activeStart && r.attendance_date <= activeEnd
    );

    const present = rangeRecords.filter((r) => r.status === "present").length;
    const late = rangeRecords.filter((r) => r.status === "late").length;
    const absent = rangeRecords.filter((r) => r.status === "absent").length;
    const onLeave = rangeRecords.filter((r) => r.status === "on_leave").length;
    const halfDay = rangeRecords.filter((r) => r.status === "half_day").length;
    const holiday = rangeRecords.filter((r) => r.status === "holiday").length;

    const worked = rangeRecords.filter((r) => r.total_working_minutes > 0);
    const avgHours = worked.length
      ? Math.round(
          (worked.reduce((acc, r) => acc + r.total_working_minutes, 0) /
            worked.length /
            60) *
            100
        ) / 100
      : 0;

    const trendCount = trendRange === "7d" ? 7 : trendRange === "30d" ? 30 : 90;
    const dailyTrend = Array.from({ length: trendCount }).map((_, idx) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - (trendCount - 1 - idx));
      const iso = d.toISOString().slice(0, 10);
      const dayRows = demoAttendance.filter((r) => r.attendance_date === iso);
      const pCnt = dayRows.length
        ? dayRows.filter((x) =>
            ["present", "late", "half_day"].includes(x.status)
          ).length
        : Math.max(4, 7 - (idx % 3));
      const lCnt = dayRows.length
        ? dayRows.filter((x) => x.status === "late").length
        : idx % 2;
      const aCnt = dayRows.length
        ? dayRows.filter((x) => x.status === "absent").length
        : idx % 4 === 0
          ? 1
          : 0;
      const lvCnt = dayRows.length
        ? dayRows.filter((x) => x.status === "on_leave").length
        : idx % 5 === 0
          ? 1
          : 0;
      const denom = Math.max(1, pCnt + aCnt);
      return {
        date: iso,
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        present: pCnt,
        absent: aCnt,
        late: lCnt,
        on_leave: lvCnt,
        attendance_percentage: Math.round((pCnt / denom) * 1000) / 10,
      };
    });

    const summary: AttendanceDashboardSummary = {
      total_employees: demoEmployees.length,
      present_today: present + late,
      absent_today: absent,
      late_arrivals: late,
      on_leave: onLeave,
      half_day: halfDay,
      average_working_hours: avgHours,
      distribution: {
        present,
        absent,
        late,
        on_leave: onLeave,
        half_day: halfDay,
        holiday,
      },
      daily_trend: dailyTrend,
    };

    const q = search.trim().toLowerCase();
    const filtered = rangeRecords.filter((r) => {
      const matchQ =
        !q ||
        r.employee_name.toLowerCase().includes(q) ||
        r.employee_code.toLowerCase().includes(q);
      const matchDept =
        !departmentFilter || r.department_id === departmentFilter;
      const matchEmp = !employeeFilter || r.employee_id === employeeFilter;
      const matchStatus = !statusFilter || r.status === statusFilter;
      return matchQ && matchDept && matchEmp && matchStatus;
    });

    const deptComparison: DepartmentAttendanceComparisonItem[] =
      demoDepartments.map((d) => {
        const dRecs = rangeRecords.filter((r) => r.department_id === d.id);
        const p = dRecs.filter((r) =>
          ["present", "late", "half_day"].includes(r.status)
        ).length;
        const totalD = Math.max(1, dRecs.length);
        const empCnt = demoEmployees.filter(
          (e) => e.department_id === d.id
        ).length;
        return {
          department_id: d.id,
          department_name: d.name,
          employee_count: empCnt,
          attendance_percentage: dRecs.length
            ? Math.round((p / totalD) * 1000) / 10
            : 100,
        };
      });

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortOrder === "asc" ? 1 : -1;
      if (sortBy === "total_working_minutes") {
        return (a.total_working_minutes - b.total_working_minutes) * dir;
      }
      const valA =
        sortBy === "employee_name"
          ? a.employee_name
          : sortBy === "department"
            ? a.department_name
            : sortBy === "status"
              ? a.status
              : a.attendance_date;
      const valB =
        sortBy === "employee_name"
          ? b.employee_name
          : sortBy === "department"
            ? b.department_name
            : sortBy === "status"
              ? b.status
              : b.attendance_date;
      return valA.localeCompare(valB) * dir;
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

    return {
      summary,
      items,
      total,
      totalPages,
      safePage,
      deptComparison,
    };
  }, [
    demoAttendance,
    demoEmployees,
    demoDepartments,
    activeStart,
    activeEnd,
    trendRange,
    search,
    departmentFilter,
    employeeFilter,
    statusFilter,
    sortBy,
    sortOrder,
    page,
    pageSize,
  ]);

  const usingDemo = isDemoMode || !canUseLiveApi;
  const activeSummary = isDemoMode
    ? demoComputed.summary
    : canUseLiveApi
      ? liveSummary
      : null;
  const activeRecords = isDemoMode
    ? demoComputed.items
    : canUseLiveApi
      ? liveRecords
      : [];
  const activeDepartments = isDemoMode
    ? demoDepartments
    : canUseLiveApi
      ? liveDepartments
      : [];
  const activeEmployees = isDemoMode
    ? demoEmployees
    : canUseLiveApi
      ? liveEmployees
      : [];
  const activeDeptComparison = isDemoMode
    ? demoComputed.deptComparison
    : canUseLiveApi
      ? liveDeptComparison
      : [];

  function handleSort(col: string) {
    if (sortBy === col) {
      setSortOrder((p) => (p === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortOrder("asc");
    }
    setPage(1);
  }

  async function handleRecalculate() {
    if (!authToken) return;
    setRecalculating(true);
    try {
      const updated = await attendanceApi.recalculate(authToken, {
        target_date: activeStart,
        end_date: activeEnd,
      });
      pushToast({
        type: "success",
        title: "Attendance recalculated",
        message: `${updated.length} record(s) processed from work sessions & policies.`,
      });
      await fetchLiveAttendance();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Recalculation failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setRecalculating(false);
    }
  }

  async function handleExportCsv() {
    try {
      let csvContent = "";
      if (isDemoMode) {
        const header =
          "Employee Name,Employee ID,Department,Date,Working Minutes,Break Minutes,Late Minutes,Status,Source";
        const rows = demoComputed.items.map((r) =>
          [
            r.employee_name,
            r.employee_code,
            r.department_name,
            r.attendance_date,
            r.total_working_minutes,
            r.break_duration_minutes,
            r.late_duration_minutes,
            r.status,
            "DEMO_MODE",
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(",")
        );
        csvContent = [header, ...rows].join("\n");
      } else if (authToken) {
        csvContent = await attendanceApi.exportCsv(authToken, {
          search,
          department_id: departmentFilter || undefined,
          status: statusFilter || undefined,
          start_date: activeStart,
          end_date: activeEnd,
        });
      } else {
        return;
      }

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = isDemoMode
        ? "workforce360-attendance-demo.csv"
        : "workforce360-attendance.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      pushToast({ type: "success", title: "Attendance CSV exported" });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Export failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  const totalEmp = Math.max(1, activeSummary?.total_employees ?? 1);
  const presentPct = activeSummary
    ? Math.round((activeSummary.present_today / totalEmp) * 1000) / 10
    : 0;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {/* Page Header & Date Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Attendance & Work Schedules
            </h1>
            <Badge
              variant={
                isDemoMode ? "amber" : canUseLiveApi ? "emerald" : "neutral"
              }
              dot
            >
              {isDemoMode
                ? "Explicit Demo Mode"
                : canUseLiveApi
                  ? "PostgreSQL Live"
                  : "Backend Standby"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[#776B63]">
            Track daily presence, late arrivals, overnight shift calculations,
            holidays, and approved leaves.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/attendance/corrections"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Corrections
          </Link>
          <Link
            href="/attendance/settings"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Rules & Settings
          </Link>
          <Link
            href="/schedules"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Schedules & Shifts
          </Link>
          <Link
            href="/holidays"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Holidays
          </Link>
          <Link
            href="/leaves"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Leave Requests
          </Link>
          {canUseLiveApi && !isDemoMode ? (
            <button
              type="button"
              disabled={recalculating}
              onClick={() => void handleRecalculate()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D5B9A9] bg-[#C99591]/15 px-3 py-2 text-xs font-medium text-[#493A34] hover:bg-[#B98283]/25 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${recalculating ? "animate-spin" : ""}`}
              />
              <span>Recalculate</span>
            </button>
          ) : null}
          <button
            type="button"
            disabled={!isDemoMode && !canUseLiveApi}
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Explicit Connection / Auth / Demo Mode Banner */}
      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[#A87A35]" />
              <div className="text-xs">
                <div className="font-semibold text-[#352C28]">
                  {!backendOnline || !dbReady
                    ? "FastAPI / PostgreSQL Connection Required"
                    : "Admin Sign-In Required"}
                </div>
                <p className="mt-1 max-w-2xl text-[#776B63]">
                  Connect to your FastAPI + PostgreSQL backend or explicitly
                  enable Demo Mode to inspect attendance metrics, trends, and
                  calendars.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {backendOnline && dbReady ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Sign In / Admin Setup</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-[#C59653]/35 bg-[#C59653]/14 px-3.5 py-2 text-xs font-medium text-[#7A5722] hover:bg-[#C59653]/25"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {backendError && !isDemoMode ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#8C3B3B]">
          {backendError}
        </Card>
      ) : null}

      {/* Date Selector Bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["this_week", "This Week"],
              ["this_month", "This Month"],
              ["custom", "Custom Date Range"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setDatePreset(key);
                setPage(1);
              }}
              className={`rounded-md border px-3 py-1.5 font-medium transition-colors ${
                datePreset === key
                  ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                  : "border-[#E9DED2] bg-white text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {datePreset === "custom" ? (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customStart}
              onChange={(e) => {
                setCustomStart(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28]"
            />
            <span className="text-[#352C28]0">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => {
                setCustomEnd(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28]"
            />
          </div>
        ) : (
          <span className="font-mono text-[11px] text-[#776B63]">
            Range: {activeStart} → {activeEnd}
          </span>
        )}
      </Card>

      {/* 7 Phase 11 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Total Employees</span>
            <Users className="h-4 w-4 text-[#776B63]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#352C28]">
            {activeSummary?.total_employees ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">Active workforce</div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Present Today</span>
            <UserCheck className="h-4 w-4 text-[#54856D]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#54856D]">
            {activeSummary?.present_today ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-emerald-500/80">
            {presentPct}% of workforce
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Absent Today</span>
            <UserX className="h-4 w-4 text-[#BB6666]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#BB6666]">
            {activeSummary?.absent_today ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            Post-shift unexcused
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Late Arrivals</span>
            <Clock className="h-4 w-4 text-[#A87A35]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#A87A35]">
            {activeSummary?.late_arrivals ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            Beyond grace period
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>On Leave</span>
            <CalendarOff className="h-4 w-4 text-[#B88B72]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#8A614A]">
            {activeSummary?.on_leave ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            Approved leaves only
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Half Day</span>
            <Clock className="h-4 w-4 text-[#8C6429]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#8C6429]">
            {activeSummary?.half_day ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            Half-day threshold met
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Attendance %</span>
            <CalendarCheck className="h-4 w-4 text-[#54856D]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#352C28]">
            {activeSummary?.attendance_percentage ?? presentPct}%
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            Avg {activeSummary?.average_working_hours ?? 0}h / day
          </div>
        </Card>
      </div>

      {/* Distribution & Daily Trend Charts */}
      {activeSummary ? (
        <AttendanceChartsPanel
          distribution={activeSummary.distribution}
          dailyTrend={activeSummary.daily_trend}
          departmentComparison={activeDeptComparison}
          trendRange={trendRange}
          onTrendRangeChange={setTrendRange}
          isDemoMode={usingDemo}
        />
      ) : null}

      {/* Attendance Records Table */}
      <AttendanceRecordsTable
        records={activeRecords}
        departments={activeDepartments}
        employees={activeEmployees}
        total={isDemoMode ? demoComputed.total : liveTotal}
        page={isDemoMode ? demoComputed.safePage : page}
        pageSize={pageSize}
        totalPages={isDemoMode ? demoComputed.totalPages : liveTotalPages}
        loading={loading}
        isDemoMode={usingDemo}
        search={search}
        departmentFilter={departmentFilter}
        employeeFilter={employeeFilter}
        statusFilter={statusFilter}
        startDate={activeStart}
        endDate={activeEnd}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        onDepartmentChange={(v) => {
          setDepartmentFilter(v);
          setPage(1);
        }}
        onEmployeeChange={(v) => {
          setEmployeeFilter(v);
          setPage(1);
        }}
        onStatusChange={(v) => {
          setStatusFilter(v);
          setPage(1);
        }}
        onStartDateChange={(v) => {
          setDatePreset("custom");
          setCustomStart(v);
          setPage(1);
        }}
        onEndDateChange={(v) => {
          setDatePreset("custom");
          setCustomEnd(v);
          setPage(1);
        }}
        onSortChange={handleSort}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
      />
    </div>
  );
}
