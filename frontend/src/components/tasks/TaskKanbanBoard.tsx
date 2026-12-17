"use client";

import { useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import type { TaskStatus, TaskSummaryRead } from "@/types/task-management";

const KANBAN_COLUMNS: Array<{
  key: TaskStatus;
  label: string;
  accent: string;
}> = [
  { key: "to_do", label: "To Do", accent: "border-[#D5B9A9]" },
  { key: "in_progress", label: "In Progress", accent: "border-purple-500/60" },
  { key: "blocked", label: "Blocked", accent: "border-rose-500/60" },
  { key: "submitted", label: "Submitted", accent: "border-amber-500/60" },
  { key: "under_review", label: "Under Review", accent: "border-indigo-500/60" },
  { key: "completed", label: "Completed", accent: "border-emerald-500/60" },
];

const PRIORITY_STYLE: Record<string, string> = {
  critical: "border-[#BB6666]/35 bg-[#BB6666]/14 text-[#9E4949]",
  high: "border-[#C59653]/35 bg-[#C59653]/14 text-[#8C6429]",
  medium: "border-[#D5B9A9] bg-[#C99591]/15 text-[#8A614A]",
  low: "border-[#D5B9A9] bg-[#E6D8CA] text-[#352C28]",
};

interface TaskKanbanBoardProps {
  tasks: TaskSummaryRead[];
  onOpenTask: (task: TaskSummaryRead) => void;
  onTransitionStatus: (task: TaskSummaryRead, targetStatus: TaskStatus) => Promise<void>;
}

export function TaskKanbanBoard({
  tasks,
  onOpenTask,
  onTransitionStatus,
}: TaskKanbanBoardProps) {
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  return (
    <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-3 xl:grid-cols-6">
      {KANBAN_COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.key);
        const isOver = dragOverCol === col.key;
        return (
          <div
            key={col.key}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverCol(col.key);
            }}
            onDragLeave={() => setDragOverCol(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverCol(null);
              const tid = e.dataTransfer.getData("text/plain") || draggedTaskId;
              const targetTask = tasks.find((t) => t.id === tid);
              if (targetTask && targetTask.status !== col.key) {
                void onTransitionStatus(targetTask, col.key);
              }
              setDraggedTaskId(null);
            }}
            className={`flex min-h-[380px] min-w-[220px] flex-col rounded-xl border bg-[#FAF7F2] p-3 transition-colors ${
              isOver
                ? "border-purple-500 bg-purple-950/20"
                : `${col.accent}`
            }`}
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#E9DED2] pb-2">
              <span className="text-xs font-semibold text-[#352C28]">
                {col.label}
              </span>
              <span className="rounded-full bg-[#E6D8CA] px-2 py-0.5 text-[11px] font-medium text-[#352C28]">
                {colTasks.length}
              </span>
            </div>

            <div className="flex-1 space-y-2.5">
              {colTasks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#E9DED2] px-3 py-6 text-center text-[11px] text-[#A59A91]">
                  Drop task here
                </div>
              ) : (
                colTasks.map((task) => (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedTaskId(task.id);
                      e.dataTransfer.setData("text/plain", task.id);
                    }}
                    onDragEnd={() => {
                      setDraggedTaskId(null);
                      setDragOverCol(null);
                    }}
                    onClick={() => onOpenTask(task)}
                    className="cursor-pointer rounded-lg border border-[#E9DED2] bg-white p-3 transition hover:border-purple-500/50"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] text-[#776B63]">
                        {task.task_code}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                          PRIORITY_STYLE[task.priority] ?? PRIORITY_STYLE.medium
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs font-medium text-[#352C28]">
                      {task.title}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-[#352C28]0">
                      {task.project_name}
                    </p>

                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E6D8CA]">
                      <div
                        className="h-full rounded-full bg-[#54856D]"
                        style={{ width: `${task.progress_percent}%` }}
                      />
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[11px]">
                      <span className="truncate text-[#776B63]">
                        {task.assigned_employee_name ?? "Unassigned"}
                      </span>
                      <span
                        className={`flex items-center gap-1 ${
                          task.is_overdue && task.status !== "completed"
                            ? "text-[#BB6666]"
                            : "text-[#352C28]0"
                        }`}
                      >
                        {task.is_overdue && task.status !== "completed" ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {task.due_date.slice(5)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
