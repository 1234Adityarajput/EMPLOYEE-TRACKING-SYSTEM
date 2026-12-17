"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  ProjectRead,
  ProjectStatus,
  TaskPriority,
} from "@/types/task-management";

export interface ProjectFormValues {
  name: string;
  code: string;
  description: string;
  client_name: string;
  start_date: string;
  end_date: string;
  project_manager_id: string;
  department_id: string;
  assigned_employee_ids: string[];
  priority: TaskPriority;
  status: ProjectStatus;
}

interface ProjectFormModalProps {
  open: boolean;
  initialProject: ProjectRead | null;
  departments: DepartmentRead[];
  employees: EmployeeListItem[];
  busy?: boolean;
  onClose: () => void;
  onSubmit: (values: ProjectFormValues) => Promise<void>;
}

export function ProjectFormModal({
  open,
  initialProject,
  departments,
  employees,
  busy = false,
  onClose,
  onSubmit,
}: ProjectFormModalProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [clientName, setClientName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [managerId, setManagerId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const today = new Date().toISOString().slice(0, 10);
    if (initialProject) {
      setName(initialProject.name);
      setCode(initialProject.code);
      setDescription(initialProject.description ?? "");
      setClientName(initialProject.client_name ?? "");
      setStartDate(initialProject.start_date);
      setEndDate(initialProject.end_date ?? "");
      setManagerId(initialProject.project_manager_id ?? "");
      setDepartmentId(initialProject.department_id ?? "");
      setPriority(initialProject.priority);
      setStatus(initialProject.status);
      setMemberIds([]);
    } else {
      setName("");
      setCode("");
      setDescription("");
      setClientName("");
      setStartDate(today);
      setEndDate("");
      setManagerId("");
      setDepartmentId("");
      setPriority("medium");
      setStatus("active");
      setMemberIds([]);
    }
    setError(null);
  }, [open, initialProject]);

  if (!open) return null;

  const toggleMember = (empId: string) => {
    setMemberIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      setError("Project name and code are required.");
      return;
    }
    if (!startDate) {
      setError("Start date is required.");
      return;
    }
    if (endDate && endDate < startDate) {
      setError("End date cannot be earlier than start date.");
      return;
    }
    setError(null);
    await onSubmit({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description: description.trim(),
      client_name: clientName.trim(),
      start_date: startDate,
      end_date: endDate,
      project_manager_id: managerId,
      department_id: departmentId,
      assigned_employee_ids: memberIds,
      priority,
      status,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#352C28]">
              {initialProject ? "Edit Project" : "Create Project"}
            </h2>
            <p className="text-xs text-[#776B63]">
              Configure project scope, ownership, schedule, and team allocation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {error && (
            <div className="rounded-lg border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-xs text-[#9E4949]">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Project Name <span className="text-[#BB6666]">*</span>
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Workforce360 Mobile Sync"
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Project Code <span className="text-[#BB6666]">*</span>
              </label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                disabled={Boolean(initialProject)}
                placeholder="e.g. PLAT-301"
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] disabled:opacity-60 focus:border-purple-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Client Name (Optional)
              </label>
              <input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Internal or external client"
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Assigned Department
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              >
                <option value="">Cross-Functional / Unassigned</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Project Manager
              </label>
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              >
                <option value="">Select Project Manager</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#352C28]">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-2.5 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#352C28]">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-2.5 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                >
                  <option value="planning">Planning</option>
                  <option value="active">Active</option>
                  <option value="on_hold">On Hold</option>
                  <option value="completed">Completed</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Start Date <span className="text-[#BB6666]">*</span>
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Project goals, milestones, and deliverables..."
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
            />
          </div>

          {employees.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#352C28]">
                Assign Team Members ({memberIds.length} selected)
              </label>
              <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-[#E9DED2] bg-white p-2 sm:grid-cols-3">
                {employees.map((emp) => {
                  const checked = memberIds.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs ${
                        checked
                          ? "bg-[#C99591]/18 text-[#493A34]"
                          : "text-[#352C28] hover:bg-[#E8D9C7]/55"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMember(emp.id)}
                        className="accent-purple-500"
                      />
                      <span className="truncate">{emp.full_name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E9DED2] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D5B9A9] px-4 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#C99591] px-4 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
            >
              {busy
                ? "Saving..."
                : initialProject
                  ? "Update Project"
                  : "Create Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
