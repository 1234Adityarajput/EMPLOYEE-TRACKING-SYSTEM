"use client";

import { useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import type { TaskStatus, TaskSummaryRead } from "@/types/task-management";

const KANBAN_COLUMNS: Array<{
  key: TaskStatus;
  label: string;
  accent: string;
}> = [
  { key: "to_do", label: "To Do", accent: "border-zinc-700" },
  { key: "in_progress", label: "In Progress", accent: "border-purple-500/60" },
  { key: "blocked", label: "Blocked", accent: "border-rose-500/60" },
  { key: "submitted", label: "Submitted", accent: "border-amber-500/60" },
  { key: "under_review", label: "Under Review", accent: "border-indigo-500/60" },
  { key: "completed", label: "Completed", accent: "border-emerald-500/60" },
];

const PRIORITY_STYLE: Record<string, string> = {
  critical: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  high: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  medium: "border-purple-500/40 bg-purple-500/15 text-purple-300",
  low: "border-zinc-700 bg-zinc-800 text-zinc-300",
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
            className={`flex min-h-[380px] min-w-[220px] flex-col rounded-xl border bg-[#111114] p-3 transition-colors ${
              isOver
                ? "border-purple-500 bg-purple-950/20"
                : `${col.accent}`
            }`}
          >
            <div className="mb-3 flex items-center justify-between border-b border-zinc-800 pb-2">
              <span className="text-xs font-semibold text-zinc-200">
                {col.label}
              </span>
              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                {colTasks.length}
              </span>
            </div>

            <div className="flex-1 space-y-2.5">
              {colTasks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-800 px-3 py-6 text-center text-[11px] text-zinc-600">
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
                    className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-950/90 p-3 transition hover:border-purple-500/50"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] text-zinc-400">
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
                    <p className="line-clamp-2 text-xs font-medium text-zinc-100">
                      {task.title}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-zinc-500">
                      {task.project_name}
                    </p>

                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${task.progress_percent}%` }}
                      />
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[11px]">
                      <span className="truncate text-zinc-400">
                        {task.assigned_employee_name ?? "Unassigned"}
                      </span>
                      <span
                        className={`flex items-center gap-1 ${
                          task.is_overdue && task.status !== "completed"
                            ? "text-rose-400"
                            : "text-zinc-500"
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
