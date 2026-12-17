"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { EmployeeLiveStatus, EmployeeStatusRow } from "@/types/dashboard";

interface LiveWorkforceTableProps {
  employees: EmployeeStatusRow[];
  title?: string;
  subtitle?: string;
  initialPageSize?: number;
  badgeLabel?: string;
}

const STATUS_BADGE_MAP: Record<
  EmployeeLiveStatus,
  "emerald" | "amber" | "purple" | "neutral"
> = {
  Active: "emerald",
  Idle: "amber",
  "On Break": "purple",
  Offline: "neutral",
};

const STATUS_OPTIONS: ("All" | EmployeeLiveStatus)[] = [
  "All",
  "Active",
  "Idle",
  "On Break",
  "Offline",
];

function formatDuration(minutes: number): string {
  if (minutes <= 0) return "0m";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function LiveWorkforceTable({
  employees,
  title = "Live Workforce Status",
  subtitle = "Real-time employee session & endpoint preview (demo dataset until agent tracking connects).",
  initialPageSize = 6,
  badgeLabel = "DEMO DATA",
}: LiveWorkforceTableProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | EmployeeLiveStatus>(
    "All"
  );
  const [departmentFilter, setDepartmentFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [selectedEmployee, setSelectedEmployee] =
    useState<EmployeeStatusRow | null>(null);

  const departments = useMemo(() => {
    const unique = Array.from(new Set(employees.map((e) => e.department))).sort();
    return ["All", ...unique];
  }, [employees]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return employees.filter((emp) => {
      const matchesStatus =
        statusFilter === "All" || emp.status === statusFilter;
      const matchesDept =
        departmentFilter === "All" || emp.department === departmentFilter;
      const matchesQuery =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.currentApp.toLowerCase().includes(q);
      return matchesStatus && matchesDept && matchesQuery;
    });
  }, [employees, query, statusFilter, departmentFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={subtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={badgeLabel === "LIVE DB" ? "emerald" : "amber"} dot>
              {badgeLabel}
            </Badge>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#A59A91]" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, ID, app..."
                aria-label="Search workforce table"
                className="h-8 w-48 rounded-[9px] border border-[#E9DED2] bg-white pl-8 pr-2.5 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-[9px] border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            >
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept === "All" ? "All Departments" : dept}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] bg-[#F5EFE6]/70 px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_OPTIONS.map((status) => {
            const active = statusFilter === status;
            const count =
              status === "All"
                ? employees.length
                : employees.filter((e) => e.status === status).length;
            return (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#C99591]/50 bg-[#C99591]/18 text-[#493A34]"
                    : "border-[#E9DED2] bg-white text-[#776B63] hover:border-[#D5B9A9] hover:text-[#352C28]"
                }`}
              >
                <span>{status}</span>
                <span className="font-mono text-[10px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] text-[#776B63]">
          Showing {filtered.length} employee{filtered.length === 1 ? "" : "s"}
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E9DED2] bg-[#FAF7F2] text-[#776B63]">
              <th className="px-5 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Employee</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Employee ID</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Department</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Status</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Start Time</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Active Duration</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Current Application</th>
              <th className="px-5 py-3 font-semibold uppercase tracking-[0.04em] text-[11px]">Device Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]/70">
            {pagedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-5 py-10 text-center text-xs text-[#776B63]"
                >
                  No employees match your current search or status filters.
                </td>
              </tr>
            ) : (
              pagedRows.map((emp) => {
                const isSelected = selectedEmployee?.id === emp.id;
                return (
                  <tr
                    key={emp.id}
                    onClick={() =>
                      setSelectedEmployee(isSelected ? null : emp)
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#C99591]/12"
                        : "hover:bg-[#FAF7F2]"
                    }`}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#D5B9A9] bg-[#E8D9C7] text-[10px] font-semibold text-[#493A34]">
                          {getInitials(emp.name)}
                        </div>
                        <div>
                          <div className="font-medium text-[#352C28]">
                            {emp.name}
                          </div>
                          <div className="text-[11px] text-[#776B63]">
                            {emp.locationLabel}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#776B63]">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3 text-[#352C28]">
                      {emp.department}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_BADGE_MAP[emp.status]} dot>
                        {emp.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#776B63]">
                      {emp.workStartTime}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-[#352C28]">
                      {formatDuration(emp.activeDurationMinutes)}
                    </td>
                    <td className="px-4 py-3 text-[#352C28]">{emp.currentApp}</td>
                    <td className="px-5 py-3">
                      <Badge
                        variant={
                          emp.deviceStatus === "Connected"
                            ? "emerald"
                            : emp.deviceStatus === "Idle Sleep"
                              ? "amber"
                              : "neutral"
                        }
                      >
                        {emp.deviceStatus}
                      </Badge>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Selected Employee Inspection Panel */}
      {selectedEmployee ? (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E9DED2] bg-[#F5EFE6]/70 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="font-semibold text-[#352C28]">
                {selectedEmployee.name}
              </span>{" "}
              <span className="text-[#776B63]">
                ({selectedEmployee.roleTitle})
              </span>
            </div>
            <span className="font-mono text-[#776B63]">
              Host: {selectedEmployee.deviceHost}
            </span>
            <span className="font-semibold text-[#54856D]">
              App Ratio: {selectedEmployee.productivityScore}%
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEmployee(null)}
            className="rounded-lg p-1 text-[#776B63] hover:bg-[#E8D9C7]/60 hover:text-[#352C28]"
            aria-label="Close employee details"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
        <div className="flex items-center gap-2">
          <span>Rows per page:</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-[#E9DED2] bg-white px-2 py-1 text-xs text-[#352C28] focus:outline-none"
          >
            <option value={6}>6</option>
            <option value={10}>10</option>
            <option value={14}>14</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-[#776B63]">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1}
            className="inline-flex items-center rounded-lg border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/45 disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage >= totalPages}
            className="inline-flex items-center rounded-lg border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/45 disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Card>
  );
}
