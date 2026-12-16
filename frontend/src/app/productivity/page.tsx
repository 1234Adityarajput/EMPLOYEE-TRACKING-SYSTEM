"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Gauge,
  Minus,
  PauseCircle,
  Settings2,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  DepartmentComparisonChart,
  DistributionCard,
  PeriodTrendBarCard,
  ProductivityTrendLineChart,
  WorkingVsActiveChart,
} from "@/components/analytics/AnalyticsCharts";
import {
  AnalyticsFilterBar,
  type FilterOption,
} from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { DEMO_ANALYTICS_OVERVIEW } from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import { taskService } from "@/lib/task-service";
import type {
  AnalyticsDatePreset,
  AnalyticsOverviewResponse,
  KpiDeltaCard,
} from "@/types/analytics-reporting";

const KPI_ICON: Record<string, typeof Activity> = {
  total_working_hours: Clock,
  total_active_hours: Activity,
  total_idle_hours: PauseCircle,
  total_break_hours: Coffee,
  avg_productivity_pct: Gauge,
  completed_tasks: CheckCircle2,
  overdue_tasks: AlertTriangle,
  employees_currently_active: Users,
};

function OverviewKpiCard({ item }: { item: KpiDeltaCard }) {
  const Icon = KPI_ICON[item.key] ?? Activity;
  const TrendIcon =
    item.trend_direction === "up"
      ? TrendingUp
      : item.trend_direction === "down"
        ? TrendingDown
        : Minus;
  const badgeCls =
    item.trend_direction === "flat"
      ? "border-zinc-700 bg-zinc-900 text-zinc-400"
      : item.trend_is_positive
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
        : "border-rose-500/30 bg-rose-500/10 text-rose-300";

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-zinc-400">{item.label}</span>
        <div className="flex h-7 w-7 items-center justify-center rounded-md border border-violet-500/25 bg-violet-500/10 text-violet-300">
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>
      <div className="mt-2.5 text-2xl font-semibold tracking-tight text-zinc-50">
        {item.formatted_value}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate text-zinc-500">
          {item.formatted_previous !== null
            ? `Prev: ${item.formatted_previous}`
            : item.comparison_label}
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${badgeCls}`}
        >
          <TrendIcon className="h-2.5 w-2.5" />
          <span>
            {item.change_percent !== null
              ? `${item.change_percent > 0 ? "+" : ""}${item.change_percent}%`
              : item.trend_direction === "flat"
                ? "Flat"
                : item.trend_direction}
          </span>
        </span>
      </div>
    </Card>
  );
}

export default function ProductivityOverviewPage() {
  const { authToken, currentUser, isDemoMode, openAuthModal } =
    useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);
  const isAdmin = currentUser?.role === "admin";

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [timezone, setTimezone] = useState("UTC");

  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [projects, setProjects] = useState<FilterOption[]>([]);
  const [data, setData] = useState<AnalyticsOverviewResponse>(
    DEMO_ANALYTICS_OVERVIEW
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  const [ruleIncludeUnclassified, setRuleIncludeUnclassified] = useState(false);
  const [ruleExcludeIdle, setRuleExcludeIdle] = useState(false);
  const [ruleExcludeBreaks, setRuleExcludeBreaks] = useState(true);
  const [ruleMinSessionSec, setRuleMinSessionSec] = useState(60);

  const loadFilters = useCallback(async () => {
    if (!authToken || isDemoMode) return;
    try {
      const [deptRes, projRes] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        taskService.listProjects(authToken, { page_size: 100 }),
      ]);
      setDepartments(
        deptRes.items.map((d) => ({ id: d.id, label: d.name }))
      );
      setProjects(
        projRes.items.map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` }))
      );
    } catch {
      // non-fatal filter preload
    }
  }, [authToken, isDemoMode]);

  const loadOverview = useCallback(async () => {
    if (!showLive || !authToken) {
      setData(DEMO_ANALYTICS_OVERVIEW);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsService.getOverview(authToken, {
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || undefined : undefined,
        end_date: dateRange === "custom" ? endDate || undefined : undefined,
        department_id: departmentId || undefined,
        project_id: projectId || undefined,
        timezone,
      });
      setData(res);
      setRuleIncludeUnclassified(res.rules.include_unclassified_in_denominator);
      setRuleExcludeIdle(res.rules.exclude_idle_from_working_time);
      setRuleExcludeBreaks(res.rules.exclude_breaks_from_working_time);
      setRuleMinSessionSec(res.rules.min_session_seconds_for_validity);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to load productivity analytics.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [
    showLive,
    authToken,
    dateRange,
    startDate,
    endDate,
    departmentId,
    projectId,
    timezone,
  ]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleSaveRules() {
    if (!authToken || !isAdmin) return;
    setSavingRules(true);
    try {
      await analyticsService.updateRules(authToken, {
        include_unclassified_in_denominator: ruleIncludeUnclassified,
        exclude_idle_from_working_time: ruleExcludeIdle,
        exclude_breaks_from_working_time: ruleExcludeBreaks,
        min_session_seconds_for_validity: ruleMinSessionSec,
      });
      pushToast({
        title: "Productivity rules updated",
        message: "Metrics recalculated with updated business rules.",
        type: "success",
      });
      setShowRulesModal(false);
      await loadOverview();
    } catch (err) {
      pushToast({
        title: "Failed to save rules",
        message: err instanceof Error ? err.message : "Unknown error",
        type: "error",
      });
    } finally {
      setSavingRules(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <Badge variant="amber">DEMO DATA</Badge>
            <span>
              Viewing isolated demo analytics. Sign in as an administrator or manager to query real PostgreSQL employee metrics.
            </span>
          </div>
          <button
            type="button"
            onClick={openAuthModal}
            className="rounded-md bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-500"
          >
            Sign In for Live Analytics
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
        projectId={projectId}
        onProjectChange={setProjectId}
        projects={projects}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadOverview()}
        loading={loading}
        isDemoMode={!showLive}
        scopeLabel={data.scope_label}
      />

      {error ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-[#111114] px-4 py-2.5 text-xs text-zinc-400">
        <span>{data.data_availability_note}</span>
        <div className="flex items-center gap-2">
          <Link
            href="/analytics/employees"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
          >
            Employee Analytics
          </Link>
          <Link
            href="/analytics/departments"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
          >
            Department Analytics
          </Link>
          <button
            type="button"
            onClick={() => setShowRulesModal((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-violet-200 hover:bg-violet-500/20"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Calculation Rules & Formulas</span>
          </button>
        </div>
      </div>

      {showRulesModal ? (
        <Card className="border-violet-500/30">
          <CardHeader
            title="Centralized Productivity Calculation Engine"
            subtitle="Documented formulas and configurable business rules (idle & breaks are never counted as active work)."
          />
          <div className="grid gap-6 p-5 lg:grid-cols-2">
            <div className="space-y-2 text-xs">
              {Object.entries(data.rules.formulas).map(([k, formula]) => (
                <div
                  key={k}
                  className="rounded border border-zinc-800 bg-zinc-950/70 px-3 py-2"
                >
                  <div className="font-semibold text-violet-300">
                    {k.replace(/_/g, " ").toUpperCase()}
                  </div>
                  <div className="mt-0.5 text-zinc-400">{formula}</div>
                </div>
              ))}
            </div>
            <div className="space-y-3 text-xs">
              <div className="font-semibold text-zinc-200">
                Configurable Business Rules
              </div>
              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/70 p-3">
                <span className="text-zinc-300">
                  Exclude breaks from tracked working time
                </span>
                <input
                  type="checkbox"
                  checked={ruleExcludeBreaks}
                  disabled={!isAdmin || !showLive}
                  onChange={(e) => setRuleExcludeBreaks(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/70 p-3">
                <span className="text-zinc-300">
                  Exclude idle time from tracked working time
                </span>
                <input
                  type="checkbox"
                  checked={ruleExcludeIdle}
                  disabled={!isAdmin || !showLive}
                  onChange={(e) => setRuleExcludeIdle(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/70 p-3">
                <span className="text-zinc-300">
                  Include unclassified apps in productivity denominator
                </span>
                <input
                  type="checkbox"
                  checked={ruleIncludeUnclassified}
                  disabled={!isAdmin || !showLive}
                  onChange={(e) => setRuleIncludeUnclassified(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/70 p-3">
                <span className="text-zinc-300">
                  Minimum valid session duration (seconds)
                </span>
                <input
                  type="number"
                  min={0}
                  max={3600}
                  value={ruleMinSessionSec}
                  disabled={!isAdmin || !showLive}
                  onChange={(e) =>
                    setRuleMinSessionSec(Number(e.target.value) || 0)
                  }
                  className="w-24 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-right text-zinc-100"
                />
              </label>
              {isAdmin && showLive ? (
                <button
                  type="button"
                  disabled={savingRules}
                  onClick={() => void handleSaveRules()}
                  className="rounded-md bg-violet-600 px-4 py-2 font-medium text-white hover:bg-violet-500 disabled:opacity-50"
                >
                  {savingRules ? "Saving Rules..." : "Save & Recalculate"}
                </button>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  Sign in as an Administrator to modify organization calculation rules.
                </p>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {/* 8 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.kpis.map((item) => (
          <OverviewKpiCard key={item.key} item={item} />
        ))}
      </div>

      {/* Primary Charts Row */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <WorkingVsActiveChart dailyTrends={data.daily_trends} />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <DistributionCard
            title="Active vs Idle vs Break"
            subtitle="Non-overlapping session time split"
            slices={data.time_distribution}
            colorMap={{ active: "#10b981", idle: "#f59e0b", break: "#8b5cf6" }}
          />
          <DistributionCard
            title="Application Usage Classification"
            subtitle="Productive vs neutral vs unproductive"
            slices={data.app_usage_distribution}
            colorMap={{
              productive: "#10b981",
              neutral: "#8b5cf6",
              unproductive: "#f43f5e",
              unclassified: "#52525b",
            }}
          />
        </div>
      </div>

      {/* Trend Lines */}
      <div className="grid gap-4 lg:grid-cols-3">
        <ProductivityTrendLineChart
          title="Daily Productivity Trends"
          subtitle="Classified productive ratio %"
          points={data.daily_trends}
          mode="productivity"
        />
        <ProductivityTrendLineChart
          title="Daily Working-Hour Trends"
          subtitle="Tracked hours per day"
          points={data.daily_trends}
          mode="working"
        />
        <ProductivityTrendLineChart
          title="Task Completion Trends"
          subtitle="Completed tasks over selected window"
          points={data.daily_trends}
          mode="tasks"
        />
      </div>

      {/* Weekly / Monthly / Department Comparison */}
      <div className="grid gap-4 lg:grid-cols-2">
        <PeriodTrendBarCard
          title="Weekly Productivity & Working Trends"
          subtitle="Aggregated weekly hours and productive application ratio"
          buckets={data.weekly_trends}
        />
        <PeriodTrendBarCard
          title="Monthly Working-Hour Trends"
          subtitle="Aggregated monthly hours and task throughput"
          buckets={data.monthly_trends}
        />
      </div>

      <DepartmentComparisonChart departments={data.department_comparisons} />
    </div>
  );
}
