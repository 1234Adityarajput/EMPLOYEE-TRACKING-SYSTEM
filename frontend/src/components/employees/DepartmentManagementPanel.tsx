"use client";

import { useState } from "react";
import { Building2, Edit3, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type {
  DepartmentPayload,
  DepartmentRead,
  DepartmentStatus,
} from "@/types/employee-management";

interface DepartmentManagementPanelProps {
  departments: DepartmentRead[];
  isDemoMode: boolean;
  onCreate: (payload: DepartmentPayload) => Promise<void>;
  onUpdate: (id: string, payload: Partial<DepartmentPayload>) => Promise<void>;
  onDelete: (id: string, reassignToDepartmentId?: string) => Promise<void>;
}

export function DepartmentManagementPanel({
  departments,
  isDemoMode,
  onCreate,
  onUpdate,
  onDelete,
}: DepartmentManagementPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentRead | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [headName, setHeadName] = useState("");
  const [status, setStatus] = useState<DepartmentStatus>("active");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingDept, setDeletingDept] = useState<DepartmentRead | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function openCreate() {
    setEditingDept(null);
    setName("");
    setDescription("");
    setHeadName("");
    setStatus("active");
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(dept: DepartmentRead) {
    setEditingDept(dept);
    setName(dept.name);
    setDescription(dept.description ?? "");
    setHeadName(dept.head_name ?? "");
    setStatus(dept.status);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("Department name is required.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload: DepartmentPayload = {
        name: name.trim(),
        description: description.trim() || null,
        head_name: headName.trim() || null,
        status,
      };
      if (editingDept) {
        await onUpdate(editingDept.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to save department."
      );
    } finally {
      setSaving(false);
    }
  }

  function openDelete(dept: DepartmentRead) {
    setDeletingDept(dept);
    setDeleteError(null);
    const other = departments.find((d) => d.id !== dept.id);
    setReassignTargetId(other?.id ?? "");
  }

  async function confirmDelete() {
    if (!deletingDept) return;
    if (deletingDept.employee_count > 0 && !reassignTargetId) {
      setDeleteError(
        "Create another department first so assigned employees can be reassigned."
      );
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await onDelete(
        deletingDept.id,
        deletingDept.employee_count > 0 ? reassignTargetId : undefined
      );
      setDeletingDept(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Unable to delete department."
      );
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Department Management"
          subtitle="Organize teams, assign department heads, and enforce safe employee reassignment on deletion."
          action={
            <div className="flex items-center gap-2">
              <Badge variant={isDemoMode ? "amber" : "emerald"} dot>
                {isDemoMode ? "DEMO DATA" : "LIVE POSTGRESQL"}
              </Badge>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B98283]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Department</span>
              </button>
            </div>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-5 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium">Department Head</th>
                <th className="px-4 py-3 font-medium">Employees</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {departments.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-xs text-[#352C28]0"
                  >
                    No departments created yet. Click &ldquo;Add Department&rdquo;
                    to create your first department.
                  </td>
                </tr>
              ) : (
                departments.map((dept) => (
                  <tr key={dept.id} className="hover:bg-[#E8D9C7]/55/50">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 font-medium text-[#352C28]">
                        <Building2 className="h-3.5 w-3.5 text-[#B88B72]" />
                        <span>{dept.name}</span>
                        {dept.is_demo ? (
                          <span className="rounded bg-[#C59653]/14 px-1 py-0.5 text-[9px] font-semibold text-[#8C6429]">
                            DEMO
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="max-w-sm px-4 py-3.5 text-[#776B63]">
                      {dept.description || "—"}
                    </td>
                    <td className="px-4 py-3.5 text-[#352C28]">
                      {dept.head_name || "Unassigned"}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[#352C28]">
                      {dept.employee_count}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        variant={dept.status === "active" ? "emerald" : "neutral"}
                        dot
                      >
                        {dept.status === "active" ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(dept)}
                          className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:border-[#D5B9A9] hover:bg-[#E8D9C7]/55"
                          title="Edit Department"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDelete(dept)}
                          className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666] hover:border-[#BB6666]/35 hover:bg-[#E8D9C7]/55"
                          title="Delete Department"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add / Edit Department Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[1px]">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
          >
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#352C28]">
                {editingDept ? "Edit Department" : "Add Department"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSave(e)}
              className="space-y-4 p-5 text-xs"
            >
              {formError ? (
                <div className="rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-[#9E4949]">
                  {formError}
                </div>
              ) : null}

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Department Name <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Platform Engineering"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Department Head
                </label>
                <input
                  type="text"
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="Priya Nair"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Responsibilities and team scope..."
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as DepartmentStatus)
                  }
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Department"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Delete Department Confirmation + Reassignment */}
      <ConfirmDialog
        open={Boolean(deletingDept)}
        title={`Delete ${deletingDept?.name ?? "Department"}?`}
        description={
          deletingDept && deletingDept.employee_count > 0
            ? `This department currently has ${deletingDept.employee_count} assigned employee(s). Select a target department to reassign them before deletion.`
            : "This action permanently removes the department record."
        }
        confirmLabel={
          deletingDept && deletingDept.employee_count > 0
            ? "Reassign & Delete"
            : "Delete Department"
        }
        busy={deleteBusy}
        onCancel={() => setDeletingDept(null)}
        onConfirm={() => void confirmDelete()}
      >
        {deletingDept && deletingDept.employee_count > 0 ? (
          <div>
            <label className="mb-1 block font-medium text-[#352C28]">
              Reassign Assigned Employees To{" "}
              <span className="text-[#BB6666]">*</span>
            </label>
            <select
              value={reassignTargetId}
              onChange={(e) => setReassignTargetId(e.target.value)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            >
              {departments
                .filter((d) => d.id !== deletingDept.id)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          </div>
        ) : null}
        {deleteError ? (
          <div className="rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-[#9E4949]">
            {deleteError}
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
