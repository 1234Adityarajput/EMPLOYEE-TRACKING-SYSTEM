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
            <Badge variant="amber" dot>
              DEMO DATA
            </Badge>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, ID, app..."
                aria-label="Search workforce table"
                className="h-7.5 w-48 rounded-md border border-zinc-800 bg-zinc-950 pl-8 pr-2.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-violet-500/60 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="h-7.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-200 focus:border-violet-500/60 focus:outline-none"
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/70 bg-zinc-950/40 px-5 py-2.5">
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
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                <span>{status}</span>
                <span className="font-mono text-[10px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] text-zinc-500">
          Showing {filtered.length} employee{filtered.length === 1 ? "" : "s"}
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800/80 bg-zinc-950/60 text-zinc-400">
              <th className="px-5 py-3 font-medium">Employee</th>
              <th className="px-4 py-3 font-medium">Employee ID</th>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Start Time</th>
              <th className="px-4 py-3 font-medium">Active Duration</th>
              <th className="px-4 py-3 font-medium">Current Application</th>
              <th className="px-5 py-3 font-medium">Device Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {pagedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-5 py-10 text-center text-xs text-zinc-500"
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
                        ? "bg-violet-500/10"
                        : "hover:bg-zinc-900/60"
                    }`}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900 text-[10px] font-semibold text-zinc-200">
                          {getInitials(emp.name)}
                        </div>
                        <div>
                          <div className="font-medium text-zinc-100">
                            {emp.name}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {emp.locationLabel}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-300">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {emp.department}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_BADGE_MAP[emp.status]} dot>
                        {emp.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-400">
                      {emp.workStartTime}
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-200">
                      {formatDuration(emp.activeDurationMinutes)}
                    </td>
                    <td className="px-4 py-3 text-zinc-300">{emp.currentApp}</td>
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
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800 bg-zinc-950/90 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="font-semibold text-zinc-100">
                {selectedEmployee.name}
              </span>{" "}
              <span className="text-zinc-500">
                ({selectedEmployee.roleTitle})
              </span>
            </div>
            <span className="font-mono text-zinc-400">
              Host: {selectedEmployee.deviceHost}
            </span>
            <span className="text-emerald-400">
              Focus Score: {selectedEmployee.productivityScore}%
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEmployee(null)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            aria-label="Close employee details"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 px-5 py-3 text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <span>Rows per page:</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:outline-none"
          >
            <option value={6}>6</option>
            <option value={10}>10</option>
            <option value={14}>14</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-zinc-400">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1}
            className="inline-flex items-center rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900 disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage >= totalPages}
            className="inline-flex items-center rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900 disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Card>
  );
}
