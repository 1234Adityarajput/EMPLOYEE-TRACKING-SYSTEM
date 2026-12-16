"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, AlertCircle, CheckCircle2, Mail, Radio, RefreshCw } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { SecurityEventRead, SystemHealthResponse } from "@/types/phase13";

function serviceTone(val: string) {
  const v = val.toLowerCase();
  if (v.includes("healthy") || v.includes("connected") || v.includes("configured") || v === "active") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  }
  if (v.includes("not configured") || v.includes("idle")) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  }
  return "border-rose-500/30 bg-rose-500/10 text-rose-300";
}

export default function SystemHealthPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [logs, setLogs] = useState<SecurityEventRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [h, l] = await Promise.all([
        phase13Service.getSystemHealth(authToken),
        phase13Service.listSystemLogs(authToken, 50),
      ]);
      setHealth(h);
      setLogs(l);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load system health.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const services = health
    ? [
        { label: "FastAPI Backend", status: health.api_status },
        { label: `Database (${health.database_dialect})`, status: health.database_status },
        {
          label: `WebSocket Server (${health.active_ws_connections} clients)`,
          status: health.websocket_status,
        },
        { label: "Background Jobs", status: health.background_jobs_status },
        { label: "Private Storage Volume", status: health.storage_status },
        { label: "SMTP Email Service", status: health.email_service_status },
        { label: "Windows Agent Sync", status: health.windows_agent_sync_status },
      ]
    : [];

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-100">
            System Health & Operational Monitoring
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Live infrastructure probes only. Unconfigured integrations report Not Configured or Unavailable honestly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={!authToken || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Probe Now
        </button>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      {health && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((s) => (
              <div
                key={s.label}
                className="rounded-xl border border-zinc-800/90 bg-[#111114] p-4"
              >
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{s.label}</span>
                  {s.status.toLowerCase().includes("not configured") ? (
                    <Mail className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Radio className="h-4 w-4 text-emerald-400" />
                  )}
                </div>
                <div className="mt-2">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${serviceTone(
                      s.status
                    )}`}
                  >
                    {s.status}
                  </span>
                </div>
              </div>
            ))}
            <div className="rounded-xl border border-zinc-800/90 bg-[#111114] p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Last Verified Backup</span>
                <CheckCircle2 className="h-4 w-4 text-sky-400" />
              </div>
              <div className="mt-2 text-xs font-medium text-zinc-200">
                {health.last_successful_backup_at
                  ? formatDateTime(health.last_successful_backup_at)
                  : "None Verified"}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Failed Jobs: {health.failed_background_jobs}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/90 bg-[#111114]">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Activity className="h-4 w-4 text-rose-400" />
                System & Security Event Stream
              </h2>
              <span className="text-[11px] text-zinc-500">
                Checked {formatDateTime(health.checked_at)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-4 py-2.5">Event Type</th>
                    <th className="px-4 py-2.5">Severity</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-zinc-500">
                        No system security events logged yet.
                      </td>
                    </tr>
                  ) : (
                    logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 text-zinc-400">
                          {formatDateTime(l.occurred_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-zinc-200">{l.event_type}</td>
                        <td className="px-4 py-2.5 capitalize">
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <AlertCircle className="h-3 w-3" /> {l.severity}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-zinc-300">{l.description}</td>
                        <td className="px-4 py-2.5 font-mono text-zinc-500">
                          {l.ip_address ?? "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
