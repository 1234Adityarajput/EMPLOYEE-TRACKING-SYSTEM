"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Clock,
  Edit3,
  History,
  KeyRound,
  Moon,
  Plus,
  Power,
  Trash2,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { attendanceApi } from "@/lib/attendance-service";
import { employeeApi } from "@/lib/employee-service";
import { phase11Service } from "@/lib/phase11-service";
import type {
  ScheduleAssignmentRead,
  ShiftAssignmentRead,
  ShiftRead,
  ShiftType,
  WorkSchedulePayload,
  WorkScheduleRead,
} from "@/types/attendance-management";
import type {
  ShiftAssignmentRead11,
  ShiftRead11,
} from "@/types/phase11";
import type {
  DepartmentRead,
  EmployeeListItem,
} from "@/types/employee-management";

const ALL_WEEKDAYS = [
  ["mon", "Mon"],
  ["tue", "Tue"],
  ["wed", "Wed"],
  ["thu", "Thu"],
  ["fri", "Fri"],
  ["sat", "Sat"],
  ["sun", "Sun"],
] as const;

export default function SchedulesAndShiftsPage() {
  const {
    healthProbe,
    authToken,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoEmployees,
    demoDepartments,
    demoSchedules,
    setDemoSchedules,
    demoScheduleAssignments,
    setDemoScheduleAssignments,
    demoShifts,
    setDemoShifts,
    demoShiftAssignments,
    setDemoShiftAssignments,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<"schedules" | "shifts">("schedules");

  // Live states
  const [liveSchedules, setLiveSchedules] = useState<WorkScheduleRead[]>([]);
  const [liveSchedAssigns, setLiveSchedAssigns] = useState<
    ScheduleAssignmentRead[]
  >([]);
  const [liveShifts, setLiveShifts] = useState<ShiftRead11[]>([]);
  const [liveShiftAssigns, setLiveShiftAssigns] = useState<
    ShiftAssignmentRead11[]
  >([]);
  const [showShiftHistory, setShowShiftHistory] = useState(false);
  const [liveEmployees, setLiveEmployees] = useState<EmployeeListItem[]>([]);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentRead[]>([]);
  const [loading, setLoading] = useState(false);

  // Schedule Modal
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [editingSched, setEditingSched] = useState<WorkScheduleRead | null>(
    null
  );
  const [schedName, setSchedName] = useState("");
  const [workingDays, setWorkingDays] = useState<string[]>([
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
  ]);
  const [schedStart, setSchedStart] = useState("09:00");
  const [schedEnd, setSchedEnd] = useState("18:00");
  const [schedHours, setSchedHours] = useState(8);
  const [schedBreak, setSchedBreak] = useState(45);
  const [schedGrace, setSchedGrace] = useState(10);
  const [schedTz, setSchedTz] = useState("UTC");
  const [schedEffective, setSchedEffective] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [schedDeptId, setSchedDeptId] = useState("");
  const [schedActive, setSchedActive] = useState(true);

  // Shift Modal
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<
    (ShiftRead & Partial<ShiftRead11>) | null
  >(null);
  const [shiftName, setShiftName] = useState("");
  const [shiftCode, setShiftCode] = useState("");
  const [shiftType, setShiftType] = useState<ShiftType>("general");
  const [shiftFlexible, setShiftFlexible] = useState(false);
  const [shiftStart, setShiftStart] = useState("09:00");
  const [shiftEnd, setShiftEnd] = useState("18:00");
  const [shiftBreak, setShiftBreak] = useState(45);
  const [shiftGrace, setShiftGrace] = useState(10);
  const [shiftWeeklyOffs, setShiftWeeklyOffs] = useState<string[]>(["sat", "sun"]);
  const [shiftDeptId, setShiftDeptId] = useState("");
  const [shiftActive, setShiftActive] = useState(true);
  const [shiftTz, setShiftTz] = useState("UTC");

  // Assignment Modals
  const [assignSchedTarget, setAssignSchedTarget] =
    useState<WorkScheduleRead | null>(null);
  const [assignShiftTarget, setAssignShiftTarget] = useState<
    (ShiftRead & Partial<ShiftRead11>) | null
  >(null);
  const [assignShiftDeptTarget, setAssignShiftDeptTarget] = useState<
    (ShiftRead & Partial<ShiftRead11>) | null
  >(null);
  const [assignDeptModalSched, setAssignDeptModalSched] =
    useState<WorkScheduleRead | null>(null);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState("");
  const [assignEffectiveFrom, setAssignEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [assignEffectiveTo, setAssignEffectiveTo] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [s, sa, sh, sha, emps, depts] = await Promise.all([
        attendanceApi.listSchedules(authToken),
        attendanceApi.listScheduleAssignments(authToken),
        phase11Service.listShifts(authToken),
        phase11Service.listShiftAssignments(authToken, showShiftHistory),
        employeeApi.listEmployees(authToken, { page_size: 100 }),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
      ]);
      setLiveSchedules(s);
      setLiveSchedAssigns(sa);
      setLiveShifts(sh);
      setLiveShiftAssigns(sha);
      setLiveEmployees(emps.items);
      setLiveDepartments(depts.items);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load schedules",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, backendOnline, dbReady, showShiftHistory, pushToast]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLive();
    }
  }, [canUseLiveApi, isDemoMode, fetchLive]);

  const schedules = isDemoMode ? demoSchedules : canUseLiveApi ? liveSchedules : [];
  const schedAssignments = isDemoMode
    ? demoScheduleAssignments
    : canUseLiveApi
      ? liveSchedAssigns
      : [];
  const shifts: Array<ShiftRead & Partial<ShiftRead11>> = isDemoMode
    ? demoShifts
    : canUseLiveApi
      ? liveShifts
      : [];
  const shiftAssignments: Array<ShiftAssignmentRead & Partial<ShiftAssignmentRead11>> = isDemoMode
    ? demoShiftAssignments
    : canUseLiveApi
      ? liveShiftAssigns
      : [];
  const employees = isDemoMode ? demoEmployees : canUseLiveApi ? liveEmployees : [];
  const departments = isDemoMode
    ? demoDepartments
    : canUseLiveApi
      ? liveDepartments
      : [];

  function openNewSchedule() {
    setEditingSched(null);
    setSchedName("");
    setWorkingDays(["mon", "tue", "wed", "thu", "fri"]);
    setSchedStart("09:00");
    setSchedEnd("18:00");
    setSchedHours(8);
    setSchedBreak(45);
    setSchedGrace(10);
    setSchedTz("UTC");
    setSchedEffective(new Date().toISOString().slice(0, 10));
    setSchedDeptId("");
    setSchedActive(true);
    setSchedModalOpen(true);
  }

  function openEditSchedule(s: WorkScheduleRead) {
    setEditingSched(s);
    setSchedName(s.name);
    setWorkingDays(s.working_days);
    setSchedStart(s.start_time.slice(0, 5));
    setSchedEnd(s.end_time.slice(0, 5));
    setSchedHours(s.daily_working_hours);
    setSchedBreak(s.break_duration_minutes);
    setSchedGrace(s.grace_period_minutes);
    setSchedTz(s.timezone);
    setSchedEffective(s.effective_from);
    setSchedDeptId(s.department_id ?? "");
    setSchedActive(s.is_active);
    setSchedModalOpen(true);
  }

  async function saveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (workingDays.length === 0) {
      pushToast({ type: "error", title: "Select at least one working day" });
      return;
    }
    setSaving(true);
    try {
      const payload: WorkSchedulePayload = {
        name: schedName.trim(),
        working_days: workingDays,
        start_time: `${schedStart}:00`,
        end_time: `${schedEnd}:00`,
        daily_working_hours: Number(schedHours),
        break_duration_minutes: Number(schedBreak),
        grace_period_minutes: Number(schedGrace),
        timezone: schedTz,
        effective_from: schedEffective,
        is_active: schedActive,
        department_id: schedDeptId || null,
      };
      if (isDemoMode) {
        const deptName =
          departments.find((d) => d.id === payload.department_id)?.name ?? null;
        const now = new Date().toISOString();
        if (editingSched) {
          setDemoSchedules((prev) =>
            prev.map((x) =>
              x.id === editingSched.id
                ? { ...x, ...payload, department_name: deptName, updated_at: now }
                : x
            )
          );
          pushToast({ type: "success", title: "Schedule updated (Demo)" });
        } else {
          setDemoSchedules((prev) => [
            {
              id: `demo-sched-${Date.now()}`,
              ...payload,
              department_id: payload.department_id ?? null,
              department_name: deptName,
              assigned_employees_count: 0,
              created_at: now,
              updated_at: now,
              is_demo: true,
            },
            ...prev,
          ]);
          pushToast({ type: "success", title: "Schedule created (Demo)" });
        }
        setSchedModalOpen(false);
        return;
      }

      if (!authToken) return;
      if (editingSched) {
        await attendanceApi.updateSchedule(authToken, editingSched.id, payload);
        pushToast({ type: "success", title: "Work schedule updated" });
      } else {
        await attendanceApi.createSchedule(authToken, payload);
        pushToast({ type: "success", title: "Work schedule created" });
      }
      setSchedModalOpen(false);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save schedule",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function toggleSchedule(s: WorkScheduleRead) {
    if (isDemoMode) {
      setDemoSchedules((prev) =>
        prev.map((x) => (x.id === s.id ? { ...x, is_active: !x.is_active } : x))
      );
      pushToast({ type: "success", title: "Schedule status updated (Demo)" });
      return;
    }
    if (!authToken) return;
    await attendanceApi.toggleScheduleActive(authToken, s.id);
    pushToast({ type: "success", title: "Schedule status updated" });
    await fetchLive();
  }

  async function handleAssignScheduleEmployees() {
    if (!assignSchedTarget || selectedEmpIds.length === 0) return;
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (isDemoMode) {
        const newAssigns: ScheduleAssignmentRead[] = selectedEmpIds.map(
          (eid) => {
            const emp = employees.find((e) => e.id === eid)!;
            return {
              id: `demo-sa-${Date.now()}-${eid}`,
              employee_id: emp.id,
              employee_name: emp.full_name,
              employee_code: emp.employee_code,
              department_name: emp.department_name,
              work_schedule_id: assignSchedTarget.id,
              schedule_name: assignSchedTarget.name,
              effective_from: today,
              effective_to: null,
              is_active: true,
            };
          }
        );
        setDemoScheduleAssignments((prev) => [
          ...newAssigns,
          ...prev.filter((a) => !selectedEmpIds.includes(a.employee_id)),
        ]);
        pushToast({
          type: "success",
          title: `Assigned ${selectedEmpIds.length} employee(s) (Demo)`,
        });
        setAssignSchedTarget(null);
        setSelectedEmpIds([]);
        return;
      }

      if (!authToken) return;
      await attendanceApi.assignScheduleToEmployees(
        authToken,
        assignSchedTarget.id,
        { employee_ids: selectedEmpIds, effective_from: today }
      );
      pushToast({ type: "success", title: "Schedule assigned to employees" });
      setAssignSchedTarget(null);
      setSelectedEmpIds([]);
      await fetchLive();
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignScheduleDepartment() {
    if (!assignDeptModalSched || !selectedDeptId) return;
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (isDemoMode) {
        const dept = departments.find((d) => d.id === selectedDeptId);
        setDemoSchedules((prev) =>
          prev.map((s) =>
            s.id === assignDeptModalSched.id
              ? {
                  ...s,
                  department_id: selectedDeptId,
                  department_name: dept?.name ?? null,
                }
              : s
          )
        );
        pushToast({
          type: "success",
          title: "Schedule assigned to department (Demo)",
        });
        setAssignDeptModalSched(null);
        return;
      }

      if (!authToken) return;
      await attendanceApi.assignScheduleToDepartment(
        authToken,
        assignDeptModalSched.id,
        {
          department_id: selectedDeptId,
          effective_from: today,
          apply_to_existing_employees: true,
        }
      );
      pushToast({ type: "success", title: "Department schedule updated" });
      setAssignDeptModalSched(null);
      await fetchLive();
    } finally {
      setSaving(false);
    }
  }

  // Shift Handlers
  function openNewShift() {
    setEditingShift(null);
    setShiftName("");
    setShiftCode("");
    setShiftType("general");
    setShiftFlexible(false);
    setShiftStart("09:00");
    setShiftEnd("18:00");
    setShiftBreak(45);
    setShiftGrace(10);
    setShiftWeeklyOffs(["sat", "sun"]);
    setShiftDeptId("");
    setShiftActive(true);
    setShiftTz("UTC");
    setShiftModalOpen(true);
  }

  function openEditShift(sh: ShiftRead & Partial<ShiftRead11>) {
    setEditingShift(sh);
    setShiftName(sh.name);
    setShiftCode(sh.shift_code ?? "");
    setShiftType(sh.shift_type);
    setShiftFlexible(Boolean(sh.is_flexible || sh.shift_type === "flexible"));
    setShiftStart(sh.start_time.slice(0, 5));
    setShiftEnd(sh.end_time.slice(0, 5));
    setShiftBreak(sh.break_duration_minutes);
    setShiftGrace(sh.grace_period_minutes);
    setShiftWeeklyOffs(sh.weekly_off_days ?? ["sat", "sun"]);
    setShiftDeptId(sh.department_id ?? "");
    setShiftActive(sh.is_active);
    setShiftTz(sh.timezone);
    setShiftModalOpen(true);
  }

  async function saveShift(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const isFlex = shiftFlexible || shiftType === "flexible";
      const isOvernight = !isFlex && shiftEnd <= shiftStart;
      const payload = {
        name: shiftName.trim(),
        shift_code: shiftCode.trim() || null,
        shift_type: shiftType,
        start_time: `${shiftStart}:00`,
        end_time: `${shiftEnd}:00`,
        is_overnight: isOvernight,
        is_flexible: isFlex,
        break_duration_minutes: Number(shiftBreak),
        grace_period_minutes: Number(shiftGrace),
        weekly_off_days: shiftWeeklyOffs,
        department_id: shiftDeptId || null,
        timezone: shiftTz,
        is_active: shiftActive,
      };
      if (isDemoMode) {
        const now = new Date().toISOString();
        if (editingShift) {
          setDemoShifts((prev) =>
            prev.map((x) =>
              x.id === editingShift.id
                ? { ...x, ...payload, is_overnight: isOvernight, updated_at: now }
                : x
            )
          );
          pushToast({ type: "success", title: "Shift updated (Demo)" });
        } else {
          setDemoShifts((prev) => [
            {
              id: `demo-shift-${Date.now()}`,
              ...payload,
              is_overnight: isOvernight,
              assigned_employees_count: 0,
              created_at: now,
              updated_at: now,
              is_demo: true,
            },
            ...prev,
          ]);
          pushToast({ type: "success", title: "Shift created (Demo)" });
        }
        setShiftModalOpen(false);
        return;
      }

      if (!authToken) return;
      if (editingShift) {
        await phase11Service.updateShift(authToken, editingShift.id, payload);
        pushToast({ type: "success", title: "Shift updated" });
      } else {
        await phase11Service.createShift(authToken, payload);
        pushToast({ type: "success", title: "Shift created" });
      }
      setShiftModalOpen(false);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save shift",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteShift(sh: ShiftRead & Partial<ShiftRead11>) {
    if (isDemoMode) {
      setDemoShifts((prev) => prev.filter((x) => x.id !== sh.id));
      pushToast({ type: "success", title: "Shift deleted (Demo)" });
      return;
    }
    if (!authToken) return;
    try {
      await phase11Service.deleteShift(authToken, sh.id);
      pushToast({ type: "success", title: "Unused shift deleted" });
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Cannot delete shift",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function handleAssignShiftEmployees() {
    if (!assignShiftTarget || selectedEmpIds.length === 0) return;
    setSaving(true);
    try {
      const effFrom = assignEffectiveFrom || new Date().toISOString().slice(0, 10);
      if (isDemoMode) {
        const newRows: ShiftAssignmentRead[] = selectedEmpIds.map((eid) => {
          const emp = employees.find((e) => e.id === eid)!;
          return {
            id: `demo-shf-${Date.now()}-${eid}`,
            employee_id: emp.id,
            employee_name: emp.full_name,
            employee_code: emp.employee_code,
            department_name: emp.department_name,
            shift_id: assignShiftTarget.id,
            shift_name: assignShiftTarget.name,
            shift_type: assignShiftTarget.shift_type,
            is_overnight: assignShiftTarget.is_overnight,
            effective_from: effFrom,
            effective_to: assignEffectiveTo || null,
            is_active: true,
          };
        });
        setDemoShiftAssignments((prev) => [
          ...newRows,
          ...prev.filter((a) => !selectedEmpIds.includes(a.employee_id)),
        ]);
        pushToast({
          type: "success",
          title: `Shift assigned to ${selectedEmpIds.length} employee(s) (Demo)`,
        });
        setAssignShiftTarget(null);
        setSelectedEmpIds([]);
        return;
      }

      if (!authToken) return;
      await phase11Service.assignShift(authToken, {
        shift_id: assignShiftTarget.id,
        employee_ids: selectedEmpIds,
        effective_from: effFrom,
        effective_to: assignEffectiveTo || null,
        notes: assignNotes.trim() || null,
      });
      pushToast({ type: "success", title: "Shift assignments updated" });
      setAssignShiftTarget(null);
      setSelectedEmpIds([]);
      setAssignEffectiveTo("");
      setAssignNotes("");
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Shift assignment failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignShiftDepartment() {
    if (!assignShiftDeptTarget || !selectedDeptId || !authToken) return;
    setSaving(true);
    try {
      await phase11Service.assignShift(authToken, {
        shift_id: assignShiftDeptTarget.id,
        department_id: selectedDeptId,
        effective_from:
          assignEffectiveFrom || new Date().toISOString().slice(0, 10),
        effective_to: assignEffectiveTo || null,
        notes: assignNotes.trim() || null,
      });
      pushToast({ type: "success", title: "Shift assigned to department" });
      setAssignShiftDeptTarget(null);
      setAssignEffectiveTo("");
      setAssignNotes("");
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Department shift assignment failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Work Schedules & Shifts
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
            Configure team work schedules, grace periods, and overnight shifts
            crossing midnight.
          </p>
        </div>

        <button
          type="button"
          disabled={!isDemoMode && !canUseLiveApi}
          onClick={tab === "schedules" ? openNewSchedule : openNewShift}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>
            {tab === "schedules" ? "Create Work Schedule" : "Create Shift"}
          </span>
        </button>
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
                  manage schedules and shifts.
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

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E9DED2]">
        <button
          type="button"
          onClick={() => setTab("schedules")}
          className={`border-b-2 px-4 py-2.5 text-xs font-medium ${
            tab === "schedules"
              ? "border-[#C99591] text-[#352C28]"
              : "border-transparent text-[#776B63] hover:text-[#352C28]"
          }`}
        >
          Work Schedules ({schedules.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("shifts")}
          className={`border-b-2 px-4 py-2.5 text-xs font-medium ${
            tab === "shifts"
              ? "border-[#C99591] text-[#352C28]"
              : "border-transparent text-[#776B63] hover:text-[#352C28]"
          }`}
        >
          Shift Management ({shifts.length})
        </button>
      </div>

      {tab === "schedules" ? (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {loading ? (
              <Card className="p-6 text-xs text-[#352C28]0">
                Loading work schedules...
              </Card>
            ) : schedules.length === 0 ? (
              <Card className="p-6 text-xs text-[#352C28]0">
                No work schedules configured.
              </Card>
            ) : (
              schedules.map((sched) => (
                <Card key={sched.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-[#B88B72]" />
                        <h2 className="text-sm font-semibold text-[#352C28]">
                          {sched.name}
                        </h2>
                        <Badge
                          variant={sched.is_active ? "emerald" : "neutral"}
                          dot
                        >
                          {sched.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[#776B63]">
                        {sched.department_name
                          ? `Department: ${sched.department_name}`
                          : "Organization-wide / Custom"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditSchedule(sched)}
                        className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                        title="Edit Schedule"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleSchedule(sched)}
                        className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                        title={
                          sched.is_active
                            ? "Deactivate Schedule"
                            : "Activate Schedule"
                        }
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded border border-[#E9DED2] bg-[#F5EFE6]/75 p-2.5">
                      <div className="text-[11px] text-[#352C28]0">Hours</div>
                      <div className="font-mono text-[#352C28]">
                        {sched.start_time.slice(0, 5)} –{" "}
                        {sched.end_time.slice(0, 5)} ({sched.daily_working_hours}h)
                      </div>
                    </div>
                    <div className="rounded border border-[#E9DED2] bg-[#F5EFE6]/75 p-2.5">
                      <div className="text-[11px] text-[#352C28]0">
                        Break / Grace
                      </div>
                      <div className="font-mono text-[#352C28]">
                        {sched.break_duration_minutes}m ·{" "}
                        {sched.grace_period_minutes}m grace
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {sched.working_days.map((d) => (
                        <span
                          key={d}
                          className="rounded bg-[#E8D9C7]/55 px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#352C28]"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                    <span className="font-mono text-[11px] text-[#352C28]0">
                      {sched.timezone} · Eff. {sched.effective_from}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E9DED2] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmpIds([]);
                        setAssignSchedTarget(sched);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                    >
                      <Users className="h-3.5 w-3.5 text-[#B88B72]" />
                      <span>Assign Employees</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDeptId(departments[0]?.id ?? "");
                        setAssignDeptModalSched(sched);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                    >
                      <Building2 className="h-3.5 w-3.5 text-[#54856D]" />
                      <span>Assign Department</span>
                    </button>
                  </div>
                </Card>
              ))
            )}
          </div>

          <Card>
            <CardHeader
              title="Active Employee Schedule Assignments"
              subtitle="Current effective work schedules assigned to employees."
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                    <th className="px-5 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Schedule</th>
                    <th className="px-5 py-3 font-medium">Effective From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {schedAssignments.map((a) => (
                    <tr key={a.id}>
                      <td className="px-5 py-3 font-medium text-[#352C28]">
                        {a.employee_name}{" "}
                        <span className="font-mono text-[10px] text-[#352C28]0">
                          ({a.employee_code})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#352C28]">
                        {a.department_name}
                      </td>
                      <td className="px-4 py-3 text-[#8A614A]">
                        {a.schedule_name}
                      </td>
                      <td className="px-5 py-3 font-mono text-[#776B63]">
                        {a.effective_from}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {shifts.map((sh) => (
              <Card key={sh.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-[#352C28]">
                        {sh.name}
                      </h2>
                      {sh.shift_code ? (
                        <Badge variant="neutral">{sh.shift_code}</Badge>
                      ) : null}
                      <Badge variant="purple">{sh.shift_type}</Badge>
                      {sh.is_flexible || sh.shift_type === "flexible" ? (
                        <Badge variant="emerald">Flexible</Badge>
                      ) : null}
                      {sh.is_overnight ? (
                        <Badge variant="amber">
                          <Moon className="h-3 w-3" />
                          <span>Overnight (Crosses Midnight)</span>
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#776B63]">
                      {sh.start_time.slice(0, 5)} → {sh.end_time.slice(0, 5)} ·{" "}
                      {sh.timezone} · {sh.grace_period_minutes}m grace ·{" "}
                      {sh.assigned_employees_count} assigned
                    </p>
                    <p className="mt-1 text-[11px] text-[#352C28]0">
                      Dept: {sh.department_name || "All Departments"} · Off:{" "}
                      {(sh.weekly_off_days && sh.weekly_off_days.length > 0
                        ? sh.weekly_off_days
                        : ["sat", "sun"]
                      )
                        .map((d) => d.toUpperCase())
                        .join(", ")}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditShift(sh)}
                      className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                      title="Edit Shift"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteShift(sh)}
                      className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666] hover:bg-[#A65353]/10"
                      title="Delete Unused Shift"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E9DED2] pt-3 text-xs">
                  <span className="text-[#352C28]0">
                    Break: {sh.break_duration_minutes}m · Status:{" "}
                    {sh.is_active ? "Active" : "Inactive"}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmpIds([]);
                        setAssignEffectiveFrom(
                          new Date().toISOString().slice(0, 10)
                        );
                        setAssignEffectiveTo("");
                        setAssignNotes("");
                        setAssignShiftTarget(sh);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                    >
                      <Users className="h-3.5 w-3.5 text-[#B88B72]" />
                      <span>Bulk Assign</span>
                    </button>
                    {!isDemoMode ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDeptId(departments[0]?.id ?? "");
                          setAssignEffectiveFrom(
                            new Date().toISOString().slice(0, 10)
                          );
                          setAssignEffectiveTo("");
                          setAssignNotes("");
                          setAssignShiftDeptTarget(sh);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                      >
                        <Building2 className="h-3.5 w-3.5 text-[#54856D]" />
                        <span>Dept Assign</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader
              title={
                showShiftHistory
                  ? "Shift Assignment History"
                  : "Active Shift Assignments"
              }
              subtitle="Current & scheduled shift assignments without overwriting historical attendance."
              action={
                !isDemoMode ? (
                  <button
                    type="button"
                    onClick={() => setShowShiftHistory((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${
                      showShiftHistory
                        ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                        : "border-[#E9DED2] bg-white text-[#352C28] hover:bg-[#E8D9C7]/55"
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>
                      {showShiftHistory ? "Showing All History" : "Show History"}
                    </span>
                  </button>
                ) : undefined
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                    <th className="px-5 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Shift</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Effective From</th>
                    <th className="px-4 py-3 font-medium">Effective Until</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {shiftAssignments.map((a) => (
                    <tr key={a.id}>
                      <td className="px-5 py-3 font-medium text-[#352C28]">
                        {a.employee_name}{" "}
                        <span className="font-mono text-[10px] text-[#352C28]0">
                          ({a.employee_code})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#352C28]">
                        {a.department_name}
                      </td>
                      <td className="px-4 py-3 text-[#352C28]">
                        {a.shift_name}{" "}
                        {a.shift_code ? (
                          <span className="font-mono text-[10px] text-[#352C28]0">
                            [{a.shift_code}]
                          </span>
                        ) : null}{" "}
                        {a.is_overnight ? (
                          <Badge variant="amber">Overnight</Badge>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 capitalize text-[#776B63]">
                        {a.shift_type}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#776B63]">
                        {a.effective_from}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]0">
                        {a.effective_to || "Ongoing"}
                      </td>
                      <td className="px-5 py-3">
                        <Badge variant={a.is_active ? "emerald" : "neutral"}>
                          {a.is_active ? "Active" : "Historical"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Schedule Create/Edit Modal */}
      {schedModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#352C28]">
                {editingSched ? "Edit Work Schedule" : "Create Work Schedule"}
              </h3>
              <button
                type="button"
                onClick={() => setSchedModalOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void saveSchedule(e)}
              className="space-y-4 p-5 text-xs"
            >
              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Schedule Name *
                </label>
                <input
                  type="text"
                  required
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-[#352C28]">
                  Working Days *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map(([code, lbl]) => {
                    const active = workingDays.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() =>
                          setWorkingDays((prev) =>
                            active
                              ? prev.filter((d) => d !== code)
                              : [...prev, code]
                          )
                        }
                        className={`rounded border px-2.5 py-1 font-medium ${
                          active
                            ? "border-[#D5B9A9] bg-[#C99591]/18 text-[#493A34]"
                            : "border-[#E9DED2] bg-white text-[#776B63]"
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#352C28]">Start Time</label>
                  <input
                    type="time"
                    required
                    value={schedStart}
                    onChange={(e) => setSchedStart(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">End Time</label>
                  <input
                    type="time"
                    required
                    value={schedEnd}
                    onChange={(e) => setSchedEnd(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Daily Working Hours
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    max={16}
                    value={schedHours}
                    onChange={(e) => setSchedHours(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Break Duration (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={schedBreak}
                    onChange={(e) => setSchedBreak(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Grace Period (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={schedGrace}
                    onChange={(e) => setSchedGrace(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Time Zone</label>
                  <input
                    type="text"
                    value={schedTz}
                    onChange={(e) => setSchedTz(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Effective From
                  </label>
                  <input
                    type="date"
                    required
                    value={schedEffective}
                    onChange={(e) => setSchedEffective(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Department (Optional)
                  </label>
                  <select
                    value={schedDeptId}
                    onChange={(e) => setSchedDeptId(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="">All / Custom</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSchedModalOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-[#352C28]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283]"
                >
                  {saving ? "Saving..." : "Save Schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Shift Create/Edit Modal */}
      {shiftModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#352C28]">
                {editingShift ? "Edit Shift" : "Create Shift"}
              </h3>
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void saveShift(e)}
              className="max-h-[82vh] space-y-4 overflow-y-auto p-5 text-xs"
            >
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block text-[#352C28]">
                    Shift Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={shiftName}
                    onChange={(e) => setShiftName(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Shift Code</label>
                  <input
                    type="text"
                    value={shiftCode}
                    onChange={(e) => setShiftCode(e.target.value)}
                    placeholder="GEN-01"
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 font-mono text-[#352C28]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#352C28]">Shift Type</label>
                  <select
                    value={shiftType}
                    onChange={(e) => {
                      const val = e.target.value as ShiftType;
                      setShiftType(val);
                      if (val === "flexible") setShiftFlexible(true);
                    }}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="general">General Shift</option>
                    <option value="morning">Morning Shift</option>
                    <option value="evening">Evening Shift</option>
                    <option value="night">Night Shift</option>
                    <option value="flexible">Flexible Shift</option>
                    <option value="custom">Custom Shift</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Time Zone</label>
                  <input
                    type="text"
                    value={shiftTz}
                    onChange={(e) => setShiftTz(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Start Time</label>
                  <input
                    type="time"
                    required
                    value={shiftStart}
                    onChange={(e) => setShiftStart(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">End Time</label>
                  <input
                    type="time"
                    required
                    value={shiftEnd}
                    onChange={(e) => setShiftEnd(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Break (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={shiftBreak}
                    onChange={(e) => setShiftBreak(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Grace (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={shiftGrace}
                    onChange={(e) => setShiftGrace(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#352C28]">
                  Applicable Department
                </label>
                <select
                  value={shiftDeptId}
                  onChange={(e) => setShiftDeptId(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  <option value="">Organization-Wide</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-[#352C28]">
                  Weekly Off Days
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map(([code, lbl]) => {
                    const active = shiftWeeklyOffs.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() =>
                          setShiftWeeklyOffs((prev) =>
                            active
                              ? prev.filter((d) => d !== code)
                              : [...prev, code]
                          )
                        }
                        className={`rounded border px-2 py-1 font-medium ${
                          active
                            ? "border-amber-500/50 bg-[#C59653]/16 text-[#7A5722]"
                            : "border-[#E9DED2] bg-white text-[#776B63]"
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={shiftFlexible || shiftType === "flexible"}
                    onChange={(e) => setShiftFlexible(e.target.checked)}
                    className="h-4 w-4 accent-[#C99591]"
                  />
                  <span>Flexible Start/End (Duration-Based)</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[#352C28]">
                  <input
                    type="checkbox"
                    checked={shiftActive}
                    onChange={(e) => setShiftActive(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <span>Shift Active</span>
                </label>
              </div>

              {!(shiftFlexible || shiftType === "flexible") &&
              shiftEnd <= shiftStart ? (
                <div className="rounded border border-[#C59653]/30 bg-[#C59653]/10 px-3 py-2 text-[#7A5722]">
                  Overnight shift detected: end time crosses midnight into the
                  following day.
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShiftModalOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-[#352C28]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283]"
                >
                  {saving ? "Saving..." : "Save Shift"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Assign Schedule / Shift to Employees Modal */}
      {assignSchedTarget || assignShiftTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#352C28]">
                Assign{" "}
                {assignSchedTarget
                  ? assignSchedTarget.name
                  : assignShiftTarget?.name}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAssignSchedTarget(null);
                  setAssignShiftTarget(null);
                }}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto p-5 text-xs">
              {assignShiftTarget ? (
                <div className="mb-3 space-y-2 rounded border border-[#E9DED2] bg-white p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#776B63]">
                        Effective From *
                      </label>
                      <input
                        type="date"
                        value={assignEffectiveFrom}
                        onChange={(e) => setAssignEffectiveFrom(e.target.value)}
                        className="w-full rounded border border-[#E9DED2] bg-white px-2 py-1 text-[#352C28]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#776B63]">
                        Effective Until (Optional)
                      </label>
                      <input
                        type="date"
                        value={assignEffectiveTo}
                        onChange={(e) => setAssignEffectiveTo(e.target.value)}
                        className="w-full rounded border border-[#E9DED2] bg-white px-2 py-1 text-[#352C28]"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="Schedule change notes (optional)"
                    value={assignNotes}
                    onChange={(e) => setAssignNotes(e.target.value)}
                    className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28]"
                  />
                </div>
              ) : null}
              {employees.map((emp) => {
                const checked = selectedEmpIds.includes(emp.id);
                return (
                  <label
                    key={emp.id}
                    className="flex cursor-pointer items-center justify-between rounded border border-[#E9DED2] bg-[#FAF7F2] px-3 py-2"
                  >
                    <div>
                      <span className="font-medium text-[#352C28]">
                        {emp.full_name}
                      </span>{" "}
                      <span className="text-[#352C28]0">
                        ({emp.department_name})
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedEmpIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== emp.id)
                            : [...prev, emp.id]
                        )
                      }
                      className="h-4 w-4 accent-[#C99591]"
                    />
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E9DED2] px-5 py-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setAssignSchedTarget(null);
                  setAssignShiftTarget(null);
                }}
                className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || selectedEmpIds.length === 0}
                onClick={() =>
                  void (assignSchedTarget
                    ? handleAssignScheduleEmployees()
                    : handleAssignShiftEmployees())
                }
                className="rounded-md bg-[#C99591] px-3.5 py-1.5 font-medium text-white disabled:opacity-40"
              >
                Assign ({selectedEmpIds.length})
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Assign Shift to Department Modal */}
      {assignShiftDeptTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <h3 className="text-sm font-semibold text-[#352C28]">
              Assign {assignShiftDeptTarget.name} to Department
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[#352C28]">Department</label>
                <select
                  value={selectedDeptId}
                  onChange={(e) => setSelectedDeptId(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Effective From
                  </label>
                  <input
                    type="date"
                    value={assignEffectiveFrom}
                    onChange={(e) => setAssignEffectiveFrom(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">
                    Effective Until
                  </label>
                  <input
                    type="date"
                    value={assignEffectiveTo}
                    onChange={(e) => setAssignEffectiveTo(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[#352C28]">Notes</label>
                <input
                  type="text"
                  value={assignNotes}
                  onChange={(e) => setAssignNotes(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignShiftDeptTarget(null)}
                className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !selectedDeptId}
                onClick={() => void handleAssignShiftDepartment()}
                className="rounded-md bg-[#C99591] px-3.5 py-1.5 font-medium text-white"
              >
                {saving ? "Assigning..." : "Assign Department"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Assign Schedule to Department Modal */}
      {assignDeptModalSched ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <h3 className="text-sm font-semibold text-[#352C28]">
              Assign {assignDeptModalSched.name} to Department
            </h3>
            <div className="mt-4">
              <label className="mb-1 block text-[#352C28]">Department</label>
              <select
                value={selectedDeptId}
                onChange={(e) => setSelectedDeptId(e.target.value)}
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignDeptModalSched(null)}
                className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !selectedDeptId}
                onClick={() => void handleAssignScheduleDepartment()}
                className="rounded-md bg-[#C99591] px-3.5 py-1.5 font-medium text-white"
              >
                Assign Department
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
