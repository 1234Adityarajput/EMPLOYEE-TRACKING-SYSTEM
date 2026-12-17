"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppWindow,
  CheckCircle2,
  Clock,
  Download,
  Globe,
  KeyRound,
  MinusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { ClassificationModal } from "@/components/usage/ClassificationModal";
import { UsageAnalyticsCharts } from "@/components/usage/UsageAnalyticsCharts";
import {
  ClassificationBadge,
  fmtUsageDuration,
} from "@/components/usage/UsageFormatters";
import { employeeApi } from "@/lib/employee-service";
import { DEMO_WEBSITE_ITEMS, DEMO_WEBSITE_SUMMARY } from "@/lib/usage-demo-data";
import { usageApi } from "@/lib/usage-service";
import type { DepartmentRead } from "@/types/employee-management";
import type {
  DateRangeFilter,
  UsageClassification,
  WebsiteItemSummary,
  WebsiteSummaryResponse,
} from "@/types/usage-monitoring";

const DATE_OPTIONS: { key: DateRangeFilter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "custom", label: "Custom Range" },
];

export default function WebsiteUsagePage() {
  const { authToken, isDemoMode, setDemoMode, openAuthModal, demoDepartments } =
    useSystemTelemetry();
  const { pushToast } = useToast();

  const [dateRange, setDateRange] = useState<DateRangeFilter>("7d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [classificationFilter, setClassificationFilter] = useState<
    UsageClassification | ""
  >("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [summary, setSummary] = useState<WebsiteSummaryResponse | null>(null);
  const [items, setItems] = useState<WebsiteItemSummary[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [classifyDomain, setClassifyDomain] = useState<WebsiteItemSummary | null>(
    null
  );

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

  const params = useMemo(
    () => ({
      date_range: dateRange,
      start_date: dateRange === "custom" ? startDate : undefined,
      end_date: dateRange === "custom" ? endDate : undefined,
      department_id: departmentId || undefined,
      classification: classificationFilter,
      search,
      page,
      page_size: 12,
    }),
    [dateRange, startDate, endDate, departmentId, classificationFilter, search, page]
  );

  const loadData = useCallback(async () => {
    if (isDemoMode || !authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [sumRes, listRes, deptRes] = await Promise.all([
        usageApi.getWebsiteSummary(authToken, params),
        usageApi.listWebsites(authToken, params),
        employeeApi.listDepartments(authToken),
      ]);
      setSummary(sumRes);
      setItems(listRes.items);
      setTotalPages(listRes.total_pages);
      setDepartments(deptRes.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load website usage data."
      );
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, authToken, params]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSummary = isDemoMode ? DEMO_WEBSITE_SUMMARY : summary;
  const activeItems = useMemo(() => {
    if (!isDemoMode) return items;
    const q = search.trim().toLowerCase();
    return DEMO_WEBSITE_ITEMS.filter((w) => {
      if (classificationFilter && w.classification !== classificationFilter)
        return false;
      if (q && !w.domain.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [isDemoMode, items, search, classificationFilter]);

  async function handleExportCsv() {
    if (isDemoMode) {
      const csv =
        "Domain,Browsers,Classification,Duration Seconds,Employees,Usage %\n" +
        activeItems
          .map(
            (i) =>
              `"${i.domain}","${i.browser_names.join("; ")}","${i.classification}",${i.total_duration_seconds},${i.employee_count},${i.usage_percentage}`
          )
          .join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "demo_website_usage.csv";
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    if (!authToken) return;
    await usageApi.exportWebsitesCsv(authToken, params);
    pushToast({
      type: "success",
      title: "Website CSV Exported",
      message: "Domain analytics downloaded.",
    });
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold text-[#352C28]">
              Website Domain Usage Monitoring
            </h1>
            <Badge variant={isDemoMode ? "amber" : "emerald"}>
              {isDemoMode ? "DEMO MODE" : "LIVE DATABASE"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-[#776B63]">
            Domain-only analytics captured transparently during authorized work sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app-usage"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <AppWindow className="h-3.5 w-3.5 text-[#B88B72]" />
            Application Usage
          </Link>
          <button
            type="button"
            onClick={() => setDemoMode(!isDemoMode)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#A87A35]" />
            {isDemoMode ? "Switch to Live API" : "Preview Demo Data"}
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Privacy Notice Banner */}
      <Card className="border-[#54856D]/25 bg-[#54856D]/8 px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs text-[#365D49]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#54856D]" />
          <span>
            Privacy-Safe Domain Policy: Workforce360 records only domain hostnames and active browser time. Full URLs, query parameters, form contents, passwords, cookies, and private tabs are never collected.
          </span>
        </div>
      </Card>

      {!isDemoMode && !authToken ? (
        <Card className="border-[#D5B9A9] bg-[#C99591]/8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[#352C28]">
              Sign in as Admin/Manager to load live website domain telemetry or preview Demo Mode.
            </p>
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Sign In
            </button>
          </div>
        </Card>
      ) : null}

      {/* Filters */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-md border border-[#E9DED2] bg-white p-0.5">
            {DATE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setDateRange(opt.key);
                  setPage(1);
                }}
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

          <div className="flex flex-wrap items-center gap-2">
            {dateRange === "custom" ? (
              <div className="flex items-center gap-1 text-xs">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded border border-[#E9DED2] bg-white px-2 py-1 text-xs text-[#352C28]"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded border border-[#E9DED2] bg-white px-2 py-1 text-xs text-[#352C28]"
                />
              </div>
            ) : null}
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="">All Departments</option>
              {effectiveDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={classificationFilter}
              onChange={(e) =>
                setClassificationFilter(e.target.value as UsageClassification | "")
              }
              className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="">All Classifications</option>
              <option value="productive">Productive</option>
              <option value="neutral">Neutral</option>
              <option value="unproductive">Unproductive</option>
              <option value="unclassified">Unclassified</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#352C28]0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter domain..."
                className="rounded-md border border-[#E9DED2] bg-white py-1.5 pl-8 pr-3 text-xs text-[#352C28]"
              />
            </div>
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#9E4949]">
          {error}
        </Card>
      ) : null}

      {activeSummary ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Total Website Usage</span>
                <Clock className="h-3.5 w-3.5 text-[#776B63]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#352C28]">
                {fmtUsageDuration(activeSummary.total_website_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-[#352C28]0">
                {activeSummary.total_domains_detected} domains tracked
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Productive Sites</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#54856D]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#54856D]">
                {fmtUsageDuration(activeSummary.productive_seconds)}
              </div>
              <div className="mt-1 text-[11px] text-[#352C28]0">
                {activeSummary.productivity_percentage.toFixed(1)}% score
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Neutral Sites</span>
                <MinusCircle className="h-3.5 w-3.5 text-[#B88B72]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#8A614A]">
                {fmtUsageDuration(activeSummary.neutral_seconds)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Unproductive Sites</span>
                <XCircle className="h-3.5 w-3.5 text-[#BB6666]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#BB6666]">
                {fmtUsageDuration(activeSummary.unproductive_seconds)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Most Visited Domain</span>
                <Globe className="h-3.5 w-3.5 text-[#B88B72]" />
              </div>
              <div className="mt-2 truncate font-mono text-sm font-semibold text-[#352C28]">
                {activeSummary.most_visited_domain ?? "None"}
              </div>
              <div className="mt-1 text-[11px] text-[#352C28]0">
                {fmtUsageDuration(activeSummary.most_visited_duration_seconds)}
              </div>
            </Card>
          </div>

          <UsageAnalyticsCharts
            title="Website Domain Activity Trend"
            subtitle="Daily productive vs neutral vs unproductive browsing duration"
            distribution={activeSummary.distribution}
            dailyTrend={activeSummary.daily_trend}
            productivityPercentage={activeSummary.productivity_percentage}
          />

          <Card className="p-4">
            <CardHeader
              title="Domain Usage Breakdown"
              subtitle="Approved browser hostnames aggregated across work sessions"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] text-[11px] uppercase tracking-wider text-[#352C28]0">
                    <th className="py-2.5 pr-3">Domain</th>
                    <th className="py-2.5 pr-3">Browser</th>
                    <th className="py-2.5 pr-3">Classification</th>
                    <th className="py-2.5 pr-3">Total Duration</th>
                    <th className="py-2.5 pr-3">Employees</th>
                    <th className="py-2.5 pr-3">Last Used</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#352C28]0">
                        Loading website domains...
                      </td>
                    </tr>
                  ) : activeItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#352C28]0">
                        No domain usage logged for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    activeItems.map((site) => (
                      <tr key={site.domain} className="hover:bg-[#E8D9C7]/55/50">
                        <td className="py-2.5 pr-3 font-mono font-medium text-[#352C28]">
                          {site.domain}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {site.browser_names.join(", ")}
                        </td>
                        <td className="py-2.5 pr-3">
                          <ClassificationBadge classification={site.classification} />
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#352C28]">
                          {fmtUsageDuration(site.total_duration_seconds)}
                        </td>
                        <td className="py-2.5 pr-3 text-[#352C28]">
                          {site.employee_count}
                        </td>
                        <td className="py-2.5 pr-3 text-[#776B63]">
                          {new Date(site.last_used_at).toLocaleString()}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setClassifyDomain(site)}
                            className="rounded border border-[#E9DED2] bg-white px-2.5 py-1 text-[11px] text-[#352C28] hover:border-[#D5B9A9] hover:text-[#493A34]"
                          >
                            Classify Domain
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!isDemoMode && totalPages > 1 ? (
              <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#E9DED2] pt-3 text-xs text-[#776B63]">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded border border-[#E9DED2] px-2.5 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <span>
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-[#E9DED2] px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            ) : null}
          </Card>
        </>
      ) : null}

      {classifyDomain ? (
        <ClassificationModal
          mode="website"
          departments={effectiveDepartments}
          initial={{
            targetKey: classifyDomain.domain,
            displayName: classifyDomain.domain,
            categoryLabel: classifyDomain.category_label,
            productivity: classifyDomain.classification,
          }}
          onClose={() => setClassifyDomain(null)}
          onSave={async (payload) => {
            if (isDemoMode) {
              pushToast({
                type: "info",
                title: "Demo Mode",
                message: "Switch to Live Database mode to persist rules.",
              });
              return;
            }
            if (!authToken) return;
            await usageApi.createWebsiteClassification(authToken, {
              domain: payload.targetKey,
              department_id: payload.department_id,
              category_label: payload.category_label,
              productivity: payload.productivity,
              description: payload.description || null,
              reason: payload.reason,
            });
            pushToast({
              type: "success",
              title: "Domain Classified",
              message: `${payload.targetKey} updated.`,
            });
            await loadData();
          }}
        />
      ) : null}
    </div>
  );
}
