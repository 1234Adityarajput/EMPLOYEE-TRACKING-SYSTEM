"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";
import type { EmployeeListItem } from "@/types/employee-management";
import type { ProjectRead, TaskCalendarItem } from "@/types/task-management";

type CalendarMode = "month" | "week" | "day";

interface TaskCalendarViewProps {
  items: TaskCalendarItem[];
  projects: ProjectRead[];
  employees: EmployeeListItem[];
  selectedProjectId: string;
  selectedEmployeeId: string;
  onProjectFilterChange: (id: string) => void;
  onEmployeeFilterChange: (id: string) => void;
  onSelectTaskItem: (taskId: string) => void;
}

function fmtIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function TaskCalendarView({
  items,
  projects,
  employees,
  selectedProjectId,
  selectedEmployeeId,
  onProjectFilterChange,
  onEmployeeFilterChange,
  onSelectTaskItem,
}: TaskCalendarViewProps) {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());

  const shiftCursor = (delta: number) => {
    const next = new Date(cursorDate);
    if (mode === "month") next.setMonth(next.getMonth() + delta);
    else if (mode === "week") next.setDate(next.getDate() + delta * 7);
    else next.setDate(next.getDate() + delta);
    setCursorDate(next);
  };

  const days = useMemo(() => {
    const res: Date[] = [];
    if (mode === "day") {
      res.push(new Date(cursorDate));
      return res;
    }
    if (mode === "week") {
      const start = new Date(cursorDate);
      start.setDate(start.getDate() - start.getDay());
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        res.push(d);
      }
      return res;
    }
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);
    for (let i = 0; i < 35; i += 1) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      res.push(d);
    }
    return res;
  }, [cursorDate, mode]);

  const titleLabel =
    mode === "month"
      ? cursorDate.toLocaleDateString([], { month: "long", year: "numeric" })
      : mode === "week"
        ? `Week of ${days[0].toLocaleDateString([], { month: "short", day: "numeric" })}`
        : cursorDate.toLocaleDateString([], {
            weekday: "long",
            month: "short",
            day: "numeric",
            year: "numeric",
          });

  return (
    <div className="space-y-4 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftCursor(-1)}
            className="rounded-lg border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[170px] text-center text-sm font-semibold text-[#352C28]">
            {titleLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftCursor(1)}
            className="rounded-lg border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1 text-xs text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedProjectId}
            onChange={(e) => onProjectFilterChange(e.target.value)}
            className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={selectedEmployeeId}
            onChange={(e) => onEmployeeFilterChange(e.target.value)}
            className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
          >
            <option value="">All Employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.full_name}
              </option>
            ))}
          </select>

          <div className="flex overflow-hidden rounded-lg border border-[#E9DED2] bg-white text-xs">
            {(["month", "week", "day"] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 capitalize ${
                  mode === m
                    ? "bg-[#C99591] text-white"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {mode !== "day" && (
        <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-[#352C28]0">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
      )}

      <div
        className={`grid gap-2 ${
          mode === "day" ? "grid-cols-1" : "grid-cols-7"
        }`}
      >
        {days.map((day) => {
          const dayIso = fmtIso(day);
          const todayIso = fmtIso(new Date());
          const dayItems = items.filter(
            (item) => item.due_date === dayIso || item.start_date === dayIso
          );
          return (
            <div
              key={dayIso}
              className={`min-h-[108px] rounded-lg border p-2 ${
                dayIso === todayIso
                  ? "border-purple-500/60 bg-purple-950/15"
                  : "border-[#E9DED2] bg-[#F5EFE6]/75"
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span
                  className={
                    dayIso === todayIso
                      ? "font-semibold text-[#8A614A]"
                      : "text-[#776B63]"
                  }
                >
                  {day.getDate()}
                </span>
                {dayItems.length > 0 && (
                  <span className="text-[10px] text-[#352C28]0">
                    {dayItems.length}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                {dayItems.map((it) => {
                  const isStartOnly =
                    it.start_date === dayIso && it.due_date !== dayIso;
                  const cls =
                    it.item_type === "milestone"
                      ? "border-[#54856D]/35 bg-[#54856D]/14 text-[#3E6B55]"
                      : it.is_overdue && it.status !== "completed"
                        ? "border-[#BB6666]/35 bg-[#BB6666]/14 text-[#9E4949]"
                        : isStartOnly
                          ? "border-[#D5B9A9] bg-[#E8D9C7]/55 text-[#352C28]"
                          : "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]";
                  return (
                    <button
                      key={`${it.id}-${isStartOnly ? "s" : "d"}`}
                      type="button"
                      onClick={() => {
                        if (it.item_type === "task") onSelectTaskItem(it.id);
                      }}
                      className={`flex w-full items-center gap-1 truncate rounded border px-1.5 py-0.5 text-left text-[10px] hover:brightness-125 ${cls}`}
                      title={`${it.title} (${it.project_name})`}
                    >
                      {it.item_type === "milestone" && (
                        <Flag className="h-2.5 w-2.5 shrink-0" />
                      )}
                      <span className="truncate">
                        {isStartOnly ? "Start: " : ""}
                        {it.task_code ? `${it.task_code} ` : ""}
                        {it.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
