"use client";

import { useState } from "react";
import { Card, CardHeader } from "@/components/ui/Card";
import type {
  DailyProductivityTrendPoint,
  DepartmentComparisonPoint,
  PeriodSummaryBucket,
  TimeDistributionSlice,
} from "@/types/analytics-reporting";

export function WorkingVsActiveChart({
  dailyTrends,
}: {
  dailyTrends: DailyProductivityTrendPoint[];
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = dailyTrends.slice(-21);
  const w = 640;
  const h = 210;
  const padL = 40;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(p.working_hours, p.active_hours))
  );
  const slot = points.length > 0 ? plotW / points.length : plotW;
  const barW = Math.min(18, Math.max(5, slot * 0.34));

  return (
    <Card>
      <CardHeader
        title="Working Hours vs Active Hours"
        subtitle="Non-overlapping tracked working hours compared against eligible active intervals"
        action={
          <div className="flex items-center gap-3 text-[11px] text-[#776B63]">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#C99591]" />
              Working
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#54856D]" />
              Active
            </span>
          </div>
        }
      />
      <div className="p-4">
        {points.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-xs text-[#352C28]0">
            No session data recorded in this date window.
          </div>
        ) : (
          <div className="relative">
            <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
              {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                const y = padT + plotH * (1 - r);
                return (
                  <g key={r}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={w - padR}
                      y2={y}
                      stroke="#E9DED2"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-[#776B63] text-[10px]"
                    >
                      {(maxVal * r).toFixed(0)}h
                    </text>
                  </g>
                );
              })}

              {points.map((pt, i) => {
                const cx = padL + i * slot + slot / 2;
                const wH = (pt.working_hours / maxVal) * plotH;
                const aH = (pt.active_hours / maxVal) * plotH;
                return (
                  <g
                    key={pt.date}
                    onMouseEnter={() => setHovered(i)}
                    onMouseLeave={() => setHovered(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - barW - 1}
                      y={padT + plotH - wH}
                      width={barW}
                      height={Math.max(1, wH)}
                      rx={2}
                      fill="#C99591"
                      opacity={hovered === i ? 1 : 0.85}
                    />
                    <rect
                      x={cx + 1}
                      y={padT + plotH - aH}
                      width={barW}
                      height={Math.max(1, aH)}
                      rx={2}
                      fill="#54856D"
                      opacity={hovered === i ? 1 : 0.85}
                    />
                    {(points.length <= 10 || i % Math.ceil(points.length / 7) === 0) ? (
                      <text
                        x={cx}
                        y={h - 6}
                        textAnchor="middle"
                        className="fill-[#776B63] text-[9px]"
                      >
                        {pt.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
            {hovered !== null && points[hovered] ? (
              <div className="mt-2 flex items-center justify-between rounded border border-[#E9DED2] bg-white px-3 py-1.5 text-[11px] text-[#352C28]">
                <span className="font-medium text-[#352C28]">{points[hovered].date}</span>
                <span>
                  Working: <strong className="text-[#8A614A]">{points[hovered].working_hours}h</strong> ·
                  Active: <strong className="text-[#3E6B55]">{points[hovered].active_hours}h</strong> ·
                  Idle: <strong className="text-[#8C6429]">{points[hovered].idle_hours}h</strong>
                </span>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </Card>
  );
}

export function DistributionCard({
  title,
  subtitle,
  slices,
  colorMap,
}: {
  title: string;
  subtitle: string;
  slices: TimeDistributionSlice[];
  colorMap: Record<string, string>;
}) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="space-y-3 p-5">
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
          {slices.map((s) => (
            <div
              key={s.key}
              style={{
                width: `${s.percentage}%`,
                backgroundColor: colorMap[s.key] ?? "#A89789",
              }}
              title={`${s.label}: ${s.hours}h (${s.percentage}%)`}
            />
          ))}
        </div>
        <div className="space-y-2.5 pt-1">
          {slices.map((s) => (
            <div key={s.key} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: colorMap[s.key] ?? "#A89789" }}
                />
                <span className="text-[#352C28]">{s.label}</span>
              </div>
              <div className="font-mono text-[#776B63]">
                <span className="text-[#352C28]">{s.hours}h</span> ({s.percentage}%)
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

export function ProductivityTrendLineChart({
  title,
  subtitle,
  points,
  mode,
}: {
  title: string;
  subtitle: string;
  points: Array<{ label: string; productivity_percentage: number | null; working_hours: number; tasks_completed: number }>;
  mode: "productivity" | "working" | "tasks";
}) {
  const w = 520;
  const h = 175;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = points.map((p) =>
    mode === "productivity"
      ? (p.productivity_percentage ?? 0)
      : mode === "working"
        ? p.working_hours
        : p.tasks_completed
  );
  const maxVal = mode === "productivity" ? 100 : Math.max(1, ...vals);

  const coords = points.map((p, idx) => {
    const x =
      points.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (points.length - 1)) * plotW;
    const v =
      mode === "productivity"
        ? (p.productivity_percentage ?? 0)
        : mode === "working"
          ? p.working_hours
          : p.tasks_completed;
    const y = padT + plotH - (v / maxVal) * plotH;
    return { x, y, v, label: p.label, hasPct: p.productivity_percentage !== null };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const stroke =
    mode === "productivity"
      ? "#54856D"
      : mode === "working"
        ? "#C99591"
        : "#C59653";

  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="p-4">
        {points.length === 0 ? (
          <div className="flex h-36 items-center justify-center text-xs text-[#352C28]0">
            No trend data available.
          </div>
        ) : (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
            {[0, 0.5, 1].map((r) => {
              const y = padT + plotH * (1 - r);
              return (
                <g key={r}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={w - padR}
                    y2={y}
                    stroke="#E9DED2"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[#776B63] text-[10px]"
                  >
                    {mode === "productivity"
                      ? `${Math.round(maxVal * r)}%`
                      : mode === "working"
                        ? `${(maxVal * r).toFixed(0)}h`
                        : `${Math.round(maxVal * r)}`}
                  </text>
                </g>
              );
            })}
            {coords.length >= 2 ? (
              <polyline
                fill="none"
                stroke={stroke}
                strokeWidth="2.2"
                points={polyline}
              />
            ) : null}
            {coords.map((c, i) => (
              <g key={`${c.label}-${i}`}>
                <circle cx={c.x} cy={c.y} r={3.5} fill={stroke} />
                {(points.length <= 8 || i % Math.ceil(points.length / 6) === 0) ? (
                  <text
                    x={c.x}
                    y={h - 6}
                    textAnchor="middle"
                    className="fill-[#776B63] text-[9px]"
                  >
                    {c.label}
                  </text>
                ) : null}
              </g>
            ))}
          </svg>
        )}
      </div>
    </Card>
  );
}

export function PeriodTrendBarCard({
  title,
  subtitle,
  buckets,
}: {
  title: string;
  subtitle: string;
  buckets: PeriodSummaryBucket[];
}) {
  const maxHours = Math.max(1, ...buckets.map((b) => b.working_hours));
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="space-y-3 p-5">
        {buckets.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#352C28]0">No period summaries available.</p>
        ) : (
          buckets.map((b) => (
            <div key={b.period_label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#352C28]">{b.period_label}</span>
                <span className="font-mono text-[#776B63]">
                  {b.working_hours}h work ·{" "}
                  <span className="text-[#54856D]">
                    {b.productivity_percentage !== null ? `${b.productivity_percentage}%` : "No app data"}
                  </span>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                <div
                  className="h-full rounded-full bg-[#C99591]"
                  style={{ width: `${Math.min(100, (b.working_hours / maxHours) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

export function DepartmentComparisonChart({
  departments,
}: {
  departments: DepartmentComparisonPoint[];
}) {
  const maxHrs = Math.max(1, ...departments.map((d) => d.total_working_hours));
  return (
    <Card>
      <CardHeader
        title="Department-Wise Working-Hour & Productivity Comparison"
        subtitle="Scoped by your role permissions; compares tracked working hours, active hours, and productivity"
      />
      <div className="space-y-3.5 p-5">
        {departments.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#352C28]0">
            No departments available in your access scope.
          </p>
        ) : (
          departments.map((d) => (
            <div
              key={d.department_id}
              className="rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/75 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-[#352C28]">{d.department_name}</span>
                  <span className="ml-2 text-[#352C28]0">({d.employee_count} employees)</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                  <span className="text-[#8A614A]">{d.total_working_hours}h total</span>
                  <span className="text-[#3E6B55]">{d.active_hours}h active</span>
                  <span className="text-[#8C6429]">
                    {d.productivity_percentage !== null ? `${d.productivity_percentage}% prod` : "No app data"}
                  </span>
                  <span className="text-[#776B63]">
                    {d.task_completion_rate !== null ? `${d.task_completion_rate}% tasks` : "— tasks"}
                  </span>
                </div>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C99591] to-[#54856D]"
                  style={{ width: `${Math.min(100, (d.total_working_hours / maxHrs) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
