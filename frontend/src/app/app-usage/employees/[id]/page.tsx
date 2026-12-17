"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Globe,
  Laptop,
  MinusCircle,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import {
  ClassificationBadge,
  fmtUsageDuration,
} from "@/components/usage/UsageFormatters";
import { buildDemoEmployeeUsage } from "@/lib/usage-demo-data";
import { usageApi } from "@/lib/usage-service";
import type {
  DateRangeFilter,
  EmployeeApplicationUsageResponse,
  EmployeeWebsiteUsageResponse,
} from "@/types/usage-monitoring";

const DATE_OPTIONS: { key: DateRangeFilter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
];

export default function EmployeeUsageDetailPage() {
  const params = useParams<{ id: string }>();
  const employeeId = params?.id ?? "";
  const { authToken, isDemoMode, setDemoMode, openAuthModal } =
    useSystemTelemetry();

  const [dateRange, setDateRange] = useState<DateRangeFilter>("today");
  const [appData, setAppData] =
    useState<EmployeeApplicationUsageResponse | null>(null);
  const [webData, setWebData] = useState<EmployeeWebsiteUsageResponse | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEmployeeUsage = useCallback(async () => {
    if (!employeeId) return;
    if (isDemoMode) {
      const demo = buildDemoEmployeeUsage(employeeId);
      setAppData(demo.apps);
      setWebData(demo.websites);
      return;
    }
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [appsRes, webRes] = await Promise.all([
        usageApi.getEmployeeAppUsage(authToken, employeeId, {
          date_range: dateRange,
        }),
        usageApi.getEmployeeWebsiteUsage(authToken, employeeId, {
          date_range: dateRange,
        }),
      ]);
      setAppData(appsRes);
      setWebData(webRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load employee usage."
      );
    } finally {
      setLoading(false);
    }
  }, [employeeId, isDemoMode, authToken, dateRange]);

  useEffect(() => {
    void loadEmployeeUsage();
  }, [loadEmployeeUsage]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/app-usage"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Usage
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-[#352C28]">
                {appData ? appData.employee_name : "Employee Usage Timeline"}
              </h1>
              <Badge variant={isDemoMode ? "amber" : "emerald"}>
                {isDemoMode ? "DEMO MODE" : "LIVE DATABASE"}
              </Badge>
            </div>
            {appData ? (
              <p className="text-xs text-[#776B63]">
                {appData.employee_code} · {appData.department_name} · Period:{" "}
                {appData.start_date} to {appData.end_date}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-[#E9DED2] bg-white p-0.5">
            {DATE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDateRange(opt.key)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  dateRange === opt.key
                    ? "bg-[#C99591] text-white"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {!isDemoMode && !authToken ? (
            <button
              type="button"
              onClick={openAuthModal}
              className="rounded-md bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white"
            >
              Sign In
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setDemoMode(!isDemoMode)}
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs text-[#352C28]"
          >
            {isDemoMode ? "Live API" : "Demo"}
          </button>
        </div>
      </div>

      {error ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#9E4949]">
          {error}
        </Card>
      ) : null}

      {loading && !appData ? (
        <Card className="p-8 text-center text-xs text-[#776B63]">
          Loading employee application and website timeline...
        </Card>
      ) : appData ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Total App Time</span>
                <Clock className="h-3.5 w-3.5 text-[#776B63]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#352C28]">
                {fmtUsageDuration(appData.total_usage_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-[#352C28]0">
                {appData.productivity_percentage.toFixed(1)}% productivity
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Productive</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#54856D]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#54856D]">
                {fmtUsageDuration(appData.productive_seconds)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Neutral</span>
                <MinusCircle className="h-3.5 w-3.5 text-[#B88B72]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#8A614A]">
                {fmtUsageDuration(appData.neutral_seconds)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Unproductive</span>
                <XCircle className="h-3.5 w-3.5 text-[#BB6666]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#BB6666]">
                {fmtUsageDuration(appData.unproductive_seconds)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Websites Total</span>
                <Globe className="h-3.5 w-3.5 text-[#B88B72]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#352C28]">
                {fmtUsageDuration(webData?.total_website_seconds ?? 0)}
              </div>
            </Card>
          </div>

          {/* Application Timeline */}
          <Card className="p-4">
            <CardHeader
              title="Application Usage Timeline"
              subtitle="Chronological foreground application usage segments"
              action={<Laptop className="h-4 w-4 text-[#776B63]" />}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] text-[11px] uppercase tracking-wider text-[#352C28]0">
                    <th className="py-2 pr-3">Application</th>
                    <th className="py-2 pr-3">Executable</th>
                    <th className="py-2 pr-3">PID</th>
                    <th className="py-2 pr-3">Start Time</th>
                    <th className="py-2 pr-3">End Time</th>
                    <th className="py-2 pr-3">Duration</th>
                    <th className="py-2 text-right">Classification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {appData.timeline.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#352C28]0">
                        No application activity logged for this range.
                      </td>
                    </tr>
                  ) : (
                    appData.timeline.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-3 font-medium text-[#352C28]">
                          {row.application_name}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#776B63]">
                          {row.executable_name}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#776B63]">
                          {row.process_id ?? "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {new Date(row.started_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {new Date(row.ended_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#352C28]">
                          {fmtUsageDuration(row.duration_seconds)}
                        </td>
                        <td className="py-2.5 text-right">
                          <ClassificationBadge classification={row.category} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Website Timeline */}
          <Card className="p-4">
            <CardHeader
              title="Website Usage Timeline"
              subtitle="Domain-only browser intervals during authorized sessions"
              action={<Globe className="h-4 w-4 text-[#776B63]" />}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] text-[11px] uppercase tracking-wider text-[#352C28]0">
                    <th className="py-2 pr-3">Domain</th>
                    <th className="py-2 pr-3">Browser</th>
                    <th className="py-2 pr-3">Start Time</th>
                    <th className="py-2 pr-3">End Time</th>
                    <th className="py-2 pr-3">Duration</th>
                    <th className="py-2 text-right">Classification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {!webData || webData.timeline.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#352C28]0">
                        No domain activity logged for this range.
                      </td>
                    </tr>
                  ) : (
                    webData.timeline.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-3 font-mono font-medium text-[#352C28]">
                          {row.domain}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {row.browser_name}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {new Date(row.started_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {new Date(row.ended_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#352C28]">
                          {fmtUsageDuration(row.duration_seconds)}
                        </td>
                        <td className="py-2.5 text-right">
                          <ClassificationBadge classification={row.category} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
