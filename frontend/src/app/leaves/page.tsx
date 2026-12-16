"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  KeyRound,
  Plus,
  Search,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { attendanceApi } from "@/lib/attendance-service";
import { employeeApi } from "@/lib/employee-service";
import type {
  LeaveApprovalStatus,
  LeaveRequestPayload,
  LeaveRequestRead,
  LeaveType,
} from "@/types/attendance-management";
import type { EmployeeListItem } from "@/types/employee-management";

export default function LeavesPage() {
  const {
    healthProbe,
    authToken,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoEmployees,
    demoLeaves,
    setDemoLeaves,
    setDemoAttendance,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<LeaveApprovalStatus | "">("");
  const [typeFilter, setTypeFilter] = useState<LeaveType | "">("");

  const [liveLeaves, setLiveLeaves] = useState<LeaveRequestRead[]>([]);
  const [liveEmployees, setLiveEmployees] = useState<EmployeeListItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Create Leave Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [empId, setEmpId] = useState("");
  const [leaveType, setLeaveType] = useState<LeaveType>("casual");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  // Decision / Detail Modal
  const [inspectLeave, setInspectLeave] = useState<LeaveRequestRead | null>(
    null
  );
  const [decisionTarget, setDecisionTarget] = useState<{
    leave: LeaveRequestRead;
    action: "approve" | "reject";
  } | null>(null);
  const [adminComments, setAdminComments] = useState("");
  const [deciding, setDeciding] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [lvRes, empRes] = await Promise.all([
        attendanceApi.listLeaves(authToken, {
          search,
          approval_status: statusFilter,
          leave_type: typeFilter,
          page_size: 50,
        }),
        employeeApi.listEmployees(authToken, { page_size: 100 }),
      ]);
      setLiveLeaves(lvRes.items);
      setLiveEmployees(empRes.items);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load leave requests",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, backendOnline, dbReady, search, statusFilter, typeFilter, pushToast]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLive();
    }
  }, [canUseLiveApi, isDemoMode, fetchLive]);

  const demoFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return demoLeaves.filter((l) => {
      const matchQ =
        !q ||
        l.employee_name.toLowerCase().includes(q) ||
        l.employee_code.toLowerCase().includes(q);
      const matchStatus = !statusFilter || l.approval_status === statusFilter;
      const matchType = !typeFilter || l.leave_type === typeFilter;
      return matchQ && matchStatus && matchType;
    });
  }, [demoLeaves, search, statusFilter, typeFilter]);

  const leaves = isDemoMode ? demoFiltered : canUseLiveApi ? liveLeaves : [];
  const employees = isDemoMode ? demoEmployees : canUseLiveApi ? liveEmployees : [];

  async function handleCreateLeave(e: React.FormEvent) {
    e.preventDefault();
    if (endDate < startDate) {
      pushToast({
        type: "error",
        title: "Invalid dates",
        message: "End date must be on or after start date.",
      });
      return;
    }
    setSaving(true);
    try {
      const payload: LeaveRequestPayload = {
        employee_id: empId,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      };
      if (isDemoMode) {
        const emp = employees.find((x) => x.id === empId);
        if (!emp) return;
        const d1 = new Date(`${startDate}T00:00:00Z`);
        const d2 = new Date(`${endDate}T00:00:00Z`);
        const days = Math.max(
          1,
          Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1
        );
        const now = new Date().toISOString();
        setDemoLeaves((prev) => [
          {
            id: `demo-lv-${Date.now()}`,
            employee_id: emp.id,
            employee_name: emp.full_name,
            employee_code: emp.employee_code,
            department_name: emp.department_name,
            leave_type: payload.leave_type,
            start_date: payload.start_date,
            end_date: payload.end_date,
            number_of_days: days,
            reason: payload.reason,
            request_date: now.slice(0, 10),
            approval_status: "pending",
            admin_comments: null,
            reviewed_at: null,
            created_at: now,
            updated_at: now,
            is_demo: true,
          },
          ...prev,
        ]);
        pushToast({ type: "success", title: "Leave request created (Demo)" });
        setCreateOpen(false);
        return;
      }

      if (!authToken) return;
      await attendanceApi.createLeave(authToken, payload);
      pushToast({ type: "success", title: "Leave request created" });
      setCreateOpen(false);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to create leave request",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function submitDecision() {
    if (!decisionTarget) return;
    setDeciding(true);
    const { leave, action } = decisionTarget;
    try {
      if (isDemoMode) {
        const newStatus: LeaveApprovalStatus =
          action === "approve" ? "approved" : "rejected";
        setDemoLeaves((prev) =>
          prev.map((l) =>
            l.id === leave.id
              ? {
                  ...l,
                  approval_status: newStatus,
                  admin_comments: adminComments.trim() || null,
                  reviewed_at: new Date().toISOString(),
                }
              : l
          )
        );
        if (action === "approve") {
          setDemoAttendance((prev) =>
            prev.map((a) =>
              a.employee_id === leave.employee_id &&
              a.attendance_date >= leave.start_date &&
              a.attendance_date <= leave.end_date
                ? {
                    ...a,
                    status: "on_leave",
                    check_in_at: null,
                    check_out_at: null,
                    total_working_minutes: 0,
                    late_duration_minutes: 0,
                    notes: `Approved ${leave.leave_type} leave`,
                  }
                : a
            )
          );
        }
        pushToast({
          type: "success",
          title:
            action === "approve"
              ? "Leave approved & attendance synced (Demo)"
              : "Leave rejected (Demo)",
        });
        setDecisionTarget(null);
        setAdminComments("");
        return;
      }

      if (!authToken) return;
      if (action === "approve") {
        await attendanceApi.approveLeave(authToken, leave.id, adminComments);
        pushToast({
          type: "success",
          title: "Leave approved",
          message: "Attendance records updated to On Leave.",
        });
      } else {
        await attendanceApi.rejectLeave(authToken, leave.id, adminComments);
        pushToast({ type: "success", title: "Leave rejected" });
      }
      setDecisionTarget(null);
      setAdminComments("");
      await fetchLive();
    } finally {
      setDeciding(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
              Leave Management
            </h1>
            <Badge
              variant={
                isDemoMode ? "amber" : canUseLiveApi ? "emerald" : "neutral"
              }
              dot
            >
              {isDemoMode
                ? "Explicit Demo Mode"
                : canUseLiveApi
                  ? "PostgreSQL Live"
                  : "Backend Standby"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            Review employee leave requests. Only approved leaves are reflected as
            On Leave in attendance calculations.
          </p>
        </div>

        <button
          type="button"
          disabled={!isDemoMode && !canUseLiveApi}
          onClick={() => {
            setEmpId(employees[0]?.id ?? "");
            setReason("");
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Leave Request</span>
        </button>
      </div>

      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-amber-500/30 bg-amber-500/5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <div className="font-semibold text-zinc-100">
                  Backend Connection or Sign-In Required
                </div>
                <p className="mt-1 text-zinc-400">
                  Sign in with FastAPI + PostgreSQL or enable Demo Mode to
                  approve/reject leave requests.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {backendOnline && dbReady ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-medium text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-200"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Leave Requests"
          subtitle="Approve or reject requests with administrative audit comments."
        />

        <div className="flex flex-wrap items-center gap-2.5 border-b border-zinc-800/80 bg-zinc-950/50 px-5 py-3 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="h-8.5 w-52 rounded-md border border-zinc-800 bg-zinc-950 pl-8 pr-2.5 text-zinc-100"
            />
          </div>

          <select
            aria-label="Filter by approval status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as LeaveApprovalStatus | "")
            }
            className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
          >
            <option value="">All Approval Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>

          <select
            aria-label="Filter by leave type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as LeaveType | "")}
            className="h-8.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 text-zinc-200"
          >
            <option value="">All Leave Types</option>
            <option value="casual">Casual Leave</option>
            <option value="sick">Sick Leave</option>
            <option value="paid">Paid Leave</option>
            <option value="unpaid">Unpaid Leave</option>
            <option value="other">Other</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                <th className="px-5 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Leave Type</th>
                <th className="px-4 py-3 font-medium">Dates</th>
                <th className="px-4 py-3 font-medium">Days</th>
                <th className="px-4 py-3 font-medium">Request Date</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    Loading leave requests...
                  </td>
                </tr>
              ) : leaves.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    No leave requests match your filters.
                  </td>
                </tr>
              ) : (
                leaves.map((lv) => (
                  <tr key={lv.id} className="hover:bg-zinc-900/50">
                    <td className="px-5 py-3">
                      <div className="font-medium text-zinc-100">
                        {lv.employee_name}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-500">
                        {lv.employee_code} · {lv.department_name}
                      </div>
                    </td>
                    <td className="px-4 py-3 capitalize text-zinc-300">
                      {lv.leave_type} Leave
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-300">
                      {lv.start_date} → {lv.end_date}
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-200">
                      {lv.number_of_days}
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-400">
                      {lv.request_date}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          lv.approval_status === "approved"
                            ? "emerald"
                            : lv.approval_status === "rejected"
                              ? "rose"
                              : "amber"
                        }
                        dot
                      >
                        {lv.approval_status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setInspectLeave(lv)}
                          className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900"
                          title="View Leave Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {lv.approval_status !== "approved" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAdminComments("");
                              setDecisionTarget({ leave: lv, action: "approve" });
                            }}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-emerald-400 hover:bg-zinc-900"
                            title="Approve Leave"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        {lv.approval_status !== "rejected" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAdminComments("");
                              setDecisionTarget({ leave: lv, action: "reject" });
                            }}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-rose-400 hover:bg-zinc-900"
                            title="Reject Leave"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* New Leave Request Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-zinc-100">
                Create Leave Request
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleCreateLeave(e)}
              className="space-y-4 p-5 text-xs"
            >
              <div>
                <label className="mb-1 block text-zinc-300">Employee *</label>
                <select
                  required
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.full_name} ({e.employee_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-zinc-300">Leave Type *</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                >
                  <option value="casual">Casual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="paid">Paid Leave</option>
                  <option value="unpaid">Unpaid Leave</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-zinc-300">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-300">End Date *</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-zinc-300">Reason *</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-violet-600 px-4 py-2 font-medium text-white"
                >
                  {saving ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* View Leave Details Modal */}
      {inspectLeave ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] p-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                Leave Details · {inspectLeave.employee_name}
              </h3>
              <button
                type="button"
                onClick={() => setInspectLeave(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {[
                ["Employee ID", inspectLeave.employee_code],
                ["Department", inspectLeave.department_name],
                ["Leave Type", `${inspectLeave.leave_type} leave`],
                [
                  "Dates",
                  `${inspectLeave.start_date} to ${inspectLeave.end_date}`,
                ],
                ["Days", String(inspectLeave.number_of_days)],
                ["Request Date", inspectLeave.request_date],
                ["Approval Status", inspectLeave.approval_status],
                ["Reason", inspectLeave.reason],
                ["Admin Comments", inspectLeave.admin_comments || "—"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-start justify-between gap-4 border-b border-zinc-800/60 pb-2"
                >
                  <span className="text-zinc-400">{k}</span>
                  <span className="text-right capitalize text-zinc-100">
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Approve / Reject Decision Modal */}
      {decisionTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] p-5 text-xs shadow-2xl">
            <h3 className="text-sm font-semibold text-zinc-100">
              {decisionTarget.action === "approve"
                ? "Approve Leave Request"
                : "Reject Leave Request"}
            </h3>
            <p className="mt-1 text-zinc-400">
              {decisionTarget.leave.employee_name} ·{" "}
              {decisionTarget.leave.start_date} to{" "}
              {decisionTarget.leave.end_date} ({decisionTarget.leave.number_of_days}{" "}
              day(s))
            </p>
            <div className="mt-4">
              <label className="mb-1 block text-zinc-300">Admin Comments</label>
              <textarea
                rows={3}
                value={adminComments}
                onChange={(e) => setAdminComments(e.target.value)}
                placeholder="Optional note for employee & audit log..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deciding}
                onClick={() => void submitDecision()}
                className={`rounded-md px-3.5 py-1.5 font-medium text-white ${
                  decisionTarget.action === "approve"
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-rose-600 hover:bg-rose-500"
                }`}
              >
                {deciding
                  ? "Saving..."
                  : decisionTarget.action === "approve"
                    ? "Confirm Approval"
                    : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
