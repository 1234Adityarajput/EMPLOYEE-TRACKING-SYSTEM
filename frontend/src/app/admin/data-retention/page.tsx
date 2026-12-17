"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Database, Play, RefreshCw, Save, Shield } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { DataRetentionPolicyRead } from "@/types/phase13";

export default function DataRetentionPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [policies, setPolicies] = useState<DataRetentionPolicyRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getDataRetentionPolicies(authToken);
      setPolicies(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load retention policies.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateField = (
    category: string,
    patch: Partial<Pick<DataRetentionPolicyRead, "retention_days" | "auto_cleanup_enabled" | "legal_hold">>
  ) => {
    setPolicies((prev) =>
      prev.map((p) => (p.category === category ? { ...p, ...patch } : p))
    );
  };

  const handleSave = async () => {
    if (!authToken) return;
    setSaving(true);
    try {
      const updated = await phase13Service.updateDataRetentionPolicies(
        authToken,
        policies.map((p) => ({
          category: p.category,
          retention_days: p.retention_days,
          auto_cleanup_enabled: p.auto_cleanup_enabled,
          legal_hold: p.legal_hold,
        }))
      );
      setPolicies(updated);
      pushToast({ type: "success", title: "Retention Policies Updated" });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Save Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSaving(false);
    }
  };

  const executeCleanup = async () => {
    if (!authToken) return;
    try {
      const summary = await phase13Service.runDataRetentionCleanup(authToken);
      setConfirmCleanup(false);
      const totalDeleted = Object.values(summary).reduce((a, b) => a + b, 0);
      pushToast({
        type: "success",
        title: "Retention Cleanup Executed Safely",
        message: `${totalDeleted} expired record(s) removed across eligible non-hold categories.`,
      });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Cleanup Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Data Retention & Safe Cleanup
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Configure category retention periods, enforce legal hold locks, and execute policy-bound cleanup with audit logging.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={!authToken || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setConfirmCleanup(true)}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C59653]/35 bg-[#C59653]/14 px-3 py-1.5 text-xs font-semibold text-[#7A5722] hover:bg-[#C59653]/25 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            Run Eligible Cleanup
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!authToken || saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Policies
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
            <tr>
              <th className="px-4 py-3">Data Category</th>
              <th className="px-4 py-3">Current Records</th>
              <th className="px-4 py-3">Retention (Days)</th>
              <th className="px-4 py-3">Auto Cleanup</th>
              <th className="px-4 py-3">Legal Hold</th>
              <th className="px-4 py-3">Last Cleanup</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]">
            {policies.map((p) => (
              <tr key={p.id} className="hover:bg-[#E8D9C7]/45">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 font-semibold text-[#352C28]">
                    <Database className="h-3.5 w-3.5 text-[#B88B72]" />
                    {p.label}
                  </div>
                  <div className="font-mono text-[11px] text-[#352C28]0">{p.category}</div>
                </td>
                <td className="px-4 py-3 font-mono text-[#352C28]">{p.current_record_count}</td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={p.retention_days}
                    onChange={(e) =>
                      updateField(p.category, { retention_days: Number(e.target.value) })
                    }
                    className="w-24 rounded border border-[#E9DED2] bg-white px-2.5 py-1 text-[#352C28]"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={p.auto_cleanup_enabled}
                    onChange={(e) =>
                      updateField(p.category, { auto_cleanup_enabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#C99591]"
                  />
                </td>
                <td className="px-4 py-3">
                  <label className="inline-flex items-center gap-1.5 text-[#352C28]">
                    <input
                      type="checkbox"
                      checked={p.legal_hold}
                      onChange={(e) => updateField(p.category, { legal_hold: e.target.checked })}
                      className="h-4 w-4 accent-amber-500"
                    />
                    {p.legal_hold && <Shield className="h-3.5 w-3.5 text-[#A87A35]" />}
                  </label>
                </td>
                <td className="px-4 py-3 text-[#776B63]">
                  {p.last_cleanup_at
                    ? `${formatDateTime(p.last_cleanup_at)} (${p.last_deleted_count} purged)`
                    : "Never run"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirmCleanup}
        title="Run Policy-Bound Data Retention Cleanup?"
        description="Only expired records belonging to categories with Auto Cleanup enabled and Legal Hold disabled will be deleted safely, including backing screenshot files. Audit logs are recorded automatically."
        confirmLabel="Run Safe Cleanup"
        variant="warning"
        onCancel={() => setConfirmCleanup(false)}
        onConfirm={() => void executeCleanup()}
      />
    </div>
  );
}
