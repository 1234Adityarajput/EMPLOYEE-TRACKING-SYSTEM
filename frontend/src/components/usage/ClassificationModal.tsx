"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { DepartmentRead } from "@/types/employee-management";
import type { UsageClassification } from "@/types/usage-monitoring";

interface ClassificationModalProps {
  mode: "application" | "website";
  departments: DepartmentRead[];
  initial?: {
    id?: string;
    targetKey?: string;
    displayName?: string;
    departmentId?: string | null;
    categoryLabel?: string;
    productivity?: UsageClassification;
    description?: string | null;
  } | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    targetKey: string;
    displayName: string;
    department_id: string | null;
    category_label: string;
    productivity: UsageClassification;
    description: string;
    reason: string;
  }) => Promise<void>;
}

export function ClassificationModal({
  mode,
  departments,
  initial,
  onClose,
  onSave,
}: ClassificationModalProps) {
  const isEditing = Boolean(initial?.id);
  const [targetKey, setTargetKey] = useState(initial?.targetKey ?? "");
  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [departmentId, setDepartmentId] = useState(initial?.departmentId ?? "");
  const [categoryLabel, setCategoryLabel] = useState(
    initial?.categoryLabel ?? (mode === "website" ? "Web" : "General")
  );
  const [productivity, setProductivity] = useState<UsageClassification>(
    initial?.productivity ?? "productive"
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!targetKey.trim()) {
      setErr(
        mode === "application"
          ? "Executable name (e.g. code.exe) is required."
          : "Domain (e.g. github.com) is required."
      );
      return;
    }
    if (mode === "application" && !displayName.trim()) {
      setErr("Application name is required.");
      return;
    }
    setErr(null);
    setSubmitting(true);
    try {
      await onSave({
        id: initial?.id,
        targetKey: targetKey.trim().toLowerCase(),
        displayName: displayName.trim() || targetKey.trim(),
        department_id: departmentId || null,
        category_label: categoryLabel.trim() || "General",
        productivity,
        description: description.trim(),
        reason: reason.trim() || (isEditing ? "Policy updated" : "Policy added"),
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to save classification.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#352C28]">
              {isEditing ? "Edit" : "Add"}{" "}
              {mode === "application" ? "Application" : "Website Domain"}{" "}
              Classification
            </h2>
            <p className="mt-0.5 text-xs text-[#776B63]">
              Configurable company or department-level policy rule.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          {err ? (
            <div className="rounded-md border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-xs text-[#9E4949]">
              {err}
            </div>
          ) : null}

          {mode === "application" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#352C28]">
                  Application Name *
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Visual Studio Code"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#352C28]">
                  Executable Name *
                </label>
                <input
                  value={targetKey}
                  disabled={isEditing}
                  onChange={(e) => setTargetKey(e.target.value)}
                  placeholder="code.exe"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] disabled:opacity-60 focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Website Domain * (hostname only)
              </label>
              <input
                value={targetKey}
                disabled={isEditing}
                onChange={(e) => setTargetKey(e.target.value)}
                placeholder="github.com"
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] disabled:opacity-60 focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Productivity Classification *
              </label>
              <select
                value={productivity}
                onChange={(e) => setProductivity(e.target.value as UsageClassification)}
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
              >
                <option value="productive">Productive</option>
                <option value="neutral">Neutral</option>
                <option value="unproductive">Unproductive</option>
                <option value="unclassified">Unclassified</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#352C28]">
                Category Label
              </label>
              <input
                value={categoryLabel}
                onChange={(e) => setCategoryLabel(e.target.value)}
                placeholder="IDE / Communication / Docs"
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Scope (Company-Wide or Department Specific)
            </label>
            <select
              value={departmentId}
              disabled={isEditing}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] disabled:opacity-60 focus:border-[#D5B9A9] focus:outline-none"
            >
              <option value="">Organization-Wide Policy</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  Department Override: {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Policy Description
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain when this tool/domain counts toward productive time"
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#352C28]">
              Audit Reason
            </label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Quarterly policy update"
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3.5 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[#C99591] px-4 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
            >
              {submitting ? "Saving..." : isEditing ? "Save Changes" : "Create Rule"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
