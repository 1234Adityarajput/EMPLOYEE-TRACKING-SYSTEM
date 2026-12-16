"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Eye, RefreshCw, Trash2 } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { analyticsService } from "@/lib/analytics-service";
import type {
  GeneratedReportRead,
  ReportAuditLogRead,
  ReportCategory,
  ReportFormat,
} from "@/types/analytics-reporting";

export default function ReportHistoryPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [tab, setTab] = useState<"history" | "audit">("history");
  const [categoryFilter, setCategoryFilter] = useState<ReportCategory | "">("");
  const [formatFilter, setFormatFilter] = useState<ReportFormat | "">("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<GeneratedReportRead[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [auditLogs, setAuditLogs] = useState<ReportAuditLogRead[]>([]);
  const [previewItem, setPreviewItem] = useState<GeneratedReportRead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GeneratedReportRead | null>(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!showLive || !authToken) return;
    setLoading(true);
    try {
      const [histRes, auditRes] = await Promise.all([
        analyticsService.listReportHistory(authToken, {
          category: categoryFilter,
          file_format: formatFilter,
          page,
          page_size: 15,
        }),
        analyticsService.listAuditLogs(authToken, 100),
      ]);
      setItems(histRes.items);
      setTotal(histRes.total);
      setTotalPages(histRes.total_pages);
      setAuditLogs(auditRes);
    } catch (err) {
      pushToast({
        title: "Failed to load report history",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, categoryFilter, formatFilter, page, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleDownload(r: GeneratedReportRead) {
    if (!authToken) return;
    try {
      await analyticsService.downloadReportFile(
        authToken,
        r.id,
        `${r.report_name.replace(/\s+/g, "_")}.${r.file_format}`
      );
      pushToast({ title: "Report downloaded", type: "success" });
      await loadData();
    } catch (err) {
      pushToast({
        title: "Download failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  async function handleRegenerate(r: GeneratedReportRead) {
    if (!authToken) return;
    try {
      await analyticsService.regenerateReport(authToken, r.id);
      pushToast({
        title: "Report regenerated",
        message: "A fresh snapshot has been added to Report History.",
        type: "success",
      });
      await loadData();
    } catch (err) {
      pushToast({
        title: "Regeneration failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  async function handleDelete() {
    if (!authToken || !deleteTarget) return;
    try {
      await analyticsService.deleteReport(authToken, deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ title: "Report deleted", type: "success" });
      await loadData();
    } catch (err) {
      pushToast({
        title: "Delete failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  if (!showLive) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <Card className="p-8 text-center">
          <h2 className="text-sm font-semibold text-zinc-100">
            Authentication Required for Report History
          </h2>
          <p className="mt-2 text-xs text-zinc-400">
            Generated reports are protected from public access. Sign in with your authorized role to view, download, regenerate, or audit exports.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
          >
            Sign In
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "history"
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Generated Reports ({total})
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "audit"
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Audit Logs ({auditLogs.length})
          </button>
        </div>

        {tab === "history" ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value as ReportCategory | "");
                setPage(1);
              }}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-200"
            >
              <option value="">All Categories</option>
              <option value="productivity_analytics">Productivity Analytics</option>
              <option value="working_hours">Working Hours</option>
              <option value="attendance">Attendance</option>
              <option value="application_usage">Application Usage</option>
              <option value="task_performance">Task Performance</option>
              <option value="project_performance">Project Performance</option>
              <option value="department_analytics">Department Analytics</option>
            </select>
            <select
              value={formatFilter}
              onChange={(e) => {
                setFormatFilter(e.target.value as ReportFormat | "");
                setPage(1);
              }}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-200"
            >
              <option value="">All Formats</option>
              <option value="pdf">PDF</option>
              <option value="xlsx">XLSX</option>
              <option value="csv">CSV</option>
            </select>
          </div>
        ) : null}
      </div>

      {tab === "history" ? (
        <Card>
          <CardHeader
            title="Report History Archive"
            subtitle={loading ? "Loading..." : "Secure role-scoped report exports"}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-4 py-3">Report Name</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Generated By</th>
                  <th className="px-3 py-3">Generation Date</th>
                  <th className="px-3 py-3">Date Range</th>
                  <th className="px-3 py-3">Format</th>
                  <th className="px-3 py-3">Size</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-zinc-500">
                      No generated reports found.
                    </td>
                  </tr>
                ) : (
                  items.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium text-zinc-100">{r.report_name}</td>
                      <td className="px-3 py-3 capitalize text-zinc-300">
                        {r.report_category.replace(/_/g, " ")}
                      </td>
                      <td className="px-3 py-3 text-zinc-300">{r.generated_by_name}</td>
                      <td className="px-3 py-3 font-mono text-[11px] text-zinc-400">
                        {new Date(r.generated_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-zinc-300">
                        {r.start_date} → {r.end_date}
                      </td>
                      <td className="px-3 py-3 uppercase font-mono text-violet-300">
                        {r.file_format}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-400">
                        {(r.file_size_bytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={r.status === "completed" ? "emerald" : "rose"}>
                          {r.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(r)}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:text-zinc-100"
                            title="Preview summary"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownload(r)}
                            className="rounded border border-violet-500/40 bg-violet-500/10 p-1.5 text-violet-200 hover:bg-violet-500/20"
                            title="Download file"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRegenerate(r)}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:text-emerald-400"
                            title="Regenerate report"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:text-rose-400"
                            title="Delete report"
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
          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-zinc-800/80 px-5 py-3 text-xs text-zinc-400">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded border border-zinc-800 px-2.5 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-zinc-800 px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Report Generation & Download Audit Logs"
            subtitle="Immutable trail of report previews, exports, downloads, and deletions"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-3 py-3">Actor</th>
                  <th className="px-3 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                      {new Date(a.occurred_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-200">{a.actor_email ?? "system"}</td>
                    <td className="px-3 py-2.5 uppercase font-mono text-violet-300">{a.action}</td>
                    <td className="px-4 py-2.5 text-zinc-300">{a.details ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {previewItem ? (
        <Card className="border-violet-500/30">
          <CardHeader
            title={`Summary Snapshot: ${previewItem.report_name}`}
            subtitle={`${previewItem.start_date} to ${previewItem.end_date}`}
            action={
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="text-xs text-zinc-400 hover:text-zinc-100"
              >
                Close
              </button>
            }
          />
          <div className="grid gap-3 p-5 sm:grid-cols-4">
            {Object.entries(previewItem.summary_json ?? {}).map(([k, v]) => (
              <div key={k} className="rounded border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
                <div className="text-zinc-500">{k.replace(/_/g, " ")}</div>
                <div className="mt-1 font-mono text-zinc-100">{String(v)}</div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Generated Report"
        description={`Permanently remove "${deleteTarget?.report_name}" and its stored export file?`}
        confirmLabel="Delete Report"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
