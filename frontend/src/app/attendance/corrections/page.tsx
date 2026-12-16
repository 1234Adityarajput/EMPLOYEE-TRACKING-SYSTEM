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
          <h2 className="text-sm font-semibold text-zinc-100">
            Authentication Required for Attendance Regularization
          </h2>
          <p className="mt-2 text-xs text-zinc-400">
            Sign in as an Administrator or Manager to review employee regularization requests and view immutable audit logs.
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "requests"
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Correction Requests ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              tab === "audit"
                ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400"
            }`}
          >
            Audit History ({audits.length})
          </button>
        </div>

        {tab === "requests" ? (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CorrectionStatus | "")}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200"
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
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Date & Type</th>
                  <th className="px-3 py-3">Requested Change</th>
                  <th className="px-3 py-3">Reason & Attachment</th>
                  <th className="px-3 py-3">Original vs Corrected</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                      No correction requests matched.
                    </td>
                  </tr>
                ) : (
                  items.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-100">{r.employee_name}</div>
                        <div className="text-[11px] text-zinc-500">
                          {r.employee_code} · {r.department_name}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono text-zinc-200">{r.attendance_date}</div>
                        <div className="text-[11px] capitalize text-zinc-400">
                          {r.request_type.replace(/_/g, " ")}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-zinc-300">
                        {r.requested_check_in_at ? (
                          <div>In: {new Date(r.requested_check_in_at).toLocaleTimeString()}</div>
                        ) : null}
                        {r.requested_check_out_at ? (
                          <div>Out: {new Date(r.requested_check_out_at).toLocaleTimeString()}</div>
                        ) : null}
                        {r.requested_status ? <div>Status: {r.requested_status}</div> : null}
                      </td>
                      <td className="px-3 py-3 max-w-xs">
                        <div className="text-zinc-300">{r.reason}</div>
                        {r.attachment_name ? (
                          <button
                            type="button"
                            onClick={() => void downloadAttachment(r)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-violet-300 hover:underline"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span>{r.attachment_name}</span>
                          </button>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 font-mono text-[10px] text-zinc-400">
                        <div>
                          Orig:{" "}
                          {r.original_snapshot_json
                            ? `${r.original_snapshot_json.status} (${r.original_snapshot_json.total_working_minutes}m)`
                            : "None"}
                        </div>
                        {r.corrected_snapshot_json ? (
                          <div className="text-emerald-400">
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
                              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewTarget({ req: r, action: "reject" })}
                              className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                            >
                              <XCircle className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-zinc-500">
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
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-3 py-3">Actor</th>
                  <th className="px-3 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                      {new Date(a.occurred_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-200">{a.actor_email ?? "system"}</td>
                    <td className="px-3 py-2.5 font-mono uppercase text-violet-300">{a.action}</td>
                    <td className="px-4 py-2.5 text-zinc-300">{a.details ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {reviewTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-100">
              {reviewTarget.action === "approve"
                ? "Approve Attendance Regularization"
                : "Reject Attendance Regularization"}
            </h3>
            <p className="text-xs text-zinc-400">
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
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-100"
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setReviewTarget(null);
                  setComments("");
                }}
                className="rounded-md border border-zinc-800 px-3 py-1.5 text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDecision()}
                className={`rounded-md px-3.5 py-1.5 font-medium text-white ${
                  reviewTarget.action === "approve"
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-rose-600 hover:bg-rose-500"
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
