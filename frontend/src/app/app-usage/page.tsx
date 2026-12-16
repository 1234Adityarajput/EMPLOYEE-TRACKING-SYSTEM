"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppWindow,
  ArrowDownUp,
  BarChart2,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Globe,
  History,
  KeyRound,
  Layers,
  MinusCircle,
  Plus,
  Search,
  ShieldAlert,
  Sliders,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { ApplicationDetailDrawer } from "@/components/usage/ApplicationDetailDrawer";
import { ClassificationModal } from "@/components/usage/ClassificationModal";
import { UsageAnalyticsCharts } from "@/components/usage/UsageAnalyticsCharts";
import {
  ClassificationBadge,
  fmtHours,
  fmtUsageDuration,
} from "@/components/usage/UsageFormatters";
import { employeeApi } from "@/lib/employee-service";
import {
  buildDemoAppDetail,
  DEMO_APP_CLASSIFICATIONS,
  DEMO_APP_ITEMS,
  DEMO_APP_SUMMARY,
  DEMO_CLASSIFICATION_HISTORY,
  DEMO_DEPARTMENT_ANALYTICS,
  DEMO_WEBSITE_CLASSIFICATIONS,
} from "@/lib/usage-demo-data";
import { usageApi } from "@/lib/usage-service";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  ApplicationClassificationRead,
  ApplicationDetailResponse,
  ApplicationItemSummary,
  ApplicationSummaryResponse,
  ClassificationHistoryRead,
  DateRangeFilter,
  DepartmentUsageAnalyticsResponse,
  UsageClassification,
  WebsiteClassificationRead,
} from "@/types/usage-monitoring";

type ActiveTab = "overview" | "classifications" | "departments";

const DATE_OPTIONS: { key: DateRangeFilter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "custom", label: "Custom Range" },
];

export default function ApplicationUsagePage() {
  const { authToken, isDemoMode, setDemoMode, openAuthModal, demoDepartments } =
    useSystemTelemetry();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<ActiveTab>("overview");
  const [dateRange, setDateRange] = useState<DateRangeFilter>("7d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [classificationFilter, setClassificationFilter] = useState<
    UsageClassification | ""
  >("");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Live API Data
  const [summary, setSummary] = useState<ApplicationSummaryResponse | null>(null);
  const [apps, setApps] = useState<ApplicationItemSummary[]>([]);
  const [appsTotal, setAppsTotal] = useState(0);
  const [appsTotalPages, setAppsTotalPages] = useState(1);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [deptAnalytics, setDeptAnalytics] =
    useState<DepartmentUsageAnalyticsResponse | null>(null);

  // Classifications State
  const [classSearch, setClassSearch] = useState("");
  const [appRules, setAppRules] = useState<ApplicationClassificationRead[]>([]);
  const [webRules, setWebRules] = useState<WebsiteClassificationRead[]>([]);
  const [history, setHistory] = useState<ClassificationHistoryRead[]>([]);
  const [modalMode, setModalMode] = useState<"application" | "website" | null>(
    null
  );
  const [modalInitial, setModalInitial] = useState<{
    id?: string;
    targetKey?: string;
    displayName?: string;
    departmentId?: string | null;
    categoryLabel?: string;
    productivity?: UsageClassification;
    description?: string | null;
  } | null>(null);

  // Detail Drawer
  const [detail, setDetail] = useState<ApplicationDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveDepartments = useMemo(() => {
    if (isDemoMode) {
      return demoDepartments.map((d) => ({
        id: d.id,
        name: d.name,
        description: null,
        head_name: null,
        status: "active" as const,
        employee_count: d.employee_count,
        created_at: "",
        updated_at: "",
        is_demo: true,
      }));
    }
    return departments;
  }, [isDemoMode, demoDepartments, departments]);

  const filterParams = useMemo(
    () => ({
      date_range: dateRange,
      start_date: dateRange === "custom" ? startDate : undefined,
      end_date: dateRange === "custom" ? endDate : undefined,
      department_id: departmentId || undefined,
      employee_id: employeeId || undefined,
      classification: classificationFilter,
      search,
      sort_order: sortOrder,
      page,
      page_size: pageSize,
    }),
    [
      dateRange,
      startDate,
      endDate,
      departmentId,
      employeeId,
      classificationFilter,
      search,
      sortOrder,
      page,
    ]
  );

  const loadData = useCallback(async () => {
    if (isDemoMode) return;
    if (!authToken) {
      setSummary(null);
      setApps([]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [sumRes, listRes, deptRes, empRes, deptUsage, aRules, wRules, aHist, wHist] =
        await Promise.all([
          usageApi.getAppSummary(authToken, filterParams),
          usageApi.listApps(authToken, filterParams),
          employeeApi.listDepartments(authToken),
          employeeApi.listEmployees(authToken, { page: 1, page_size: 100 }),
          usageApi.getDepartmentAnalytics(authToken, filterParams),
          usageApi.listAppClassifications(authToken, classSearch),
          usageApi.listWebsiteClassifications(authToken, classSearch),
          usageApi.getAppClassificationHistory(authToken),
          usageApi.getWebsiteClassificationHistory(authToken),
        ]);
      setSummary(sumRes);
      setApps(listRes.items);
      setAppsTotal(listRes.total);
      setAppsTotalPages(listRes.total_pages);
      setDepartments(deptRes.items);
      setEmployees(empRes.items);
      setDeptAnalytics(deptUsage);
      setAppRules(aRules);
      setWebRules(wRules);
      setHistory(
        [...aHist, ...wHist].sort((a, b) =>
          b.changed_at.localeCompare(a.changed_at)
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load application usage telemetry."
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, isDemoMode, filterParams, classSearch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Resolved View Models (Never mixing demo & real data)
  const activeSummary: ApplicationSummaryResponse | null = isDemoMode
    ? DEMO_APP_SUMMARY
    : summary;

  const activeApps: ApplicationItemSummary[] = useMemo(() => {
    if (!isDemoMode) return apps;
    const q = search.trim().toLowerCase();
    const filtered = DEMO_APP_ITEMS.filter((item) => {
      if (classificationFilter && item.classification !== classificationFilter)
        return false;
      if (
        q &&
        !item.application_name.toLowerCase().includes(q) &&
        !item.executable_name.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
    return [...filtered].sort((a, b) =>
      sortOrder === "asc"
        ? a.total_duration_seconds - b.total_duration_seconds
        : b.total_duration_seconds - a.total_duration_seconds
    );
  }, [isDemoMode, apps, search, classificationFilter, sortOrder]);

  const activeDeptAnalytics = isDemoMode
    ? DEMO_DEPARTMENT_ANALYTICS
    : deptAnalytics;
  const activeAppRules = isDemoMode ? DEMO_APP_CLASSIFICATIONS : appRules;
  const activeWebRules = isDemoMode ? DEMO_WEBSITE_CLASSIFICATIONS : webRules;
  const activeHistory = isDemoMode ? DEMO_CLASSIFICATION_HISTORY : history;

  async function handleViewAppDetail(item: ApplicationItemSummary) {
    if (isDemoMode) {
      setDetail(buildDemoAppDetail(item.application_id ?? "demo-app-vscode"));
      return;
    }
    if (!authToken || !item.application_id) return;
    setDetailLoading(true);
    try {
      const res = await usageApi.getAppDetail(
        authToken,
        item.application_id,
        filterParams
      );
      setDetail(res);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Detail Load Failed",
        message: err instanceof Error ? err.message : "Unable to load app details.",
      });
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleExportCsv() {
    if (isDemoMode) {
      const header =
        "Application Name,Executable,Category,Classification,Duration Seconds,Employees,Usage %\n";
      const rows = activeApps
        .map(
          (a) =>
            `"${a.application_name}","${a.executable_name}","${a.category_label}","${a.classification}",${a.total_duration_seconds},${a.employee_count},${a.usage_percentage}`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "demo_application_usage.csv";
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    if (!authToken) return;
    try {
      await usageApi.exportAppsCsv(authToken, filterParams);
      pushToast({
        type: "success",
        title: "CSV Exported",
        message: "Application usage report downloaded.",
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Export Failed",
        message: err instanceof Error ? err.message : "Unable to export CSV.",
      });
    }
  }

  async function handleSaveClassification(payload: {
    id?: string;
    targetKey: string;
    displayName: string;
    department_id: string | null;
    category_label: string;
    productivity: UsageClassification;
    description: string;
    reason: string;
  }) {
    if (isDemoMode) {
      pushToast({
        type: "info",
        title: "Demo Mode Active",
        message: "Switch to Live Database mode to persist classification rules.",
      });
      return;
    }
    if (!authToken) return;

    if (modalMode === "application") {
      if (payload.id) {
        await usageApi.updateAppClassification(authToken, payload.id, {
          application_name: payload.displayName,
          category_label: payload.category_label,
          productivity: payload.productivity,
          description: payload.description || null,
          reason: payload.reason,
        });
      } else {
        await usageApi.createAppClassification(authToken, {
          application_name: payload.displayName,
          executable_name: payload.targetKey,
          department_id: payload.department_id,
          category_label: payload.category_label,
          productivity: payload.productivity,
          description: payload.description || null,
          reason: payload.reason,
        });
      }
    } else if (modalMode === "website") {
      if (payload.id) {
        await usageApi.updateWebsiteClassification(authToken, payload.id, {
          category_label: payload.category_label,
          productivity: payload.productivity,
          description: payload.description || null,
          reason: payload.reason,
        });
      } else {
        await usageApi.createWebsiteClassification(authToken, {
          domain: payload.targetKey,
          department_id: payload.department_id,
          category_label: payload.category_label,
          productivity: payload.productivity,
          description: payload.description || null,
          reason: payload.reason,
        });
      }
    }
    pushToast({
      type: "success",
      title: "Classification Saved",
      message: `Policy updated for ${payload.targetKey}.`,
    });
    await loadData();
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Header & Source Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold text-zinc-100">
              Application Usage &amp; Productivity Analytics
            </h1>
            {isDemoMode ? (
              <Badge variant="amber">DEMO MODE</Badge>
            ) : (
              <Badge variant="emerald">LIVE DATABASE</Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Track Windows foreground applications, configurable productivity policies, and department benchmarks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/websites"
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Globe className="h-3.5 w-3.5 text-violet-400" />
            Website Usage
          </Link>

          <button
            type="button"
            onClick={() => setDemoMode(!isDemoMode)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            {isDemoMode ? "Switch to Live API" : "Preview Demo Data"}
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Explicit Auth Prompt when Live Mode without Token */}
      {!isDemoMode && !authToken ? (
        <Card className="border-violet-500/30 bg-violet-500/5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-zinc-100">
                Admin Authentication Required for Live Telemetry
              </div>
              <p className="text-xs text-zinc-400">
                Sign in with an Admin or Manager account to view real desktop agent records, or switch to Demo Mode for sample data preview.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sign In to Live Backend
              </button>
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Use Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Tabs + Date / Department / Employee Filter Bar */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "overview", label: "Application Usage", icon: AppWindow },
                { id: "classifications", label: "Classifications & Policy", icon: Sliders },
                { id: "departments", label: "Department Analytics", icon: Building2 },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border border-violet-500/40 bg-violet-500/15 text-zinc-100"
                      : "border border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
              {DATE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setDateRange(opt.key);
                    setPage(1);
                  }}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    dateRange === opt.key
                      ? "bg-violet-600 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {dateRange === "custom" ? (
              <div className="flex items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                />
                <span className="text-zinc-500">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                />
              </div>
            ) : null}

            <select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="">All Departments</option>
              {effectiveDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            {!isDemoMode && employees.length > 0 ? (
              <select
                value={employeeId}
                onChange={(e) => {
                  setEmployeeId(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
              >
                <option value="">All Employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.first_name} {e.last_name} ({e.employee_code})
                  </option>
                ))}
              </select>
            ) : null}

            {employeeId && !isDemoMode ? (
              <Link
                href={`/app-usage/employees/${employeeId}`}
                className="inline-flex items-center gap-1 rounded-md border border-violet-500/40 bg-violet-500/10 px-2.5 py-1.5 text-xs text-violet-200 hover:bg-violet-500/20"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Employee Timeline
              </Link>
            ) : null}
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </Card>
      ) : null}

      {/* TAB 1: APPLICATION USAGE OVERVIEW */}
      {tab === "overview" && activeSummary ? (
        <div className="space-y-5">
          {/* 6 KPI Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Applications Detected</span>
                <Layers className="h-3.5 w-3.5 text-violet-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-zinc-100">
                {activeSummary.total_applications_detected}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">Distinct executables</div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Productive Time</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-emerald-400">
                {fmtUsageDuration(activeSummary.productive_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                {activeSummary.productivity_percentage.toFixed(1)}% score
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Neutral Time</span>
                <MinusCircle className="h-3.5 w-3.5 text-violet-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-violet-300">
                {fmtUsageDuration(activeSummary.neutral_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">Comms &amp; utilities</div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Unproductive Time</span>
                <XCircle className="h-3.5 w-3.5 text-rose-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-rose-400">
                {fmtUsageDuration(activeSummary.unproductive_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">Non-work classified</div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Total App Usage</span>
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-zinc-100">
                {fmtUsageDuration(activeSummary.total_usage_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">Non-overlapping active</div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Most Used App</span>
                <BarChart2 className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-2 truncate text-base font-semibold text-zinc-100">
                {activeSummary.most_used_application ?? "None"}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                {fmtUsageDuration(activeSummary.most_used_duration_seconds)}
              </div>
            </Card>
          </div>

          <UsageAnalyticsCharts
            distribution={activeSummary.distribution}
            dailyTrend={activeSummary.daily_trend}
            productivityPercentage={activeSummary.productivity_percentage}
          />

          {/* Application Usage Table */}
          <Card className="p-4">
            <CardHeader
              title="Detected Desktop Applications"
              subtitle={activeSummary.methodology_note}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                    <input
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search app or exe..."
                      className="rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-200 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={classificationFilter}
                    onChange={(e) => {
                      setClassificationFilter(e.target.value as UsageClassification | "");
                      setPage(1);
                    }}
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="">All Classifications</option>
                    <option value="productive">Productive</option>
                    <option value="neutral">Neutral</option>
                    <option value="unproductive">Unproductive</option>
                    <option value="unclassified">Unclassified</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortOrder((o) => (o === "desc" ? "asc" : "desc"))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
                  >
                    <ArrowDownUp className="h-3.5 w-3.5" />
                    Duration ({sortOrder.toUpperCase()})
                  </button>
                </div>
              }
            />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 pr-3">Application</th>
                    <th className="py-2.5 pr-3">Executable</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3">Classification</th>
                    <th className="py-2.5 pr-3">Duration</th>
                    <th className="py-2.5 pr-3">Employees</th>
                    <th className="py-2.5 pr-3">Last Used</th>
                    <th className="py-2.5 pr-3">Share</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-zinc-500">
                        Loading application usage...
                      </td>
                    </tr>
                  ) : activeApps.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-zinc-500">
                        No foreground application activity matched your filters.
                      </td>
                    </tr>
                  ) : (
                    activeApps.map((app) => (
                      <tr key={app.executable_name} className="hover:bg-zinc-900/50">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-7 w-7 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-[11px] font-bold text-violet-300">
                              {app.application_name.slice(0, 2).toUpperCase()}
                            </span>
                            <span className="font-medium text-zinc-100">
                              {app.application_name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-400">
                          {app.executable_name}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-300">
                          {app.category_label}
                        </td>
                        <td className="py-2.5 pr-3">
                          <ClassificationBadge classification={app.classification} />
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-zinc-200">
                          {fmtUsageDuration(app.total_duration_seconds)}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-300">
                          {app.employee_count}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-400">
                          {new Date(app.last_used_at).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-zinc-300">
                          {app.usage_percentage.toFixed(1)}%
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleViewAppDetail(app)}
                              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-violet-500/40 hover:text-violet-300"
                            >
                              <Eye className="h-3 w-3" />
                              Details
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalMode("application");
                                setModalInitial({
                                  targetKey: app.executable_name,
                                  displayName: app.application_name,
                                  categoryLabel: app.category_label,
                                  productivity: app.classification,
                                });
                              }}
                              className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
                            >
                              Classify
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!isDemoMode && appsTotalPages > 1 ? (
              <div className="mt-4 flex items-center justify-between border-t border-zinc-800 pt-3 text-xs text-zinc-400">
                <span>
                  Page {page} of {appsTotalPages} ({appsTotal} applications)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded border border-zinc-800 px-2.5 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= appsTotalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-zinc-800 px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      ) : null}

      {/* TAB 2: CLASSIFICATION MANAGEMENT */}
      {tab === "classifications" ? (
        <div className="space-y-5">
          <Card className="p-4">
            <CardHeader
              title="Configurable Application & Website Classifications"
              subtitle="Define company-wide or department-specific rules. Nothing is permanently hardcoded."
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={classSearch}
                    onChange={(e) => setClassSearch(e.target.value)}
                    placeholder="Filter rules..."
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode("application");
                      setModalInitial(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add App Rule
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode("website");
                      setModalInitial(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Domain Rule
                  </button>
                </div>
              }
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Application Rules ({activeAppRules.length})
                </h3>
                <div className="space-y-2">
                  {activeAppRules.length === 0 ? (
                    <div className="rounded-md border border-zinc-800 p-4 text-xs text-zinc-500">
                      No custom application rules yet. Click &ldquo;Add App Rule&rdquo; to configure one.
                    </div>
                  ) : (
                    activeAppRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/70 p-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                            <span>{rule.application_name}</span>
                            <span className="font-mono text-[10px] text-zinc-500">
                              {rule.executable_name}
                            </span>
                            <Badge variant="neutral">
                              {rule.department_name ?? "Org-Wide"}
                            </Badge>
                          </div>
                          <div className="mt-1 text-[11px] text-zinc-400">
                            {rule.description || rule.category_label}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <ClassificationBadge classification={rule.productivity} />
                          <button
                            type="button"
                            onClick={() => {
                              setModalMode("application");
                              setModalInitial({
                                id: rule.id,
                                targetKey: rule.executable_name,
                                displayName: rule.application_name,
                                departmentId: rule.department_id,
                                categoryLabel: rule.category_label,
                                productivity: rule.productivity,
                                description: rule.description,
                              });
                            }}
                            className="rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Website Domain Rules ({activeWebRules.length})
                </h3>
                <div className="space-y-2">
                  {activeWebRules.length === 0 ? (
                    <div className="rounded-md border border-zinc-800 p-4 text-xs text-zinc-500">
                      No custom website rules yet. Click &ldquo;Add Domain Rule&rdquo; to classify domains.
                    </div>
                  ) : (
                    activeWebRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/70 p-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                            <span className="font-mono">{rule.domain}</span>
                            <Badge variant="neutral">
                              {rule.department_name ?? "Org-Wide"}
                            </Badge>
                          </div>
                          <div className="mt-1 text-[11px] text-zinc-400">
                            {rule.description || rule.category_label}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <ClassificationBadge classification={rule.productivity} />
                          <button
                            type="button"
                            onClick={() => {
                              setModalMode("website");
                              setModalInitial({
                                id: rule.id,
                                targetKey: rule.domain,
                                displayName: rule.domain,
                                departmentId: rule.department_id,
                                categoryLabel: rule.category_label,
                                productivity: rule.productivity,
                                description: rule.description,
                              });
                            }}
                            className="rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <CardHeader
              title="Classification Audit History"
              subtitle="Chronological log of policy changes across applications and domains"
              action={<History className="h-4 w-4 text-zinc-400" />}
            />
            {activeHistory.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">
                No classification changes logged yet.
              </div>
            ) : (
              <div className="space-y-2">
                {activeHistory.slice(0, 15).map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant="purple">{h.target_type}</Badge>
                      <span className="font-mono text-zinc-100">{h.target_key}</span>
                      <span className="text-zinc-500">
                        ({h.department_name ?? "Org-Wide"})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {h.previous_category ? (
                        <ClassificationBadge classification={h.previous_category} />
                      ) : (
                        <span className="text-[11px] text-zinc-500">New</span>
                      )}
                      <span className="text-zinc-500">→</span>
                      <ClassificationBadge classification={h.new_category} />
                      <span className="text-[11px] text-zinc-400">
                        {new Date(h.changed_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* TAB 3: DEPARTMENT ANALYTICS */}
      {tab === "departments" && activeDeptAnalytics ? (
        <Card className="p-4">
          <CardHeader
            title="Department Usage & Productivity Comparison"
            subtitle={`Overall organization productivity score: ${activeDeptAnalytics.overall_productivity_percentage.toFixed(1)}%`}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 pr-3">Department</th>
                  <th className="py-2.5 pr-3">Employees</th>
                  <th className="py-2.5 pr-3">Productive Hours</th>
                  <th className="py-2.5 pr-3">Neutral Hours</th>
                  <th className="py-2.5 pr-3">Unproductive Hours</th>
                  <th className="py-2.5 pr-3">Total Usage</th>
                  <th className="py-2.5 pr-3">Productivity Distribution</th>
                  <th className="py-2.5 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {activeDeptAnalytics.items.map((dept) => {
                  const total = Math.max(1, dept.total_usage_seconds);
                  const pPct = (dept.productive_seconds / total) * 100;
                  const nPct = (dept.neutral_seconds / total) * 100;
                  const uPct = (dept.unproductive_seconds / total) * 100;
                  return (
                    <tr key={dept.department_id} className="hover:bg-zinc-900/50">
                      <td className="py-3 pr-3 font-medium text-zinc-100">
                        {dept.department_name}
                      </td>
                      <td className="py-3 pr-3 text-zinc-300">{dept.employee_count}</td>
                      <td className="py-3 pr-3 font-mono text-emerald-400">
                        {fmtHours(dept.productive_seconds)}
                      </td>
                      <td className="py-3 pr-3 font-mono text-violet-300">
                        {fmtHours(dept.neutral_seconds)}
                      </td>
                      <td className="py-3 pr-3 font-mono text-rose-400">
                        {fmtHours(dept.unproductive_seconds)}
                      </td>
                      <td className="py-3 pr-3 font-mono text-zinc-200">
                        {fmtHours(dept.total_usage_seconds)}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex h-2 w-40 overflow-hidden rounded-full bg-zinc-900">
                          <div className="bg-emerald-500" style={{ width: `${pPct}%` }} />
                          <div className="bg-violet-500" style={{ width: `${nPct}%` }} />
                          <div className="bg-rose-500" style={{ width: `${uPct}%` }} />
                        </div>
                      </td>
                      <td className="py-3 text-right font-mono font-semibold text-zinc-100">
                        {dept.productivity_percentage.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {modalMode ? (
        <ClassificationModal
          mode={modalMode}
          departments={effectiveDepartments}
          initial={modalInitial}
          onClose={() => setModalMode(null)}
          onSave={handleSaveClassification}
        />
      ) : null}

      <ApplicationDetailDrawer
        detail={detail}
        loading={detailLoading}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}
