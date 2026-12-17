"use client";

import Link from "next/link";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Power,
  RotateCcw,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type {
  DepartmentRead,
  EmployeeListItem,
  EmployeeSortField,
  EmploymentStatus,
  EmploymentType,
} from "@/types/employee-management";

interface EmployeeManagementTableProps {
  employees: EmployeeListItem[];
  departments: DepartmentRead[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  isDemoMode: boolean;
  search: string;
  departmentFilter: string;
  employmentTypeFilter: EmploymentType | "";
  accountStatusFilter: "all" | "active" | "inactive";
  sortBy: EmployeeSortField;
  sortOrder: "asc" | "desc";
  onSearchChange: (value: string) => void;
  onDepartmentFilterChange: (value: string) => void;
  onEmploymentTypeFilterChange: (value: EmploymentType | "") => void;
  onAccountStatusFilterChange: (value: "all" | "active" | "inactive") => void;
  onSortChange: (field: EmployeeSortField) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onEdit: (employee: EmployeeListItem) => void;
  onToggleActive: (employee: EmployeeListItem) => void;
}

const TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: "Full-Time",
  part_time: "Part-Time",
  contract: "Contract",
  intern: "Intern",
};

const LOCATION_LABELS = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "Onsite",
};

const STATUS_LABELS: Record<EmploymentStatus, string> = {
  active: "Active",
  probation: "Probation",
  on_leave: "On Leave",
  inactive: "Inactive",
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function EmployeeManagementTable({
  employees,
  departments,
  total,
  page,
  pageSize,
  totalPages,
  loading,
  isDemoMode,
  search,
  departmentFilter,
  employmentTypeFilter,
  accountStatusFilter,
  sortBy,
  sortOrder,
  onSearchChange,
  onDepartmentFilterChange,
  onEmploymentTypeFilterChange,
  onAccountStatusFilterChange,
  onSortChange,
  onPageChange,
  onPageSizeChange,
  onEdit,
  onToggleActive,
}: EmployeeManagementTableProps) {
  const renderSortBtn = (field: EmployeeSortField, label: string) => (
    <button
      type="button"
      onClick={() => onSortChange(field)}
      className="inline-flex items-center gap-1 font-medium text-[#776B63] hover:text-[#352C28]"
    >
      <span>{label}</span>
      <ArrowUpDown
        className={`h-3 w-3 ${
          sortBy === field ? "text-[#B88B72]" : "text-[#A59A91]"
        }`}
      />
      {sortBy === field ? (
        <span className="text-[10px] text-[#B88B72]">
          {sortOrder === "asc" ? "↑" : "↓"}
        </span>
      ) : null}
    </button>
  );

  return (
    <Card>
      <CardHeader
        title="Employee Directory"
        subtitle={
          isDemoMode
            ? "Explicit Demo Mode: changes persist in browser session only."
            : "Live PostgreSQL directory synchronized via FastAPI."
        }
        action={
          <Badge variant={isDemoMode ? "amber" : "emerald"} dot>
            {isDemoMode ? "DEMO RECORDS" : "LIVE POSTGRESQL"}
          </Badge>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] bg-[#F5EFE6]/65 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#352C28]0" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search name, ID, email..."
              aria-label="Search employees"
              className="h-8.5 w-56 rounded-md border border-[#E9DED2] bg-white pl-8 pr-3 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by department"
            value={departmentFilter}
            onChange={(e) => onDepartmentFilterChange(e.target.value)}
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by employment type"
            value={employmentTypeFilter}
            onChange={(e) =>
              onEmploymentTypeFilterChange(
                e.target.value as EmploymentType | ""
              )
            }
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
          >
            <option value="">All Types</option>
            <option value="full_time">Full-Time</option>
            <option value="part_time">Part-Time</option>
            <option value="contract">Contract</option>
            <option value="intern">Intern</option>
          </select>

          <select
            aria-label="Filter by account status"
            value={accountStatusFilter}
            onChange={(e) =>
              onAccountStatusFilterChange(
                e.target.value as "all" | "active" | "inactive"
              )
            }
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Accounts</option>
            <option value="inactive">Inactive Accounts</option>
          </select>
        </div>

        <div className="text-[11px] text-[#352C28]0">
          {total} total employee{total === 1 ? "" : "s"}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
              <th className="px-5 py-3">
                {renderSortBtn("full_name", "Employee")}
              </th>
              <th className="px-4 py-3">
                {renderSortBtn("employee_code", "Employee ID")}
              </th>
              <th className="px-4 py-3 font-medium">Email Address</th>
              <th className="px-4 py-3">
                {renderSortBtn("department", "Department")}
              </th>
              <th className="px-4 py-3 font-medium">Designation</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Location</th>
              <th className="px-4 py-3">
                {renderSortBtn("joining_date", "Joining Date")}
              </th>
              <th className="px-4 py-3">
                {renderSortBtn("employment_status", "Account Status")}
              </th>
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E9DED2]">
            {loading ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-5 py-10 text-center text-xs text-[#352C28]0"
                >
                  Loading employee records...
                </td>
              </tr>
            ) : employees.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-5 py-12 text-center text-xs text-[#352C28]0"
                >
                  No employees found matching your filters.
                </td>
              </tr>
            ) : (
              employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-[#E8D9C7]/55/50">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#D5B9A9] bg-[#E8D9C7]/55 text-[10px] font-semibold text-[#352C28]">
                        {getInitials(emp.full_name)}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 font-medium text-[#352C28]">
                          <Link
                            href={`/employees/${emp.id}`}
                            className="hover:text-[#493A34]"
                          >
                            {emp.full_name}
                          </Link>
                          {emp.is_demo ? (
                            <span className="rounded bg-[#C59653]/14 px-1 py-0.5 text-[9px] font-semibold text-[#8C6429]">
                              DEMO
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[10px] text-[#352C28]0">
                          {emp.devices_count} device
                          {emp.devices_count === 1 ? "" : "s"}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3 font-mono text-[#352C28]">
                    {emp.employee_code}
                  </td>

                  <td className="px-4 py-3 text-[#776B63]">{emp.email}</td>
                  <td className="px-4 py-3 text-[#352C28]">
                    {emp.department_name}
                  </td>
                  <td className="px-4 py-3 text-[#352C28]">{emp.designation}</td>
                  <td className="px-4 py-3 text-[#776B63]">
                    {TYPE_LABELS[emp.employment_type]}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        emp.work_location === "remote" ? "purple" : "neutral"
                      }
                    >
                      {LOCATION_LABELS[emp.work_location]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#776B63]">
                    {emp.joining_date}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        !emp.is_account_active
                          ? "rose"
                          : emp.employment_status === "active"
                            ? "emerald"
                            : "amber"
                      }
                      dot
                    >
                      {emp.is_account_active
                        ? STATUS_LABELS[emp.employment_status]
                        : "Deactivated"}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Link
                        href={`/employees/${emp.id}`}
                        className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/55"
                        title="View Employee Details"
                        aria-label={`View ${emp.full_name}`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => onEdit(emp)}
                        className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/55"
                        title="Edit Employee"
                        aria-label={`Edit ${emp.full_name}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleActive(emp)}
                        className={`rounded border border-[#E9DED2] bg-white p-1.5 hover:bg-[#E8D9C7]/55 ${
                          emp.is_account_active
                            ? "text-[#BB6666] hover:border-[#BB6666]/35"
                            : "text-[#54856D] hover:border-[#54856D]/35"
                        }`}
                        title={
                          emp.is_account_active
                            ? "Deactivate Employee"
                            : "Reactivate Employee"
                        }
                        aria-label={
                          emp.is_account_active
                            ? `Deactivate ${emp.full_name}`
                            : `Reactivate ${emp.full_name}`
                        }
                      >
                        {emp.is_account_active ? (
                          <Power className="h-3.5 w-3.5" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
        <div className="flex items-center gap-2">
          <span>Rows per page:</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded border border-[#E9DED2] bg-white px-2 py-1 text-xs text-[#352C28] focus:outline-none"
          >
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={25}>25</option>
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
  );
}
