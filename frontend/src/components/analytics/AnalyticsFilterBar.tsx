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
    <div className="space-y-3 rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="mr-1 h-3.5 w-3.5 text-[#B88B72]" />
          {DATE_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onDateRangeChange(p.value)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                dateRange === p.value
                  ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                  : "border-[#E9DED2] bg-white text-[#776B63] hover:border-[#D5B9A9] hover:text-[#352C28]"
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
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#352C28] hover:border-[#D5B9A9] hover:text-[#352C28] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Filter className="h-3.5 w-3.5 text-[#352C28]0" />

        {dateRange === "custom" ? (
          <>
            <input
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            />
            <span className="text-xs text-[#352C28]0">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            />
          </>
        ) : null}

        {onSearchChange !== undefined ? (
          <input
            type="text"
            value={search ?? ""}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search employee name or code..."
            className="w-52 rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28] placeholder:text-[#A59A91]"
          />
        ) : null}

        {onDepartmentChange && departments ? (
          <select
            value={departmentId ?? ""}
            onChange={(e) => onDepartmentChange(e.target.value)}
            className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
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
            className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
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
            className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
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
            className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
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
