"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Flag,
  FolderKanban,
  Plus,
  Users,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { buildDemoProjectDetail } from "@/lib/task-demo-data";
import { taskService } from "@/lib/task-service";
import type {
  ProjectAnalyticsResponse,
  ProjectDetailResponse,
} from "@/types/task-management";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const projectId = params?.id ?? "";
  const {
    authToken,
    currentUser,
    isDemoMode,
    demoProjects,
    demoTasks,
    demoMilestones,
    setDemoMilestones,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const showLive = Boolean(authToken && !isDemoMode);
  const isPrivileged =
    isDemoMode ||
    currentUser?.role === "admin" ||
    currentUser?.role === "manager";

  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [analytics, setAnalytics] = useState<ProjectAnalyticsResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [msTitle, setMsTitle] = useState("");
  const [msDate, setMsDate] = useState("");
  const [msDesc, setMsDesc] = useState("");
  const [addingMs, setAddingMs] = useState(false);

  const loadProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    if (showLive && authToken) {
      try {
        const [d, a] = await Promise.all([
          taskService.getProjectDetail(authToken, projectId),
          taskService.getProjectAnalytics(authToken, projectId),
        ]);
        setDetail(d);
        setAnalytics(a);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load project detail."
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    const demoProj = demoProjects.find((p) => p.id === projectId);
    if (demoProj) {
      const built = buildDemoProjectDetail(demoProj, demoTasks, demoMilestones);
      setDetail(built);
      setAnalytics({
        project_id: demoProj.id,
        project_name: demoProj.name,
        total_tasks: demoProj.total_tasks,
        completed_tasks: demoProj.completed_tasks,
        pending_tasks: demoProj.pending_tasks,
        overdue_tasks: demoProj.overdue_tasks,
        awaiting_review_tasks: built.recent_tasks.filter(
          (t) => t.status === "submitted" || t.status === "under_review"
        ).length,
        progress_percent: demoProj.progress_percent,
        estimated_hours_total: built.recent_tasks.reduce(
          (acc, t) => acc + t.estimated_hours,
          0
        ),
        actual_hours_total: Number(
          (
            built.recent_tasks.reduce((acc, t) => acc + t.actual_seconds, 0) /
            3600
          ).toFixed(2)
        ),
        status_breakdown: {},
      });
    } else {
      setError("Project not found.");
    }
    setLoading(false);
  }, [projectId, showLive, authToken, demoProjects, demoTasks, demoMilestones]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim() || !msDate) return;
    setAddingMs(true);
    try {
      if (showLive && authToken) {
        await taskService.addProjectMilestone(authToken, projectId, {
          title: msTitle.trim(),
          due_date: msDate,
          description: msDesc.trim() || null,
        });
        await loadProject();
      } else {
        setDemoMilestones((prev) => [
          ...prev,
          {
            id: `demo-ms-${Date.now()}`,
            project_id: projectId,
            title: msTitle.trim(),
            due_date: msDate,
            description: msDesc.trim() || null,
            is_completed: false,
            completed_at: null,
          },
        ]);
      }
      setMsTitle("");
      setMsDate("");
      setMsDesc("");
      pushToast({ type: "success", title: "Project milestone added" });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to add milestone",
        message: err instanceof Error ? err.message : "Error.",
      });
    } finally {
      setAddingMs(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-xs text-[#776B63]">
        Loading project workspace...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link
          href="/tasks"
          className="inline-flex items-center gap-1.5 text-xs text-[#B88B72] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Tasks & Projects
        </Link>
        <Card>
          <div className="py-10 text-center text-sm text-[#9E4949]">
            {error ?? "Project unavailable."}
          </div>
        </Card>
      </div>
    );
  }

  const p = detail.project;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/tasks"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-[#776B63] hover:text-[#352C28]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Tasks & Projects
          </Link>
          <div className="flex items-center gap-2.5">
            <FolderKanban className="h-5 w-5 text-[#B88B72]" />
            <h1 className="text-xl font-semibold text-[#352C28]">{p.name}</h1>
            <span className="rounded border border-[#D5B9A9] bg-[#E8D9C7]/55 px-2 py-0.5 font-mono text-xs text-[#352C28]">
              {p.code}
            </span>
            <span className="rounded border border-[#D5B9A9] bg-[#C99591]/12 px-2 py-0.5 text-xs capitalize text-[#8A614A]">
              {p.status.replace("_", " ")}
            </span>
            {isDemoMode && (
              <span className="rounded border border-[#C59653]/35 bg-[#C59653]/10 px-2 py-0.5 text-[11px] font-medium text-[#8C6429]">
                DEMO
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#776B63]">
            {p.description || "Enterprise project workspace and milestone tracker."}
          </p>
        </div>

        <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] px-4 py-2.5 text-xs">
          <div className="text-[#776B63]">
            Manager:{" "}
            <span className="font-medium text-[#352C28]">
              {p.project_manager_name ?? "Unassigned"}
            </span>
          </div>
          <div className="text-[#776B63]">
            Department:{" "}
            <span className="font-medium text-[#352C28]">
              {p.department_name ?? "Cross-Functional"}
            </span>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {[
          { label: "Total Tasks", val: p.total_tasks },
          { label: "Completed", val: p.completed_tasks },
          { label: "Pending", val: p.pending_tasks },
          { label: "Overdue", val: p.overdue_tasks },
          {
            label: "Est Hours",
            val: `${analytics?.estimated_hours_total ?? 0}h`,
          },
          {
            label: "Actual Hours",
            val: `${analytics?.actual_hours_total ?? 0}h`,
          },
        ].map((item) => (
          <Card key={item.label}>
            <div className="p-4">
              <p className="text-[11px] uppercase tracking-wider text-[#776B63]">
                {item.label}
              </p>
              <p className="mt-1 text-xl font-semibold text-[#352C28]">
                {item.val}
              </p>
            </div>
          </Card>
        ))}
      </div>

      {/* Progress Bar */}
      <Card>
        <div className="space-y-2 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#352C28]">
              Overall Project Completion
            </span>
            <span className="font-semibold text-[#54856D]">
              {p.progress_percent}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E6D8CA]">
            <div
              className="h-full rounded-full bg-[#54856D] transition-all"
              style={{ width: `${p.progress_percent}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[#352C28]0">
            <span>Start: {p.start_date}</span>
            <span>Target End: {p.end_date ?? "Open"}</span>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Team Members */}
        <Card>
          <CardHeader
            title="Project Team"
            subtitle={`${detail.members.length} assigned members`}
            action={<Users className="h-4 w-4 text-[#776B63]" />}
          />
          <div className="space-y-2 p-5">
            {detail.members.length === 0 ? (
              <p className="text-xs text-[#352C28]0">No members assigned yet.</p>
            ) : (
              detail.members.map((m) => (
                <div
                  key={m.employee_id}
                  className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#352C28]">{m.employee_name}</p>
                    <p className="text-[11px] text-[#352C28]0">
                      {m.employee_code} · {m.designation}
                    </p>
                  </div>
                  <span className="rounded border border-[#D5B9A9] bg-[#E8D9C7]/55 px-2 py-0.5 text-[10px] uppercase text-[#352C28]">
                    {m.role}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Project Milestones */}
        <Card>
          <CardHeader
            title="Project Milestones"
            subtitle="Track key delivery dates and checkpoints"
            action={<Flag className="h-4 w-4 text-[#54856D]" />}
          />
          <div className="space-y-3 p-5">
            {detail.milestones.length === 0 ? (
              <p className="text-xs text-[#352C28]0">No milestones scheduled.</p>
            ) : (
              <div className="space-y-2">
                {detail.milestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#352C28]">{ms.title}</p>
                      {ms.description && (
                        <p className="text-[11px] text-[#352C28]0">
                          {ms.description}
                        </p>
                      )}
                    </div>
                    <span className="flex items-center gap-1 text-[11px] text-[#776B63]">
                      <Calendar className="h-3 w-3" /> {ms.due_date}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {isPrivileged && (
              <form
                onSubmit={(e) => void handleAddMilestone(e)}
                className="space-y-2 border-t border-[#E9DED2] pt-3"
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={msTitle}
                    onChange={(e) => setMsTitle(e.target.value)}
                    placeholder="Milestone title"
                    className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
                    required
                  />
                  <input
                    type="date"
                    value={msDate}
                    onChange={(e) => setMsDate(e.target.value)}
                    className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    value={msDesc}
                    onChange={(e) => setMsDesc(e.target.value)}
                    placeholder="Optional description..."
                    className="flex-1 rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
                  />
                  <button
                    type="submit"
                    disabled={addingMs}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </form>
            )}
          </div>
        </Card>
      </div>

      {/* Recent Tasks & Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Project Tasks"
            subtitle="Recent tasks in this project"
          />
          <div className="space-y-2 p-5">
            {detail.recent_tasks.length === 0 ? (
              <p className="text-xs text-[#352C28]0">
                No tasks created in this project yet.
              </p>
            ) : (
              detail.recent_tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#352C28]">
                      <span className="mr-1.5 font-mono text-[#B88B72]">
                        {t.task_code}
                      </span>
                      {t.title}
                    </p>
                    <p className="text-[11px] text-[#352C28]0">
                      {t.assigned_employee_name ?? "Unassigned"} · Due{" "}
                      {t.due_date}
                    </p>
                  </div>
                  <span className="rounded border border-[#D5B9A9] bg-[#E8D9C7]/55 px-2 py-0.5 text-[10px] capitalize text-[#352C28]">
                    {t.status.replace("_", " ")}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Activity"
            subtitle="Latest task workflow transitions"
          />
          <div className="space-y-2 p-5">
            {detail.recent_activity.length === 0 ? (
              <p className="text-xs text-[#352C28]0">No recent activity logged.</p>
            ) : (
              detail.recent_activity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between border-b border-[#E9DED2] py-1.5 text-xs last:border-b-0"
                >
                  <div>
                    <span className="font-medium text-[#352C28]">
                      {act.changed_by_name}
                    </span>{" "}
                    <span className="text-[#776B63]">
                      &rarr; {act.to_status.replace("_", " ")}
                    </span>
                    {act.comment && (
                      <p className="text-[11px] text-[#352C28]0">{act.comment}</p>
                    )}
                  </div>
                  <span className="text-[11px] text-[#352C28]0">
                    {new Date(act.changed_at).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
