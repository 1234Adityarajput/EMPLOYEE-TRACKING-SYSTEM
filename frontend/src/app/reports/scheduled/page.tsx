"use client";

import { useCallback, useEffect, useState } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { analyticsService } from "@/lib/analytics-service";
import type {
  ReportCategory,
  ReportFormat,
  ScheduleFrequency,
  ScheduledReportRead,
} from "@/types/analytics-reporting";

export default function ScheduledReportsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [items, setItems] = useState<ScheduledReportRead[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledReportRead | null>(null);

  // Create form
  const [name, setName] = useState("Weekly Executive Digest");
  const [category, setCategory] = useState<ReportCategory>("productivity_analytics");
  const [dateRule, setDateRule] = useState("last_7_days");
  const [frequency, setFrequency] = useState<ScheduleFrequency>("weekly");
  const [format, setFormat] = useState<ReportFormat>("pdf");
  const [recipientsText, setRecipientsText] = useState("hr@workforce360.local");
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSchedules = useCallback(async () => {
    if (!showLive || !authToken) return;
    setLoading(true);
    try {
      const res = await analyticsService.listScheduledReports(authToken);
      setItems(res.items);
      setSmtpConfigured(res.smtp_configured);
    } catch (err) {
      pushToast({
        title: "Failed to load scheduled reports",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, pushToast]);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  async function handleCreate() {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    setSaving(true);
    try {
      await analyticsService.createScheduledReport(authToken, {
        report_name: name,
        report_category: category,
        date_range_rule: dateRule,
        frequency,
        export_format: format,
        recipients: recipientsText
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        is_enabled: isEnabled,
      });
      pushToast({ title: "Scheduled report created", type: "success" });
      await loadSchedules();
    } catch (err) {
      pushToast({
        title: "Failed to create schedule",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(sr: ScheduledReportRead) {
    if (!authToken) return;
    try {
      await analyticsService.updateScheduledReport(authToken, sr.id, {
        is_enabled: !sr.is_enabled,
      });
      await loadSchedules();
    } catch (err) {
      pushToast({
        title: "Failed to update schedule",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  async function handleRunNow(sr: ScheduledReportRead) {
    if (!authToken) return;
    try {
      const updated = await analyticsService.runScheduledReportNow(authToken, sr.id);
      pushToast({
        title: "Scheduled report executed",
        message: `Delivery status: ${updated.last_delivery_status ?? "completed"}`,
        type: updated.last_delivery_status === "sent" ? "success" : "info",
      });
      await loadSchedules();
    } catch (err) {
      pushToast({
        title: "Execution failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  async function handleDelete() {
    if (!authToken || !deleteTarget) return;
    try {
      await analyticsService.deleteScheduledReport(authToken, deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ title: "Scheduled report deleted", type: "success" });
      await loadSchedules();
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
          <h2 className="text-sm font-semibold text-[#352C28]">
            Authentication Required for Scheduled Reports
          </h2>
          <p className="mt-2 text-xs text-[#776B63]">
            Sign in as an Administrator or Manager to configure recurring reports and inspect real SMTP delivery logs.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 rounded-md bg-[#C99591] px-4 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
          >
            Sign In
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E9DED2] bg-[#FAF7F2] px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <Badge variant={smtpConfigured ? "emerald" : "amber"} dot>
            {smtpConfigured ? "SMTP CONFIGURED" : "SMTP CREDENTIALS NOT CONFIGURED"}
          </Badge>
          <span className="text-[#776B63]">
            {smtpConfigured
              ? "Scheduled reports will automatically deliver email attachments via configured SMTP server."
              : "Email delivery is never simulated. Configure SMTP_HOST and SMTP_FROM_EMAIL in backend/.env to enable email delivery; reports are still archived in Report History."}
          </span>
        </div>
      </div>

      {/* Create Schedule Form */}
      <Card>
        <CardHeader
          title="Configure Scheduled Report"
          subtitle="Automated daily, weekly, or monthly background report generation"
        />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span className="text-[#776B63]">Report Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#776B63]">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            >
              <option value="productivity_analytics">Productivity Analytics</option>
              <option value="working_hours">Working Hours</option>
              <option value="attendance">Attendance</option>
              <option value="active_idle">Active & Idle</option>
              <option value="break_management">Break Management</option>
              <option value="application_usage">Application Usage</option>
              <option value="website_usage">Website Usage</option>
              <option value="task_performance">Task Performance</option>
              <option value="project_performance">Project Performance</option>
              <option value="department_analytics">Department Analytics</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#776B63]">Date Range Rule</span>
            <select
              value={dateRule}
              onChange={(e) => setDateRule(e.target.value)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            >
              <option value="yesterday">Yesterday</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="previous_month">Previous Month</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-[#776B63]">Frequency & Format</span>
            <div className="flex gap-2">
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
                className="w-1/2 rounded-md border border-[#E9DED2] bg-white px-2 py-2 text-[#352C28]"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as ReportFormat)}
                className="w-1/2 rounded-md border border-[#E9DED2] bg-white px-2 py-2 text-[#352C28]"
              >
                <option value="pdf">PDF</option>
                <option value="xlsx">XLSX</option>
                <option value="csv">CSV</option>
              </select>
            </div>
          </label>
          <label className="space-y-1 text-xs sm:col-span-2 lg:col-span-3">
            <span className="text-[#776B63]">Recipients (comma-separated emails)</span>
            <input
              type="text"
              value={recipientsText}
              onChange={(e) => setRecipientsText(e.target.value)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
          </label>
          <div className="flex items-end justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[#352C28]">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
              />
              Enabled
            </label>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCreate()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-4 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Schedule</span>
            </button>
          </div>
        </div>
      </Card>

      {/* Scheduled List */}
      <Card>
        <CardHeader
          title="Configured Report Schedules"
          subtitle={loading ? "Loading..." : `${items.length} schedule(s)`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-4 py-3">Report</th>
                <th className="px-3 py-3">Frequency / Format</th>
                <th className="px-3 py-3">Recipients</th>
                <th className="px-3 py-3">Next Run</th>
                <th className="px-3 py-3">Last Run</th>
                <th className="px-3 py-3">Delivery Status</th>
                <th className="px-3 py-3">State</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#352C28]0">
                    No scheduled reports configured yet.
                  </td>
                </tr>
              ) : (
                items.map((sr) => (
                  <tr key={sr.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#352C28]">{sr.report_name}</div>
                      <div className="text-[11px] text-[#352C28]0">
                        {sr.report_category.replace(/_/g, " ")} · {sr.date_range_rule}
                      </div>
                    </td>
                    <td className="px-3 py-3 capitalize text-[#352C28]">
                      {sr.frequency} · {sr.export_format.toUpperCase()}
                    </td>
                    <td className="px-3 py-3 text-[#776B63]">
                      {sr.recipients.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[#352C28]">
                      {new Date(sr.next_run_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[#776B63]">
                      {sr.last_run_at ? new Date(sr.last_run_at).toLocaleString() : "Never"}
                    </td>
                    <td className="px-3 py-3">
                      {sr.last_delivery_status ? (
                        <Badge
                          variant={
                            sr.last_delivery_status === "sent"
                              ? "emerald"
                              : sr.last_delivery_status === "failed"
                                ? "rose"
                                : "amber"
                          }
                        >
                          {sr.last_delivery_status}
                        </Badge>
                      ) : (
                        <span className="text-[#352C28]0">—</span>
                      )}
                      {sr.recent_deliveries[0]?.error_message ? (
                        <div className="mt-1 max-w-xs truncate text-[10px] text-[#352C28]0" title={sr.recent_deliveries[0].error_message}>
                          {sr.recent_deliveries[0].error_message}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggle(sr)}
                        className={`rounded border px-2 py-0.5 text-[11px] ${
                          sr.is_enabled
                            ? "border-[#54856D]/30 bg-[#54856D]/10 text-[#3E6B55]"
                            : "border-[#D5B9A9] bg-[#E8D9C7]/55 text-[#776B63]"
                        }`}
                      >
                        {sr.is_enabled ? "Enabled" : "Disabled"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRunNow(sr)}
                          className="inline-flex items-center gap-1 rounded border border-[#D5B9A9] bg-[#C99591]/12 px-2 py-1 text-[11px] text-[#493A34] hover:bg-[#C99591]/25"
                          title="Run now"
                        >
                          <Play className="h-3 w-3" />
                          <span>Run</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(sr)}
                          className="rounded border border-[#E9DED2] bg-white p-1 text-[#776B63] hover:text-[#BB6666]"
                          title="Delete schedule"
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
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Scheduled Report"
        description={`Remove "${deleteTarget?.report_name}"? Previously generated reports in Report History will be preserved.`}
        confirmLabel="Delete Schedule"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
