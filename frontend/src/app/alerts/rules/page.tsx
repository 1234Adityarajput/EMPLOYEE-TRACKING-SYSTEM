"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Edit3, KeyRound, Plus, Power, Trash2, WifiOff, X } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import { phase12Service } from "@/lib/phase12-service";
import type { DepartmentRead } from "@/types/employee-management";
import type { AlertRuleRead, AlertSeverity12 } from "@/types/phase12";

const ALERT_EVENT_CATEGORIES = [
  "late_login",
  "missed_logout",
  "long_idle",
  "multiple_idle_periods",
  "excessive_break",
  "inactive_session",
  "agent_offline",
  "agent_sync_stalled",
  "session_interrupted",
  "agent_unavailable",
  "device_reg_failed",
  "screenshot_capture_failed",
  "screenshot_upload_failed",
  "early_logout",
  "attendance_missing",
  "attendance_half_day",
  "attendance_absent",
] as const;

export default function AlertRulesPage() {
  const { healthProbe, authToken, currentUser, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [rules, setRules] = useState<AlertRuleRead[]>([]);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AlertRuleRead | null>(null);
  const [name, setName] = useState("");
  const [eventCat, setEventCat] = useState<string>("long_idle");
  const [condition, setCondition] = useState("");
  const [threshold, setThreshold] = useState(20);
  const [unit, setUnit] = useState("minutes");
  const [severity, setSeverity] = useState<AlertSeverity12>("warning");
  const [deptId, setDeptId] = useState("");
  const [cooldown, setCooldown] = useState(60);
  const [roles, setRoles] = useState<string[]>(["admin", "manager"]);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AlertRuleRead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [rRes, dRes] = await Promise.all([
        phase12Service.listAlertRules(authToken),
        employeeApi.listDepartments(authToken, { page_size: 100 }).catch(() => ({ items: [] })),
      ]);
      setRules(rRes);
      setDepartments(dRes.items);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load alert rules",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, backendOnline, dbReady, pushToast]);

  useEffect(() => {
    if (canUseLiveApi) void fetchLive();
  }, [canUseLiveApi, fetchLive]);

  function openNew() {
    setEditing(null);
    setName("");
    setEventCat("long_idle");
    setCondition("Continuous eligible idle duration exceeds threshold");
    setThreshold(20);
    setUnit("minutes");
    setSeverity("warning");
    setDeptId("");
    setCooldown(60);
    setRoles(["admin", "manager"]);
    setEnabled(true);
    setModalOpen(true);
  }

  function openEdit(r: AlertRuleRead) {
    setEditing(r);
    setName(r.name);
    setEventCat(r.event_category);
    setCondition(r.trigger_condition);
    setThreshold(r.threshold_value);
    setUnit(r.threshold_unit);
    setSeverity(r.severity);
    setDeptId(r.department_id ?? "");
    setCooldown(r.cooldown_minutes);
    setRoles(r.recipient_roles);
    setEnabled(r.is_enabled);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        event_category: eventCat,
        trigger_condition: condition.trim(),
        threshold_value: Number(threshold),
        threshold_unit: unit,
        severity,
        department_id: deptId || null,
        recipient_roles: roles,
        cooldown_minutes: Number(cooldown),
        is_enabled: enabled,
      };
      if (editing) {
        await phase12Service.updateAlertRule(authToken, editing.id, payload);
        pushToast({ type: "success", title: "Alert rule updated" });
      } else {
        await phase12Service.createAlertRule(authToken, payload);
        pushToast({ type: "success", title: "Custom alert rule created" });
      }
      setModalOpen(false);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save rule",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function toggleRule(r: AlertRuleRead) {
    if (!authToken) return;
    try {
      await phase12Service.updateAlertRule(authToken, r.id, { is_enabled: !r.is_enabled });
      pushToast({
        type: "success",
        title: `Rule ${!r.is_enabled ? "activated" : "deactivated"}`,
      });
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to toggle rule",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function confirmDelete() {
    if (!authToken || !deleteTarget) return;
    setDeleting(true);
    try {
      await phase12Service.deleteAlertRule(authToken, deleteTarget.id);
      pushToast({ type: "success", title: "Custom alert rule deleted" });
      setDeleteTarget(null);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Cannot delete rule",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
            Alert Rules Configuration
          </h1>
          <p className="mt-1 text-sm text-[#776B63]">
            Configure operational alert thresholds, cooldowns, department scopes,
            and recipient routing roles. Idle and break thresholds remain separate.
          </p>
        </div>

        <div className="flex gap-2">
          <Link
            href="/alerts"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Back to Alerts
          </Link>
          {currentUser?.role === "admin" && canUseLiveApi ? (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Alert Rule</span>
            </button>
          ) : null}
        </div>
      </div>

      {!canUseLiveApi ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5 text-xs">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-[#352C28]">
              <WifiOff className="h-4 w-4 text-[#A87A35]" />
              <span>Sign in with Admin permissions to configure operational alert rules.</span>
            </div>
            {backendOnline && dbReady ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-1.5 rounded bg-[#C99591] px-3 py-1.5 font-medium text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Configured Operational Rules"
          subtitle="Active policies evaluated on telemetry ingestion and scheduled scans."
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-5 py-3 font-medium">Rule Name</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Threshold</th>
                <th className="px-4 py-3 font-medium">Severity</th>
                <th className="px-4 py-3 font-medium">Scope</th>
                <th className="px-4 py-3 font-medium">Recipients</th>
                <th className="px-4 py-3 font-medium">Cooldown</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-8 text-center text-[#352C28]0">
                    Loading alert rules...
                  </td>
                </tr>
              ) : (
                rules.map((r) => (
                  <tr key={r.id} className="hover:bg-[#E8D9C7]/55/50">
                    <td className="px-5 py-3">
                      <div className="font-medium text-[#352C28]">{r.name}</div>
                      <div className="text-[11px] text-[#352C28]0">{r.trigger_condition}</div>
                    </td>
                    <td className="px-4 py-3 capitalize text-[#352C28]">
                      {r.event_category.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#352C28]">
                      {r.threshold_value} {r.threshold_unit}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          r.severity === "critical"
                            ? "rose"
                            : r.severity === "warning"
                              ? "amber"
                              : "purple"
                        }
                      >
                        {r.severity}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-[#352C28]">
                      {r.department_name || "Organization-Wide"}
                    </td>
                    <td className="px-4 py-3 text-[#776B63]">
                      {r.recipient_roles.join(", ")}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#776B63]">
                      {r.cooldown_minutes}m
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={r.is_enabled ? "emerald" : "neutral"}>
                        {r.is_enabled ? "Enabled" : "Disabled"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {currentUser?.role === "admin" ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void toggleRule(r)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                            title={r.is_enabled ? "Deactivate Rule" : "Activate Rule"}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                            title="Edit Rule"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {!r.is_system_default ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666] hover:bg-[#E8D9C7]/55"
                              title="Delete Custom Rule"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Rule Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] pb-3">
              <h3 className="text-sm font-semibold text-[#352C28]">
                {editing ? "Edit Alert Rule" : "Create Custom Alert Rule"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[#352C28]">Rule Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#352C28]">Event Category</label>
                  <select
                    disabled={Boolean(editing)}
                    value={eventCat}
                    onChange={(e) => setEventCat(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] disabled:opacity-50"
                  >
                    {ALERT_EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as AlertSeverity12)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="info">Informational</option>
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Threshold Value</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Unit</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="minutes">Minutes</option>
                    <option value="seconds">Seconds</option>
                    <option value="count">Count</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Applicable Department</label>
                  <select
                    value={deptId}
                    onChange={(e) => setDeptId(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="">Organization-Wide</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Cooldown (Minutes)</label>
                  <input
                    type="number"
                    min={1}
                    value={cooldown}
                    onChange={(e) => setCooldown(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[#352C28]">Trigger Condition Description *</label>
                <input
                  type="text"
                  required
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#352C28]">Recipient Roles</label>
                <div className="flex gap-4">
                  {(["admin", "manager", "employee"] as const).map((r) => (
                    <label key={r} className="inline-flex items-center gap-1.5 text-[#352C28]">
                      <input
                        type="checkbox"
                        checked={roles.includes(r)}
                        onChange={() =>
                          setRoles((prev) =>
                            prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                          )
                        }
                        className="h-4 w-4 accent-[#C99591]"
                      />
                      <span className="capitalize">{r}</span>
                    </label>
                  ))}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-[#352C28]">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span>Rule Enabled</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-1.5 font-medium text-white"
                >
                  {saving ? "Saving..." : "Save Rule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name ?? "Alert Rule"}?`}
        description="Custom rules without triggered alerts can be safely removed."
        confirmLabel="Delete Rule"
        variant="danger"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
