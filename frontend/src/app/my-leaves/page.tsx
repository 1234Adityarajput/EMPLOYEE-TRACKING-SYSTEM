"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, XCircle } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { phase11Service } from "@/lib/phase11-service";
import type {
  LeaveApplicationRead,
  LeaveBalanceRead,
  LeaveTypeConfigRead,
} from "@/types/phase11";

export default function MyLeavesPage() {
  const { authToken, currentUser, isDemoMode, openAuthModal } =
    useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeConfigRead[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceRead[]>([]);
  const [applications, setApplications] = useState<LeaveApplicationRead[]>([]);
  const [loading, setLoading] = useState(false);

  // Application form
  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] = useState<"first_half" | "second_half">("first_half");
  const [reason, setReason] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    if (!showLive || !authToken) return;
    setLoading(true);
    try {
      const [types, myApps] = await Promise.all([
        phase11Service.listLeaveTypes(authToken, true),
        phase11Service.listMyLeaveApplications(authToken),
      ]);
      setLeaveTypes(types);
      if (types.length > 0 && !leaveTypeId) {
        setLeaveTypeId(types[0].id);
      }
      setApplications(myApps);
      // Load balances if employee is linked
      const att = await phase11Service.getMyAttendance(authToken).catch(() => null);
      if (att?.summary?.employee_id) {
        const bals = await phase11Service.getEmployeeLeaveBalances(
          authToken,
          att.summary.employee_id,
          new Date().getFullYear()
        );
        setBalances(bals);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load leave workspace",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, leaveTypeId, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSubmit() {
    if (!authToken || !leaveTypeId || !reason.trim()) return;
    setSubmitting(true);
    try {
      const created = await phase11Service.submitLeaveApplication(authToken, {
        leave_type_id: leaveTypeId,
        start_date: startDate,
        end_date: isHalfDay ? startDate : endDate,
        is_half_day: isHalfDay,
        half_day_session: isHalfDay ? halfDaySession : null,
        reason,
      });
      if (docFile) {
        await phase11Service.uploadLeaveAttachment(authToken, created.id, docFile);
      }
      pushToast({ title: "Leave application submitted", type: "success" });
      setReason("");
      setDocFile(null);
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Leave application failed",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id: string) {
    if (!authToken) return;
    try {
      await phase11Service.cancelLeaveApplication(authToken, id);
      pushToast({ title: "Leave application cancelled", type: "info" });
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Cancel failed",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }

  if (!showLive) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <Card className="p-8 text-center">
          <h2 className="text-sm font-semibold text-[#352C28]">
            Sign In to Access My Leaves
          </h2>
          <p className="mt-2 text-xs text-[#776B63]">
            View annual leave balances, apply for full/half-day leave, upload supporting documents, and cancel pending requests.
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
      {/* Balances Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {balances.map((b) => (
          <Card key={b.id} className="p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#352C28]">{b.leave_type_name}</span>
              <Badge variant={b.is_paid ? "emerald" : "neutral"}>
                {b.is_paid ? "Paid" : "Unpaid"}
              </Badge>
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#8A614A]">
              {b.remaining_days}d{" "}
              <span className="text-xs font-normal text-[#352C28]0">remaining</span>
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-[#776B63]">
              <span>Alloc: {b.allocated_days + b.carried_forward_days}d</span>
              <span>Used: {b.used_days}d</span>
              <span>Pend: {b.pending_days}d</span>
            </div>
          </Card>
        ))}
      </div>

      {/* Apply Form */}
      <Card>
        <CardHeader
          title="Apply for Leave"
          subtitle={`Signed in as ${currentUser?.full_name ?? "Employee"} · Overlapping dates and invalid balances are validated server-side`}
        />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="text-[#776B63]">Leave Type</span>
            <select
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value)}
              className="w-full rounded border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            >
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name} ({lt.is_paid ? "Paid" : "Unpaid"})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#776B63]">Start Date</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#776B63]">End Date</span>
            <input
              type="date"
              disabled={isHalfDay}
              value={isHalfDay ? startDate : endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] disabled:opacity-40"
            />
          </label>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-[#352C28] pt-5">
              <input
                type="checkbox"
                checked={isHalfDay}
                onChange={(e) => setIsHalfDay(e.target.checked)}
              />
              Half-Day Leave (0.5d)
            </label>
            {isHalfDay ? (
              <select
                value={halfDaySession}
                onChange={(e) => setHalfDaySession(e.target.value as typeof halfDaySession)}
                className="w-full rounded border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#352C28]"
              >
                <option value="first_half">First Half</option>
                <option value="second_half">Second Half</option>
              </select>
            ) : null}
          </div>

          <label className="space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="text-[#776B63]">Reason</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Provide reason for leave..."
              className="w-full rounded border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#776B63]">Supporting Document (Optional)</span>
            <input
              type="file"
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="block w-full text-[#776B63]"
            />
          </label>
          <div className="sm:col-span-2 lg:col-span-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{submitting ? "Submitting..." : "Submit Leave Application"}</span>
            </button>
          </div>
        </div>
      </Card>

      {/* My Leave History */}
      <Card>
        <CardHeader
          title="My Leave History"
          subtitle={loading ? "Loading..." : `${applications.length} application(s)`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-4 py-3">Leave Type</th>
                <th className="px-3 py-3">Dates</th>
                <th className="px-3 py-3">Days</th>
                <th className="px-3 py-3">Reason</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Reviewer Notes</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {applications.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#352C28]0">
                    No leave applications submitted yet.
                  </td>
                </tr>
              ) : (
                applications.map((lv) => (
                  <tr key={lv.id}>
                    <td className="px-4 py-3 font-medium text-[#352C28]">{lv.leave_type_name}</td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">
                      {lv.start_date} → {lv.end_date}
                    </td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">{lv.number_of_days}d</td>
                    <td className="px-3 py-3 text-[#352C28]">{lv.reason}</td>
                    <td className="px-3 py-3">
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
                      >
                        {lv.approval_status.replace(/_/g, " ")}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-[#776B63]">
                      {lv.info_requested_message || lv.admin_comments || "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {lv.approval_status === "pending" ||
                      lv.approval_status === "info_requested" ? (
                        <button
                          type="button"
                          onClick={() => void handleCancel(lv.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#D5B9A9] px-2.5 py-1 text-[11px] text-[#352C28] hover:border-[#BB6666]/35 hover:text-[#9E4949]"
                        >
                          <XCircle className="h-3 w-3" />
                          Cancel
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
    </div>
  );
}
