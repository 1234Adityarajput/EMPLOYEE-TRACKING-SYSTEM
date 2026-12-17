"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Clock, Plus } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { phase11Service } from "@/lib/phase11-service";
import type { EmployeeAttendanceHistoryResponse } from "@/types/attendance-management";
import type {
  AttendanceCorrectionRead,
  CorrectionRequestType,
  ShiftAssignmentRead11,
} from "@/types/phase11";

export default function MyAttendanceAndShiftsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [attendance, setAttendance] = useState<EmployeeAttendanceHistoryResponse | null>(null);
  const [shifts, setShifts] = useState<ShiftAssignmentRead11[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrectionRead[]>([]);
  const [loading, setLoading] = useState(false);

  // Correction Form
  const [cDate, setCDate] = useState(new Date().toISOString().slice(0, 10));
  const [cType, setCType] = useState<CorrectionRequestType>("missing_logout");
  const [cCheckIn, setCCheckIn] = useState("");
  const [cCheckOut, setCCheckOut] = useState("");
  const [cReason, setCReason] = useState("");
  const [cFile, setCFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    if (!showLive || !authToken) return;
    setLoading(true);
    try {
      const [att, sh, corr] = await Promise.all([
        phase11Service.getMyAttendance(authToken),
        phase11Service.getMyShifts(authToken),
        phase11Service.listCorrections(authToken),
      ]);
      setAttendance(att);
      setShifts(sh);
      setCorrections(corr);
    } catch (err) {
      pushToast({
        title: "Failed to load personal attendance",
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

  async function handleSubmitCorrection() {
    if (!authToken || !cReason.trim()) return;
    setSubmitting(true);
    try {
      const created = await phase11Service.submitCorrection(authToken, {
        attendance_date: cDate,
        request_type: cType,
        requested_check_in_at: cCheckIn ? new Date(`${cDate}T${cCheckIn}:00Z`).toISOString() : null,
        requested_check_out_at: cCheckOut ? new Date(`${cDate}T${cCheckOut}:00Z`).toISOString() : null,
        reason: cReason,
      });
      if (cFile) {
        await phase11Service.uploadCorrectionAttachment(authToken, created.id, cFile);
      }
      pushToast({ title: "Correction request submitted", type: "success" });
      setCReason("");
      setCFile(null);
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Failed to submit correction",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (!showLive) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <Card className="p-8 text-center">
          <h2 className="text-sm font-semibold text-[#352C28]">
            Sign In to View My Attendance & Shifts
          </h2>
          <p className="mt-2 text-xs text-[#776B63]">
            Employee self-service connects directly to your personal attendance ledger, assigned shifts, and regularization requests.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 rounded-md bg-[#C99591] px-4 py-2 text-xs font-medium text-white"
          >
            Sign In
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {attendance ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Present Days", String(attendance.summary.present_days)],
            ["Late Arrivals", String(attendance.summary.late_arrivals)],
            ["Half Days", String(attendance.summary.half_days)],
            ["Absent Days", String(attendance.summary.absent_days)],
            ["Leave Days", String(attendance.summary.leave_days)],
            ["Total Hours", `${attendance.summary.total_working_hours}h`],
          ].map(([lbl, v]) => (
            <Card key={lbl} className="p-4">
              <div className="text-xs text-[#776B63]">{lbl}</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#352C28]">{v}</div>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* My Shifts */}
        <Card>
          <CardHeader
            title="My Assigned Shifts"
            subtitle="Current active shift and assignment history"
          />
          <div className="divide-y divide-[#E9DED2]">
            {shifts.length === 0 ? (
              <p className="p-5 text-xs text-[#352C28]0">
                No explicit shift assigned; organization/department default schedule applies.
              </p>
            ) : (
              shifts.map((s) => (
                <div key={s.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2 font-medium text-[#352C28]">
                      <Clock className="h-3.5 w-3.5 text-[#B88B72]" />
                      <span>{s.shift_name}</span>
                      {s.is_active ? <Badge variant="emerald">Active</Badge> : <Badge variant="neutral">Historical</Badge>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#352C28]0">
                      {s.start_time ?? "—"} - {s.end_time ?? "—"} · Effective {s.effective_from}
                      {s.effective_to ? ` to ${s.effective_to}` : ""}
                    </div>
                  </div>
                  <span className="capitalize text-[#776B63]">{s.shift_type}</span>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Submit Attendance Correction */}
        <Card>
          <CardHeader
            title="Request Attendance Correction"
            subtitle="Submit missing login/logout or status regularization with optional supporting proof"
          />
          <div className="grid gap-3 p-5 sm:grid-cols-2 text-xs">
            <label className="space-y-1">
              <span className="text-[#776B63]">Attendance Date</span>
              <input
                type="date"
                value={cDate}
                onChange={(e) => setCDate(e.target.value)}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#776B63]">Issue Type</span>
              <select
                value={cType}
                onChange={(e) => setCType(e.target.value as CorrectionRequestType)}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              >
                <option value="missing_login">Missing Login</option>
                <option value="missing_logout">Missing Logout</option>
                <option value="incorrect_duration">Incorrect Working Duration</option>
                <option value="incorrect_status">Incorrect Attendance Status</option>
                <option value="missed_break">Missed Break Record</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#776B63]">Requested Login (UTC HH:MM)</span>
              <input
                type="time"
                value={cCheckIn}
                onChange={(e) => setCCheckIn(e.target.value)}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#776B63]">Requested Logout (UTC HH:MM)</span>
              <input
                type="time"
                value={cCheckOut}
                onChange={(e) => setCCheckOut(e.target.value)}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28]"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[#776B63]">Reason</span>
              <textarea
                rows={2}
                value={cReason}
                onChange={(e) => setCReason(e.target.value)}
                placeholder="Explain why correction is needed..."
                className="w-full rounded border border-[#E9DED2] bg-white p-2.5 text-[#352C28]"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[#776B63]">Supporting Attachment (Optional)</span>
              <input
                type="file"
                onChange={(e) => setCFile(e.target.files?.[0] ?? null)}
                className="block w-full text-[#776B63]"
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitCorrection()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{submitting ? "Submitting..." : "Submit Correction Request"}</span>
              </button>
            </div>
          </div>
        </Card>
      </div>

      {/* My Correction Requests */}
      <Card>
        <CardHeader title="My Correction Requests" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Reason</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-4 py-2.5">Reviewer Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {corrections.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-mono text-[#352C28]">{c.attendance_date}</td>
                  <td className="px-3 py-2.5 capitalize text-[#352C28]">
                    {c.request_type.replace(/_/g, " ")}
                  </td>
                  <td className="px-3 py-2.5 text-[#352C28]">{c.reason}</td>
                  <td className="px-3 py-2.5">
                    <Badge
                      variant={
                        c.status === "approved"
                          ? "emerald"
                          : c.status === "rejected"
                            ? "rose"
                            : "amber"
                      }
                    >
                      {c.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-[#776B63]">{c.review_comments ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* My Attendance History */}
      <Card>
        <CardHeader
          title="My Attendance History"
          subtitle={loading ? "Loading..." : "Click any row to view chronological work-session timeline"}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-3 py-2.5">Shift</th>
                <th className="px-3 py-2.5">Login</th>
                <th className="px-3 py-2.5">Logout</th>
                <th className="px-3 py-2.5">Worked</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Timeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {(attendance?.records ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono text-[#352C28]">{r.attendance_date}</td>
                  <td className="px-3 py-2.5 text-[#352C28]">{r.shift_name ?? "Default"}</td>
                  <td className="px-3 py-2.5 font-mono text-[#776B63]">
                    {r.check_in_at ? new Date(r.check_in_at).toLocaleTimeString() : "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[#776B63]">
                    {r.check_out_at ? new Date(r.check_out_at).toLocaleTimeString() : "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[#352C28]">
                    {(r.total_working_minutes / 60).toFixed(1)}h
                  </td>
                  <td className="px-3 py-2.5 capitalize text-[#352C28]">
                    {r.status.replace(/_/g, " ")}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Link
                      href={`/attendance/detail?employeeId=${r.employee_id}&date=${r.attendance_date}`}
                      className="text-[#8A614A] hover:underline"
                    >
                      Details
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
