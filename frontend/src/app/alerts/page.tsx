"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Eye,
  KeyRound,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  UserPlus,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import { phase12Service } from "@/lib/phase12-service";
import { workforceService } from "@/lib/workforce-service";
import type { AlertItem } from "@/types/dashboard";
import type { DepartmentRead } from "@/types/employee-management";
import type { AlertInstanceRead } from "@/types/phase12";

export default function AlertsPage() {
  const {
    healthProbe,
    authToken,
    isDemoMode,
    setDemoMode,
    openAuthModal,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  // Demo state (strictly isolated)
  const [demoAlerts, setDemoAlerts] = useState<AlertItem[]>([]);
  const [demoFilter, setDemoFilter] = useState<"all" | "open" | "resolved">("all");

  // Live backend state
  const [alerts, setAlerts] = useState<AlertInstanceRead[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<
    Array<{ id: string; full_name: string; email: string; role: string }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [dateRange, setDateRange] = useState("30d");

  // Detail & Action modal state
  const [selectedAlert, setSelectedAlert] = useState<AlertInstanceRead | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [dismissTarget, setDismissTarget] = useState<AlertInstanceRead | null>(null);
  const [dismissReason, setDismissReason] = useState("");
  const [assignTarget, setAssignTarget] = useState<AlertInstanceRead | null>(null);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignNote, setAssignNote] = useState("");

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  useEffect(() => {
    if (isDemoMode) {
      void workforceService.getAlerts().then((res) => setDemoAlerts(res.data));
    }
  }, [isDemoMode]);

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [res, depts, assignees] = await Promise.all([
        phase12Service.listAlerts(authToken, {
          date_range: dateRange,
          status: statusFilter || undefined,
          severity: severityFilter || undefined,
          category: categoryFilter || undefined,
          department_id: deptFilter || undefined,
          search: search || undefined,
          page,
          page_size: 15,
        }),
        employeeApi.listDepartments(authToken, { page_size: 100 }).catch(() => ({ items: [] })),
        phase12Service.listAssignableUsers(authToken).catch(() => []),
      ]);
      setAlerts(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
      setDepartments(depts.items);
      setAssignableUsers(assignees);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load alerts",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    backendOnline,
    dbReady,
    dateRange,
    statusFilter,
    severityFilter,
    categoryFilter,
    deptFilter,
    search,
    page,
    pushToast,
  ]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLive();
    }
  }, [canUseLiveApi, isDemoMode, fetchLive]);

  const demoFiltered = useMemo(() => {
    if (demoFilter === "open") return demoAlerts.filter((a) => !a.resolved);
    if (demoFilter === "resolved") return demoAlerts.filter((a) => a.resolved);
    return demoAlerts;
  }, [demoAlerts, demoFilter]);

  async function handleScanAlerts() {
    if (!authToken) return;
    setScanning(true);
    try {
      const res = await phase12Service.scanOperationalAlerts(authToken);
      pushToast({
        type: "success",
        title: "Operational scan completed",
        message: `${res.created_alerts} new alert(s) generated from live telemetry & rules.`,
      });
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Scan failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setScanning(false);
    }
  }

  async function handleAcknowledge(a: AlertInstanceRead) {
    if (!authToken) return;
    const updated = await phase12Service.acknowledgeAlert(authToken, a.id);
    pushToast({ type: "success", title: `Alert ${a.alert_code} acknowledged` });
    if (selectedAlert?.id === a.id) setSelectedAlert(updated);
    await fetchLive();
  }

  async function handleResolve(a: AlertInstanceRead) {
    if (!authToken) return;
    const updated = await phase12Service.resolveAlert(
      authToken,
      a.id,
      noteInput.trim() || undefined
    );
    pushToast({ type: "success", title: `Alert ${a.alert_code} resolved` });
    setNoteInput("");
    if (selectedAlert?.id === a.id) setSelectedAlert(updated);
    await fetchLive();
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !selectedAlert || noteInput.trim().length < 2) return;
    const updated = await phase12Service.addAlertComment(
      authToken,
      selectedAlert.id,
      noteInput.trim()
    );
    setSelectedAlert(updated);
    setNoteInput("");
    pushToast({ type: "success", title: "Investigation note added" });
    await fetchLive();
  }

  async function submitDismiss(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !dismissTarget || dismissReason.trim().length < 3) return;
    const updated = await phase12Service.dismissAlert(
      authToken,
      dismissTarget.id,
      dismissReason.trim()
    );
    pushToast({ type: "success", title: `Alert ${dismissTarget.alert_code} dismissed` });
    if (selectedAlert?.id === dismissTarget.id) setSelectedAlert(updated);
    setDismissTarget(null);
    setDismissReason("");
    await fetchLive();
  }

  async function submitAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !assignTarget || !assignUserId) return;
    try {
      const updated = await phase12Service.assignAlert(
        authToken,
        assignTarget.id,
        assignUserId,
        assignNote.trim() || undefined
      );
      pushToast({ type: "success", title: `Alert ${assignTarget.alert_code} assigned` });
      if (selectedAlert?.id === assignTarget.id) setSelectedAlert(updated);
      setAssignTarget(null);
      setAssignNote("");
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Assignment failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Alert Management & Resolution Center
            </h1>
            <Badge
              variant={
                isDemoMode ? "amber" : canUseLiveApi ? "emerald" : "neutral"
              }
              dot
            >
              {isDemoMode
                ? "DEMO DATA"
                : canUseLiveApi
                  ? "PostgreSQL Live"
                  : "Sign-In Required"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[#776B63]">
            Track, acknowledge, assign, investigate, and resolve operational
            telemetry and attendance alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/alerts/rules"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Alert Rules</span>
          </Link>
          {canUseLiveApi && !isDemoMode ? (
            <button
              type="button"
              disabled={scanning}
              onClick={() => void handleScanAlerts()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
              <span>{scanning ? "Scanning..." : "Scan Operational Alerts"}</span>
            </button>
          ) : null}
        </div>
      </div>

      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-3">
              <WifiOff className="mt-0.5 h-5 w-5 text-[#A87A35]" />
              <div>
                <div className="font-semibold text-[#352C28]">
                  Admin or Manager Authentication Required
                </div>
                <p className="mt-1 text-[#776B63]">
                  Connect to your FastAPI backend to inspect live operational alerts
                  or explicitly enable Demo Mode.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {backendOnline && dbReady ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 font-medium text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-[#C59653]/35 bg-[#C59653]/14 px-3.5 py-2 font-medium text-[#7A5722]"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {isDemoMode ? (
        <Card>
          <CardHeader
            title="Demo Operational Threshold Alerts"
            subtitle="Simulated alerts isolated from live PostgreSQL."
            action={
              <div className="flex items-center gap-2">
                <Badge variant="amber">DEMO DATA</Badge>
                <div className="inline-flex rounded-md border border-[#E9DED2] bg-white p-0.5 text-xs">
                  {(["all", "open", "resolved"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setDemoFilter(tab)}
                      className={`rounded px-2.5 py-1 capitalize font-medium ${
                        demoFilter === tab
                          ? "bg-[#E6D8CA] text-[#352C28]"
                          : "text-[#776B63] hover:text-[#352C28]"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
            }
          />
          <div className="divide-y divide-[#E9DED2]">
            {demoFiltered.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#352C28]">{alert.title}</span>
                    <Badge
                      variant={
                        alert.severity === "critical"
                          ? "rose"
                          : alert.severity === "warning"
                            ? "amber"
                            : "purple"
                      }
                    >
                      {alert.category}
                    </Badge>
                    {alert.resolved ? <Badge variant="emerald">Resolved</Badge> : null}
                  </div>
                  <p className="text-[#776B63]">
                    {alert.employeeName} · {alert.detail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDemoAlerts((prev) =>
                      prev.map((x) =>
                        x.id === alert.id ? { ...x, resolved: !x.resolved } : x
                      )
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#E9DED2] bg-white px-3 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                >
                  {alert.resolved ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5 text-[#A87A35]" />
                      <span>Reopen</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#54856D]" />
                      <span>Resolve</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Live Operational Alerts"
            subtitle="Complete lifecycle tracking across New, Acknowledged, In Progress, Resolved, and Dismissed alerts."
          />
          <div className="flex flex-wrap items-center gap-2 border-b border-[#E9DED2] bg-[#F5EFE6]/65 px-5 py-3 text-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#352C28]0" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search code or title..."
                className="h-8.5 w-48 rounded-md border border-[#E9DED2] bg-white pl-8 pr-2.5 text-[#352C28]"
              />
            </div>
            <select
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                setPage(1);
              }}
              className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
            >
              <option value="">All Statuses</option>
              <option value="new">New</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
              className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
            >
              <option value="">All Severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Informational</option>
            </select>
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Category filter..."
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8.5 w-36 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-5 py-3 font-medium">Alert ID</th>
                  <th className="px-4 py-3 font-medium">Alert Title</th>
                  <th className="px-4 py-3 font-medium">Employee / Dept</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Triggered At</th>
                  <th className="px-4 py-3 font-medium">Assigned To</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-8 text-center text-[#352C28]0">
                      Loading operational alerts...
                    </td>
                  </tr>
                ) : alerts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-8 text-center text-[#352C28]0">
                      No alerts found for the current filters.
                    </td>
                  </tr>
                ) : (
                  alerts.map((a) => (
                    <tr key={a.id} className="hover:bg-[#E8D9C7]/55/50">
                      <td className="px-5 py-3 font-mono text-[#352C28]">
                        {a.alert_code}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#352C28]">
                        {a.title}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[#352C28]">{a.employee_name || "System"}</div>
                        <div className="text-[10px] text-[#352C28]0">
                          {a.department_name || "Organization"}
                        </div>
                      </td>
                      <td className="px-4 py-3 capitalize text-[#352C28]">
                        {a.category.replace(/_/g, " ")}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            a.severity === "critical"
                              ? "rose"
                              : a.severity === "warning"
                                ? "amber"
                                : "purple"
                          }
                          dot
                        >
                          {a.severity}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-[#776B63]">
                        {new Date(a.triggered_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-[#352C28]">
                        {a.assigned_to_name || "Unassigned"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            a.status === "resolved"
                              ? "emerald"
                              : a.status === "dismissed"
                                ? "neutral"
                                : a.status === "acknowledged" || a.status === "in_progress"
                                  ? "purple"
                                  : "amber"
                          }
                        >
                          {a.status.replace("_", " ")}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedAlert(a)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                            title="View Details & Timeline"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {a.status === "new" ? (
                            <button
                              type="button"
                              onClick={() => void handleAcknowledge(a)}
                              className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#8A614A] hover:bg-[#E8D9C7]/55"
                              title="Acknowledge"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          {a.status !== "resolved" && a.status !== "dismissed" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setAssignTarget(a);
                                  setAssignUserId(assignableUsers[0]?.id ?? "");
                                }}
                                className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                                title="Assign Manager"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResolve(a)}
                                className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#54856D] hover:bg-[#E8D9C7]/55"
                                title="Resolve Alert"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDismissTarget(a);
                                  setDismissReason("");
                                }}
                                className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666] hover:bg-[#E8D9C7]/55"
                                title="Dismiss with Reason"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {total > 0 ? (
            <div className="flex items-center justify-between border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
              <span>
                {total} alert(s) · Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded border border-[#E9DED2] bg-white px-2.5 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-[#E9DED2] bg-white px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </Card>
      )}

      {/* Alert Detail & Timeline Modal */}
      {selectedAlert ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-[#352C28]">
                  {selectedAlert.alert_code} · {selectedAlert.title}
                </h3>
                <p className="text-[11px] text-[#776B63]">
                  {selectedAlert.employee_name || "Organization"} ·{" "}
                  {selectedAlert.department_name || "All Departments"} ·{" "}
                  {selectedAlert.device_name || "No device linked"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs">
              <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-3 text-[#352C28]">
                {selectedAlert.description}
              </div>

              <div>
                <div className="mb-2 font-semibold text-[#352C28]">
                  Audit & Resolution Timeline
                </div>
                <div className="space-y-2">
                  {selectedAlert.comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-2"
                    >
                      <div className="flex justify-between">
                        <span className="font-medium capitalize text-[#8A614A]">
                          {c.action_type} · {c.author_name}
                        </span>
                        <span className="font-mono text-[10px] text-[#352C28]0">
                          {new Date(c.occurred_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-[#352C28]">{c.comment}</p>
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={(e) => void handleAddComment(e)} className="flex gap-2">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Add internal investigation note..."
                  className="flex-1 rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-md bg-[#C99591] px-3.5 py-2 font-medium text-white"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>Add Note</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {/* Dismiss Modal */}
      {dismissTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <form
            onSubmit={(e) => void submitDismiss(e)}
            className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
          >
            <h3 className="text-sm font-semibold text-[#352C28]">
              Dismiss Alert {dismissTarget.alert_code}
            </h3>
            <p className="mt-1 text-[#776B63]">{dismissTarget.title}</p>
            <textarea
              required
              minLength={3}
              rows={3}
              value={dismissReason}
              onChange={(e) => setDismissReason(e.target.value)}
              placeholder="Mandatory dismissal reason..."
              className="mt-4 w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDismissTarget(null)}
                className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-[#BB6666] px-3.5 py-1.5 font-medium text-white"
              >
                Confirm Dismiss
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Assign Modal */}
      {assignTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <form
            onSubmit={(e) => void submitAssign(e)}
            className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
          >
            <h3 className="text-sm font-semibold text-[#352C28]">
              Assign Alert {assignTarget.alert_code}
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[#352C28]">Assignee (Manager/Admin User)</label>
                <select
                  required
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  {assignableUsers.map((usr) => (
                    <option key={usr.id} value={usr.id}>
                      {usr.full_name} ({usr.role})
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                placeholder="Assignment notes (optional)"
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-[#C99591] px-3.5 py-1.5 font-medium text-white"
              >
                Assign Alert
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
