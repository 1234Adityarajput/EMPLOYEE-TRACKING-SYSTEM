"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { attendanceApi } from "@/lib/attendance-service";
import type {
  AttendanceCalendarDay,
  AttendanceStatus,
  EmployeeAttendanceCalendarResponse,
} from "@/types/attendance-management";

const STATUS_COLORS: Record<AttendanceStatus, string> = {
  present: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  late: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  absent: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  half_day: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  on_leave: "border-violet-500/40 bg-violet-500/15 text-violet-300",
  holiday: "border-zinc-700 bg-zinc-800/70 text-zinc-200",
  weekly_off: "border-zinc-800 bg-zinc-900/60 text-zinc-400",
  pending_verification: "border-amber-500/30 bg-amber-500/10 text-amber-200",
};

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  half_day: "Half Day",
  on_leave: "On Leave",
  holiday: "Holiday",
  weekly_off: "Weekly Off",
  pending_verification: "Pending Verif.",
};

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function fmtMinutes(mins: number): string {
  if (mins <= 0) return "0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function EmployeeAttendanceCalendarPage() {
  const params = useParams<{ id: string }>();
  const employeeId = params.id;

  const {
    authToken,
    isDemoMode,
    setDemoMode,
    demoEmployees,
    demoAttendance,
    demoHolidays,
    demoLeaves,
    openAuthModal,
  } = useSystemTelemetry();

  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [calendarData, setCalendarData] =
    useState<EmployeeAttendanceCalendarResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<AttendanceCalendarDay | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isDemoRecord = employeeId.startsWith("demo-") || isDemoMode;

  const buildDemoCalendar = useCallback((): EmployeeAttendanceCalendarResponse | null => {
    const emp = demoEmployees.find((e) => e.id === employeeId);
    if (!emp) return null;

    const numDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
    const empRecords = demoAttendance.filter(
      (r) => r.employee_id === emp.id && r.attendance_date.startsWith(monthPrefix)
    );
    const byDate = new Map(empRecords.map((r) => [r.attendance_date, r]));

    const days: AttendanceCalendarDay[] = [];
    for (let day = 1; day <= numDays; day++) {
      const iso = `${monthPrefix}-${String(day).padStart(2, "0")}`;
      const rec = byDate.get(iso);
      const hol = demoHolidays.find(
        (h) =>
          h.holiday_date === iso &&
          (!h.department_id || h.department_id === emp.department_id)
      );
      const leave = demoLeaves.find(
        (l) =>
          l.employee_id === emp.id &&
          l.approval_status === "approved" &&
          l.start_date <= iso &&
          l.end_date >= iso
      );
      const status =
        rec?.status ?? (hol ? "holiday" : leave ? "on_leave" : null);
      days.push({
        date: iso,
        status,
        check_in_at: rec?.check_in_at ?? null,
        check_out_at: rec?.check_out_at ?? null,
        total_working_minutes: rec?.total_working_minutes ?? 0,
        break_duration_minutes: rec?.break_duration_minutes ?? 0,
        late_duration_minutes: rec?.late_duration_minutes ?? 0,
        holiday_name: hol?.name ?? null,
        leave_type: leave?.leave_type ?? null,
        leave_reason: leave?.reason ?? null,
        schedule_name: rec?.schedule_name ?? "Core Remote Engineering",
        shift_name: rec?.shift_name ?? "General Day Shift",
        is_overnight: rec?.is_overnight ?? false,
        notes: rec?.notes ?? null,
      });
    }

    const totalMins = empRecords.reduce(
      (acc, r) => acc + r.total_working_minutes,
      0
    );
    const worked = empRecords.filter((r) => r.total_working_minutes > 0).length;

    return {
      summary: {
        employee_id: emp.id,
        employee_name: emp.full_name,
        employee_code: emp.employee_code,
        department_name: emp.department_name,
        designation: emp.designation,
        present_days: days.filter((d) => d.status === "present").length,
        absent_days: days.filter((d) => d.status === "absent").length,
        late_arrivals: days.filter((d) => d.status === "late").length,
        half_days: days.filter((d) => d.status === "half_day").length,
        leave_days: days.filter((d) => d.status === "on_leave").length,
        holiday_days: days.filter((d) => d.status === "holiday").length,
        total_working_hours: Math.round((totalMins / 60) * 100) / 100,
        average_daily_working_hours: worked
          ? Math.round((totalMins / worked / 60) * 100) / 100
          : 0,
      },
      year,
      month,
      days,
    };
  }, [
    demoEmployees,
    demoAttendance,
    demoHolidays,
    demoLeaves,
    employeeId,
    year,
    month,
  ]);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (isDemoRecord) {
      const demo = buildDemoCalendar();
      if (!demo) setError("Demo employee not found.");
      setCalendarData(demo);
      setSelectedDay(
        demo?.days.find((d) => d.status !== null) ?? demo?.days[0] ?? null
      );
      setLoading(false);
      return;
    }
    if (!authToken) {
      setError("Sign in as Admin/Manager to view live attendance calendar.");
      setLoading(false);
      return;
    }
    try {
      const res = await attendanceApi.getEmployeeCalendar(
        authToken,
        employeeId,
        year,
        month
      );
      setCalendarData(res);
      setSelectedDay(
        res.days.find((d) => d.status !== null) ?? res.days[0] ?? null
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load attendance calendar."
      );
    } finally {
      setLoading(false);
    }
  }, [isDemoRecord, buildDemoCalendar, authToken, employeeId, year, month]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  function prevMonth() {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  }

  const leadingEmptyDays = useMemo(() => {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return first === 0 ? 6 : first - 1; // Monday-first calendar
  }, [year, month]);

  const monthTitle = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric", timeZone: "UTC" }
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] text-xs text-zinc-500">
        Loading employee attendance calendar...
      </div>
    );
  }

  if (error || !calendarData) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-4">
        <Link
          href="/attendance"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Attendance</span>
        </Link>
        <Card className="p-8 text-center text-xs">
          <div className="text-sm font-semibold text-rose-300">
            {error ?? "Unable to load calendar."}
          </div>
          <div className="mt-4 flex justify-center gap-2">
            {!authToken ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-md bg-violet-600 px-3 py-2 text-white"
              >
                Sign In
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setDemoMode(true)}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-200"
            >
              Enable Demo Mode
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const { summary, days } = calendarData;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/attendance"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Attendance Dashboard</span>
        </Link>
        <Badge variant={isDemoRecord ? "amber" : "emerald"} dot>
          {isDemoRecord ? "DEMO ATTENDANCE CALENDAR" : "LIVE POSTGRESQL"}
        </Badge>
      </div>

      {/* Employee Summary Header */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold text-zinc-50">
                {summary.employee_name}
              </h1>
              <Badge variant="neutral">{summary.employee_code}</Badge>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {summary.designation} · {summary.department_name}
            </p>
          </div>
          <Link
            href={`/employees/${summary.employee_id}`}
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            View Employee Profile
          </Link>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            ["Present Days", summary.present_days, "text-emerald-400"],
            ["Absent Days", summary.absent_days, "text-rose-400"],
            ["Late Arrivals", summary.late_arrivals, "text-amber-400"],
            ["Half Days", summary.half_days, "text-orange-400"],
            ["Leave Days", summary.leave_days, "text-violet-300"],
            ["Total Hours", `${summary.total_working_hours}h`, "text-zinc-100"],
            [
              "Avg Daily Hours",
              `${summary.average_daily_working_hours}h`,
              "text-emerald-300",
            ],
          ].map(([lbl, val, cls]) => (
            <div
              key={String(lbl)}
              className="rounded-md border border-zinc-800/80 bg-zinc-950/70 p-3"
            >
              <div className="text-[11px] text-zinc-400">{lbl}</div>
              <div className={`mt-1 text-lg font-semibold ${cls}`}>{val}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Monthly Calendar + Day Detail Drawer */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={monthTitle}
            subtitle="Click any calendar date to inspect check-in/out, breaks, holidays, and approved leaves."
            action={
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={prevMonth}
                  className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={nextMonth}
                  className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            }
          />

          <div className="p-5">
            <div className="mb-2 grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-zinc-500">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: leadingEmptyDays }).map((_, i) => (
                <div key={`empty-${i}`} className="h-20 rounded-md bg-zinc-950/30" />
              ))}

              {days.map((day) => {
                const dayNum = Number(day.date.split("-")[2]);
                const isSelected = selectedDay?.date === day.date;
                const badgeCls = day.status
                  ? STATUS_COLORS[day.status]
                  : "border-zinc-800/70 bg-zinc-950/60 text-zinc-400";

                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`flex h-20 flex-col justify-between rounded-md border p-2 text-left transition-all ${badgeCls} ${
                      isSelected ? "ring-2 ring-violet-500" : "hover:border-zinc-600"
                    }`}
                  >
                    <span className="font-mono text-xs font-semibold">
                      {dayNum}
                    </span>
                    <div className="truncate text-[10px] font-medium">
                      {day.status
                        ? STATUS_LABEL[day.status]
                        : "—"}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Selected Date Details */}
        <Card>
          <CardHeader
            title={selectedDay ? `Details · ${selectedDay.date}` : "Select a Date"}
            subtitle="Check-in, check-out, schedule, holiday, and leave status."
          />
          <div className="p-5 text-xs">
            {!selectedDay ? (
              <p className="text-zinc-500">Click any date on the calendar.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-800/70 pb-2.5">
                  <span className="text-zinc-400">Status</span>
                  <Badge
                    variant={
                      selectedDay.status === "present"
                        ? "emerald"
                        : selectedDay.status === "late" ||
                            selectedDay.status === "half_day"
                          ? "amber"
                          : selectedDay.status === "on_leave"
                            ? "purple"
                            : selectedDay.status === "absent"
                              ? "rose"
                              : "neutral"
                    }
                    dot
                  >
                    {selectedDay.status
                      ? STATUS_LABEL[selectedDay.status]
                      : "No Record"}
                  </Badge>
                </div>

                {[
                  ["Check-In Time", fmtTime(selectedDay.check_in_at)],
                  ["Check-Out Time", fmtTime(selectedDay.check_out_at)],
                  [
                    "Total Working",
                    fmtMinutes(selectedDay.total_working_minutes),
                  ],
                  [
                    "Break Duration",
                    fmtMinutes(selectedDay.break_duration_minutes),
                  ],
                  [
                    "Late Duration",
                    fmtMinutes(selectedDay.late_duration_minutes),
                  ],
                  ["Schedule", selectedDay.schedule_name || "Default"],
                  ["Shift", selectedDay.shift_name || "General"],
                  [
                    "Overnight Shift",
                    selectedDay.is_overnight ? "Yes (Crosses Midnight)" : "No",
                  ],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between border-b border-zinc-800/60 pb-2"
                  >
                    <span className="inline-flex items-center gap-1.5 text-zinc-400">
                      <Clock className="h-3 w-3 text-zinc-500" />
                      {k}
                    </span>
                    <span className="font-mono text-zinc-100">{v}</span>
                  </div>
                ))}

                {selectedDay.holiday_name ? (
                  <div className="rounded-md border border-zinc-700 bg-zinc-900 p-3">
                    <div className="font-semibold text-zinc-200">
                      Holiday: {selectedDay.holiday_name}
                    </div>
                  </div>
                ) : null}

                {selectedDay.leave_type ? (
                  <div className="rounded-md border border-violet-500/30 bg-violet-500/10 p-3">
                    <div className="font-semibold capitalize text-violet-200">
                      Approved {selectedDay.leave_type} Leave
                    </div>
                    <div className="mt-1 text-zinc-300">
                      {selectedDay.leave_reason}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
