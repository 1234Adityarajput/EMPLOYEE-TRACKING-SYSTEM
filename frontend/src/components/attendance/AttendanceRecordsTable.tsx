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
      className="inline-flex items-center gap-1 font-medium text-[#776B63] hover:text-[#352C28]"
    >
      <span>{label}</span>
      <ArrowUpDown
        className={`h-3 w-3 ${
          sortBy === col ? "text-[#B88B72]" : "text-[#A59A91]"
        }`}
      />
      {sortBy === col ? (
        <span className="text-[10px] text-[#B88B72]">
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] bg-[#F5EFE6]/65 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#352C28]0" />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search employee or ID..."
                aria-label="Search attendance records"
                className="h-8.5 w-48 rounded-md border border-[#E9DED2] bg-white pl-8 pr-2.5 text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => onDepartmentChange(e.target.value)}
              className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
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
                className="h-8.5 max-w-[190px] rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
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
              className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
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
                className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
              />
              <span className="text-[#352C28]0">to</span>
              <input
                type="date"
                aria-label="Filter end date"
                value={endDate}
                onChange={(e) => onEndDateChange(e.target.value)}
                className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
          </div>

          <span className="text-[11px] text-[#352C28]0">
            {total} record{total === 1 ? "" : "s"}
          </span>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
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
            <tbody className="divide-y divide-[#E9DED2]">
              {loading ? (
                <tr>
                  <td
                    colSpan={14}
                    className="px-5 py-10 text-center text-[#352C28]0"
                  >
                    Loading attendance records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className="px-5 py-10 text-center text-[#352C28]0"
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
                    <tr key={rec.id} className="hover:bg-[#E8D9C7]/55/50">
                      <td className="px-5 py-3 font-medium text-[#352C28]">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/attendance/detail?employeeId=${rec.employee_id}&date=${rec.attendance_date}`}
                            className="hover:text-[#493A34]"
                          >
                            {rec.employee_name}
                          </Link>
                          {rec.is_demo ? (
                            <span className="rounded bg-[#C59653]/14 px-1 py-0.5 text-[9px] font-semibold text-[#8C6429]">
                              DEMO
                            </span>
                          ) : null}
                          {rec.is_overnight ? (
                            <span className="rounded bg-[#C99591]/15 px-1 py-0.5 text-[9px] font-semibold text-[#8A614A]">
                              NIGHT
                            </span>
                          ) : null}
                          {rec.is_regularized ? (
                            <span className="rounded bg-[#54856D]/14 px-1 py-0.5 text-[9px] font-semibold text-[#3E6B55]">
                              REG
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {rec.employee_code}
                      </td>
                      <td className="px-4 py-3 text-[#352C28]">
                        {rec.department_name}
                      </td>
                      <td className="px-4 py-3 text-[#776B63]">
                        {rec.shift_name || rec.schedule_name || "General"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {rec.attendance_date}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {fmtTime(rec.check_in_at)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {fmtTime(rec.check_out_at)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#54856D]">
                        {fmtMinutes(rec.total_working_minutes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {fmtMinutes(rec.active_minutes ?? rec.total_working_minutes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#776B63]">
                        {fmtMinutes(rec.idle_minutes ?? 0)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#776B63]">
                        {fmtMinutes(rec.break_duration_minutes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#8C6429]">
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
                            className="rounded border border-[#D5B9A9] bg-[#C99591]/12 px-2 py-1 text-[11px] font-medium text-[#8A614A] hover:bg-[#C99591]/25"
                            title="Full Timeline & Regularization Detail"
                          >
                            Timeline
                          </Link>
                          <button
                            type="button"
                            onClick={() => setInspectRecord(rec)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                            title="Quick Inspect"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <Link
                            href={`/attendance/employees/${rec.employee_id}`}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#8A614A] hover:bg-[#E8D9C7]/55"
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded border border-[#E9DED2] bg-white px-2 py-1 text-[#352C28] focus:outline-none"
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
              className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Card>

      {/* Attendance Detail Modal */}
      {inspectRecord ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[1px]">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
          >
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-[#352C28]">
                  {inspectRecord.employee_name} ({inspectRecord.employee_code})
                </h3>
                <p className="text-[11px] text-[#776B63]">
                  Attendance Detail · {inspectRecord.attendance_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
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
                  className="flex items-center justify-between border-b border-[#E9DED2] pb-2"
                >
                  <span className="text-[#776B63]">{k}</span>
                  <span className="font-mono text-[#352C28]">{v}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-[#E9DED2] px-5 py-3 text-xs">
              <div className="flex items-center gap-3">
                <Link
                  href={`/attendance/detail?employeeId=${inspectRecord.employee_id}&date=${inspectRecord.attendance_date}`}
                  onClick={() => setInspectRecord(null)}
                  className="font-medium text-[#54856D] hover:text-[#3E6B55]"
                >
                  Open Chronological Timeline →
                </Link>
                <Link
                  href={`/attendance/employees/${inspectRecord.employee_id}`}
                  onClick={() => setInspectRecord(null)}
                  className="text-[#B88B72] hover:text-[#493A34]"
                >
                  Monthly Calendar →
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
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
