"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarOff,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  HelpCircle,
  KeyRound,
  Plus,
  Search,
  Settings2,
  Users,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import { phase11Service } from "@/lib/phase11-service";
import type {
  LeaveApprovalStatus,
  LeaveRequestPayload,
  LeaveRequestRead,
  LeaveType,
} from "@/types/attendance-management";
import type { EmployeeListItem } from "@/types/employee-management";
import type {
  LeaveAnalyticsSummary,
  LeaveApplicationRead,
  LeaveBalanceRead,
  LeaveTypeConfigRead,
} from "@/types/phase11";

type LeaveTab = "requests" | "types" | "balances";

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

  const [tab, setTab] = useState<LeaveTab>("requests");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<LeaveApprovalStatus | "">("");
  const [typeFilter, setTypeFilter] = useState<LeaveType | "">("");
  const [balanceYear, setBalanceYear] = useState(new Date().getUTCFullYear());

  const [liveLeaves, setLiveLeaves] = useState<LeaveApplicationRead[]>([]);
  const [liveAnalytics, setLiveAnalytics] =
    useState<LeaveAnalyticsSummary | null>(null);
  const [liveLeaveTypes, setLiveLeaveTypes] = useState<LeaveTypeConfigRead[]>(
    []
  );
  const [liveBalances, setLiveBalances] = useState<LeaveBalanceRead[]>([]);
  const [liveEmployees, setLiveEmployees] = useState<EmployeeListItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Create Leave Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [empId, setEmpId] = useState("");
  const [leaveType, setLeaveType] = useState<LeaveType>("casual");
  const [leaveTypeConfigId, setLeaveTypeConfigId] = useState("");
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] = useState<"first_half" | "second_half">("first_half");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  // Leave Type Modal
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<LeaveTypeConfigRead | null>(
    null
  );
  const [ltCode, setLtCode] = useState("");
  const [ltName, setLtName] = useState("");
  const [ltDesc, setLtDesc] = useState("");
  const [ltAnnual, setLtAnnual] = useState(12);
  const [ltCarry, setLtCarry] = useState(false);
  const [ltMaxCarry, setLtMaxCarry] = useState(5);
  const [ltPaid, setLtPaid] = useState(true);
  const [ltEnabled, setLtEnabled] = useState(true);
  const [ltMinDays, setLtMinDays] = useState(0.5);
  const [ltMaxDays, setLtMaxDays] = useState(30);
  const [ltReqDoc, setLtReqDoc] = useState(false);

  // Decision / Detail Modal
  const [inspectLeave, setInspectLeave] = useState<
    (LeaveRequestRead & Partial<LeaveApplicationRead>) | null
  >(null);
  const [decisionTarget, setDecisionTarget] = useState<{
    leave: LeaveRequestRead & Partial<LeaveApplicationRead>;
    action: "approve" | "reject" | "request_info";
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
      const [lvApps, analyticsRes, typesRes, balRes, empRes] = await Promise.all([
        phase11Service.listLeaveApplications(authToken, statusFilter),
        phase11Service.getLeaveAnalytics(authToken),
        phase11Service.listLeaveTypes(authToken, false),
        phase11Service.listLeaveBalances(authToken, balanceYear),
        employeeApi.listEmployees(authToken, { page_size: 100 }),
      ]);
      setLiveLeaves(lvApps);
      setLiveAnalytics(analyticsRes);
      setLiveLeaveTypes(typesRes);
      setLiveBalances(balRes);
      setLiveEmployees(empRes.items);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load leave management data",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, backendOnline, dbReady, statusFilter, balanceYear, pushToast]);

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

  const liveFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveLeaves.filter((l) => {
      const matchQ =
        !q ||
        l.employee_name.toLowerCase().includes(q) ||
        l.employee_code.toLowerCase().includes(q) ||
        l.department_name.toLowerCase().includes(q);
      const matchType = !typeFilter || l.leave_type === typeFilter;
      return matchQ && matchType;
    });
  }, [liveLeaves, search, typeFilter]);

  const leaves: Array<LeaveRequestRead & Partial<LeaveApplicationRead>> =
    isDemoMode ? demoFiltered : canUseLiveApi ? liveFiltered : [];
  const employees = isDemoMode ? demoEmployees : canUseLiveApi ? liveEmployees : [];

  const demoAnalytics = useMemo<LeaveAnalyticsSummary>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const monthMap = new Map<string, { count: number; days: number }>();
    const deptMap = new Map<string, number>();
    const typeMap = new Map<string, number>();
    for (const l of demoLeaves) {
      const m = l.start_date.slice(0, 7);
      const prevM = monthMap.get(m) ?? { count: 0, days: 0 };
      monthMap.set(m, {
        count: prevM.count + 1,
        days: prevM.days + l.number_of_days,
      });
      deptMap.set(l.department_name, (deptMap.get(l.department_name) ?? 0) + 1);
      typeMap.set(l.leave_type, (typeMap.get(l.leave_type) ?? 0) + 1);
    }
    return {
      total_requests: demoLeaves.length,
      pending_approvals: demoLeaves.filter(
        (l) => l.approval_status === "pending"
      ).length,
      approved_leaves: demoLeaves.filter(
        (l) => l.approval_status === "approved"
      ).length,
      rejected_leaves: demoLeaves.filter(
        (l) => l.approval_status === "rejected"
      ).length,
      cancelled_leaves: demoLeaves.filter(
        (l) => l.approval_status === "cancelled"
      ).length,
      employees_currently_on_leave: demoLeaves.filter(
        (l) =>
          l.approval_status === "approved" &&
          l.start_date <= today &&
          l.end_date >= today
      ).length,
      monthly_trends: Array.from(monthMap.entries()).map(([month, v]) => ({
        month,
        count: v.count,
        days: v.days,
      })),
      department_distribution: Array.from(deptMap.entries()).map(
        ([department, count]) => ({ department, count })
      ),
      type_distribution: Array.from(typeMap.entries()).map(
        ([leave_type, count]) => ({ leave_type, count })
      ),
    };
  }, [demoLeaves]);

  const analytics = isDemoMode
    ? demoAnalytics
    : canUseLiveApi
      ? liveAnalytics
      : null;

  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveBalances.filter(
      (b) =>
        !q ||
        b.employee_name.toLowerCase().includes(q) ||
        b.employee_code.toLowerCase().includes(q) ||
        b.leave_type_name.toLowerCase().includes(q)
    );
  }, [liveBalances, search]);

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
      await phase11Service.submitLeaveApplication(authToken, {
        employee_id: empId,
        leave_type: leaveType,
        leave_type_config_id: leaveTypeConfigId || null,
        start_date: startDate,
        end_date: isHalfDay ? startDate : endDate,
        is_half_day: isHalfDay,
        half_day_session: isHalfDay ? halfDaySession : null,
        reason: reason.trim(),
      });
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

  function openNewLeaveType() {
    setEditingType(null);
    setLtCode("");
    setLtName("");
    setLtDesc("");
    setLtAnnual(12);
    setLtCarry(false);
    setLtMaxCarry(5);
    setLtPaid(true);
    setLtEnabled(true);
    setLtMinDays(0.5);
    setLtMaxDays(30);
    setLtReqDoc(false);
    setTypeModalOpen(true);
  }

  function openEditLeaveType(lt: LeaveTypeConfigRead) {
    setEditingType(lt);
    setLtCode(lt.code);
    setLtName(lt.name);
    setLtDesc(lt.description ?? "");
    setLtAnnual(lt.annual_allocation);
    setLtCarry(lt.carry_forward_enabled);
    setLtMaxCarry(lt.max_carry_forward_days);
    setLtPaid(lt.is_paid);
    setLtEnabled(lt.is_enabled);
    setLtMinDays(lt.min_duration_days);
    setLtMaxDays(lt.max_duration_days);
    setLtReqDoc(lt.requires_document);
    setTypeModalOpen(true);
  }

  async function saveLeaveType(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    setSaving(true);
    try {
      const payload = {
        code: ltCode.trim().toLowerCase(),
        name: ltName.trim(),
        description: ltDesc.trim() || null,
        annual_allocation: Number(ltAnnual),
        carry_forward_enabled: ltCarry,
        max_carry_forward_days: Number(ltMaxCarry),
        is_paid: ltPaid,
        is_enabled: ltEnabled,
        min_duration_days: Number(ltMinDays),
        max_duration_days: Number(ltMaxDays),
        requires_document: ltReqDoc,
      };
      if (editingType) {
        await phase11Service.updateLeaveType(authToken, editingType.id, payload);
        pushToast({ type: "success", title: "Leave type updated" });
      } else {
        await phase11Service.createLeaveType(authToken, payload);
        pushToast({ type: "success", title: "Leave type created" });
      }
      setTypeModalOpen(false);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save leave type",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function submitDecision() {
    if (!decisionTarget) return;
    const { leave, action } = decisionTarget;
    if (
      (action === "reject" || action === "request_info") &&
      adminComments.trim().length < 3
    ) {
      pushToast({
        type: "error",
        title:
          action === "reject"
            ? "Rejection reason is required"
            : "Provide information request message",
      });
      return;
    }
    setDeciding(true);
    try {
      if (isDemoMode) {
        const newStatus: LeaveApprovalStatus =
          action === "approve"
            ? "approved"
            : action === "reject"
              ? "rejected"
              : "info_requested";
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
              : action === "reject"
                ? "Leave rejected (Demo)"
                : "Additional information requested (Demo)",
        });
        setDecisionTarget(null);
        setAdminComments("");
        return;
      }

      if (!authToken) return;
      if (action === "approve") {
        await phase11Service.approveLeaveApplication(
          authToken,
          leave.id,
          adminComments
        );
        pushToast({
          type: "success",
          title: "Leave approved",
          message: "Attendance & leave balances updated.",
        });
      } else if (action === "reject") {
        await phase11Service.rejectLeaveApplication(
          authToken,
          leave.id,
          adminComments.trim()
        );
        pushToast({ type: "success", title: "Leave rejected" });
      } else {
        await phase11Service.requestInfoLeaveApplication(
          authToken,
          leave.id,
          adminComments.trim()
        );
        pushToast({ type: "success", title: "Information requested" });
      }
      setDecisionTarget(null);
      setAdminComments("");
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Decision failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeciding(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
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
          <p className="mt-1 text-sm text-[#776B63]">
            Review employee leave requests. Only approved leaves are reflected as
            On Leave in attendance calculations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === "types" && canUseLiveApi && !isDemoMode ? (
            <button
              type="button"
              onClick={openNewLeaveType}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Create Leave Type</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!isDemoMode && !canUseLiveApi}
              onClick={() => {
                setEmpId(employees[0]?.id ?? "");
                setReason("");
                setIsHalfDay(false);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Leave Request</span>
            </button>
          )}
        </div>
      </div>

      {/* 5 Leave KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Total Requests</span>
            <CalendarOff className="h-4 w-4 text-[#776B63]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#352C28]">
            {analytics?.total_requests ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Pending Approvals</span>
            <Clock className="h-4 w-4 text-[#A87A35]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#A87A35]">
            {analytics?.pending_approvals ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Approved Leaves</span>
            <CheckCircle2 className="h-4 w-4 text-[#54856D]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#54856D]">
            {analytics?.approved_leaves ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Rejected Leaves</span>
            <XCircle className="h-4 w-4 text-[#BB6666]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#BB6666]">
            {analytics?.rejected_leaves ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Currently On Leave</span>
            <Users className="h-4 w-4 text-[#B88B72]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#8A614A]">
            {analytics?.employees_currently_on_leave ?? 0}
          </div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E9DED2] pb-3 text-xs">
        {(
          [
            ["requests", "Leave Approvals & Requests"],
            ["types", "Leave Types Config"],
            ["balances", "Employee Leave Balances"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-md border px-3.5 py-2 font-medium transition-colors ${
              tab === k
                ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                : "border-[#E9DED2] bg-white text-[#776B63] hover:text-[#352C28]"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[#A87A35]" />
              <div>
                <div className="font-semibold text-[#352C28]">
                  Backend Connection or Sign-In Required
                </div>
                <p className="mt-1 text-[#776B63]">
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
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3 py-2 text-xs font-medium text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-[#C59653]/35 bg-[#C59653]/14 px-3 py-2 text-xs font-medium text-[#7A5722]"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {tab === "requests" ? (
        <div className="space-y-6">
          {/* Leave Statistics Charts */}
          {analytics ? (
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-4 text-xs">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-semibold text-[#352C28]">
                    Monthly Leave Trends
                  </span>
                  <Badge variant={isDemoMode ? "amber" : "emerald"}>
                    {isDemoMode ? "DEMO" : "LIVE"}
                  </Badge>
                </div>
                {analytics.monthly_trends.length === 0 ? (
                  <p className="text-[#352C28]0">No monthly leave data yet.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.monthly_trends.map((m) => (
                      <div key={m.month} className="space-y-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#352C28]">
                          <span>{m.month}</span>
                          <span>
                            {m.count} req · {m.days}d
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E8D9C7]/55">
                          <div
                            className="h-full rounded-full bg-[#C99591]"
                            style={{
                              width: `${Math.min(100, m.count * 20)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 text-xs">
                <div className="mb-3 font-semibold text-[#352C28]">
                  Department-Wise Distribution
                </div>
                {analytics.department_distribution.length === 0 ? (
                  <p className="text-[#352C28]0">No department data yet.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.department_distribution.map((d) => (
                      <div
                        key={d.department}
                        className="flex items-center justify-between rounded border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-1.5"
                      >
                        <span className="text-[#352C28]">{d.department}</span>
                        <span className="font-mono text-[#54856D]">
                          {d.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 text-xs">
                <div className="mb-3 font-semibold text-[#352C28]">
                  Leave Type Distribution
                </div>
                {analytics.type_distribution.length === 0 ? (
                  <p className="text-[#352C28]0">No type breakdown yet.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.type_distribution.map((t) => (
                      <div
                        key={t.leave_type}
                        className="flex items-center justify-between rounded border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-1.5"
                      >
                        <span className="capitalize text-[#352C28]">
                          {t.leave_type}
                        </span>
                        <span className="font-mono text-[#8C6429]">
                          {t.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          ) : null}

          <Card>
            <CardHeader
              title="Leave Approval Queue"
              subtitle="Approve, reject with mandatory reason, or request additional information."
            />

            <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E9DED2] bg-[#F5EFE6]/65 px-5 py-3 text-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#352C28]0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search employee..."
                  className="h-8.5 w-52 rounded-md border border-[#E9DED2] bg-white pl-8 pr-2.5 text-[#352C28]"
                />
              </div>

              <select
                aria-label="Filter by approval status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as LeaveApprovalStatus | "")
                }
                className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
              >
                <option value="">All Approval Statuses</option>
                <option value="pending">Pending</option>
                <option value="info_requested">Info Requested</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>

              <select
                aria-label="Filter by leave type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as LeaveType | "")}
                className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
              >
                <option value="">All Leave Types</option>
                <option value="casual">Casual Leave</option>
                <option value="sick">Sick Leave</option>
                <option value="earned">Earned Leave</option>
                <option value="paid">Paid Leave</option>
                <option value="unpaid">Unpaid Leave</option>
                <option value="emergency">Emergency Leave</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                    <th className="px-5 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Leave Type</th>
                    <th className="px-4 py-3 font-medium">Dates</th>
                    <th className="px-4 py-3 font-medium">Days</th>
                    <th className="px-4 py-3 font-medium">Request Date</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-[#352C28]0">
                        Loading leave requests...
                      </td>
                    </tr>
                  ) : leaves.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-[#352C28]0">
                        No leave requests match your filters.
                      </td>
                    </tr>
                  ) : (
                    leaves.map((lv) => (
                      <tr key={lv.id} className="hover:bg-[#E8D9C7]/55/50">
                        <td className="px-5 py-3">
                          <div className="font-medium text-[#352C28]">
                            {lv.employee_name}
                          </div>
                          <div className="font-mono text-[10px] text-[#352C28]0">
                            {lv.employee_code} · {lv.department_name}
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize text-[#352C28]">
                          {lv.leave_type_name || `${lv.leave_type} Leave`}
                          {lv.is_half_day ? (
                            <span className="ml-1.5 rounded bg-[#C99591]/15 px-1 py-0.5 text-[9px] text-[#8A614A]">
                              HALF ({lv.half_day_session || "half"})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#352C28]">
                          {lv.start_date} → {lv.end_date}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#352C28]">
                          {lv.number_of_days}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#776B63]">
                          {lv.request_date}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              lv.approval_status === "approved"
                                ? "emerald"
                                : lv.approval_status === "rejected"
                                  ? "rose"
                                  : lv.approval_status === "cancelled"
                                    ? "neutral"
                                    : "amber"
                            }
                            dot
                          >
                            {lv.approval_status.replace("_", " ")}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setInspectLeave(lv)}
                              className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                              title="View Leave Details & Audit History"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {lv.approval_status !== "approved" &&
                            lv.approval_status !== "cancelled" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminComments("");
                                  setDecisionTarget({
                                    leave: lv,
                                    action: "approve",
                                  });
                                }}
                                className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#54856D] hover:bg-[#E8D9C7]/55"
                                title="Approve Leave"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                            {lv.approval_status !== "rejected" &&
                            lv.approval_status !== "cancelled" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminComments("");
                                  setDecisionTarget({
                                    leave: lv,
                                    action: "reject",
                                  });
                                }}
                                className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666] hover:bg-[#E8D9C7]/55"
                                title="Reject Leave (Reason Required)"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                            {lv.approval_status === "pending" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminComments("");
                                  setDecisionTarget({
                                    leave: lv,
                                    action: "request_info",
                                  });
                                }}
                                className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#8C6429] hover:bg-[#E8D9C7]/55"
                                title="Request Additional Info"
                              >
                                <HelpCircle className="h-3.5 w-3.5" />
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
        </div>
      ) : tab === "types" ? (
        <Card>
          <CardHeader
            title="Leave Types Configuration"
            subtitle="Configure annual allocations, carry-forward limits, paid/unpaid flags, and duration constraints."
          />
          {isDemoMode ? (
            <div className="p-6 text-xs text-[#8C6429]">
              Leave type policy editing requires live PostgreSQL connection.
              Default types: Casual, Sick, Earned, Paid, Unpaid, Emergency,
              Other.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                    <th className="px-5 py-3 font-medium">Leave Type</th>
                    <th className="px-4 py-3 font-medium">Code</th>
                    <th className="px-4 py-3 font-medium">Annual Days</th>
                    <th className="px-4 py-3 font-medium">Carry Forward</th>
                    <th className="px-4 py-3 font-medium">Min / Max Days</th>
                    <th className="px-4 py-3 font-medium">Paid</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {liveLeaveTypes.map((lt) => (
                    <tr key={lt.id} className="hover:bg-[#E8D9C7]/55/50">
                      <td className="px-5 py-3 font-medium text-[#352C28]">
                        {lt.name}
                        {lt.requires_document ? (
                          <span className="ml-2 rounded bg-[#C59653]/14 px-1.5 py-0.5 text-[9px] text-[#8C6429]">
                            DOC REQ
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#776B63]">
                        {lt.code}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {lt.annual_allocation}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {lt.carry_forward_enabled
                          ? `Up to ${lt.max_carry_forward_days}d`
                          : "No"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#776B63]">
                        {lt.min_duration_days} – {lt.max_duration_days}d
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={lt.is_paid ? "emerald" : "neutral"}>
                          {lt.is_paid ? "Paid" : "Unpaid"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={lt.is_enabled ? "purple" : "neutral"}>
                          {lt.is_enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditLeaveType(lt)}
                          className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Employee Leave Balances"
            subtitle="Allocated, carried forward, used, pending, and remaining leave days per employee."
            action={
              <select
                value={balanceYear}
                onChange={(e) => setBalanceYear(Number(e.target.value))}
                className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
              >
                {[balanceYear - 1, balanceYear, balanceYear + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            }
          />
          {isDemoMode ? (
            <div className="p-6 text-xs text-[#8C6429]">
              Switch to PostgreSQL Live mode to inspect synchronized employee
              leave ledger balances.
            </div>
          ) : (
            <>
              <div className="border-b border-[#E9DED2] bg-[#F5EFE6]/65 px-5 py-3 text-xs">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter balances by employee or leave type..."
                  className="h-8.5 w-64 rounded-md border border-[#E9DED2] bg-white px-3 text-[#352C28]"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                      <th className="px-5 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 font-medium">Department</th>
                      <th className="px-4 py-3 font-medium">Leave Type</th>
                      <th className="px-4 py-3 font-medium">Allocated</th>
                      <th className="px-4 py-3 font-medium">Carried Fwd</th>
                      <th className="px-4 py-3 font-medium">Used</th>
                      <th className="px-4 py-3 font-medium">Pending</th>
                      <th className="px-5 py-3 font-medium">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9DED2]">
                    {filteredBalances.map((b) => (
                      <tr key={b.id} className="hover:bg-[#E8D9C7]/55/50">
                        <td className="px-5 py-3 font-medium text-[#352C28]">
                          {b.employee_name}{" "}
                          <span className="font-mono text-[10px] text-[#352C28]0">
                            ({b.employee_code})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#352C28]">
                          {b.department_name}
                        </td>
                        <td className="px-4 py-3 text-[#352C28]">
                          {b.leave_type_name}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#352C28]">
                          {b.allocated_days}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#776B63]">
                          {b.carried_forward_days}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#9E4949]">
                          {b.used_days}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#8C6429]">
                          {b.pending_days}
                        </td>
                        <td className="px-5 py-3 font-mono font-semibold text-[#54856D]">
                          {b.remaining_days}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      )}

      {/* New Leave Request Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#352C28]">
                Create Leave Request
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleCreateLeave(e)}
              className="space-y-4 p-5 text-xs"
            >
              <div>
                <label className="mb-1 block text-[#352C28]">Employee *</label>
                <select
                  required
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.full_name} ({e.employee_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#352C28]">Leave Type *</label>
                <select
                  value={leaveType}
                  onChange={(e) => {
                    const v = e.target.value as LeaveType;
                    setLeaveType(v);
                    const matched = liveLeaveTypes.find(
                      (t) => t.legacy_enum === v || t.code === v
                    );
                    setLeaveTypeConfigId(matched?.id ?? "");
                  }}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  <option value="casual">Casual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="earned">Earned Leave</option>
                  <option value="paid">Paid Leave</option>
                  <option value="unpaid">Unpaid Leave</option>
                  <option value="emergency">Emergency Leave</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={isHalfDay}
                    onChange={(e) => setIsHalfDay(e.target.checked)}
                    className="h-4 w-4 accent-[#C99591]"
                  />
                  <span>Half Day</span>
                </label>
                {isHalfDay ? (
                  <select
                    value={halfDaySession}
                    onChange={(e) =>
                      setHalfDaySession(
                        e.target.value as "first_half" | "second_half"
                      )
                    }
                    className="rounded border border-[#E9DED2] bg-white px-2.5 py-1 text-[#352C28]"
                  >
                    <option value="first_half">First Half</option>
                    <option value="second_half">Second Half</option>
                  </select>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">End Date *</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[#352C28]">Reason *</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-[#352C28]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-2 font-medium text-white"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] pb-3">
              <h3 className="text-sm font-semibold text-[#352C28]">
                Leave Details · {inspectLeave.employee_name}
              </h3>
              <button
                type="button"
                onClick={() => setInspectLeave(null)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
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
                ["Info Requested", inspectLeave.info_requested_message || "—"],
                ["Admin Comments", inspectLeave.admin_comments || "—"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-start justify-between gap-4 border-b border-[#E9DED2] pb-2"
                >
                  <span className="text-[#776B63]">{k}</span>
                  <span className="text-right capitalize text-[#352C28]">
                    {v}
                  </span>
                </div>
              ))}
              {inspectLeave.approvals && inspectLeave.approvals.length > 0 ? (
                <div className="pt-2">
                  <div className="mb-1.5 font-semibold text-[#352C28]">
                    Approval Audit History
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto">
                    {inspectLeave.approvals.map((ap) => (
                      <div
                        key={ap.id}
                        className="rounded border border-[#E9DED2] bg-[#FAF7F2] px-2.5 py-1.5"
                      >
                        <div className="flex justify-between">
                          <span className="font-medium capitalize text-[#352C28]">
                            {ap.action.replace("_", " ")} · {ap.actor_name}
                          </span>
                          <span className="font-mono text-[10px] text-[#352C28]0">
                            {new Date(ap.occurred_at).toLocaleString()}
                          </span>
                        </div>
                        {ap.comments ? (
                          <div className="mt-0.5 text-[#776B63]">
                            {ap.comments}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Leave Type Create/Edit Modal */}
      {typeModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] pb-3">
              <h3 className="text-sm font-semibold text-[#352C28]">
                {editingType ? "Edit Leave Type" : "Create Leave Type"}
              </h3>
              <button
                type="button"
                onClick={() => setTypeModalOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void saveLeaveType(e)}
              className="mt-4 space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#352C28]">Name *</label>
                  <input
                    type="text"
                    required
                    value={ltName}
                    onChange={(e) => setLtName(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Code *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingType)}
                    value={ltCode}
                    onChange={(e) => setLtCode(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 font-mono text-[#352C28] disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Annual Allocation (Days)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={ltAnnual}
                    onChange={(e) => setLtAnnual(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Max Carry Forward Days
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={ltMaxCarry}
                    onChange={(e) => setLtMaxCarry(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Min Duration Days
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    value={ltMinDays}
                    onChange={(e) => setLtMinDays(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Max Duration Days
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    value={ltMaxDays}
                    onChange={(e) => setLtMaxDays(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={ltCarry}
                    onChange={(e) => setLtCarry(e.target.checked)}
                    className="h-4 w-4 accent-[#C99591]"
                  />
                  <span>Allow Carry Forward</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={ltPaid}
                    onChange={(e) => setLtPaid(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <span>Paid Leave</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={ltReqDoc}
                    onChange={(e) => setLtReqDoc(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                  <span>Requires Document</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={ltEnabled}
                    onChange={(e) => setLtEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#C99591]"
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setTypeModalOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-1.5 font-medium text-white"
                >
                  {saving ? "Saving..." : "Save Leave Type"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Approve / Reject / Request Info Decision Modal */}
      {decisionTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <h3 className="text-sm font-semibold text-[#352C28]">
              {decisionTarget.action === "approve"
                ? "Approve Leave Request"
                : decisionTarget.action === "reject"
                  ? "Reject Leave Request"
                  : "Request Additional Information"}
            </h3>
            <p className="mt-1 text-[#776B63]">
              {decisionTarget.leave.employee_name} ·{" "}
              {decisionTarget.leave.start_date} to{" "}
              {decisionTarget.leave.end_date} (
              {decisionTarget.leave.number_of_days} day(s))
            </p>
            <div className="mt-4">
              <label className="mb-1 block text-[#352C28]">
                {decisionTarget.action === "reject"
                  ? "Rejection Reason *"
                  : decisionTarget.action === "request_info"
                    ? "Information Requested *"
                    : "Admin Comments"}
              </label>
              <textarea
                rows={3}
                value={adminComments}
                onChange={(e) => setAdminComments(e.target.value)}
                placeholder={
                  decisionTarget.action === "reject"
                    ? "Required reason for rejection..."
                    : decisionTarget.action === "request_info"
                      ? "Specify what clarification or document is needed..."
                      : "Optional note for employee & audit log..."
                }
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionTarget(null)}
                className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deciding}
                onClick={() => void submitDecision()}
                className={`rounded-md px-3.5 py-1.5 font-medium text-white ${
                  decisionTarget.action === "approve"
                    ? "bg-[#54856D] hover:bg-[#46705B]"
                    : decisionTarget.action === "reject"
                      ? "bg-[#BB6666] hover:bg-[#A65353]"
                      : "bg-amber-600 hover:bg-[#C59653]"
                }`}
              >
                {deciding
                  ? "Saving..."
                  : decisionTarget.action === "approve"
                    ? "Confirm Approval"
                    : decisionTarget.action === "reject"
                      ? "Confirm Rejection"
                      : "Send Request"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
