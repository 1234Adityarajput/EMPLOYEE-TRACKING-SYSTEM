"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Paperclip, XCircle } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { buildApiUrl } from "@/lib/env";
import { phase11Service } from "@/lib/phase11-service";
import type {
  AttendanceAuditLogRead,
  AttendanceCorrectionRead,
  CorrectionStatus,
} from "@/types/phase11";

export default function AttendanceCorrectionsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [tab, setTab] = useState<"requests" | "audit">("requests");
  const [statusFilter, setStatusFilter] = useState<CorrectionStatus | "">("");
  const [items, setItems] = useState<AttendanceCorrectionRead[]>([]);
  const [audits, setAudits] = useState<AttendanceAuditLogRead[]>([]);
  const [reviewTarget, setReviewTarget] = useState<{
    req: AttendanceCorrectionRead;
    action: "approve" | "reject";
  } | null>(null);
  const [comments, setComments] = useState("");
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!showLive || !authToken) return;
    try {
      const [reqs, logs] = await Promise.all([
        phase11Service.listCorrections(authToken, statusFilter),
        phase11Service.listAttendanceAuditLogs(authToken),
      ]);
      setItems(reqs);
      setAudits(logs);
    } catch (err) {
      pushToast({
        title: "Failed to load regularization queue",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    }
  }, [showLive, authToken, statusFilter, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleDecision() {
    if (!authToken || !reviewTarget) return;
    if (reviewTarget.action === "reject" && !comments.trim()) {
      pushToast({ title: "Rejection reason is required", type: "error" });
      return;
    }
    setBusy(true);
    try {
      if (reviewTarget.action === "approve") {
        await phase11Service.approveCorrection(authToken, reviewTarget.req.id, comments);
        pushToast({
          title: "Correction approved",
          message: "Attendance record updated while preserving original snapshot.",
          type: "success",
        });
      } else {
        await phase11Service.rejectCorrection(authToken, reviewTarget.req.id, comments);
        pushToast({ title: "Correction rejected", type: "info" });
      }
      setReviewTarget(null);
      setComments("");
      await loadData();
    } catch (err) {
      pushToast({
        title: "Action failed",
        message: err instanceof Error ? err.message : undefined,
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function downloadAttachment(req: AttendanceCorrectionRead) {
    if (!authToken) return;
    const res = await fetch(buildApiUrl(`/attendance/corrections/${req.id}/attachment`), {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = req.attachment_name || "attachment";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!showLive) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <Card className="p-8 text-center">
          <h2 className="text-sm font-semibold text-[#352C28]">
            Authentication Required for Attendance Regularization
          </h2>
          <p className="mt-2 text-xs text-[#776B63]">
            Sign in as an Administrator or Manager to review employee regularization requests and view immutable audit logs.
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "requests"
                ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                : "border-[#E9DED2] bg-white text-[#776B63]"
            }`}
          >
            Correction Requests ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "audit"
                ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                : "border-[#E9DED2] bg-white text-[#776B63]"
            }`}
          >
            Audit History ({audits.length})
          </button>
        </div>

        {tab === "requests" ? (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CorrectionStatus | "")}
            className="rounded-md border border-[#E9DED2] bg-white px-3 py-1.5 text-xs text-[#352C28]"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        ) : null}
      </div>

      {tab === "requests" ? (
        <Card>
          <CardHeader
            title="Attendance Regularization Queue"
            subtitle="Approving a correction preserves the original snapshot and sets is_regularized=true."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Date & Type</th>
                  <th className="px-3 py-3">Requested Change</th>
                  <th className="px-3 py-3">Reason & Attachment</th>
                  <th className="px-3 py-3">Original vs Corrected</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#352C28]0">
                      No correction requests matched.
                    </td>
                  </tr>
                ) : (
                  items.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#352C28]">{r.employee_name}</div>
                        <div className="text-[11px] text-[#352C28]0">
                          {r.employee_code} · {r.department_name}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono text-[#352C28]">{r.attendance_date}</div>
                        <div className="text-[11px] capitalize text-[#776B63]">
                          {r.request_type.replace(/_/g, " ")}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#352C28]">
                        {r.requested_check_in_at ? (
                          <div>In: {new Date(r.requested_check_in_at).toLocaleTimeString()}</div>
                        ) : null}
                        {r.requested_check_out_at ? (
                          <div>Out: {new Date(r.requested_check_out_at).toLocaleTimeString()}</div>
                        ) : null}
                        {r.requested_status ? <div>Status: {r.requested_status}</div> : null}
                      </td>
                      <td className="px-3 py-3 max-w-xs">
                        <div className="text-[#352C28]">{r.reason}</div>
                        {r.attachment_name ? (
                          <button
                            type="button"
                            onClick={() => void downloadAttachment(r)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#8A614A] hover:underline"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span>{r.attachment_name}</span>
                          </button>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 font-mono text-[10px] text-[#776B63]">
                        <div>
                          Orig:{" "}
                          {r.original_snapshot_json
                            ? `${r.original_snapshot_json.status} (${r.original_snapshot_json.total_working_minutes}m)`
                            : "None"}
                        </div>
                        {r.corrected_snapshot_json ? (
                          <div className="text-[#54856D]">
                            New: {String(r.corrected_snapshot_json.status)} (
                            {String(r.corrected_snapshot_json.total_working_minutes)}m)
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={
                            r.status === "approved"
                              ? "emerald"
                              : r.status === "rejected"
                                ? "rose"
                                : "amber"
                          }
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.status === "pending" ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReviewTarget({ req: r, action: "approve" })}
                              className="inline-flex items-center gap-1 rounded border border-[#54856D]/35 bg-[#54856D]/10 px-2 py-1 text-[11px] text-[#3E6B55] hover:bg-[#54856D]/20"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewTarget({ req: r, action: "reject" })}
                              className="inline-flex items-center gap-1 rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-2 py-1 text-[11px] text-[#9E4949] hover:bg-[#BB6666]/20"
                            >
                              <XCircle className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#352C28]0">
                            {r.reviewer_name ?? "Reviewed"}
                          </span>
                        )}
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
            title="Attendance & Regularization Audit Logs"
            subtitle="Every policy update, shift change, and attendance correction is permanently recorded"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-3 py-3">Actor</th>
                  <th className="px-3 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#776B63]">
                      {new Date(a.occurred_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 text-[#352C28]">{a.actor_email ?? "system"}</td>
                    <td className="px-3 py-2.5 font-mono uppercase text-[#8A614A]">{a.action}</td>
                    <td className="px-4 py-2.5 text-[#352C28]">{a.details ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {reviewTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#352C28]">
              {reviewTarget.action === "approve"
                ? "Approve Attendance Regularization"
                : "Reject Attendance Regularization"}
            </h3>
            <p className="text-xs text-[#776B63]">
              {reviewTarget.req.employee_name} · {reviewTarget.req.attendance_date}
            </p>
            <textarea
              rows={3}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder={
                reviewTarget.action === "reject"
                  ? "Rejection reason (required)..."
                  : "Optional review comments..."
              }
              className="w-full rounded-md border border-[#E9DED2] bg-white p-2.5 text-xs text-[#352C28]"
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setReviewTarget(null);
                  setComments("");
                }}
                className="rounded-md border border-[#E9DED2] px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDecision()}
                className={`rounded-md px-3.5 py-1.5 font-medium text-white ${
                  reviewTarget.action === "approve"
                    ? "bg-[#54856D] hover:bg-[#46705B]"
                    : "bg-[#BB6666] hover:bg-[#A65353]"
                }`}
              >
                {busy ? "Saving..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
