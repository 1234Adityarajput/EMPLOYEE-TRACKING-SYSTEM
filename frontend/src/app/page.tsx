"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { WorkforceActivityChart } from "@/components/charts/WorkforceActivityChart";
import { AppUsageSummary } from "@/components/dashboard/AppUsageSummary";
import { AttendanceOverview } from "@/components/dashboard/AttendanceOverview";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { RecentActivityTimeline } from "@/components/dashboard/RecentActivityTimeline";
import { LiveWorkforceTable } from "@/components/tables/LiveWorkforceTable";
import { Card } from "@/components/ui/Card";
import { DataSourceBanner } from "@/components/ui/DataSourceBanner";
import { DEMO_WORKFORCE_ACTIVITY } from "@/lib/demo-data";
import { workforceService } from "@/lib/workforce-service";
import type {
  ActivityTimeframe,
  AppUsageEntry,
  AttendanceSummary,
  EmployeeStatusRow,
  KpiMetric,
  RecentActivityEvent,
  WorkforceActivityPoint,
} from "@/types/dashboard";

export default function DashboardOverviewPage() {
  const [timeframe, setTimeframe] = useState<ActivityTimeframe>("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [kpis, setKpis] = useState<KpiMetric[]>([]);
  const [activityMap, setActivityMap] = useState<
    Record<ActivityTimeframe, WorkforceActivityPoint[]>
  >(DEMO_WORKFORCE_ACTIVITY);
  const [attendance, setAttendance] = useState<AttendanceSummary | null>(null);
  const [employees, setEmployees] = useState<EmployeeStatusRow[]>([]);
  const [apps, setApps] = useState<AppUsageEntry[]>([]);
  const [recentEvents, setRecentEvents] = useState<RecentActivityEvent[]>([]);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const [
        kpiRes,
        actToday,
        act7d,
        act30d,
        attRes,
        empRes,
        appRes,
        evtRes,
      ] = await Promise.all([
        workforceService.getKpiMetrics(),
        workforceService.getWorkforceActivity("today"),
        workforceService.getWorkforceActivity("7d"),
        workforceService.getWorkforceActivity("30d"),
        workforceService.getAttendanceSummary(),
        workforceService.getLiveEmployees(),
        workforceService.getAppUsageSummary(),
        workforceService.getRecentActivity(),
      ]);

      setKpis(kpiRes.data);
      setActivityMap({
        today: actToday.data,
        "7d": act7d.data,
        "30d": act30d.data,
      });
      setAttendance(attRes.data);
      setEmployees(empRes.data);
      setApps(appRes.data);
      setRecentEvents(evtRes.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load workforce dashboard telemetry."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading && kpis.length === 0) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-5">
        <DataSourceBanner />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card key={idx} className="h-28 animate-pulse p-4">
              <div className="h-3 w-24 rounded bg-zinc-800" />
              <div className="mt-4 h-7 w-16 rounded bg-zinc-800" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-5">
        <DataSourceBanner />
        <Card className="p-8 text-center">
          <p className="text-sm font-medium text-rose-400">{error}</p>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="mt-4 inline-flex items-center gap-2 rounded-md bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Load</span>
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <DataSourceBanner />

      {/* A. KPI Cards (6 Metrics) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((metric) => (
          <KpiCard key={metric.id} metric={metric} />
        ))}
      </div>

      {/* B. Workforce Activity Chart + C. Attendance Overview */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <WorkforceActivityChart
            timeframe={timeframe}
            onTimeframeChange={setTimeframe}
            seriesByTimeframe={activityMap}
          />
        </div>
        {attendance ? <AttendanceOverview summary={attendance} /> : null}
      </div>

      {/* D. Live Workforce Status Table */}
      <LiveWorkforceTable employees={employees} initialPageSize={6} />

      {/* E. Application Usage Summary + F. Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <AppUsageSummary apps={apps} />
        <RecentActivityTimeline events={recentEvents} />
      </div>
    </div>
  );
}
