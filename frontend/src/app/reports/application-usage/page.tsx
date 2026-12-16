"use client";

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  AnalyticsFilterBar,
  type FilterOption,
} from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import {
  DEMO_APP_USAGE_REPORT,
  DEMO_WEBSITE_USAGE_REPORT,
} from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import type {
  AnalyticsDatePreset,
  AppUsageReportResponse,
  ReportFormat,
  WebsiteUsageReportResponse,
} from "@/types/analytics-reporting";

export default function ApplicationWebsiteReportsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [category, setCategory] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [tab, setTab] = useState<"apps" | "websites">("apps");

  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [appData, setAppData] = useState<AppUsageReportResponse>(DEMO_APP_USAGE_REPORT);
  const [webData, setWebData] = useState<WebsiteUsageReportResponse>(DEMO_WEBSITE_USAGE_REPORT);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!showLive || !authToken) {
      setAppData(DEMO_APP_USAGE_REPORT);
      setWebData(DEMO_WEBSITE_USAGE_REPORT);
      return;
    }
    setLoading(true);
    try {
      const [deptRes, appsRes, websRes] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        analyticsService.getAppUsageReport(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          department_id: departmentId || undefined,
          category: category || undefined,
          timezone,
        }),
        analyticsService.getWebsiteUsageReport(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          department_id: departmentId || undefined,
          category: category || undefined,
          timezone,
        }),
      ]);
      setDepartments(deptRes.items.map((d) => ({ id: d.id, label: d.name })));
      setAppData(appsRes);
      setWebData(websRes);
    } catch (err) {
      pushToast({
        title: "Failed to load usage reports",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, dateRange, startDate, endDate, departmentId, category, timezone, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleExport(fmt: ReportFormat) {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    const cat = tab === "apps" ? "application_usage" : "website_usage";
    try {
      const created = await analyticsService.generateReport(authToken, {
        report_name: tab === "apps" ? "Application Usage Report" : "Website Usage Report",
        report_category: cat,
        file_format: fmt,
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || null : null,
        end_date: dateRange === "custom" ? endDate || null : null,
        department_ids: departmentId ? [departmentId] : [],
        grouping: tab === "apps" ? "application" : "domain",
        timezone,
      });
      await analyticsService.downloadReportFile(authToken, created.id, `${cat}.${fmt}`);
      pushToast({ title: `Exported ${fmt.toUpperCase()}`, type: "success" });
    } catch (err) {
      pushToast({
        title: "Export failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  const activeSummary = tab === "apps" ? appData.summary : webData.summary;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>
            <Badge variant="amber">DEMO DATA</Badge> Sign in to view real application & website classifications from PostgreSQL.
          </span>
          <button
            type="button"
            onClick={openAuthModal}
            className="rounded-md bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-500"
          >
            Sign In
          </button>
        </div>
      ) : null}

      <AnalyticsFilterBar
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
        departmentId={departmentId}
        onDepartmentChange={setDepartmentId}
        departments={departments}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadData()}
        loading={loading}
        isDemoMode={!showLive}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("apps")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "apps"
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Application Usage
          </button>
          <button
            type="button"
            onClick={() => setTab("websites")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "websites"
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Website Usage (Domain-Only)
          </button>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="">All Classifications</option>
            <option value="productive">Productive</option>
            <option value="neutral">Neutral</option>
            <option value="unproductive">Unproductive</option>
            <option value="unclassified">Unclassified</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {(["pdf", "xlsx", "csv"] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => void handleExport(fmt)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-violet-500/40"
            >
              <Download className="h-3.5 w-3.5 text-violet-400" />
              <span>Export {fmt.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Productive Hours", `${activeSummary.productive_hours ?? 0}h`, "text-emerald-400"],
          ["Neutral Hours", `${activeSummary.neutral_hours ?? 0}h`, "text-violet-300"],
          ["Unproductive Hours", `${activeSummary.unproductive_hours ?? 0}h`, "text-rose-400"],
          [
            tab === "apps" ? "Unique Applications" : "Unique Domains",
            String(
              tab === "apps"
                ? activeSummary.unique_applications ?? 0
                : activeSummary.unique_domains ?? 0
            ),
            "text-zinc-100",
          ],
        ].map(([label, val, cls]) => (
          <Card key={label} className="p-4">
            <div className="text-xs text-zinc-400">{label}</div>
            <div className={`mt-1 font-mono text-2xl font-semibold ${cls}`}>{val}</div>
          </Card>
        ))}
      </div>

      {tab === "apps" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Most-Used Applications"
              subtitle="Uses administrator-defined application classifications"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                    <th className="px-4 py-2.5">Application</th>
                    <th className="px-3 py-2.5">Classification</th>
                    <th className="px-3 py-2.5">Users</th>
                    <th className="px-4 py-2.5 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {appData.most_used_applications.map((a) => (
                    <tr key={a.executable_name}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-zinc-100">{a.application_name}</div>
                        <div className="font-mono text-[11px] text-zinc-500">{a.executable_name}</div>
                      </td>
                      <td className="px-3 py-2.5 capitalize text-zinc-300">{a.category}</td>
                      <td className="px-3 py-2.5 font-mono text-zinc-300">{a.users_count}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-zinc-100">
                        {a.duration_hours}h
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Employee-Wise Application Usage"
              subtitle="Productive vs neutral vs unproductive hours per employee"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                    <th className="px-4 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Prod</th>
                    <th className="px-3 py-2.5">Neut</th>
                    <th className="px-3 py-2.5">Unprod</th>
                    <th className="px-4 py-2.5">Productivity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {appData.employee_usage.map((e) => (
                    <tr key={e.employee_id}>
                      <td className="px-4 py-2.5 font-medium text-zinc-100">{e.employee_name}</td>
                      <td className="px-3 py-2.5 font-mono text-emerald-400">{e.productive_hours}h</td>
                      <td className="px-3 py-2.5 font-mono text-violet-300">{e.neutral_hours}h</td>
                      <td className="px-3 py-2.5 font-mono text-rose-400">{e.unproductive_hours}h</td>
                      <td className="px-4 py-2.5 font-mono text-zinc-200">
                        {e.productivity_percentage !== null ? `${e.productivity_percentage}%` : "No data"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader
            title="Website Domain Distribution"
            subtitle="Domain-only approved browser analytics"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-4 py-2.5">Domain</th>
                  <th className="px-3 py-2.5">Classification</th>
                  <th className="px-3 py-2.5">Users</th>
                  <th className="px-4 py-2.5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {webData.most_used_domains.map((w) => (
                  <tr key={w.domain}>
                    <td className="px-4 py-2.5 font-mono text-zinc-100">{w.domain}</td>
                    <td className="px-3 py-2.5 capitalize text-zinc-300">{w.category}</td>
                    <td className="px-3 py-2.5 font-mono text-zinc-300">{w.users_count}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-zinc-100">
                      {w.duration_hours}h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
