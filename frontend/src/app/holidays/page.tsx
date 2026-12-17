"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  KeyRound,
  List,
  Plus,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { attendanceApi } from "@/lib/attendance-service";
import { employeeApi } from "@/lib/employee-service";
import { phase11Service } from "@/lib/phase11-service";
import type {
  HolidayPayload,
  HolidayRead,
  HolidayType,
} from "@/types/attendance-management";
import type { DepartmentRead } from "@/types/employee-management";
import type { LeaveApplicationRead, WeeklyOffConfigRead } from "@/types/phase11";

const WEEKDAY_CODES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export default function HolidaysPage() {
  const {
    healthProbe,
    authToken,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoDepartments,
    demoHolidays,
    demoLeaves,
    setDemoHolidays,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const now = new Date();
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);

  const [liveHolidays, setLiveHolidays] = useState<HolidayRead[]>([]);
  const [liveWeeklyOffs, setLiveWeeklyOffs] = useState<WeeklyOffConfigRead[]>(
    []
  );
  const [liveApprovedLeaves, setLiveApprovedLeaves] = useState<
    LeaveApplicationRead[]
  >([]);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentRead[]>([]);
  const [loading, setLoading] = useState(false);

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HolidayRead | null>(null);
  const [name, setName] = useState("");
  const [holidayDate, setHolidayDate] = useState(
    now.toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState("");
  const [holidayType, setHolidayType] = useState<HolidayType>("public");
  const [departmentId, setDepartmentId] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<HolidayRead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [hols, depts, woffs, apLeaves] = await Promise.all([
        attendanceApi.listHolidays(authToken, year),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        phase11Service.listWeeklyOffs(authToken).catch(() => []),
        phase11Service
          .listLeaveApplications(authToken, "approved")
          .catch(() => []),
      ]);
      setLiveHolidays(hols);
      setLiveDepartments(depts.items);
      setLiveWeeklyOffs(woffs);
      setLiveApprovedLeaves(apLeaves);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load holidays",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, backendOnline, dbReady, year, pushToast]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLive();
    }
  }, [canUseLiveApi, isDemoMode, fetchLive]);

  const holidays = isDemoMode
    ? demoHolidays
    : canUseLiveApi
      ? liveHolidays
      : [];
  const departments = isDemoMode
    ? demoDepartments
    : canUseLiveApi
      ? liveDepartments
      : [];

  function openAdd() {
    setEditing(null);
    setName("");
    setHolidayDate(`${year}-${String(month).padStart(2, "0")}-15`);
    setDescription("");
    setHolidayType("public");
    setDepartmentId("");
    setModalOpen(true);
  }

  function openEdit(h: HolidayRead) {
    setEditing(h);
    setName(h.name);
    setHolidayDate(h.holiday_date);
    setDescription(h.description ?? "");
    setHolidayType(h.holiday_type);
    setDepartmentId(h.department_id ?? "");
    setModalOpen(true);
  }

  async function saveHoliday(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: HolidayPayload = {
        name: name.trim(),
        holiday_date: holidayDate,
        description: description.trim() || null,
        holiday_type: holidayType,
        department_id: departmentId || null,
      };
      if (isDemoMode) {
        const deptName =
          departments.find((d) => d.id === payload.department_id)?.name ??
          "All Departments";
        const ts = new Date().toISOString();
        if (editing) {
          setDemoHolidays((prev) =>
            prev.map((x) =>
              x.id === editing.id
                ? {
                    ...x,
                    ...payload,
                    description: payload.description ?? null,
                    department_id: payload.department_id ?? null,
                    department_name: deptName,
                    updated_at: ts,
                  }
                : x
            )
          );
          pushToast({ type: "success", title: "Holiday updated (Demo)" });
        } else {
          setDemoHolidays((prev) => [
            ...prev,
            {
              id: `demo-hol-${Date.now()}`,
              ...payload,
              description: payload.description ?? null,
              department_id: payload.department_id ?? null,
              department_name: deptName,
              applicable_employee_ids: null,
              created_at: ts,
              updated_at: ts,
              is_demo: true,
            },
          ]);
          pushToast({ type: "success", title: "Holiday added (Demo)" });
        }
        setModalOpen(false);
        return;
      }

      if (!authToken) return;
      if (editing) {
        await attendanceApi.updateHoliday(authToken, editing.id, payload);
        pushToast({ type: "success", title: "Holiday updated" });
      } else {
        await attendanceApi.createHoliday(authToken, payload);
        pushToast({ type: "success", title: "Holiday added" });
      }
      setModalOpen(false);
      await fetchLive();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save holiday",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (isDemoMode) {
        setDemoHolidays((prev) => prev.filter((x) => x.id !== deleteTarget.id));
        pushToast({ type: "success", title: "Holiday deleted (Demo)" });
        setDeleteTarget(null);
        return;
      }
      if (!authToken) return;
      await attendanceApi.deleteHoliday(authToken, deleteTarget.id);
      pushToast({ type: "success", title: "Holiday deleted" });
      setDeleteTarget(null);
      await fetchLive();
    } finally {
      setDeleting(false);
    }
  }

  const approvedLeaves = useMemo(
    () =>
      isDemoMode
        ? demoLeaves.filter((l) => l.approval_status === "approved")
        : canUseLiveApi
          ? liveApprovedLeaves
          : [],
    [isDemoMode, demoLeaves, canUseLiveApi, liveApprovedLeaves]
  );

  const orgWeeklyOffDays = useMemo(() => {
    const active = liveWeeklyOffs.filter((w) => w.is_active);
    if (active.length === 0) return new Set(["sat", "sun"]);
    const days = new Set<string>();
    for (const w of active) {
      for (const d of w.weekly_off_days) days.add(d.toLowerCase());
    }
    return days;
  }, [liveWeeklyOffs]);

  const monthDays = useMemo(() => {
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const prefix = `${year}-${String(month).padStart(2, "0")}`;
    return Array.from({ length: count }).map((_, i) => {
      const iso = `${prefix}-${String(i + 1).padStart(2, "0")}`;
      const dow = WEEKDAY_CODES[new Date(`${iso}T00:00:00Z`).getUTCDay()];
      const dayHols = holidays.filter((h) => h.holiday_date === iso);
      const isWeeklyOff = orgWeeklyOffDays.has(dow);
      const dayLeaves = approvedLeaves.filter(
        (l) => l.start_date <= iso && l.end_date >= iso
      );
      return {
        day: i + 1,
        iso,
        holidays: dayHols,
        isWeeklyOff,
        leaves: dayLeaves,
      };
    });
  }, [year, month, holidays, orgWeeklyOffDays, approvedLeaves]);

  const leadingEmpty = useMemo(() => {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return first === 0 ? 6 : first - 1;
  }, [year, month]);

  const monthTitle = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric", timeZone: "UTC" }
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Holiday Management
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
            Configure organization-wide, regional, and department-specific
            holidays respected by attendance calculations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-[#E9DED2] bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 font-medium ${
                viewMode === "list"
                  ? "bg-[#E6D8CA] text-[#352C28]"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 font-medium ${
                viewMode === "calendar"
                  ? "bg-[#E6D8CA] text-[#352C28]"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>Calendar</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!isDemoMode && !canUseLiveApi}
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Holiday</span>
          </button>
        </div>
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
                  manage holidays.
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

      {viewMode === "list" ? (
        <Card>
          <CardHeader
            title={`Holiday Schedule (${year})`}
            subtitle="Holidays automatically exempt applicable employees from absence penalties."
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-5 py-3 font-medium">Holiday Name</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Scope</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[#352C28]0">
                      Loading holidays...
                    </td>
                  </tr>
                ) : holidays.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[#352C28]0">
                      No holidays configured.
                    </td>
                  </tr>
                ) : (
                  holidays.map((hol) => (
                    <tr key={hol.id} className="hover:bg-[#E8D9C7]/55/50">
                      <td className="px-5 py-3.5 font-medium text-[#352C28]">
                        {hol.name}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[#352C28]">
                        {hol.holiday_date}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant="purple">{hol.holiday_type}</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-[#352C28]">
                        {hol.department_name || "All Departments"}
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-[#776B63]">
                        {hol.description || "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(hol)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                            title="Edit Holiday"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(hol)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666] hover:bg-[#E8D9C7]/55"
                            title="Delete Holiday"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title={monthTitle}
            subtitle="Monthly holiday, weekly off, and approved employee leave calendar."
            action={
              <div className="flex flex-wrap items-center gap-3">
                <div className="hidden items-center gap-2 text-[11px] sm:flex">
                  <span className="inline-flex items-center gap-1 text-[#8A614A]">
                    <span className="h-2 w-2 rounded-full bg-[#B88B72]" />
                    Holiday
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#776B63]">
                    <span className="h-2 w-2 rounded-full bg-[#A89789]" />
                    Weekly Off
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#3E6B55]">
                    <span className="h-2 w-2 rounded-full bg-[#54856D]" />
                    Approved Leave
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (month === 1) {
                        setYear((y) => y - 1);
                        setMonth(12);
                      } else setMonth((m) => m - 1);
                    }}
                    className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (month === 12) {
                        setYear((y) => y + 1);
                        setMonth(1);
                      } else setMonth((m) => m + 1);
                    }}
                    className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            }
          />
          <div className="p-5">
            <div className="mb-2 grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-[#352C28]0">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: leadingEmpty }).map((_, i) => (
                <div key={`e-${i}`} className="h-24 rounded bg-white/30" />
              ))}
              {monthDays.map((cell) => (
                <div
                  key={cell.iso}
                  className={`flex h-24 flex-col justify-between rounded-md border p-2 text-xs ${
                    cell.holidays.length > 0
                      ? "border-[#D5B9A9] bg-[#C99591]/12"
                      : cell.isWeeklyOff
                        ? "border-[#E9DED2] bg-[#F5EFE6]/50"
                        : "border-[#E9DED2] bg-[#F5EFE6]/75"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[#352C28]">{cell.day}</span>
                    {cell.isWeeklyOff ? (
                      <span className="rounded bg-[#E6D8CA] px-1 py-0.5 text-[9px] text-[#776B63]">
                        OFF
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-0.5 overflow-hidden">
                    {cell.holidays.map((h) => (
                      <div
                        key={h.id}
                        className="truncate rounded bg-[#C99591]/30 px-1 py-0.5 text-[10px] text-[#493A34]"
                        title={h.name}
                      >
                        {h.name}
                      </div>
                    ))}
                    {cell.leaves.slice(0, 2).map((lv) => (
                      <div
                        key={lv.id}
                        className="truncate rounded bg-[#54856D]/16 px-1 py-0.5 text-[10px] text-[#3E6B55]"
                        title={`${lv.employee_name} (${lv.leave_type})`}
                      >
                        {lv.employee_name.split(" ")[0]} · {lv.leave_type}
                      </div>
                    ))}
                    {cell.leaves.length > 2 ? (
                      <div className="text-[9px] text-[#776B63]">
                        +{cell.leaves.length - 2} more leave
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Add / Edit Holiday Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#352C28]">
                {editing ? "Edit Holiday" : "Add Holiday"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void saveHoliday(e)}
              className="space-y-4 p-5 text-xs"
            >
              <div>
                <label className="mb-1 block text-[#352C28]">
                  Holiday Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#352C28]">Date *</label>
                  <input
                    type="date"
                    required
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#352C28]">Type</label>
                  <select
                    value={holidayType}
                    onChange={(e) =>
                      setHolidayType(e.target.value as HolidayType)
                    }
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="public">Public Holiday</option>
                    <option value="company">Company Holiday</option>
                    <option value="regional">Regional Holiday</option>
                    <option value="optional">Optional Holiday</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#352C28]">
                  Applicable Department
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[#352C28]">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-[#352C28]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283]"
                >
                  {saving ? "Saving..." : "Save Holiday"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name ?? "Holiday"}?`}
        description="Removing this holiday will stop exempting employees on this date during future attendance recalculations."
        confirmLabel="Delete Holiday"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
