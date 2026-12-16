"use client";

import { Calendar, Filter, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { AnalyticsDatePreset } from "@/types/analytics-reporting";

export interface FilterOption {
  id: string;
  label: string;
}

interface AnalyticsFilterBarProps {
  dateRange: AnalyticsDatePreset;
  onDateRangeChange: (val: AnalyticsDatePreset) => void;
  startDate: string;
  onStartDateChange: (val: string) => void;
  endDate: string;
  onEndDateChange: (val: string) => void;
  departmentId?: string;
  onDepartmentChange?: (val: string) => void;
  departments?: FilterOption[];
  employeeId?: string;
  onEmployeeChange?: (val: string) => void;
  employees?: FilterOption[];
  projectId?: string;
  onProjectChange?: (val: string) => void;
  projects?: FilterOption[];
  timezone?: string;
  onTimezoneChange?: (val: string) => void;
  search?: string;
  onSearchChange?: (val: string) => void;
  onRefresh?: () => void;
  loading?: boolean;
  isDemoMode: boolean;
  scopeLabel?: string;
}

const DATE_PRESETS: Array<{ value: AnalyticsDatePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "this_month", label: "This Month" },
  { value: "previous_month", label: "Previous Month" },
  { value: "custom", label: "Custom Range" },
];

const TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Singapore",
];

export function AnalyticsFilterBar({
  dateRange,
  onDateRangeChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  departmentId,
  onDepartmentChange,
  departments,
  employeeId,
  onEmployeeChange,
  employees,
  projectId,
  onProjectChange,
  projects,
  timezone = "UTC",
  onTimezoneChange,
  search,
  onSearchChange,
  onRefresh,
  loading = false,
  isDemoMode,
  scopeLabel,
}: AnalyticsFilterBarProps) {
  return (
    <div className="space-y-3 rounded-lg border border-zinc-800/90 bg-[#111114] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="mr-1 h-3.5 w-3.5 text-violet-400" />
          {DATE_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onDateRangeChange(p.value)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                dateRange === p.value
                  ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {isDemoMode ? (
            <Badge variant="amber" dot>
              DEMO DATA
            </Badge>
          ) : (
            <Badge variant="emerald" dot>
              {scopeLabel || "LIVE DATABASE"}
            </Badge>
          )}
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Filter className="h-3.5 w-3.5 text-zinc-500" />

        {dateRange === "custom" ? (
          <>
            <input
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            />
            <span className="text-xs text-zinc-500">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            />
          </>
        ) : null}

        {onSearchChange !== undefined ? (
          <input
            type="text"
            value={search ?? ""}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search employee name or code..."
            className="w-52 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500"
          />
        ) : null}

        {onDepartmentChange && departments ? (
          <select
            value={departmentId ?? ""}
            onChange={(e) => onDepartmentChange(e.target.value)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        ) : null}

        {onEmployeeChange && employees ? (
          <select
            value={employeeId ?? ""}
            onChange={(e) => onEmployeeChange(e.target.value)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="">All Employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.label}
              </option>
            ))}
          </select>
        ) : null}

        {onProjectChange && projects ? (
          <select
            value={projectId ?? ""}
            onChange={(e) => onProjectChange(e.target.value)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        ) : null}

        {onTimezoneChange ? (
          <select
            value={timezone}
            onChange={(e) => onTimezoneChange(e.target.value)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            title="Report Timezone"
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                TZ: {tz}
              </option>
            ))}
          </select>
        ) : null}
      </div>
    </div>
  );
}
