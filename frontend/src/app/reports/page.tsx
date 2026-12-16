"use client";

import { useState } from "react";
import { Check, Download, FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { DataSourceBanner } from "@/components/ui/DataSourceBanner";
import { workforceService } from "@/lib/workforce-service";

type ReportDataset = "employees" | "attendance" | "app_usage";

function toCsv(rows: Record<string, string | number | boolean>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      headers
        .map((h) => `"${String(row[h] ?? "").replace(/"/g, '""')}"`)
        .join(",")
    ),
  ];
  return lines.join("\n");
}

export default function ReportsAnalyticsPage() {
  const [selectedDataset, setSelectedDataset] =
    useState<ReportDataset>("employees");
  const [downloadedName, setDownloadedName] = useState<string | null>(null);

  async function handleExportCsv() {
    let rows: Record<string, string | number | boolean>[] = [];
    let filename = "workforce360-report.csv";

    if (selectedDataset === "employees") {
      const res = await workforceService.getLiveEmployees();
      rows = res.data.map((e) => ({
        employee_code: e.employeeCode,
        name: e.name,
        department: e.department,
        status: e.status,
        start_time: e.workStartTime,
        active_minutes: e.activeDurationMinutes,
        current_app: e.currentApp,
        device_status: e.deviceStatus,
        source: res.source,
      }));
      filename = "workforce360-live-status-demo.csv";
    } else if (selectedDataset === "attendance") {
      const res = await workforceService.getAttendanceRecords();
      rows = res.data.map((a) => ({
        employee_id: a.employeeId,
        employee_name: a.employeeName,
        department: a.department,
        shift_start: a.shiftStart,
        check_in: a.checkInTime,
        status: a.status,
        work_mode: a.workMode,
        source: res.source,
      }));
      filename = "workforce360-attendance-demo.csv";
    } else {
      const res = await workforceService.getAppUsageSummary();
      rows = res.data.map((u) => ({
        app_name: u.appName,
        category: u.category,
        duration_minutes: u.durationMinutes,
        classification: u.classification,
        usage_percent: u.usagePercent,
        active_users: u.activeUsersCount,
        source: res.source,
      }));
      filename = "workforce360-app-usage-demo.csv";
    }

    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setDownloadedName(filename);
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <DataSourceBanner />

      <Card>
        <CardHeader
          title="Workforce Report Exporter"
          subtitle="Generate downloadable CSV snapshots from the active dataset."
          action={<Badge variant="amber">DEMO EXPORT</Badge>}
        />
        <div className="space-y-5 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                key: "employees" as const,
                title: "Live Workforce Roster",
                desc: "Employee statuses, start times, active minutes, and current app.",
              },
              {
                key: "attendance" as const,
                title: "Daily Attendance Ledger",
                desc: "Present, late, on-leave, and absent check-in records.",
              },
              {
                key: "app_usage" as const,
                title: "Application Usage Matrix",
                desc: "Software duration, productivity classification, and usage %.",
              },
            ].map((opt) => {
              const active = selectedDataset === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSelectedDataset(opt.key)}
                  className={`rounded-lg border p-4 text-left transition-colors ${
                    active
                      ? "border-violet-500/50 bg-violet-500/10"
                      : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <FileSpreadsheet className="h-4 w-4 text-violet-400" />
                    <span>{opt.title}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-2 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download CSV Report</span>
            </button>

            {downloadedName ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <Check className="h-3.5 w-3.5" />
                <span>Exported {downloadedName}</span>
              </span>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
}
