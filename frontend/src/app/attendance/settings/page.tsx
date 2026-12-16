"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import { phase11Service } from "@/lib/phase11-service";
import type { DepartmentRead } from "@/types/employee-management";
import type {
  AttendancePolicyRead,
  ShiftRead11,
  WeeklyOffConfigRead,
} from "@/types/phase11";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export default function AttendanceSettingsPage() {
  const { authToken, currentUser, isDemoMode, openAuthModal } =
    useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);
  const isAdmin = currentUser?.role === "admin";

  const [policies, setPolicies] = useState<AttendancePolicyRead[]>([]);
  const [weeklyOffs, setWeeklyOffs] = useState<WeeklyOffConfigRead[]>([]);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [shifts, setShifts] = useState<ShiftRead11[]>([]);
  const [loading, setLoading] = useState(false);

  // New Policy state
  const [pName, setPName] = useState("Standard Attendance Policy");
  const [pDept, setPDept] = useState("");
  const [pShift, setPShift] = useState("");
  const [pStdHours, setPStdHours] = useState(8);
  const [pGrace, setPGrace] = useState(10);
  const [pHalfDay, setPHalfDay] = useState(4.5);
  const [pEarlyLogout, setPEarlyLogout] = useState(15);
  const [pOvertimeThreshold, setPOvertimeThreshold] = useState(8.5);
  const [pMinPresent, setPMinPresent] = useState(6);
  const [pCalcMethod, setPCalcMethod] = useState<"tracked_session_time" | "active_time">("tracked_session_time");
  const [pMissingLogout, setPMissingLogout] = useState<"pending_verification" | "cap_at_shift_end" | "mark_half_day">("pending_verification");
  const [pHolidayHandling, setPHolidayHandling] = useState<"exclude_from_working" | "pay_as_present" | "optional_work">("exclude_from_working");
  const [pOffDays, setPOffDays] = useState<string[]>(["sat", "sun"]);
  const [pLateAlert, setPLateAlert] = useState(true);

  // Weekly off form
  const [wName, setWName] = useState("Weekend Off Rule");
  const [wDept, setWDept] = useState("");
  const [wDays, setWDays] = useState<string[]>(["sat", "sun"]);
  const [wAltSat, setWAltSat] = useState(false);
  const [wEffFrom, setWEffFrom] = useState(new Date().toISOString().slice(0, 10));

  const loadAll = useCallback(async () => {
    if (!showLive || !authToken) return;
    setLoading(true);
    try {
      const [pols, wos, depts, shs] = await Promise.all([
        phase11Service.listPolicies(authToken),
        phase11Service.listWeeklyOffs(authToken),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        phase11Service.listShifts(authToken),
      ]);
      setPolicies(pols);
      setWeeklyOffs(wos);
      setDepartments(depts.items);
      setShifts(shs);
    } catch (err) {
      pushToast({
        title: "Failed to load attendance settings",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function toggleDay(list: string[], setList: (v: string[]) => void, d: string) {
    setList(list.includes(d) ? list.filter((x) => x !== d) : [...list, d]);
  }

  async function handleCreatePolicy() {
    if (!authToken || !isAdmin) return;
    try {
      await phase11Service.createPolicy(authToken, {
        name: pName,
        department_id: pDept || null,
        shift_id: pShift || null,
        standard_daily_hours: pStdHours,
        login_grace_minutes: pGrace,
        late_threshold_minutes: pGrace,
        half_day_threshold_hours: pHalfDay,
        early_logout_threshold_minutes: pEarlyLogout,
        overtime_enabled: true,
        overtime_threshold_hours: pOvertimeThreshold,
        min_working_hours_for_present: pMinPresent,
        weekly_off_days: pOffDays,
        holiday_handling: pHolidayHandling,
        calculation_method: pCalcMethod,
        missing_logout_handling: pMissingLogout,
        late_login_alert_enabled: pLateAlert,
        is_active: true,
      });
      pushToast({ title: "Attendance policy saved", type: "success" });
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Failed to save policy",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }

  async function handleDeletePolicy(id: string) {
    if (!authToken || !isAdmin) return;
    try {
      await phase11Service.deletePolicy(authToken, id);
      pushToast({ title: "Policy deleted", type: "success" });
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Delete failed",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }

  async function handleCreateWeeklyOff() {
    if (!authToken || !isAdmin) return;
    try {
      await phase11Service.createWeeklyOff(authToken, {
        name: wName,
        department_id: wDept || null,
        weekly_off_days: wDays,
        alternate_saturdays: wAltSat,
        effective_from: wEffFrom,
        is_active: true,
      });
      pushToast({ title: "Weekly off configuration created", type: "success" });
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Failed to create weekly off",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }

  async function handleDeleteWeeklyOff(id: string) {
    if (!authToken || !isAdmin) return;
    try {
      await phase11Service.deleteWeeklyOff(authToken, id);
      pushToast({ title: "Weekly off deleted", type: "success" });
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Delete failed",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }

  if (!showLive) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <Card className="p-8 text-center">
          <h2 className="text-sm font-semibold text-zinc-100">
            Sign In Required for Attendance Rules Configuration
          </h2>
          <p className="mt-2 text-xs text-zinc-400">
            Configure organization, department, and shift-level attendance policies and weekly offs in PostgreSQL.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white"
          >
            Sign In
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <Card>
        <CardHeader
          title="Attendance Rules & Policy Configuration"
          subtitle="Precedence: Shift Policy > Department Policy > Organization Policy. Applied consistently by the backend calculation engine."
        />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Policy Name</span>
            <input
              type="text"
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Department Scope (Optional)</span>
            <select
              value={pDept}
              onChange={(e) => setPDept(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="">Organization-Wide</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Shift Scope (Optional)</span>
            <select
              value={pShift}
              onChange={(e) => setPShift(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="">All Shifts</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Standard Daily Hours</span>
            <input
              type="number"
              step="0.5"
              value={pStdHours}
              onChange={(e) => setPStdHours(Number(e.target.value))}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Login Grace Period (min)</span>
            <input
              type="number"
              value={pGrace}
              onChange={(e) => setPGrace(Number(e.target.value))}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Half-Day Threshold (hrs)</span>
            <input
              type="number"
              step="0.5"
              value={pHalfDay}
              onChange={(e) => setPHalfDay(Number(e.target.value))}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Early Logout Threshold (min)</span>
            <input
              type="number"
              value={pEarlyLogout}
              onChange={(e) => setPEarlyLogout(Number(e.target.value))}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Overtime Threshold (hrs)</span>
            <input
              type="number"
              step="0.5"
              value={pOvertimeThreshold}
              onChange={(e) => setPOvertimeThreshold(Number(e.target.value))}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Min Hours for Present</span>
            <input
              type="number"
              step="0.5"
              value={pMinPresent}
              onChange={(e) => setPMinPresent(Number(e.target.value))}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Calculation Method</span>
            <select
              value={pCalcMethod}
              onChange={(e) => setPCalcMethod(e.target.value as typeof pCalcMethod)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="tracked_session_time">Tracked Session Time (Merged)</option>
              <option value="active_time">Eligible Active Time Only</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Missing Logout Handling</span>
            <select
              value={pMissingLogout}
              onChange={(e) => setPMissingLogout(e.target.value as typeof pMissingLogout)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="pending_verification">Flag Pending Verification</option>
              <option value="cap_at_shift_end">Cap at Scheduled Shift End</option>
              <option value="mark_half_day">Mark Half Day</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Holiday Handling</span>
            <select
              value={pHolidayHandling}
              onChange={(e) => setPHolidayHandling(e.target.value as typeof pHolidayHandling)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="exclude_from_working">Exclude from Working Days</option>
              <option value="pay_as_present">Credit as Present</option>
              <option value="optional_work">Optional Workday</option>
            </select>
          </label>

          <div className="space-y-1.5 text-xs sm:col-span-2">
            <span className="text-zinc-400">Default Weekly Off Days</span>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(pOffDays, setPOffDays, d)}
                  className={`rounded border px-2.5 py-1 uppercase ${
                    pOffDays.includes(d)
                      ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-end justify-between gap-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={pLateAlert}
                onChange={(e) => setPLateAlert(e.target.checked)}
              />
              Emit Late Login Alerts
            </label>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => void handleCreatePolicy()}
                className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Attendance Policy</span>
              </button>
            ) : (
              <span className="text-[11px] text-zinc-500">Admin role required to edit policies.</span>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Configured Attendance Policies"
          subtitle={loading ? "Loading..." : `${policies.length} active policy rule(s)`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                <th className="px-4 py-3">Policy</th>
                <th className="px-3 py-3">Scope</th>
                <th className="px-3 py-3">Daily / Half / Grace</th>
                <th className="px-3 py-3">Method & Missing Logout</th>
                <th className="px-3 py-3">Weekly Offs</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {policies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    Using built-in organization defaults (8h/day, 10m grace, Sat/Sun off). Add a policy above to customize.
                  </td>
                </tr>
              ) : (
                policies.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-zinc-100">{p.name}</td>
                    <td className="px-3 py-3 text-zinc-300">
                      {p.shift_name ? `Shift: ${p.shift_name}` : p.department_name ? `Dept: ${p.department_name}` : "Organization-Wide"}
                    </td>
                    <td className="px-3 py-3 font-mono text-zinc-300">
                      {p.standard_daily_hours}h / {p.half_day_threshold_hours}h / {p.login_grace_minutes}m
                    </td>
                    <td className="px-3 py-3 text-zinc-400">
                      {p.calculation_method} · {p.missing_logout_handling}
                    </td>
                    <td className="px-3 py-3 uppercase font-mono text-violet-300">
                      {p.weekly_off_days.join(", ")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => void handleDeletePolicy(p.id)}
                          className="rounded border border-zinc-800 p-1.5 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Weekly Off Configurations */}
      <Card>
        <CardHeader
          title="Weekly Off Configurations"
          subtitle="Configure organization or department weekly offs and alternate Saturday schedules"
        />
        <div className="grid gap-4 border-b border-zinc-800/80 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Rule Name</span>
            <input
              type="text"
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Department</span>
            <select
              value={wDept}
              onChange={(e) => setWDept(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="">Organization-Wide</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Effective From</span>
            <input
              type="date"
              value={wEffFrom}
              onChange={(e) => setWEffFrom(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <div className="space-y-1 text-xs">
            <span className="text-zinc-400">Off Days</span>
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(wDays, setWDays, d)}
                  className={`rounded border px-2 py-1 uppercase ${
                    wDays.includes(d)
                      ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between sm:col-span-2 lg:col-span-4">
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={wAltSat}
                onChange={(e) => setWAltSat(e.target.checked)}
              />
              2nd & 4th Saturdays Off (Alternate Saturdays)
            </label>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => void handleCreateWeeklyOff()}
                className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Weekly Off Rule</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="divide-y divide-zinc-800/60">
          {weeklyOffs.map((w) => (
            <div
              key={w.id}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
            >
              <div>
                <span className="font-medium text-zinc-100">{w.name}</span>{" "}
                <span className="text-zinc-500">
                  ({w.department_name ?? "Organization-Wide"} · From {w.effective_from})
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant="purple">{w.weekly_off_days.join(", ").toUpperCase()}</Badge>
                {w.alternate_saturdays ? <Badge variant="amber">Alt Sat</Badge> : null}
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteWeeklyOff(w.id)}
                    className="text-zinc-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
