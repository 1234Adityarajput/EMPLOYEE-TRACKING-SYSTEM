"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatBytes,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { AgentVersionsOverviewResponse } from "@/types/phase13";

export default function WindowsAgentReleasesPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [data, setData] = useState<AgentVersionsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    version: "1.4.0",
    min_os_version: "Windows 10 (19041+)",
    release_notes: "",
    is_stable: true,
    allow_auto_update: false,
  });

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getAgentVersionsOverview(authToken);
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load Windows agent releases.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    try {
      await phase13Service.createAgentRelease(authToken, {
        ...form,
        platform: "windows",
        status: "draft",
      });
      setShowCreate(false);
      setForm({
        version: "",
        min_os_version: "Windows 10 (19041+)",
        release_notes: "",
        is_stable: false,
        allow_auto_update: false,
      });
      pushToast({ type: "success", title: "Draft Release Created" });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Create Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  const handleUploadInstaller = async (releaseId: string, file: File | null) => {
    if (!authToken || !file) return;
    try {
      const updated = await phase13Service.uploadAgentInstaller(authToken, releaseId, file);
      pushToast({
        type: "success",
        title: "Windows Installer Uploaded & Verified",
        message: `SHA-256: ${updated.sha256_checksum?.slice(0, 16)}...`,
      });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Installer Rejected",
        message: err instanceof Error ? err.message : "Upload failed",
      });
    }
  };

  const updateStatus = async (
    releaseId: string,
    status: "published" | "deprecated" | "disabled"
  ) => {
    if (!authToken) return;
    try {
      await phase13Service.updateAgentRelease(authToken, releaseId, { status });
      pushToast({ type: "success", title: `Release marked ${status}` });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Update Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
              Windows Agent Version Management
            </h1>
            <span className="rounded-full border border-[#7189A8]/35 bg-[#7189A8]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#4E698A]">
              {data?.platform_scope ?? "Windows Only (Initial Scope)"}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#776B63]">
            Publish signed `.exe` / `.msi` / `.zip` Windows desktop releases with SHA-256 verification. No covert forced silent installs without approved policy.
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
            onClick={() => setShowCreate(true)}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            New Windows Release
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: "Current Stable Version", value: data?.current_stable_version ?? "None" },
          { label: "Latest Available Version", value: data?.latest_available_version ?? "None" },
          { label: "Total Installed Agents", value: data?.total_installed_agents ?? 0 },
          { label: "Agents Requiring Updates", value: data?.agents_requiring_updates ?? 0 },
          { label: "Outdated Agent Count", value: data?.outdated_agent_count ?? 0 },
          { label: "Failed Update Count", value: data?.failed_update_count ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4">
            <div className="text-xs text-[#776B63]">{k.label}</div>
            <div className="mt-1.5 text-xl font-bold text-[#352C28]">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <div className="border-b border-[#E9DED2] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#352C28]">Windows Installer Release History</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
            <tr>
              <th className="px-4 py-3">Version</th>
              <th className="px-4 py-3">Min Windows OS</th>
              <th className="px-4 py-3">Installer & SHA-256</th>
              <th className="px-4 py-3">Installed</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]">
            {(data?.releases ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#352C28]0">
                  No Windows agent releases created yet.
                </td>
              </tr>
            ) : (
              data!.releases.map((rel) => (
                <tr key={rel.id} className="hover:bg-[#E8D9C7]/45">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#352C28]">v{rel.version}</span>
                      {rel.is_stable && (
                        <span className="rounded bg-[#54856D]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[#3E6B55]">
                          STABLE
                        </span>
                      )}
                    </div>
                    {rel.release_notes && (
                      <div className="mt-0.5 max-w-xs truncate text-[11px] text-[#352C28]0">
                        {rel.release_notes}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#352C28]">{rel.min_os_version ?? "Windows 10+"}</td>
                  <td className="px-4 py-3">
                    {rel.installer_filename ? (
                      <div>
                        <div className="text-[#352C28]">
                          {rel.installer_filename} ({formatBytes(rel.installer_size_bytes)})
                        </div>
                        <div className="font-mono text-[10px] text-[#352C28]0">
                          SHA-256: {rel.sha256_checksum?.slice(0, 18)}...
                        </div>
                      </div>
                    ) : (
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D5B9A9] bg-[#E8D9C7]/55 px-2 py-1 text-[11px] text-[#352C28] hover:bg-[#E8D9C7]/75">
                        <Upload className="h-3 w-3" />
                        Upload .exe / .msi / .zip
                        <input
                          type="file"
                          accept=".exe,.msi,.zip"
                          className="hidden"
                          onChange={(e) =>
                            void handleUploadInstaller(rel.id, e.target.files?.[0] ?? null)
                          }
                        />
                      </label>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#352C28]">{rel.installed_count}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#D5B9A9] bg-[#E8D9C7]/55 px-2 py-0.5 text-[11px] capitalize text-[#352C28]">
                      <ShieldCheck className="h-3 w-3 text-[#7189A8]" />
                      {rel.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {rel.installer_filename && (
                        <button
                          type="button"
                          onClick={() =>
                            void phase13Service.downloadAgentInstaller(
                              authToken!,
                              rel.id,
                              rel.installer_filename!
                            )
                          }
                          className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
                          title="Download Installer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {rel.status === "draft" && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(rel.id, "published")}
                          className="inline-flex items-center gap-1 rounded bg-[#54856D] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#46705B]"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Publish
                        </button>
                      )}
                      {rel.status === "published" && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(rel.id, "deprecated")}
                          className="rounded border border-[#C59653]/30 bg-[#C59653]/10 px-2 py-1 text-[11px] text-[#8C6429]"
                        >
                          Deprecate
                        </button>
                      )}
                      {rel.status !== "disabled" && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(rel.id, "disabled")}
                          className="rounded border border-[#BB6666]/30 bg-[#BB6666]/10 px-2 py-1 text-[11px] text-[#9E4949]"
                        >
                          Disable
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <div className="border-b border-[#E9DED2] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#352C28]">Device Update Rollout Status</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
            <tr>
              <th className="px-4 py-3">Device</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Installed</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">State</th>
              <th className="px-4 py-3">Last Checked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]">
            {(data?.update_statuses ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-[#352C28]0">
                  No agent update telemetry recorded yet.
                </td>
              </tr>
            ) : (
              data!.update_statuses.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-[#352C28]">{u.device_name}</td>
                  <td className="px-4 py-3 text-[#776B63]">
                    {u.employee_name} ({u.employee_code})
                  </td>
                  <td className="px-4 py-3 font-mono text-[#352C28]">v{u.installed_version}</td>
                  <td className="px-4 py-3 font-mono text-[#4E698A]">
                    {u.target_version ? `v${u.target_version}` : "—"}
                  </td>
                  <td className="px-4 py-3 capitalize text-[#352C28]">{u.state.replace("_", " ")}</td>
                  <td className="px-4 py-3 text-[#776B63]">{formatDateTime(u.last_checked_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6 text-xs"
          >
            <h3 className="text-sm font-bold text-[#352C28]">Create Windows Agent Release</h3>
            <div>
              <label className="mb-1 block text-[#776B63]">Version (SemVer)</label>
              <input
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                placeholder="1.5.0"
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#776B63]">Minimum Windows OS</label>
              <input
                value={form.min_os_version}
                onChange={(e) => setForm({ ...form, min_os_version: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#776B63]">Release Notes</label>
              <textarea
                rows={3}
                value={form.release_notes}
                onChange={(e) => setForm({ ...form, release_notes: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <label className="flex items-center gap-2 text-[#352C28]">
              <input
                type="checkbox"
                checked={form.is_stable}
                onChange={(e) => setForm({ ...form, is_stable: e.target.checked })}
              />
              Mark as recommended stable Windows release
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-[#E9DED2] px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#C99591] px-4 py-1.5 font-semibold text-white hover:bg-[#B98283]"
              >
                Create Draft
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
