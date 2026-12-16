"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckSquare,
  Clock,
  Download,
  Eye,
  HardDrive,
  History,
  KeyRound,
  LayoutGrid,
  List,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import {
  AuthorizedThumbnail,
  fmtBytes,
} from "@/components/screenshots/AuthorizedThumbnail";
import { ScreenshotPoliciesPanel } from "@/components/screenshots/ScreenshotPoliciesPanel";
import { ScreenshotViewerModal } from "@/components/screenshots/ScreenshotViewerModal";
import { StorageAnalyticsPanel } from "@/components/screenshots/StorageAnalyticsPanel";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { attendanceApi } from "@/lib/attendance-service";
import { employeeApi } from "@/lib/employee-service";
import {
  DEMO_AUDIT_LOGS,
  DEMO_SCREENSHOT_ITEMS,
  DEMO_SCREENSHOT_POLICIES,
  DEMO_SCREENSHOT_SUMMARY,
  DEMO_STORAGE_ANALYTICS,
} from "@/lib/screenshot-demo-data";
import { screenshotApi } from "@/lib/screenshot-service";
import type { WorkScheduleRead } from "@/types/attendance-management";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  ScreenshotAuditLogRead,
  ScreenshotItemRead,
  ScreenshotPolicyRead,
  ScreenshotStorageAnalyticsResponse,
  ScreenshotSummaryResponse,
  ScreenshotUploadStatus,
} from "@/types/screenshot-management";
import type { DateRangeFilter } from "@/types/usage-monitoring";

type ScreenTab = "gallery" | "policies" | "storage";

const DATE_OPTIONS: { key: DateRangeFilter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "custom", label: "Custom" },
];

export default function ScreenshotsPage() {
  const { authToken, isDemoMode, setDemoMode, openAuthModal, demoDepartments } =
    useSystemTelemetry();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<ScreenTab>("gallery");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [dateRange, setDateRange] = useState<DateRangeFilter>("7d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [uploadStatus, setUploadStatus] = useState<ScreenshotUploadStatus | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Live API State
  const [summary, setSummary] = useState<ScreenshotSummaryResponse | null>(null);
  const [items, setItems] = useState<ScreenshotItemRead[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [policies, setPolicies] = useState<ScreenshotPolicyRead[]>([]);
  const [auditLogs, setAuditLogs] = useState<ScreenshotAuditLogRead[]>([]);
  const [storage, setStorage] =
    useState<ScreenshotStorageAnalyticsResponse | null>(null);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [schedules, setSchedules] = useState<WorkScheduleRead[]>([]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScreenshotItemRead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveDepartments = useMemo<DepartmentRead[]>(() => {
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
      upload_status: uploadStatus,
      search,
      page,
      page_size: pageSize,
    }),
    [dateRange, startDate, endDate, departmentId, uploadStatus, search, page]
  );

  const loadData = useCallback(async () => {
    if (isDemoMode || !authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [galRes, polRes, stRes, deptRes, empRes, schedRes, audRes] =
        await Promise.all([
          screenshotApi.listGallery(authToken, filterParams),
          screenshotApi.listPolicies(authToken),
          screenshotApi.getStorageAnalytics(authToken, filterParams),
          employeeApi.listDepartments(authToken),
          employeeApi.listEmployees(authToken, { page: 1, page_size: 100 }),
          attendanceApi.listSchedules(authToken).catch(() => [] as WorkScheduleRead[]),
          screenshotApi.getAuditLogs(authToken).catch(() => []),
        ]);
      setSummary(galRes.summary);
      setItems(galRes.items);
      setTotalPages(galRes.total_pages);
      setTotalCount(galRes.total);
      setPolicies(polRes);
      setStorage(stRes);
      setDepartments(deptRes.items);
      setEmployees(empRes.items);
      setSchedules(schedRes);
      setAuditLogs(audRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load screenshot data."
      );
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, authToken, filterParams]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSummary = isDemoMode ? DEMO_SCREENSHOT_SUMMARY : summary;
  const activePolicies = isDemoMode ? DEMO_SCREENSHOT_POLICIES : policies;
  const activeAudit = isDemoMode ? DEMO_AUDIT_LOGS : auditLogs;
  const activeStorage = isDemoMode ? DEMO_STORAGE_ANALYTICS : storage;

  const activeItems = useMemo(() => {
    if (!isDemoMode) return items;
    const q = search.trim().toLowerCase();
    return DEMO_SCREENSHOT_ITEMS.filter((item) => {
      if (departmentId && item.department_id !== departmentId) return false;
      if (uploadStatus && item.upload_status !== uploadStatus) return false;
      if (
        q &&
        !item.employee_name.toLowerCase().includes(q) &&
        !item.employee_code.toLowerCase().includes(q) &&
        !(item.active_application || "").toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [isDemoMode, items, departmentId, uploadStatus, search]);

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDownload(item: ScreenshotItemRead) {
    if (isDemoMode) {
      pushToast({
        type: "info",
        title: "Demo Mode",
        message: "Switch to Live Database mode to download authenticated workstation captures.",
      });
      return;
    }
    if (!authToken) return;
    try {
      await screenshotApi.downloadScreenshot(authToken, item.id, item.image_format);
      pushToast({
        type: "success",
        title: "Download Complete",
        message: "Screenshot downloaded and logged in audit trail.",
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Download Blocked",
        message: err instanceof Error ? err.message : "Permission denied.",
      });
    }
  }

  async function handleExportMetadata() {
    if (isDemoMode) {
      const csv =
        "ID,Employee,Code,Department,Device,Captured At,Format,Size,Status\n" +
        activeItems
          .map(
            (i) =>
              `"${i.id}","${i.employee_name}","${i.employee_code}","${i.department_name}","${i.device_name}","${i.captured_at}","${i.image_format}",${i.file_size_bytes},"${i.upload_status}"`
          )
          .join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "demo_screenshots_metadata.csv";
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    if (!authToken) return;
    await screenshotApi.exportMetadataCsv(authToken, filterParams);
    pushToast({
      type: "success",
      title: "Metadata CSV Exported",
      message: "Filtered screenshot metadata downloaded.",
    });
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !authToken || isDemoMode) return;
    setDeleting(true);
    try {
      await screenshotApi.deleteScreenshot(authToken, deleteTarget.id);
      pushToast({
        type: "success",
        title: "Screenshot Deleted",
        message: "Image removed from secure storage and logged.",
      });
      setDeleteTarget(null);
      setViewerIndex(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      await loadData();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Delete Failed",
        message: err instanceof Error ? err.message : "Unable to delete screenshot.",
      });
    } finally {
      setDeleting(false);
    }
  }

  async function handleBulkDelete() {
    if (!authToken || isDemoMode || selectedIds.size === 0) return;
    try {
      for (const sid of selectedIds) {
        await screenshotApi.deleteScreenshot(authToken, sid);
      }
      pushToast({
        type: "success",
        title: "Bulk Delete Complete",
        message: `Removed ${selectedIds.size} screenshot(s).`,
      });
      setSelectedIds(new Set());
      await loadData();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Bulk Delete Error",
        message: err instanceof Error ? err.message : "Some captures could not be deleted.",
      });
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold text-zinc-100">
              Screenshot Monitoring
            </h1>
            <Badge variant={isDemoMode ? "amber" : "emerald"}>
              {isDemoMode ? "DEMO MODE" : "LIVE DATABASE"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Review employee work activity through policy-controlled screen captures.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            onClick={() => void handleExportMetadata()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export Metadata CSV
          </button>
        </div>
      </div>

      {/* Transparency Policy Notice */}
      <Card className="border-violet-500/30 bg-violet-500/5 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-zinc-200">
            <Eye className="h-4 w-4 shrink-0 text-violet-400" />
            <span>
              <strong>Policy &amp; Privacy Enforcement:</strong> Screenshots capture only during active work sessions with visible agent awareness, suppress login/private apps, pause on breaks, and honor retention expiry rules.
            </span>
          </div>
          <Badge variant="emerald" dot>
            Secure Authenticated Storage
          </Badge>
        </div>
      </Card>

      {!isDemoMode && !authToken ? (
        <Card className="border-violet-500/30 bg-violet-500/5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-zinc-300">
              Admin authentication is required to view stored screenshots and configure retention policies.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sign In as Admin
              </button>
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs text-zinc-300"
              >
                Use Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Tabs & Date Controls */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "gallery", label: "Screenshot Gallery", icon: Camera },
                { id: "policies", label: "Policies & Audit", icon: Sliders },
                { id: "storage", label: "Storage & Retention", icon: HardDrive },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                    tab === t.id
                      ? "border border-violet-500/40 bg-violet-500/15 text-zinc-100"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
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
                  className={`rounded px-2.5 py-1 text-[11px] font-medium ${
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
              <div className="flex items-center gap-1 text-xs">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                />
              </div>
            ) : null}
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </Card>
      ) : null}

      {/* 6 KPI Cards */}
      {activeSummary ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Card className="p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Total Screenshots</span>
              <Camera className="h-3.5 w-3.5 text-violet-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-zinc-100">
              {activeSummary.total_screenshots}
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Captured Today</span>
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-emerald-400">
              {activeSummary.captured_today}
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Employees Monitored</span>
              <Users className="h-3.5 w-3.5 text-violet-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-zinc-100">
              {activeSummary.employees_monitored}
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Pending Uploads</span>
              <UploadCloud className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-amber-300">
              {activeSummary.pending_uploads}
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Failed Uploads</span>
              <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-rose-400">
              {activeSummary.failed_uploads}
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Storage Used</span>
              <HardDrive className="h-3.5 w-3.5 text-zinc-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-zinc-100">
              {fmtBytes(activeSummary.total_storage_bytes)}
            </div>
          </Card>
        </div>
      ) : null}

      {/* TAB 1: GALLERY */}
      {tab === "gallery" ? (
        <Card className="p-4">
          <CardHeader
            title="Captured Screenshots"
            subtitle={
              isDemoMode
                ? "Simulated demo frames — switch to Live API for real workstation captures."
                : `${totalCount} verified capture(s) matching filters`
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                {selectedIds.size > 0 && !isDemoMode ? (
                  <button
                    type="button"
                    onClick={() => void handleBulkDelete()}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Selected ({selectedIds.size})
                  </button>
                ) : null}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search employee or app..."
                    className="rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-200"
                  />
                </div>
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
                <select
                  value={uploadStatus}
                  onChange={(e) => {
                    setUploadStatus(e.target.value as ScreenshotUploadStatus | "");
                    setPage(1);
                  }}
                  className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="">All Upload Statuses</option>
                  <option value="uploaded">Uploaded</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                </select>
                <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    className={`rounded p-1 ${
                      viewMode === "grid"
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-500"
                    }`}
                    title="Grid view"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    className={`rounded p-1 ${
                      viewMode === "list"
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-500"
                    }`}
                    title="List view"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            }
          />

          {loading ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              Loading screenshots...
            </div>
          ) : activeItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No screenshots recorded for this filter selection.
            </div>
          ) : viewMode === "grid" ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeItems.map((shot, idx) => (
                <div
                  key={shot.id}
                  className="group rounded-lg border border-zinc-800 bg-zinc-950/75 p-3.5 transition-colors hover:border-violet-500/40"
                >
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-400">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(shot.id)}
                        onChange={() => toggleSelected(shot.id)}
                      />
                      <span>Select</span>
                    </label>
                    <Badge
                      variant={
                        shot.upload_status === "uploaded"
                          ? "emerald"
                          : shot.upload_status === "pending"
                            ? "amber"
                            : "rose"
                      }
                    >
                      {shot.upload_status}
                    </Badge>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewerIndex(idx)}
                    className="block w-full text-left"
                  >
                    <AuthorizedThumbnail
                      item={shot}
                      authToken={authToken}
                      isDemoMode={isDemoMode}
                      className="h-44 w-full"
                    />
                  </button>

                  <div className="mt-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-zinc-100">
                        {shot.employee_name}
                      </div>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {shot.employee_code}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>{shot.department_name}</span>
                      <span>{shot.device_name}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>
                        {new Date(shot.captured_at).toLocaleDateString()}{" "}
                        {new Date(shot.captured_at).toLocaleTimeString()}
                      </span>
                      <span className="font-mono">
                        {fmtBytes(shot.file_size_bytes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <span className="truncate font-mono text-[10px] text-zinc-500">
                        Session {shot.work_session_id.slice(0, 8)}
                      </span>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/screenshots/employees/${shot.employee_id}`}
                          className="inline-flex items-center gap-1 text-[11px] text-violet-300 hover:text-violet-200"
                        >
                          <History className="h-3 w-3" />
                          History
                        </Link>
                        <button
                          type="button"
                          onClick={() => setViewerIndex(idx)}
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300"
                        >
                          <CheckSquare className="h-3 w-3" />
                          Inspect
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2 pr-3">Employee</th>
                    <th className="py-2 pr-3">Department</th>
                    <th className="py-2 pr-3">Device</th>
                    <th className="py-2 pr-3">Captured</th>
                    <th className="py-2 pr-3">App / Format</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {activeItems.map((shot, idx) => (
                    <tr key={shot.id} className="hover:bg-zinc-900/50">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-zinc-100">
                          {shot.employee_name}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          {shot.employee_code}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-300">
                        {shot.department_name}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-300">
                        {shot.device_name}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-300">
                        {new Date(shot.captured_at).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-400">
                        {shot.active_application ?? "—"} ·{" "}
                        {shot.image_format.toUpperCase()}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-300">
                        {fmtBytes(shot.file_size_bytes)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            shot.upload_status === "uploaded"
                              ? "emerald"
                              : "amber"
                          }
                        >
                          {shot.upload_status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setViewerIndex(idx)}
                            className="rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:border-violet-500/40"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownload(shot)}
                            className="rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300"
                          >
                            Download
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!isDemoMode && totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t border-zinc-800 pt-3 text-xs text-zinc-400">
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
                  Previous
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
      ) : null}

      {/* TAB 2: POLICIES */}
      {tab === "policies" ? (
        <ScreenshotPoliciesPanel
          policies={activePolicies}
          auditLogs={activeAudit}
          departments={effectiveDepartments}
          employees={employees}
          schedules={schedules}
          isDemoMode={isDemoMode}
          onCreatePolicy={async (payload) => {
            if (isDemoMode || !authToken) {
              pushToast({
                type: "info",
                title: "Demo Mode",
                message: "Sign in to persist screenshot policies.",
              });
              return;
            }
            await screenshotApi.createPolicy(authToken, payload);
            pushToast({
              type: "success",
              title: "Policy Created",
              message: "Desktop agents will enforce updated policy on next sync.",
            });
            await loadData();
          }}
          onUpdatePolicy={async (id, payload) => {
            if (isDemoMode || !authToken) return;
            await screenshotApi.updatePolicy(authToken, id, payload);
            pushToast({
              type: "success",
              title: "Policy Updated",
              message: "Screenshot policy saved.",
            });
            await loadData();
          }}
          onDeletePolicy={async (id) => {
            if (!authToken || isDemoMode) return;
            await screenshotApi.deletePolicy(authToken, id);
            pushToast({
              type: "success",
              title: "Policy Deleted",
              message: "Screenshot policy removed.",
            });
            await loadData();
          }}
        />
      ) : null}

      {/* TAB 3: STORAGE & RETENTION */}
      {tab === "storage" && activeStorage ? (
        <StorageAnalyticsPanel
          storage={activeStorage}
          isDemoMode={isDemoMode}
          onPurgeExpired={async () => {
            if (!authToken || isDemoMode) return;
            const res = await screenshotApi.purgeExpired(authToken);
            pushToast({
              type: "success",
              title: "Retention Purge Finished",
              message: `Purged ${res.purged_count} expired file(s), freed ${fmtBytes(res.freed_bytes)}.`,
            });
            await loadData();
          }}
        />
      ) : null}

      {/* Fullscreen Viewer Modal */}
      {viewerIndex !== null ? (
        <ScreenshotViewerModal
          items={activeItems}
          currentIndex={viewerIndex}
          authToken={authToken}
          isDemoMode={isDemoMode}
          onClose={() => setViewerIndex(null)}
          onSelectIndex={(i) => setViewerIndex(i)}
          onDownload={(shot) => void handleDownload(shot)}
          onRequestDelete={(shot) => setDeleteTarget(shot)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Screenshot Permanently"
        description={`Delete capture taken at ${
          deleteTarget ? new Date(deleteTarget.captured_at).toLocaleString() : ""
        }? This removes the stored image file and logs an audit entry.`}
        confirmLabel="Delete Capture"
        variant="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
