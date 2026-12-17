"use client";

import { Card, CardHeader } from "@/components/ui/Card";
import type { TaskAnalyticsResponse, TaskStatus } from "@/types/task-management";

const STATUS_META: Array<{ key: TaskStatus; label: string; bar: string }> = [
  { key: "to_do", label: "To Do", bar: "bg-[#A89789]" },
  { key: "in_progress", label: "In Progress", bar: "bg-[#C99591]" },
  { key: "blocked", label: "Blocked", bar: "bg-[#BB6666]" },
  { key: "submitted", label: "Submitted", bar: "bg-[#C59653]" },
  { key: "under_review", label: "Under Review", bar: "bg-[#7189A8]" },
  { key: "completed", label: "Completed", bar: "bg-[#54856D]" },
  { key: "rejected", label: "Rejected", bar: "bg-[#B88B72]" },
];

export function TaskAnalyticsCharts({
  analytics,
}: {
  analytics: TaskAnalyticsResponse;
}) {
  const maxTrend = Math.max(
    1,
    ...analytics.daily_trend.map((d) =>
      Math.max(d.created_count, d.completed_count)
    )
  );
  const totalStatus = Math.max(
    1,
    Object.values(analytics.status_distribution).reduce((acc, v) => acc + v, 0)
  );

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Tasks Created vs Completed Over Time */}
      <Card>
        <CardHeader
          title="Tasks Created vs Completed"
          subtitle="Daily throughput across selected period"
          action={
            <div className="flex items-center gap-3 text-[11px] text-[#776B63]">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#C99591]" />
                Created
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#54856D]" />
                Completed
              </span>
            </div>
          }
        />
        <div className="p-5">
          {analytics.daily_trend.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#352C28]0">
              No daily trend data in selected window.
            </p>
          ) : (
            <div className="flex h-44 items-end gap-2 pt-4">
              {analytics.daily_trend.slice(-10).map((point) => {
                const cPct = Math.round((point.created_count / maxTrend) * 100);
                const dPct = Math.round((point.completed_count / maxTrend) * 100);
                return (
                  <div
                    key={point.date}
                    className="flex flex-1 flex-col items-center gap-1.5"
                    title={`${point.date}: ${point.created_count} created, ${point.completed_count} completed`}
                  >
                    <div className="flex h-32 w-full items-end justify-center gap-1">
                      <div
                        className="w-2.5 rounded-t bg-[#C99591] transition-all"
                        style={{ height: `${Math.max(4, cPct)}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-[#54856D] transition-all"
                        style={{ height: `${Math.max(4, dPct)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-[#352C28]0">
                      {point.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {/* Task Status Distribution */}
      <Card>
        <CardHeader
          title="Task Status Distribution"
          subtitle="Live workflow stage allocation"
        />
        <div className="space-y-2.5 p-5">
          {STATUS_META.map((s) => {
            const count = analytics.status_distribution[s.key] ?? 0;
            const pct = Math.round((count / totalStatus) * 100);
            return (
              <div key={s.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#352C28]">{s.label}</span>
                  <span className="tabular-nums text-[#776B63]">
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E6D8CA]">
                  <div
                    className={`h-full rounded-full ${s.bar} transition-all`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Department-Wise Task Completion */}
      <Card>
        <CardHeader
          title="Department Completion"
          subtitle="Completed vs total tasks per department"
        />
        <div className="space-y-3 p-5">
          {analytics.department_completion.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#352C28]0">
              No department task records found.
            </p>
          ) : (
            analytics.department_completion.map((dept) => (
              <div
                key={dept.department_id ?? dept.department_name}
                className="rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/75 p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#352C28]">
                    {dept.department_name}
                  </span>
                  <span className="font-semibold text-[#54856D]">
                    {dept.completion_rate.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E6D8CA]">
                  <div
                    className="h-full rounded-full bg-[#54856D] transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, dept.completion_rate))}%`,
                    }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#352C28]0">
                  {dept.completed_tasks} of {dept.total_tasks} tasks completed
                </p>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
