"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, Edit3 } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { phase11Service } from "@/lib/phase11-service";
import type {
  AttendanceDetailViewResponse,
  AttendanceStatus11,
} from "@/types/phase11";

function AttendanceDetailInner() {
  const searchParams = useSearchParams();
  const employeeId = searchParams.get("employeeId") ?? "";
  const targetDate =
    searchParams.get("date") ?? new Date().toISOString().slice(0, 10);

  const { authToken, currentUser, isDemoMode, openAuthModal } =
    useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);
  const isPrivileged =
    currentUser?.role === "admin" || currentUser?.role === "manager";

  const [detail, setDetail] = useState<AttendanceDetailViewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<AttendanceStatus11>("present");
  const [newBreakMins, setNewBreakMins] = useState(45);
  const [reason, setReason] = useState("");

  const loadDetail = useCallback(async () => {
    if (!showLive || !authToken || !employeeId) return;
    setLoading(true);
    try {
      const res = await phase11Service.getAttendanceDetail(
        authToken,
        employeeId,
        targetDate
      );
      setDetail(res);
      setNewStatus(res.status);
      setNewBreakMins(res.break_minutes);
    } catch (err) {
      pushToast({
        title: "Failed to load attendance detail",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, employeeId, targetDate, pushToast]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function handleDirectRegularize() {
    if (!authToken || !detail?.attendance_id || !reason.trim()) return;
    try {
      await phase11Service.directCorrection(authToken, detail.attendance_id, {
        status: newStatus,
        break_duration_minutes: newBreakMins,
        reason,
      });
      pushToast({
        title: "Attendance regularized",
        message: "Original snapshot archived in audit log.",
        type: "success",
      });
      setEditOpen(false);
      setReason("");
      await loadDetail();
    } catch (err) {
      pushToast({
        title: "Regularization failed",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }

  if (!showLive) {
    return (
      <Card className="p-8 text-center">
        <p className="text-xs text-[#776B63]">Sign in to inspect detailed attendance timelines.</p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-3 rounded-md bg-[#C99591] px-4 py-2 text-xs text-white"
        >
          Sign In
        </button>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/attendance"
          className="inline-flex items-center gap-1.5 text-xs text-[#776B63] hover:text-[#352C28]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Attendance</span>
        </Link>
        {isPrivileged && detail?.attendance_id ? (
          <button
            type="button"
            onClick={() => setEditOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D5B9A9] bg-[#C99591]/12 px-3 py-1.5 text-xs text-[#493A34]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Regularize Record</span>
          </button>
        ) : null}
      </div>

      {editOpen ? (
        <Card className="border-[#D5B9A9] p-5 space-y-3">
          <div className="text-xs font-semibold text-[#352C28]">
            Audited Direct Regularization
          </div>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="text-[#776B63]">Corrected Status</span>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as AttendanceStatus11)}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              >
                <option value="present">Present</option>
                <option value="half_day">Half Day</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
                <option value="on_leave">On Leave</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#776B63]">Break Minutes</span>
              <input
                type="number"
                value={newBreakMins}
                onChange={(e) => setNewBreakMins(Number(e.target.value))}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#776B63]">Audit Reason</span>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Required reason..."
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => void handleDirectRegularize()}
            className="rounded-md bg-[#C99591] px-4 py-2 text-xs font-medium text-white"
          >
            Apply Regularization
          </button>
        </Card>
      ) : null}

      {loading || !detail ? (
        <Card className="p-8 text-center text-xs text-[#352C28]0">
          {loading ? "Loading attendance detail..." : "Specify an employeeId and date query parameter."}
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-semibold text-[#352C28]">
                    {detail.employee_name}
                  </h1>
                  <Badge variant="purple">{detail.employee_code}</Badge>
                  <Badge variant={detail.is_regularized ? "amber" : "emerald"}>
                    {detail.is_regularized ? "Regularized" : detail.status}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-[#776B63]">
                  {detail.department_name} · {detail.designation} · Shift:{" "}
                  {detail.assigned_shift ?? "Default"} · Date: {detail.attendance_date}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-[#352C28]0">Scheduled Login</div>
                  <div className="font-mono text-[#352C28]">
                    {detail.scheduled_login_time
                      ? new Date(detail.scheduled_login_time).toLocaleTimeString()
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[#352C28]0">Actual First Login</div>
                  <div className="font-mono text-[#3E6B55]">
                    {detail.actual_first_login
                      ? new Date(detail.actual_first_login).toLocaleTimeString()
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[#352C28]0">Scheduled Logout</div>
                  <div className="font-mono text-[#352C28]">
                    {detail.scheduled_logout_time
                      ? new Date(detail.scheduled_logout_time).toLocaleTimeString()
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[#352C28]0">Actual Last Logout</div>
                  <div className="font-mono text-[#3E6B55]">
                    {detail.actual_last_logout
                      ? new Date(detail.actual_last_logout).toLocaleTimeString()
                      : "—"}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 border-t border-[#E9DED2] pt-4 sm:grid-cols-6">
              {[
                ["Tracked", `${(detail.total_tracked_minutes / 60).toFixed(2)}h`],
                ["Active", `${(detail.active_minutes / 60).toFixed(2)}h`],
                ["Idle", `${(detail.idle_minutes / 60).toFixed(2)}h`],
                ["Breaks", `${detail.break_minutes}m`],
                ["Late Arrival", `${detail.late_arrival_minutes}m`],
                ["Early Departure", `${detail.early_departure_minutes}m`],
              ].map(([lbl, v]) => (
                <div key={lbl} className="rounded border border-[#E9DED2] bg-[#F5EFE6]/75 p-3">
                  <div className="text-[11px] text-[#352C28]0">{lbl}</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#352C28]">{v}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Chronological Attendance & Telemetry Timeline"
              subtitle="Distinguishes actual workstation timestamps from system-calculated schedule boundaries"
            />
            <div className="divide-y divide-[#E9DED2]">
              {detail.timeline.map((ev, idx) => (
                <div
                  key={`${ev.timestamp}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    {ev.source === "actual_timestamp" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#54856D]" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-[#B88B72]" />
                    )}
                    <div>
                      <span className="font-medium text-[#352C28]">{ev.title}</span>
                      {ev.details ? (
                        <span className="ml-2 text-[#352C28]0">· {ev.details}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={ev.source === "actual_timestamp" ? "emerald" : "purple"}>
                      {ev.source === "actual_timestamp" ? "Actual Timestamp" : "System Calculated"}
                    </Badge>
                    <span className="font-mono text-[#776B63]">
                      {new Date(ev.timestamp).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

export default function AttendanceDetailPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#352C28]0">Loading...</div>}>
      <AttendanceDetailInner />
    </Suspense>
  );
}
