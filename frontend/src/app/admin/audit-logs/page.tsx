"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Eye, RefreshCw, ScrollText, Search } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { SystemAuditLogPaginatedResponse, SystemAuditLogRead } from "@/types/phase13";

export default function AuditLogsPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [data, setData] = useState<SystemAuditLogPaginatedResponse | null>(null);
  const [detail, setDetail] = useState<SystemAuditLogRead | null>(null);
  const [moduleFilter, setModuleFilter] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.listAuditLogs(authToken, {
        module: moduleFilter || undefined,
        result: resultFilter || undefined,
        search: search || undefined,
        page,
        page_size: 25,
      });
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs.");
    } finally {
      setLoading(false);
    }
  }, [authToken, moduleFilter, resultFilter, search, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = async () => {
    if (!authToken) return;
    try {
      await phase13Service.exportAuditLogsCsv(authToken, {
        module: moduleFilter || undefined,
        result: resultFilter || undefined,
        search: search || undefined,
      });
      pushToast({ type: "success", title: "Audit Logs Exported (CSV)" });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Export Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Append-Only System Audit Logs
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Immutable security, authentication, device credential, monitoring policy, user/RBAC, backup, and retention audit trail.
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
            onClick={() => void handleExport()}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4 text-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#352C28]0" />
          <input
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search actor, action, module, entity..."
            className="w-full rounded-lg border border-[#E9DED2] bg-white py-1.5 pl-8 pr-3 text-[#352C28]"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => {
            setPage(1);
            setModuleFilter(e.target.value);
          }}
          className="rounded-lg border border-[#E9DED2] bg-white px-3 py-1.5 text-[#352C28]"
        >
          <option value="">All Modules</option>
          <option value="authentication">Authentication</option>
          <option value="device_management">Device Management</option>
          <option value="agent_management">Windows Agent</option>
          <option value="monitoring_policies">Monitoring Policies</option>
          <option value="organization_settings">Organization Settings</option>
          <option value="user_management">Users & RBAC</option>
          <option value="data_management">Retention & Backups</option>
        </select>
        <select
          value={resultFilter}
          onChange={(e) => {
            setPage(1);
            setResultFilter(e.target.value);
          }}
          className="rounded-lg border border-[#E9DED2] bg-white px-3 py-1.5 text-[#352C28]"
        >
          <option value="">All Results</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="failure">Failure</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">User / Role</th>
              <th className="px-4 py-3">Module</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Result</th>
              <th className="px-4 py-3">Details</th>
              <th className="px-4 py-3 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]">
            {(data?.items ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-[#352C28]0">
                  No audit records match current filters.
                </td>
              </tr>
            ) : (
              data!.items.map((row) => (
                <tr key={row.id} className="hover:bg-[#E8D9C7]/45">
                  <td className="px-4 py-3 text-[#776B63]">{formatDateTime(row.occurred_at)}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#352C28]">{row.actor_email ?? "system"}</div>
                    <div className="text-[11px] uppercase text-[#352C28]0">
                      {row.actor_role ?? "system"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#352C28]">{row.module}</td>
                  <td className="px-4 py-3 font-mono text-[#352C28]">{row.action}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] capitalize ${
                        row.result === "success"
                          ? "bg-[#54856D]/14 text-[#3E6B55]"
                          : row.result === "denied"
                          ? "bg-[#C59653]/14 text-[#8C6429]"
                          : "bg-[#BB6666]/14 text-[#9E4949]"
                      }`}
                    >
                      {row.result}
                    </span>
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-[#776B63]">
                    {row.details ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setDetail(row)}
                      className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && data.total_pages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#776B63]">
          <span>
            Page {data.page} of {data.total_pages} ({data.total} records)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-[#E9DED2] px-3 py-1 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= data.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-[#E9DED2] px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6 text-xs">
            <div className="flex items-center justify-between border-b border-[#E9DED2] pb-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#352C28]">
                <ScrollText className="h-4 w-4 text-[#B88B72]" />
                Audit Log Detail
              </h3>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded border border-[#E9DED2] px-2.5 py-1 text-[#352C28]"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5 text-[#352C28]">
              <div><span className="text-[#352C28]0">Log ID:</span> {detail.id}</div>
              <div><span className="text-[#352C28]0">Actor:</span> {detail.actor_email ?? "system"} ({detail.actor_role ?? "—"})</div>
              <div><span className="text-[#352C28]0">Action:</span> {detail.action} · Module: {detail.module}</div>
              <div><span className="text-[#352C28]0">Entity:</span> {detail.entity_type ?? "—"} / {detail.entity_reference ?? "—"}</div>
              <div><span className="text-[#352C28]0">IP Address:</span> {detail.ip_address ?? "—"}</div>
              <div><span className="text-[#352C28]0">Timestamp:</span> {formatDateTime(detail.occurred_at)}</div>
              <div><span className="text-[#352C28]0">Details:</span> {detail.details ?? "—"}</div>
            </div>
            {detail.metadata_json && (
              <pre className="max-h-48 overflow-auto rounded-lg border border-[#E9DED2] bg-white p-3 font-mono text-[11px] text-[#352C28]">
                {JSON.stringify(detail.metadata_json, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
