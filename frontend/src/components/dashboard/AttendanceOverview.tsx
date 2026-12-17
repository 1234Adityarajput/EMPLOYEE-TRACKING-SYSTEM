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
  badgeLabel = "DEMO DATA",
}: {
  summary: AttendanceSummary;
  badgeLabel?: string;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const segments: AttendanceSegment[] = [
    {
      key: "present",
      label: "Present",
      count: summary.present,
      color: "#54856D",
      badgeVariant: "emerald",
    },
    {
      key: "lateArrivals",
      label: "Late Arrivals",
      count: summary.lateArrivals,
      color: "#C59653",
      badgeVariant: "amber",
    },
    {
      key: "onLeave",
      label: "On Leave",
      count: summary.onLeave,
      color: "#C99591",
      badgeVariant: "purple",
    },
    {
      key: "absent",
      label: "Absent",
      count: summary.absent,
      color: "#BB6666",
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
        action={
          <Badge variant={badgeLabel === "LIVE DB" ? "emerald" : "amber"}>
            {badgeLabel}
          </Badge>
        }
      />

      <div className="flex flex-1 flex-col justify-between gap-5 p-5">
        <div className="flex items-center justify-center gap-6">
          <div className="relative h-32 w-32 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="#E9DED2"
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
              <span className="font-heading text-xl font-bold tracking-tight text-[#352C28]">
                {summary.attendanceRatePct}%
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#776B63]">
                Present
              </span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="text-[#776B63]">Scheduled Headcount</div>
            <div className="font-heading text-2xl font-bold text-[#352C28]">
              {summary.totalScheduled}
            </div>
            <div className="text-[11px] text-[#A59A91]">
              {summary.present + summary.lateArrivals} checked in today
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {segments.map((seg) => {
            const pct = Math.round((seg.count / total) * 1000) / 10;
            return (
              <div
                key={seg.key}
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
                className="rounded-[10px] border border-[#E9DED2] bg-white px-3 py-2 transition-colors hover:border-[#D5B9A9]"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="font-medium text-[#352C28]">
                      {seg.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-semibold text-[#352C28]">
                      {seg.count}
                    </span>
                    <span className="text-[11px] text-[#776B63]">({pct}%)</span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F5EFE6]">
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
