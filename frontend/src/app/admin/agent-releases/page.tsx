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
            <h1 className="text-xl font-bold tracking-tight text-zinc-100">
              Windows Agent Version Management
            </h1>
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
              {data?.platform_scope ?? "Windows Only (Initial Scope)"}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Publish signed `.exe` / `.msi` / `.zip` Windows desktop releases with SHA-256 verification. No covert forced silent installs without approved policy.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={!authToken || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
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
          <div key={k.label} className="rounded-xl border border-zinc-800/90 bg-[#111114] p-4">
            <div className="text-xs text-zinc-400">{k.label}</div>
            <div className="mt-1.5 text-xl font-bold text-zinc-100">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800/90 bg-[#111114]">
        <div className="border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">Windows Installer Release History</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
            <tr>
              <th className="px-4 py-3">Version</th>
              <th className="px-4 py-3">Min Windows OS</th>
              <th className="px-4 py-3">Installer & SHA-256</th>
              <th className="px-4 py-3">Installed</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {(data?.releases ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  No Windows agent releases created yet.
                </td>
              </tr>
            ) : (
              data!.releases.map((rel) => (
                <tr key={rel.id} className="hover:bg-zinc-900/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-zinc-100">v{rel.version}</span>
                      {rel.is_stable && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          STABLE
                        </span>
                      )}
                    </div>
                    {rel.release_notes && (
                      <div className="mt-0.5 max-w-xs truncate text-[11px] text-zinc-500">
                        {rel.release_notes}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-zinc-300">{rel.min_os_version ?? "Windows 10+"}</td>
                  <td className="px-4 py-3">
                    {rel.installer_filename ? (
                      <div>
                        <div className="text-zinc-200">
                          {rel.installer_filename} ({formatBytes(rel.installer_size_bytes)})
                        </div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          SHA-256: {rel.sha256_checksum?.slice(0, 18)}...
                        </div>
                      </div>
                    ) : (
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800">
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
                  <td className="px-4 py-3 font-mono text-zinc-300">{rel.installed_count}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] capitalize text-zinc-200">
                      <ShieldCheck className="h-3 w-3 text-sky-400" />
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
                          className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
                          title="Download Installer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {rel.status === "draft" && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(rel.id, "published")}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Publish
                        </button>
                      )}
                      {rel.status === "published" && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(rel.id, "deprecated")}
                          className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300"
                        >
                          Deprecate
                        </button>
                      )}
                      {rel.status !== "disabled" && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(rel.id, "disabled")}
                          className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300"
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

      <div className="overflow-x-auto rounded-xl border border-zinc-800/90 bg-[#111114]">
        <div className="border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">Device Update Rollout Status</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
            <tr>
              <th className="px-4 py-3">Device</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Installed</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">State</th>
              <th className="px-4 py-3">Last Checked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {(data?.update_statuses ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">
                  No agent update telemetry recorded yet.
                </td>
              </tr>
            ) : (
              data!.update_statuses.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-zinc-200">{u.device_name}</td>
                  <td className="px-4 py-3 text-zinc-400">
                    {u.employee_name} ({u.employee_code})
                  </td>
                  <td className="px-4 py-3 font-mono text-zinc-200">v{u.installed_version}</td>
                  <td className="px-4 py-3 font-mono text-sky-300">
                    {u.target_version ? `v${u.target_version}` : "—"}
                  </td>
                  <td className="px-4 py-3 capitalize text-zinc-300">{u.state.replace("_", " ")}</td>
                  <td className="px-4 py-3 text-zinc-400">{formatDateTime(u.last_checked_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md space-y-4 rounded-xl border border-zinc-800 bg-[#111114] p-6 text-xs"
          >
            <h3 className="text-sm font-bold text-zinc-100">Create Windows Agent Release</h3>
            <div>
              <label className="mb-1 block text-zinc-400">Version (SemVer)</label>
              <input
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                placeholder="1.5.0"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-200"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">Minimum Windows OS</label>
              <input
                value={form.min_os_version}
                onChange={(e) => setForm({ ...form, min_os_version: e.target.value })}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-200"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">Release Notes</label>
              <textarea
                rows={3}
                value={form.release_notes}
                onChange={(e) => setForm({ ...form, release_notes: e.target.value })}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-200"
              />
            </div>
            <label className="flex items-center gap-2 text-zinc-300">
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
                className="rounded-lg border border-zinc-800 px-3 py-1.5 text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-violet-600 px-4 py-1.5 font-semibold text-white hover:bg-violet-500"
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
