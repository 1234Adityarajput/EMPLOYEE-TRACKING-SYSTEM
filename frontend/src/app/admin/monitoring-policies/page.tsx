"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Lock, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { MonitoringPolicyResponse, MonitoringPolicyUpdate } from "@/types/phase13";

export default function MonitoringPoliciesPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [policy, setPolicy] = useState<MonitoringPolicyResponse | null>(null);
  const [draft, setDraft] = useState<MonitoringPolicyUpdate>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getMonitoringPolicies(authToken);
      setPolicy(res);
      const a = res.active_version;
      setDraft({
        effective_date: a.effective_date,
        session_handling_mode: a.session_handling_mode,
        session_timeout_minutes: a.session_timeout_minutes,
        missed_logout_handling: a.missed_logout_handling,
        idle_threshold_seconds: a.idle_threshold_seconds,
        app_tracking_enabled: a.app_tracking_enabled,
        domain_tracking_enabled: a.domain_tracking_enabled,
        permitted_break_minutes: a.permitted_break_minutes,
        break_categories_json: a.break_categories_json,
        break_alert_threshold_minutes: a.break_alert_threshold_minutes,
        screenshot_enabled: a.screenshot_enabled,
        screenshot_interval_seconds: a.screenshot_interval_seconds,
        screenshot_retention_days: a.screenshot_retention_days,
        allow_private_session_exclusion: a.allow_private_session_exclusion,
        change_notes: "",
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load monitoring policies.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (publishNow: boolean) => {
    if (!authToken) return;
    setSaving(true);
    try {
      const res = publishNow
        ? await phase13Service.publishMonitoringPolicy(authToken, draft)
        : await phase13Service.saveMonitoringPolicyDraft(authToken, draft);
      setPolicy(res);
      pushToast({
        type: "success",
        title: publishNow
          ? `Policy Version v${res.current_version} Published`
          : "Draft Policy Version Saved",
      });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Policy Update Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSaving(false);
    }
  };

  const active = policy?.active_version;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-zinc-100">
              Versioned Monitoring Policies
            </h1>
            {policy && (
              <span className="rounded-full border border-violet-500/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                Active Policy v{policy.current_version}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Configure session handling, active/idle thresholds, break caps, and screenshot windows with immutable version audit history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={!authToken || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Reload
        </button>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      {/* Locked Transparency & Ethical Guardrails */}
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
        <div className="flex items-center gap-2 font-semibold text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          Mandatory Transparency & Ethical Privacy Guardrails (Immutable)
        </div>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Visible Desktop Tray Indicator", ok: active?.visible_tray_indicator_required ?? true },
            { label: "Covert Monitoring Blocked", ok: active?.covert_monitoring_blocked ?? true },
            { label: "Keylogging & Password Capture Blocked", ok: active?.keylogging_blocked ?? true },
            { label: "Webcam & Microphone Recording Blocked", ok: active?.webcam_mic_blocked ?? true },
          ].map((g) => (
            <div
              key={g.label}
              className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-zinc-950/70 px-3 py-2 text-emerald-200"
            >
              <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{g.label}</span>
            </div>
          ))}
        </div>
      </div>

      {policy && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 rounded-xl border border-zinc-800/90 bg-[#111114] p-5 text-xs lg:col-span-2">
            <h2 className="border-b border-zinc-800 pb-2 text-sm font-semibold text-zinc-100">
              Policy Configuration (Creates New Audit Version)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-zinc-400">Effective Date</label>
                <input
                  type="date"
                  value={draft.effective_date ?? ""}
                  onChange={(e) => setDraft({ ...draft, effective_date: e.target.value })}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Session Handling Mode</label>
                <select
                  value={draft.session_handling_mode ?? "manual_or_approved_auto"}
                  onChange={(e) => setDraft({ ...draft, session_handling_mode: e.target.value })}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                >
                  <option value="manual_or_approved_auto">Manual or Approved Auto Start</option>
                  <option value="manual_only">Explicit Employee Check-In Only</option>
                  <option value="approved_scheduled">Approved Scheduled Shift Sync</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Session Timeout (minutes)</label>
                <input
                  type="number"
                  min={30}
                  max={1440}
                  value={draft.session_timeout_minutes ?? 600}
                  onChange={(e) =>
                    setDraft({ ...draft, session_timeout_minutes: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Missed Logout Policy</label>
                <select
                  value={draft.missed_logout_handling ?? "flag_and_cap_shift"}
                  onChange={(e) => setDraft({ ...draft, missed_logout_handling: e.target.value })}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                >
                  <option value="flag_and_cap_shift">Flag & Cap at Scheduled Shift End</option>
                  <option value="require_regularization">Require Attendance Regularization</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Idle Threshold (seconds)</label>
                <input
                  type="number"
                  min={60}
                  max={3600}
                  value={draft.idle_threshold_seconds ?? 300}
                  onChange={(e) =>
                    setDraft({ ...draft, idle_threshold_seconds: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Permitted Daily Break (minutes)</label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={draft.permitted_break_minutes ?? 60}
                  onChange={(e) =>
                    setDraft({ ...draft, permitted_break_minutes: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Screenshot Interval (seconds)</label>
                <input
                  type="number"
                  min={60}
                  max={7200}
                  value={draft.screenshot_interval_seconds ?? 600}
                  onChange={(e) =>
                    setDraft({ ...draft, screenshot_interval_seconds: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Screenshot Retention (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={draft.screenshot_retention_days ?? 90}
                  onChange={(e) =>
                    setDraft({ ...draft, screenshot_retention_days: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-zinc-200">
                <input
                  type="checkbox"
                  checked={draft.app_tracking_enabled ?? true}
                  onChange={(e) => setDraft({ ...draft, app_tracking_enabled: e.target.checked })}
                />
                Application Tracking Enabled
              </label>
              <label className="flex items-center gap-2 text-zinc-200">
                <input
                  type="checkbox"
                  checked={draft.domain_tracking_enabled ?? true}
                  onChange={(e) => setDraft({ ...draft, domain_tracking_enabled: e.target.checked })}
                />
                Website Domain Tracking Enabled
              </label>
              <label className="flex items-center gap-2 text-zinc-200">
                <input
                  type="checkbox"
                  checked={draft.screenshot_enabled ?? true}
                  onChange={(e) => setDraft({ ...draft, screenshot_enabled: e.target.checked })}
                />
                Screenshot Capture Enabled
              </label>
              <label className="flex items-center gap-2 text-zinc-200">
                <input
                  type="checkbox"
                  checked={draft.allow_private_session_exclusion ?? true}
                  onChange={(e) =>
                    setDraft({ ...draft, allow_private_session_exclusion: e.target.checked })
                  }
                />
                Allow Private / Break Exclusions
              </label>
            </div>

            <div>
              <label className="mb-1 block text-zinc-400">Policy Change Notes</label>
              <input
                value={draft.change_notes ?? ""}
                onChange={(e) => setDraft({ ...draft, change_notes: e.target.value })}
                placeholder="Reason for updating monitoring policy..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft Version
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Publish New Policy Version
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/90 bg-[#111114] p-5 text-xs">
            <h2 className="mb-3 border-b border-zinc-800 pb-2 text-sm font-semibold text-zinc-100">
              Policy Version History
            </h2>
            <div className="space-y-3">
              {policy.history.map((v) => (
                <div
                  key={v.id}
                  className="rounded-lg border border-zinc-800/80 bg-zinc-950 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-zinc-100">v{v.version_number}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        v.status === "active"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : v.status === "draft"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {v.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-400">
                    Effective: {v.effective_date} · Idle: {v.idle_threshold_seconds}s · Break: {v.permitted_break_minutes}m
                  </div>
                  {v.change_notes && (
                    <div className="mt-1 text-[11px] text-zinc-300">{v.change_notes}</div>
                  )}
                  <div className="mt-1 text-[10px] text-zinc-500">
                    Created {formatDateTime(v.created_at)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
