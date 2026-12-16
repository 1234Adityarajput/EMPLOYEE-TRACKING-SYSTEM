"use client";

import { useState } from "react";
import { Plus, Shield, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { WorkScheduleRead } from "@/types/attendance-management";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  ScreenshotAuditLogRead,
  ScreenshotPolicyRead,
} from "@/types/screenshot-management";

interface ScreenshotPoliciesPanelProps {
  policies: ScreenshotPolicyRead[];
  auditLogs: ScreenshotAuditLogRead[];
  departments: DepartmentRead[];
  employees: EmployeeListItem[];
  schedules: WorkScheduleRead[];
  isDemoMode: boolean;
  onCreatePolicy: (payload: {
    name: string;
    is_enabled: boolean;
    is_default: boolean;
    capture_interval_seconds: number;
    image_format: "jpeg" | "png";
    image_quality: number;
    retention_days: number;
    allow_privacy_pause: boolean;
    department_id: string | null;
    employee_id: string | null;
    work_schedule_id: string | null;
    viewer_roles: ("admin" | "manager")[];
    effective_start_date: string | null;
    effective_end_date: string | null;
  }) => Promise<void>;
  onUpdatePolicy: (
    policyId: string,
    payload: Partial<{
      name: string;
      is_enabled: boolean;
      is_default: boolean;
      capture_interval_seconds: number;
      image_format: "jpeg" | "png";
      image_quality: number;
      retention_days: number;
      allow_privacy_pause: boolean;
      viewer_roles: ("admin" | "manager")[];
    }>
  ) => Promise<void>;
  onDeletePolicy: (policyId: string) => Promise<void>;
}

const INTERVAL_PRESETS = [
  { label: "Every 5 minutes (300s)", value: 300 },
  { label: "Every 10 minutes (600s)", value: 600 },
  { label: "Every 15 minutes (900s)", value: 900 },
  { label: "Custom interval", value: -1 },
];

export function ScreenshotPoliciesPanel({
  policies,
  auditLogs,
  departments,
  employees,
  schedules,
  isDemoMode,
  onCreatePolicy,
  onUpdatePolicy,
  onDeletePolicy,
}: ScreenshotPoliciesPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ScreenshotPolicyRead | null>(null);

  const [name, setName] = useState("");
  const [isEnabled, setIsEnabled] = useState(true);
  const [isDefault, setIsDefault] = useState(false);
  const [intervalSec, setIntervalSec] = useState(300);
  const [preset, setPreset] = useState(300);
  const [imageFormat, setImageFormat] = useState<"jpeg" | "png">("jpeg");
  const [imageQuality, setImageQuality] = useState(75);
  const [retentionDays, setRetentionDays] = useState(30);
  const [allowPrivacyPause, setAllowPrivacyPause] = useState(true);
  const [departmentId, setDepartmentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [scheduleId, setScheduleId] = useState("");
  const [allowManagerView, setAllowManagerView] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setName("");
    setIsEnabled(true);
    setIsDefault(false);
    setPreset(300);
    setIntervalSec(300);
    setImageFormat("jpeg");
    setImageQuality(75);
    setRetentionDays(30);
    setAllowPrivacyPause(true);
    setDepartmentId("");
    setEmployeeId("");
    setScheduleId("");
    setAllowManagerView(false);
    setStartDate("");
    setEndDate("");
    setErr(null);
    setModalOpen(true);
  }

  function openEdit(p: ScreenshotPolicyRead) {
    setEditing(p);
    setName(p.name);
    setIsEnabled(p.is_enabled);
    setIsDefault(p.is_default);
    const matchesPreset = [300, 600, 900].includes(p.capture_interval_seconds);
    setPreset(matchesPreset ? p.capture_interval_seconds : -1);
    setIntervalSec(p.capture_interval_seconds);
    setImageFormat(p.image_format);
    setImageQuality(p.image_quality);
    setRetentionDays(p.retention_days);
    setAllowPrivacyPause(p.allow_privacy_pause);
    setDepartmentId(p.department_id ?? "");
    setEmployeeId(p.employee_id ?? "");
    setScheduleId(p.work_schedule_id ?? "");
    setAllowManagerView(p.viewer_roles.includes("manager"));
    setStartDate(p.effective_start_date ?? "");
    setEndDate(p.effective_end_date ?? "");
    setErr(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Policy name is required.");
      return;
    }
    if (intervalSec < 60 || intervalSec > 3600) {
      setErr("Capture interval must be between 60 and 3600 seconds.");
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const viewerRoles: ("admin" | "manager")[] = allowManagerView
        ? ["admin", "manager"]
        : ["admin"];
      if (editing) {
        await onUpdatePolicy(editing.id, {
          name: name.trim(),
          is_enabled: isEnabled,
          is_default: isDefault,
          capture_interval_seconds: intervalSec,
          image_format: imageFormat,
          image_quality: imageQuality,
          retention_days: retentionDays,
          allow_privacy_pause: allowPrivacyPause,
          viewer_roles: viewerRoles,
        });
      } else {
        await onCreatePolicy({
          name: name.trim(),
          is_enabled: isEnabled,
          is_default: isDefault,
          capture_interval_seconds: intervalSec,
          image_format: imageFormat,
          image_quality: imageQuality,
          retention_days: retentionDays,
          allow_privacy_pause: allowPrivacyPause,
          department_id: departmentId || null,
          employee_id: employeeId || null,
          work_schedule_id: scheduleId || null,
          viewer_roles: viewerRoles,
          effective_start_date: startDate || null,
          effective_end_date: endDate || null,
        });
      }
      setModalOpen(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to save policy.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <CardHeader
          title="Screenshot Monitoring Policies"
          subtitle="Configure capture frequency, compression format, retention days, scope, and authorized viewers."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
            >
              <Plus className="h-3.5 w-3.5" />
              New Screenshot Policy
            </button>
          }
        />

        <div className="mt-3 space-y-2.5">
          {policies.length === 0 ? (
            <div className="rounded-md border border-zinc-800 p-6 text-center text-xs text-zinc-500">
              No custom screenshot policies configured yet. Default tracking policy interval applies.
            </div>
          ) : (
            policies.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-950/75 p-3.5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-100">
                    <span>{p.name}</span>
                    <Badge variant={p.is_enabled ? "emerald" : "rose"}>
                      {p.is_enabled ? "Enabled" : "Disabled"}
                    </Badge>
                    {p.is_default ? <Badge variant="purple">Default</Badge> : null}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-zinc-400">
                    <span>Interval: {Math.round(p.capture_interval_seconds / 60)}m ({p.capture_interval_seconds}s)</span>
                    <span>Format: {p.image_format.toUpperCase()} ({p.image_quality}%)</span>
                    <span>Retention: {p.retention_days} days</span>
                    <span>
                      Scope:{" "}
                      {p.employee_name ??
                        p.department_name ??
                        p.work_schedule_name ??
                        "Organization Default"}
                    </span>
                    <span>Viewers: {p.viewer_roles.join(", ")}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="rounded border border-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    Edit
                  </button>
                  {!isDemoMode ? (
                    <button
                      type="button"
                      onClick={() => void onDeletePolicy(p.id)}
                      className="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                      title="Delete policy"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Audit Trail */}
      <Card className="p-4">
        <CardHeader
          title="Screenshot Security & Access Audit Trail"
          subtitle="Immutable log of views, downloads, deletions, retention purges, and policy changes."
          action={<Shield className="h-4 w-4 text-emerald-400" />}
        />
        <div className="mt-3 space-y-2">
          {auditLogs.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500">
              No audit events recorded yet.
            </div>
          ) : (
            auditLogs.slice(0, 20).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="purple">{log.action}</Badge>
                  <span className="text-zinc-200">{log.actor_email ?? "system"}</span>
                  <span className="text-zinc-400">{log.details}</span>
                </div>
                <span className="text-[11px] text-zinc-500">
                  {new Date(log.occurred_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <h2 className="text-sm font-semibold text-zinc-100">
                {editing ? "Edit Screenshot Policy" : "Create Screenshot Policy"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5 p-5 text-xs">
              {err ? (
                <div className="rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-300">
                  {err}
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-zinc-300">Policy Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Standard WFH Monitoring"
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-zinc-300">Capture Interval</label>
                  <select
                    value={preset}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPreset(val);
                      if (val > 0) setIntervalSec(val);
                    }}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  >
                    {INTERVAL_PRESETS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-zinc-300">
                    Interval Seconds (60–3600)
                  </label>
                  <input
                    type="number"
                    min={60}
                    max={3600}
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(Number(e.target.value))}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-zinc-300">Image Format</label>
                  <select
                    value={imageFormat}
                    onChange={(e) => setImageFormat(e.target.value as "jpeg" | "png")}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  >
                    <option value="jpeg">JPEG (Compressed)</option>
                    <option value="png">PNG (Lossless)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-zinc-300">Quality (30–95)</label>
                  <input
                    type="number"
                    min={30}
                    max={95}
                    value={imageQuality}
                    onChange={(e) => setImageQuality(Number(e.target.value))}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-300">Retention Days</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
              </div>

              {!editing ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-zinc-300">Department Scope</label>
                    <select
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
                    >
                      <option value="">All Departments</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-300">Employee Scope</label>
                    <select
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
                    >
                      <option value="">All Employees</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.first_name} {emp.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-300">Work Schedule</label>
                    <select
                      value={scheduleId}
                      onChange={(e) => setScheduleId(e.target.value)}
                      className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
                    >
                      <option value="">Any Schedule</option>
                      {schedules.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-zinc-300">Effective Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-300">Effective End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    onChange={(e) => setIsEnabled(e.target.checked)}
                  />
                  Screenshot capture enabled
                </label>
                <label className="flex items-center gap-2 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                  />
                  Organization default policy
                </label>
                <label className="flex items-center gap-2 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={allowPrivacyPause}
                    onChange={(e) => setAllowPrivacyPause(e.target.checked)}
                  />
                  Allow employee privacy pause
                </label>
                <label className="flex items-center gap-2 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={allowManagerView}
                    onChange={(e) => setAllowManagerView(e.target.checked)}
                  />
                  Permit Managers to view captures
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded bg-violet-600 px-4 py-2 font-medium text-white hover:bg-violet-500 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Policy"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
