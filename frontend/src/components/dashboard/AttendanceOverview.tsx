"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { AttendanceSummary } from "@/types/dashboard";

interface AttendanceSegment {
  key: "present" | "lateArrivals" | "onLeave" | "absent";
  label: string;
  count: number;
  color: string;
  badgeVariant: "emerald" | "amber" | "purple" | "rose";
}

export function AttendanceOverview({
  summary,
}: {
  summary: AttendanceSummary;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const segments: AttendanceSegment[] = [
    {
      key: "present",
      label: "Present",
      count: summary.present,
      color: "#10b981",
      badgeVariant: "emerald",
    },
    {
      key: "lateArrivals",
      label: "Late Arrivals",
      count: summary.lateArrivals,
      color: "#f59e0b",
      badgeVariant: "amber",
    },
    {
      key: "onLeave",
      label: "On Leave",
      count: summary.onLeave,
      color: "#8b5cf6",
      badgeVariant: "purple",
    },
    {
      key: "absent",
      label: "Absent",
      count: summary.absent,
      color: "#ef4444",
      badgeVariant: "rose",
    },
  ];

  const total = Math.max(1, summary.totalScheduled);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Attendance Overview"
        subtitle="Scheduled shift compliance across remote & hybrid staff."
        action={<Badge variant="amber">DEMO DATA</Badge>}
      />

      <div className="flex flex-1 flex-col justify-between gap-5 p-5">
        {/* Donut Chart */}
        <div className="flex items-center justify-center gap-6">
          <div className="relative h-32 w-32 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="#18181b"
                strokeWidth="12"
              />
              {segments.map((seg) => {
                const fraction = seg.count / total;
                const dashLength = fraction * circumference;
                const dashOffset = -cumulativeFraction * circumference;
                cumulativeFraction += fraction;

                const isDimmed = hoveredKey !== null && hoveredKey !== seg.key;

                return (
                  <circle
                    key={seg.key}
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={hoveredKey === seg.key ? "14" : "12"}
                    strokeDasharray={`${dashLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    className="cursor-pointer transition-all duration-150"
                    style={{ opacity: isDimmed ? 0.35 : 1 }}
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xl font-semibold tracking-tight text-zinc-50">
                {summary.attendanceRatePct}%
              </span>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                Present
              </span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="text-zinc-400">Scheduled Headcount</div>
            <div className="text-2xl font-semibold text-zinc-100">
              {summary.totalScheduled}
            </div>
            <div className="text-[11px] text-zinc-500">
              {summary.present + summary.lateArrivals} checked in today
            </div>
          </div>
        </div>

        {/* Breakdown Bars */}
        <div className="space-y-2.5">
          {segments.map((seg) => {
            const pct = Math.round((seg.count / total) * 1000) / 10;
            return (
              <div
                key={seg.key}
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
                className="rounded-md border border-zinc-800/70 bg-zinc-950/60 px-3 py-2 transition-colors hover:border-zinc-700"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="font-medium text-zinc-200">{seg.label}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-zinc-100">{seg.count}</span>
                    <span className="text-[11px] text-zinc-500">({pct}%)</span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(2, pct)}%`,
                      backgroundColor: seg.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
