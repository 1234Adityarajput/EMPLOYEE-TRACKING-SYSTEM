"use client";

import {
  ChevronLeft,
  ChevronRight,
  Laptop,
  LayoutGrid,
  List,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type {
  DepartmentRead,
  DeviceConnectionStatus,
} from "@/types/employee-management";
import type {
  LiveEmployeeBoardItem,
  LiveWorkStatus,
  MonitoringSortField,
} from "@/types/live-monitoring";

interface LiveMonitoringBoardProps {
  items: LiveEmployeeBoardItem[];
  departments: DepartmentRead[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  isDemoMode: boolean;
  viewMode: "grid" | "table";
  search: string;
  departmentFilter: string;
  statusFilter: LiveWorkStatus | "";
  deviceStatusFilter: DeviceConnectionStatus | "";
  sortBy: MonitoringSortField;
  sortOrder: "asc" | "desc";
  onViewModeChange: (v: "grid" | "table") => void;
  onSearchChange: (v: string) => void;
  onDepartmentChange: (v: string) => void;
  onStatusChange: (v: LiveWorkStatus | "") => void;
  onDeviceStatusChange: (v: DeviceConnectionStatus | "") => void;
  onSortByChange: (v: MonitoringSortField) => void;
  onSortOrderToggle: () => void;
  onPageChange: (p: number) => void;
  onSelectEmployee: (item: LiveEmployeeBoardItem) => void;
}

const STATUS_BADGE: Record<
  LiveWorkStatus,
  { label: string; variant: "emerald" | "amber" | "purple" | "rose" | "neutral" }
> = {
  active: { label: "Active", variant: "emerald" },
  idle: { label: "Idle", variant: "amber" },
  on_break: { label: "On Break", variant: "purple" },
  offline: { label: "Offline", variant: "rose" },
  not_started: { label: "Not Started", variant: "neutral" },
};

const QUICK_FILTERS: { key: LiveWorkStatus | ""; label: string }[] = [
  { key: "", label: "All Employees" },
  { key: "active", label: "Active" },
  { key: "idle", label: "Idle" },
  { key: "on_break", label: "On Break" },
  { key: "offline", label: "Offline" },
  { key: "not_started", label: "Not Started" },
];

function fmtDur(secs: number): string {
  if (secs <= 0) return "0m";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function LiveMonitoringBoard({
  items,
  departments,
  total,
  page,
  totalPages,
  loading,
  isDemoMode,
  viewMode,
  search,
  departmentFilter,
  statusFilter,
  deviceStatusFilter,
  sortBy,
  sortOrder,
  onViewModeChange,
  onSearchChange,
  onDepartmentChange,
  onStatusChange,
  onDeviceStatusChange,
  onSortByChange,
  onSortOrderToggle,
  onPageChange,
  onSelectEmployee,
}: LiveMonitoringBoardProps) {
  return (
    <Card>
      <CardHeader
        title="Live Employee Status Board"
        subtitle="Click any employee card or row to inspect live session, timeline, device, and app telemetry."
        action={
          <div className="flex items-center gap-2">
            <Badge variant={isDemoMode ? "amber" : "emerald"} dot>
              {isDemoMode ? "DEMO STREAM" : "LIVE STREAM"}
            </Badge>
            <div className="inline-flex rounded-md border border-[#E9DED2] bg-white p-0.5">
              <button
                type="button"
                onClick={() => onViewModeChange("grid")}
                className={`rounded p-1.5 ${
                  viewMode === "grid"
                    ? "bg-[#E6D8CA] text-[#352C28]"
                    : "text-[#352C28]0 hover:text-[#352C28]"
                }`}
                aria-label="Grid view"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange("table")}
                className={`rounded p-1.5 ${
                  viewMode === "table"
                    ? "bg-[#E6D8CA] text-[#352C28]"
                    : "text-[#352C28]0 hover:text-[#352C28]"
                }`}
                aria-label="Table view"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        }
      />

      {/* Quick Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] bg-[#F5EFE6]/60 px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_FILTERS.map((f) => {
            const active = statusFilter === f.key;
            return (
              <button
                key={f.label}
                type="button"
                onClick={() => onStatusChange(f.key)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                    : "border-[#E9DED2] bg-white text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-[#352C28]0">
          {total} matching employee{total === 1 ? "" : "s"}
        </span>
      </div>

      {/* Search, Department, Device, Sort Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E9DED2] bg-[#F5EFE6]/75 px-5 py-3 text-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#352C28]0" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search name or ID..."
            aria-label="Search live board"
            className="h-8.5 w-52 rounded-md border border-[#E9DED2] bg-white pl-8 pr-2.5 text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by department"
          value={departmentFilter}
          onChange={(e) => onDepartmentChange(e.target.value)}
          className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by device status"
          value={deviceStatusFilter}
          onChange={(e) =>
            onDeviceStatusChange(e.target.value as DeviceConnectionStatus | "")
          }
          className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
        >
          <option value="">All Device States</option>
          <option value="connected">Connected</option>
          <option value="idle">Idle</option>
          <option value="offline">Offline</option>
        </select>

        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-[#352C28]0">Sort:</span>
          <select
            aria-label="Sort live employees"
            value={sortBy}
            onChange={(e) =>
              onSortByChange(e.target.value as MonitoringSortField)
            }
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
          >
            <option value="active_seconds">Active Duration</option>
            <option value="session_started_at">Session Start Time</option>
            <option value="last_activity_at">Last Activity</option>
            <option value="full_name">Employee Name</option>
          </select>
          <button
            type="button"
            onClick={onSortOrderToggle}
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 font-mono text-[#352C28] hover:bg-[#E8D9C7]/55"
          >
            {sortOrder === "desc" ? "↓ Desc" : "↑ Asc"}
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="p-10 text-center text-xs text-[#352C28]0">
          Synchronizing live workforce board...
        </div>
      ) : items.length === 0 ? (
        <div className="p-10 text-center text-xs text-[#352C28]0">
          No employees match your monitoring filters.
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const st = STATUS_BADGE[item.status];
            return (
              <button
                key={item.employee_id}
                type="button"
                onClick={() => onSelectEmployee(item)}
                className="flex flex-col rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-4 text-left transition-all hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/55"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D5B9A9] bg-[#E8D9C7]/55 text-xs font-semibold text-[#352C28]">
                      {getInitials(item.full_name)}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[#352C28]">
                        <span>{item.full_name}</span>
                        {item.is_demo ? (
                          <span className="rounded bg-[#C59653]/14 px-1 py-0.5 text-[9px] font-semibold text-[#8C6429]">
                            DEMO
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-[#776B63]">
                        {item.employee_code} · {item.department_name}
                      </div>
                      <div className="text-[11px] text-[#352C28]0">
                        {item.designation}
                      </div>
                    </div>
                  </div>
                  <Badge variant={st.variant} dot>
                    {st.label}
                  </Badge>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#E9DED2] py-2.5 text-[11px]">
                  <div>
                    <div className="text-[#352C28]0">Active</div>
                    <div className="font-mono font-medium text-[#54856D]">
                      {fmtDur(item.active_seconds)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#352C28]0">Idle</div>
                    <div className="font-mono font-medium text-[#A87A35]">
                      {fmtDur(item.idle_seconds)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#352C28]0">Break</div>
                    <div className="font-mono font-medium text-[#8A614A]">
                      {fmtDur(item.break_seconds)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1 text-[11px] text-[#776B63]">
                  <div className="flex justify-between">
                    <span className="text-[#352C28]0">Start / Total</span>
                    <span className="font-mono text-[#352C28]">
                      {fmtTime(item.session_started_at)} ·{" "}
                      {fmtDur(item.total_session_seconds)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#352C28]0">Device</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[#352C28]">
                      <Laptop className="h-3 w-3 text-[#352C28]0" />
                      {item.device?.device_name ?? "Unassigned"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#352C28]0">Activity / Heartbeat</span>
                    <span className="font-mono text-[#776B63]">
                      {fmtTime(item.last_activity_at)} /{" "}
                      {fmtTime(item.last_heartbeat_at)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-5 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Dept & Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Start</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Active</th>
                <th className="px-4 py-3 font-medium">Idle</th>
                <th className="px-4 py-3 font-medium">Break</th>
                <th className="px-4 py-3 font-medium">Device</th>
                <th className="px-5 py-3 font-medium">Activity / HB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {items.map((item) => {
                const st = STATUS_BADGE[item.status];
                return (
                  <tr
                    key={item.employee_id}
                    onClick={() => onSelectEmployee(item)}
                    className="cursor-pointer hover:bg-[#E8D9C7]/55/50"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#D5B9A9] bg-[#E8D9C7]/55 text-[10px] font-semibold text-[#352C28]">
                          {getInitials(item.full_name)}
                        </div>
                        <div>
                          <div className="font-medium text-[#352C28]">
                            {item.full_name}
                          </div>
                          <div className="font-mono text-[10px] text-[#352C28]0">
                            {item.employee_code}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-[#352C28]">{item.department_name}</div>
                      <div className="text-[10px] text-[#352C28]0">
                        {item.designation}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={st.variant} dot>
                        {st.label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#352C28]">
                      {fmtTime(item.session_started_at)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#352C28]">
                      {fmtDur(item.total_session_seconds)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#54856D]">
                      {fmtDur(item.active_seconds)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#A87A35]">
                      {fmtDur(item.idle_seconds)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#8A614A]">
                      {fmtDur(item.break_seconds)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#352C28]">
                      {item.device?.device_name ?? "—"}
                    </td>
                    <td className="px-5 py-3 font-mono text-[#776B63]">
                      {fmtTime(item.last_activity_at)} /{" "}
                      {fmtTime(item.last_heartbeat_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
        <span className="font-mono text-[11px]">
          Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-2">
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
  );
}
