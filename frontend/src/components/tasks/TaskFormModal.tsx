"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  ProjectRead,
  TaskPriority,
  TaskStatus,
  TaskSummaryRead,
} from "@/types/task-management";

export interface TaskFormValues {
  title: string;
  description: string;
  additional_instructions: string;
  category: string;
  project_id: string;
  assigned_employee_id: string;
  department_id: string;
  priority: TaskPriority;
  status: TaskStatus;
  start_date: string;
  due_date: string;
  estimated_hours: number;
}

interface TaskFormModalProps {
  open: boolean;
  initialTask: TaskSummaryRead | null;
  initialDescription?: string | null;
  initialInstructions?: string | null;
  projects: ProjectRead[];
  departments: DepartmentRead[];
  employees: EmployeeListItem[];
  busy?: boolean;
  onClose: () => void;
  onSubmit: (values: TaskFormValues) => Promise<void>;
}

export function TaskFormModal({
  open,
  initialTask,
  initialDescription = "",
  initialInstructions = "",
  projects,
  departments,
  employees,
  busy = false,
  onClose,
  onSubmit,
}: TaskFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [category, setCategory] = useState("Engineering");
  const [projectId, setProjectId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<TaskStatus>("to_do");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("4");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 86400_000)
      .toISOString()
      .slice(0, 10);
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialDescription ?? "");
      setInstructions(initialInstructions ?? "");
      setCategory(initialTask.category);
      setProjectId(initialTask.project_id);
      setEmployeeId(initialTask.assigned_employee_id ?? "");
      setDepartmentId(initialTask.department_id ?? "");
      setPriority(initialTask.priority);
      setStatus(initialTask.status);
      setStartDate(initialTask.start_date);
      setDueDate(initialTask.due_date);
      setEstimatedHours(String(initialTask.estimated_hours));
    } else {
      setTitle("");
      setDescription("");
      setInstructions("");
      setCategory("Engineering");
      setProjectId(projects[0]?.id ?? "");
      setEmployeeId("");
      setDepartmentId("");
      setPriority("medium");
      setStatus("to_do");
      setStartDate(today);
      setDueDate(nextWeek);
      setEstimatedHours("4");
    }
    setError(null);
  }, [open, initialTask, initialDescription, initialInstructions, projects]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Task title is required.");
      return;
    }
    if (!projectId) {
      setError("Please select a project.");
      return;
    }
    if (!startDate || !dueDate) {
      setError("Start date and due date are required.");
      return;
    }
    if (dueDate < startDate) {
      setError("Due date cannot be earlier than start date.");
      return;
    }
    const hrs = Number(estimatedHours);
    if (Number.isNaN(hrs) || hrs < 0 || hrs > 2000) {
      setError("Estimated hours must be between 0 and 2000.");
      return;
    }
    setError(null);
    await onSubmit({
      title: title.trim(),
      description: description.trim(),
      additional_instructions: instructions.trim(),
      category: category.trim() || "General",
      project_id: projectId,
      assigned_employee_id: employeeId,
      department_id: departmentId,
      priority,
      status,
      start_date: startDate,
      due_date: dueDate,
      estimated_hours: hrs,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#352C28]">
              {initialTask ? `Edit Task (${initialTask.task_code})` : "Create Task"}
            </h2>
            <p className="text-xs text-[#776B63]">
              Assign ownership, project allocation, deadlines, and instructions.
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

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Task Title <span className="text-[#BB6666]">*</span>
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Implement backend webhook signature verification"
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Project <span className="text-[#BB6666]">*</span>
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                required
              >
                <option value="">Select Project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.code}] {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Assigned Employee
              </label>
              <select
                value={employeeId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setEmployeeId(nextId);
                  const found = employees.find((item) => item.id === nextId);
                  if (found?.department_id) {
                    setDepartmentId(found.department_id);
                  }
                }}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              >
                <option value="">Unassigned</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Department
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              >
                <option value="">Default from Employee/Project</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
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
                  Category
                </label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-2.5 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                />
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
                Due Date <span className="text-[#BB6666]">*</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Estimated Hours
              </label>
              <input
                type="number"
                min="0"
                max="2000"
                step="0.5"
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(e.target.value)}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
              />
            </div>

            {!initialTask && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#352C28]">
                  Initial Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
                >
                  <option value="to_do">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="blocked">Blocked</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Task Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Acceptance criteria, technical scope, and expected deliverables..."
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Additional Instructions
            </label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Dependencies, review checklist, or security notes..."
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-sm text-[#352C28] focus:border-purple-500 focus:outline-none"
            />
          </div>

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
                : initialTask
                  ? "Save Task Changes"
                  : "Create & Assign Task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
