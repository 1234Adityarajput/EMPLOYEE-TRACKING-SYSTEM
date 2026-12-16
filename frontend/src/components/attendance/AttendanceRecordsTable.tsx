"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Eye,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type {
  AttendanceRecordItem,
  AttendanceStatus,
} from "@/types/attendance-management";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";

interface AttendanceRecordsTableProps {
  records: AttendanceRecordItem[];
  departments: DepartmentRead[];
  employees?: EmployeeListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  isDemoMode: boolean;
  search: string;
  departmentFilter: string;
  employeeFilter?: string;
  statusFilter: AttendanceStatus | "";
  startDate: string;
  endDate: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
  onSearchChange: (v: string) => void;
  onDepartmentChange: (v: string) => void;
  onEmployeeChange?: (v: string) => void;
  onStatusChange: (v: AttendanceStatus | "") => void;
  onStartDateChange: (v: string) => void;
  onEndDateChange: (v: string) => void;
  onSortChange: (col: string) => void;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
}

const STATUS_BADGE: Record<
  AttendanceStatus,
  { label: string; variant: "emerald" | "rose" | "amber" | "purple" | "neutral" }
> = {
  present: { label: "Present", variant: "emerald" },
  absent: { label: "Absent", variant: "rose" },
  late: { label: "Late", variant: "amber" },
  half_day: { label: "Half Day", variant: "amber" },
  on_leave: { label: "On Leave", variant: "purple" },
  holiday: { label: "Holiday", variant: "neutral" },
  weekly_off: { label: "Weekly Off", variant: "neutral" },
  pending_verification: { label: "Pending Verif.", variant: "amber" },
};

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function fmtMinutes(mins: number): string {
  if (mins <= 0) return "0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function AttendanceRecordsTable({
  records,
  departments,
  employees = [],
  total,
  page,
  pageSize,
  totalPages,
  loading,
  isDemoMode,
  search,
  departmentFilter,
  employeeFilter = "",
  statusFilter,
  startDate,
  endDate,
  sortBy,
  sortOrder,
  onSearchChange,
  onDepartmentChange,
  onEmployeeChange,
  onStatusChange,
  onStartDateChange,
  onEndDateChange,
  onSortChange,
  onPageChange,
  onPageSizeChange,
}: AttendanceRecordsTableProps) {
  const [inspectRecord, setInspectRecord] =
    useState<AttendanceRecordItem | null>(null);

  const renderSort = (col: string, label: string) => (
    <button
      type="button"
      onClick={() => onSortChange(col)}
      className="inline-flex items-center gap-1 font-medium text-zinc-400 hover:text-zinc-100"
    >
      <span>{label}</span>
      <ArrowUpDown
        className={`h-3 w-3 ${
          sortBy === col ? "text-violet-400" : "text-zinc-600"
        }`}
      />
      {sortBy === col ? (
        <span className="text-[10px] text-violet-400">
          {sortOrder === "asc" ? "↑" : "↓"}
        </span>
      ) : null}
    </button>
  );

  return (
    <>
      <Card>
        <CardHeader
          title="Attendance Records"
          subtitle="Calculated daily attendance with check-in/out, breaks, late arrival, and shift metadata."
          action={
            <Badge variant={isDemoMode ? "amber" : "emerald"} dot>
              {isDemoMode ? "DEMO RECORDS" : "LIVE POSTGRESQL"}
            </Badge>
          }
        />

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950/50 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search employee or ID..."
                aria-label="Search attendance records"
                className="h-8.5 w-48 rounded-md border border-zinc-800 bg-zinc-950 pl-8 pr-2.5 text-zinc-100 placeholder:text-zinc-500 focus:border-violet-500/60 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => onDepartmentChange(e.target.value)}
              className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200 focus:border-violet-500/60 focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            {onEmployeeChange ? (
              <select
                aria-label="Filter by employee"
                value={employeeFilter}
                onChange={(e) => onEmployeeChange(e.target.value)}
                className="h-8.5 max-w-[190px] rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200 focus:border-violet-500/60 focus:outline-none"
              >
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.first_name} {emp.last_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            ) : null}

            <select
              aria-label="Filter by attendance status"
              value={statusFilter}
              onChange={(e) =>
                onStatusChange(e.target.value as AttendanceStatus | "")
              }
              className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200 focus:border-violet-500/60 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="late">Late</option>
              <option value="half_day">Half Day</option>
              <option value="on_leave">On Leave</option>
              <option value="holiday">Holiday</option>
              <option value="weekly_off">Weekly Off</option>
              <option value="pending_verification">Pending Verification</option>
            </select>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Filter start date"
                value={startDate}
                onChange={(e) => onStartDateChange(e.target.value)}
                className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-zinc-200 focus:border-violet-500/60 focus:outline-none"
              />
              <span className="text-zinc-500">to</span>
              <input
                type="date"
                aria-label="Filter end date"
                value={endDate}
                onChange={(e) => onEndDateChange(e.target.value)}
                className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-zinc-200 focus:border-violet-500/60 focus:outline-none"
              />
            </div>
          </div>

          <span className="text-[11px] text-zinc-500">
            {total} record{total === 1 ? "" : "s"}
          </span>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-950/60 text-zinc-400">
                <th className="px-5 py-3">
                  {renderSort("employee_name", "Employee Name")}
                </th>
                <th className="px-4 py-3 font-medium">Employee ID</th>
                <th className="px-4 py-3">
                  {renderSort("department", "Department")}
                </th>
                <th className="px-4 py-3 font-medium">Shift</th>
                <th className="px-4 py-3">
                  {renderSort("attendance_date", "Date")}
                </th>
                <th className="px-4 py-3">
                  {renderSort("check_in_at", "First Login")}
                </th>
                <th className="px-4 py-3 font-medium">Last Logout</th>
                <th className="px-4 py-3">
                  {renderSort("total_working_minutes", "Working")}
                </th>
                <th className="px-4 py-3 font-medium">Active</th>
                <th className="px-4 py-3 font-medium">Idle</th>
                <th className="px-4 py-3 font-medium">Break</th>
                <th className="px-4 py-3 font-medium">Late</th>
                <th className="px-4 py-3">{renderSort("status", "Status")}</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td
                    colSpan={14}
                    className="px-5 py-10 text-center text-zinc-500"
                  >
                    Loading attendance records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className="px-5 py-10 text-center text-zinc-500"
                  >
                    No attendance records match the current filters.
                  </td>
                </tr>
              ) : (
                records.map((rec) => {
                  const cfg = STATUS_BADGE[rec.status] ?? {
                    label: rec.status,
                    variant: "neutral" as const,
                  };
                  return (
                    <tr key={rec.id} className="hover:bg-zinc-900/50">
                      <td className="px-5 py-3 font-medium text-zinc-100">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/attendance/detail?employeeId=${rec.employee_id}&date=${rec.attendance_date}`}
                            className="hover:text-violet-300"
                          >
                            {rec.employee_name}
                          </Link>
                          {rec.is_demo ? (
                            <span className="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
                              DEMO
                            </span>
                          ) : null}
                          {rec.is_overnight ? (
                            <span className="rounded bg-violet-500/15 px-1 py-0.5 text-[9px] font-semibold text-violet-300">
                              NIGHT
                            </span>
                          ) : null}
                          {rec.is_regularized ? (
                            <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-semibold text-emerald-300">
                              REG
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-300">
                        {rec.employee_code}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {rec.department_name}
                      </td>
                      <td className="px-4 py-3 text-zinc-400">
                        {rec.shift_name || rec.schedule_name || "General"}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-300">
                        {rec.attendance_date}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-200">
                        {fmtTime(rec.check_in_at)}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-200">
                        {fmtTime(rec.check_out_at)}
                      </td>
                      <td className="px-4 py-3 font-mono text-emerald-400">
                        {fmtMinutes(rec.total_working_minutes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-200">
                        {fmtMinutes(rec.active_minutes ?? rec.total_working_minutes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {fmtMinutes(rec.idle_minutes ?? 0)}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {fmtMinutes(rec.break_duration_minutes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-amber-300">
                        {rec.late_duration_minutes > 0
                          ? fmtMinutes(rec.late_duration_minutes)
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={cfg.variant} dot>
                          {cfg.label}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/attendance/detail?employeeId=${rec.employee_id}&date=${rec.attendance_date}`}
                            className="rounded border border-violet-500/30 bg-violet-500/10 px-2 py-1 text-[11px] font-medium text-violet-300 hover:bg-violet-500/20"
                            title="Full Timeline & Regularization Detail"
                          >
                            Timeline
                          </Link>
                          <button
                            type="button"
                            onClick={() => setInspectRecord(rec)}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900"
                            title="Quick Inspect"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <Link
                            href={`/attendance/employees/${rec.employee_id}`}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-violet-300 hover:bg-zinc-900"
                            title="Monthly Attendance Calendar"
                          >
                            <Calendar className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 px-5 py-3 text-xs text-zinc-400">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-zinc-200 focus:outline-none"
            >
              <option value={8}>8</option>
              <option value={15}>15</option>
              <option value={30}>30</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px]">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Card>

      {/* Attendance Detail Modal */}
      {inspectRecord ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[1px]">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  {inspectRecord.employee_name} ({inspectRecord.employee_code})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Attendance Detail · {inspectRecord.attendance_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              {[
                ["Department", inspectRecord.department_name],
                ["Status", STATUS_BADGE[inspectRecord.status].label],
                ["Schedule", inspectRecord.schedule_name || "Default"],
                ["Shift", inspectRecord.shift_name || "General"],
                ["Overnight Shift", inspectRecord.is_overnight ? "Yes" : "No"],
                ["Check-In", fmtTime(inspectRecord.check_in_at)],
                ["Check-Out", fmtTime(inspectRecord.check_out_at)],
                [
                  "Total Working",
                  fmtMinutes(inspectRecord.total_working_minutes),
                ],
                [
                  "Break Duration",
                  fmtMinutes(inspectRecord.break_duration_minutes),
                ],
                [
                  "Late Duration",
                  fmtMinutes(inspectRecord.late_duration_minutes),
                ],
                ["Notes", inspectRecord.notes || "—"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between border-b border-zinc-800/60 pb-2"
                >
                  <span className="text-zinc-400">{k}</span>
                  <span className="font-mono text-zinc-100">{v}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800 px-5 py-3 text-xs">
              <div className="flex items-center gap-3">
                <Link
                  href={`/attendance/detail?employeeId=${inspectRecord.employee_id}&date=${inspectRecord.attendance_date}`}
                  onClick={() => setInspectRecord(null)}
                  className="font-medium text-emerald-400 hover:text-emerald-300"
                >
                  Open Chronological Timeline →
                </Link>
                <Link
                  href={`/attendance/employees/${inspectRecord.employee_id}`}
                  onClick={() => setInspectRecord(null)}
                  className="text-violet-400 hover:text-violet-300"
                >
                  Monthly Calendar →
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
