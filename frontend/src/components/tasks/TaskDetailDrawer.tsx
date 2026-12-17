"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Lock,
  MessageSquare,
  Paperclip,
  Pause,
  Play,
  Send,
  Square,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import type { TaskDetailResponse, TaskStatus } from "@/types/task-management";

function fmtSeconds(total: number): string {
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

interface TaskDetailDrawerProps {
  open: boolean;
  detail: TaskDetailResponse | null;
  loading: boolean;
  isPrivileged: boolean;
  isDemo: boolean;
  busy?: boolean;
  onClose: () => void;
  onUpdateStatus: (
    taskId: string,
    status: TaskStatus,
    progressPercent: number,
    workNotes: string
  ) => Promise<void>;
  onSubmitTask: (taskId: string, workNotes: string, comment: string) => Promise<void>;
  onReviewTask: (
    taskId: string,
    decision: "approve" | "reject",
    reviewComments: string
  ) => Promise<void>;
  onAddComment: (
    taskId: string,
    body: string,
    isInternal: boolean,
    parentId?: string
  ) => Promise<void>;
  onUploadAttachment: (
    taskId: string,
    file: File,
    isDeliverable: boolean
  ) => Promise<void>;
  onDownloadAttachment: (
    taskId: string,
    attachmentId: string,
    filename: string
  ) => Promise<void>;
  onTimerAction: (
    taskId: string,
    action: "start" | "pause" | "resume" | "stop"
  ) => Promise<void>;
}

export function TaskDetailDrawer({
  open,
  detail,
  loading,
  isPrivileged,
  isDemo,
  busy = false,
  onClose,
  onUpdateStatus,
  onSubmitTask,
  onReviewTask,
  onAddComment,
  onUploadAttachment,
  onDownloadAttachment,
  onTimerAction,
}: TaskDetailDrawerProps) {
  const [progress, setProgress] = useState<number | null>(null);
  const [workNotes, setWorkNotes] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [internalComment, setInternalComment] = useState(false);
  const [replyParentId, setReplyParentId] = useState<string | null>(null);
  const [reviewComments, setReviewComments] = useState("");
  const [isDeliverable, setIsDeliverable] = useState(true);

  if (!open) return null;

  const task = detail?.task;
  const activeEntry = detail?.time_entries.find((e) => !e.ended_at);
  const effectiveProgress = progress ?? task?.progress_percent ?? 0;
  const effectiveNotes = workNotes || detail?.work_notes || "";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#352C28]/40 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
        <div className="flex items-start justify-between border-b border-[#E9DED2] px-6 py-4">
          <div className="min-w-0 pr-4">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[#B88B72]">
                {task?.task_code ?? "TASK"}
              </span>
              {isDemo && (
                <span className="rounded border border-[#C59653]/35 bg-[#C59653]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#8C6429]">
                  DEMO
                </span>
              )}
              {task && (
                <span className="rounded border border-[#D5B9A9] bg-[#E6D8CA] px-2 py-0.5 text-[11px] capitalize text-[#352C28]">
                  {task.status.replace("_", " ")}
                </span>
              )}
            </div>
            <h2 className="mt-1 truncate text-base font-semibold text-[#352C28]">
              {task?.title ?? "Loading task..."}
            </h2>
            {task && (
              <p className="text-xs text-[#776B63]">
                {task.project_name} &middot;{" "}
                {task.assigned_employee_name ?? "Unassigned"} &middot; Due{" "}
                {task.due_date}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {loading || !detail || !task ? (
            <p className="py-12 text-center text-xs text-[#776B63]">
              Loading task details...
            </p>
          ) : (
            <>
              {/* Description & Instructions */}
              <div className="space-y-2 rounded-xl border border-[#E9DED2] bg-[#F5EFE6]/75 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                  Scope & Instructions
                </p>
                <p className="text-sm text-[#352C28]">
                  {detail.description || "No task description provided."}
                </p>
                {detail.additional_instructions && (
                  <p className="rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/80 p-2.5 text-xs text-[#352C28]">
                    <span className="font-semibold text-[#352C28]">
                      Instructions:
                    </span>{" "}
                    {detail.additional_instructions}
                  </p>
                )}
                {detail.review_comments && (
                  <p className="rounded-lg border border-[#C59653]/30 bg-[#C59653]/10 p-2.5 text-xs text-[#7A5722]">
                    <span className="font-semibold">Latest Review Feedback:</span>{" "}
                    {detail.review_comments}
                  </p>
                )}
              </div>

              {/* Task Time Tracking Controls */}
              <div className="rounded-xl border border-[#E9DED2] bg-[#F5EFE6]/75 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                      Task Time Tracking
                    </p>
                    <p className="mt-0.5 text-xs text-[#352C28]">
                      Actual Logged: {fmtSeconds(task.actual_seconds)} / Estimated:{" "}
                      {task.estimated_hours}h
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!activeEntry && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onTimerAction(task.id, "start")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#54856D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#46705B] disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" /> Start Timer
                      </button>
                    )}
                    {activeEntry && !activeEntry.is_paused && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onTimerAction(task.id, "pause")}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-[#C59653] disabled:opacity-50"
                      >
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </button>
                    )}
                    {activeEntry && activeEntry.is_paused && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onTimerAction(task.id, "resume")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#54856D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#46705B] disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" /> Resume
                      </button>
                    )}
                    {activeEntry && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onTimerAction(task.id, "stop")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#BB6666] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A65353] disabled:opacity-50"
                      >
                        <Square className="h-3.5 w-3.5" /> Stop Timer
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Progress, Work Notes & Submission Lifecycle */}
              <div className="space-y-3 rounded-xl border border-[#E9DED2] bg-[#F5EFE6]/75 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                    Progress & Submission
                  </p>
                  <span className="text-xs font-semibold text-[#8A614A]">
                    {effectiveProgress}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={effectiveProgress}
                  onChange={(e) => setProgress(Number(e.target.value))}
                  className="w-full accent-purple-500"
                />
                <textarea
                  rows={2}
                  value={effectiveNotes}
                  onChange={(e) => setWorkNotes(e.target.value)}
                  placeholder="Update implementation notes or handoff summary..."
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-purple-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  {task.status === "to_do" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onUpdateStatus(
                          task.id,
                          "in_progress",
                          Math.max(10, effectiveProgress),
                          effectiveNotes
                        )
                      }
                      className="rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B98283]"
                    >
                      Start Task
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onUpdateStatus(
                        task.id,
                        task.status,
                        effectiveProgress,
                        effectiveNotes
                      )
                    }
                    className="rounded-lg border border-[#D5B9A9] px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
                  >
                    Save Progress & Notes
                  </button>
                  {["to_do", "in_progress", "blocked", "rejected"].includes(
                    task.status
                  ) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSubmitTask(
                          task.id,
                          effectiveNotes,
                          "Submitted for manager review"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#54856D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#46705B]"
                    >
                      <Send className="h-3.5 w-3.5" /> Submit for Review
                    </button>
                  )}
                </div>

                {isPrivileged &&
                  ["submitted", "under_review"].includes(task.status) && (
                    <div className="mt-3 space-y-2 border-t border-[#E9DED2] pt-3">
                      <p className="text-xs font-semibold text-[#8C6429]">
                        Manager Review Action
                      </p>
                      <input
                        value={reviewComments}
                        onChange={(e) => setReviewComments(e.target.value)}
                        placeholder="Review feedback (required when rejecting)..."
                        className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-1.5 text-xs text-[#352C28]"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onReviewTask(task.id, "approve", reviewComments)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#54856D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#46705B]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Complete
                        </button>
                        <button
                          type="button"
                          disabled={busy || !reviewComments.trim()}
                          onClick={() =>
                            void onReviewTask(task.id, "reject", reviewComments)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#BB6666] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A65353] disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject to In Progress
                        </button>
                      </div>
                    </div>
                  )}
              </div>

              {/* Attachments & Deliverables */}
              <div className="space-y-3 rounded-xl border border-[#E9DED2] bg-[#F5EFE6]/75 p-4">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                    <Paperclip className="h-3.5 w-3.5" /> Attachments &
                    Deliverables ({detail.attachments.length})
                  </p>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D5B9A9] px-2.5 py-1 text-xs text-[#352C28] hover:bg-[#E8D9C7]/75">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload File</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void onUploadAttachment(task.id, f, isDeliverable);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[#776B63]">
                  <input
                    type="checkbox"
                    checked={isDeliverable}
                    onChange={(e) => setIsDeliverable(e.target.checked)}
                    className="accent-purple-500"
                  />
                  Mark uploaded files as formal task deliverable
                </label>
                {detail.attachments.length === 0 ? (
                  <p className="text-xs text-[#352C28]0">
                    No files attached to this task yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/80 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#352C28]">
                            {att.original_filename}
                          </p>
                          <p className="text-[11px] text-[#352C28]0">
                            {Math.max(1, Math.round(att.file_size_bytes / 1024))} KB
                            &middot; {att.uploaded_by_name}
                            {att.is_deliverable ? " · Deliverable" : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void onDownloadAttachment(
                              task.id,
                              att.id,
                              att.original_filename
                            )
                          }
                          className="rounded p-1.5 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
                          title="Download Attachment"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Comments & Internal Notes */}
              <div className="space-y-3 rounded-xl border border-[#E9DED2] bg-[#F5EFE6]/75 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                  <MessageSquare className="h-3.5 w-3.5" /> Discussion ({detail.comments.length})
                </p>

                <div className="space-y-2">
                  {detail.comments.map((c) => (
                    <div
                      key={c.id}
                      className={`rounded-lg border p-2.5 text-xs ${
                        c.is_internal
                          ? "border-[#C59653]/30 bg-[#C59653]/10"
                          : "border-[#E9DED2] bg-[#F5EFE6]/70"
                      } ${c.parent_comment_id ? "ml-5" : ""}`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#352C28]">
                          {c.author_name}
                          {c.is_internal && (
                            <span className="ml-2 inline-flex items-center gap-1 text-[#8C6429]">
                              <Lock className="h-2.5 w-2.5" /> Internal Note
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReplyParentId(c.id)}
                          className="text-[#B88B72] hover:underline"
                        >
                          Reply
                        </button>
                      </div>
                      <p className="mt-1 text-[#352C28]">{c.body}</p>
                    </div>
                  ))}
                </div>

                {replyParentId && (
                  <div className="flex items-center justify-between rounded bg-[#E8D9C7]/55 px-2.5 py-1 text-[11px] text-[#8A614A]">
                    <span>Replying to comment thread</span>
                    <button
                      type="button"
                      onClick={() => setReplyParentId(null)}
                      className="text-[#776B63] hover:text-[#352C28]"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Add a comment or reply..."
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] focus:border-purple-500 focus:outline-none"
                  />
                  <div className="flex items-center justify-between">
                    {isPrivileged ? (
                      <label className="flex items-center gap-2 text-[11px] text-[#8C6429]">
                        <input
                          type="checkbox"
                          checked={internalComment}
                          onChange={(e) => setInternalComment(e.target.checked)}
                          className="accent-amber-500"
                        />
                        Internal manager note (hidden from employees)
                      </label>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={busy || !commentBody.trim()}
                      onClick={() => {
                        const text = commentBody.trim();
                        if (!text) return;
                        void onAddComment(
                          task.id,
                          text,
                          internalComment,
                          replyParentId ?? undefined
                        ).then(() => {
                          setCommentBody("");
                          setReplyParentId(null);
                        });
                      }}
                      className="rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
                    >
                      Post Comment
                    </button>
                  </div>
                </div>
              </div>

              {/* Status Timeline */}
              <div className="space-y-2 rounded-xl border border-[#E9DED2] bg-[#F5EFE6]/75 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                  Activity & Status Timeline
                </p>
                {detail.status_history.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between border-b border-[#E9DED2] py-1.5 text-xs last:border-b-0"
                  >
                    <div>
                      <span className="font-medium text-[#352C28]">
                        {h.changed_by_name}
                      </span>{" "}
                      <span className="text-[#776B63]">
                        {h.from_status
                          ? `${h.from_status.replace("_", " ")} -> ${h.to_status.replace("_", " ")}`
                          : `set status ${h.to_status.replace("_", " ")}`}
                      </span>
                      {h.comment && (
                        <p className="text-[11px] text-[#352C28]0">{h.comment}</p>
                      )}
                    </div>
                    <span className="text-[11px] text-[#352C28]0">
                      {new Date(h.changed_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
