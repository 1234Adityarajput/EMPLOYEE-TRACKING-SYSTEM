"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type {
  AttendanceDistribution,
  DailyAttendanceTrendPoint,
  DepartmentAttendanceComparisonItem,
  TrendRange,
} from "@/types/attendance-management";

interface AttendanceChartsPanelProps {
  distribution: AttendanceDistribution;
  dailyTrend: DailyAttendanceTrendPoint[];
  departmentComparison?: DepartmentAttendanceComparisonItem[];
  trendRange: TrendRange;
  onTrendRangeChange: (range: TrendRange) => void;
  isDemoMode: boolean;
}

export function AttendanceChartsPanel({
  distribution,
  dailyTrend,
  departmentComparison = [],
  trendRange,
  onTrendRangeChange,
  isDemoMode,
}: AttendanceChartsPanelProps) {
  const [hoveredSeg, setHoveredSeg] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const segments = [
    { key: "present", label: "Present", count: distribution.present, color: "#54856D" },
    { key: "late", label: "Late", count: distribution.late, color: "#C59653" },
    { key: "half_day", label: "Half Day", count: distribution.half_day, color: "#B88B72" },
    { key: "on_leave", label: "On Leave", count: distribution.on_leave, color: "#C99591" },
    { key: "absent", label: "Absent", count: distribution.absent, color: "#BB6666" },
  ];

  const totalDist = Math.max(
    1,
    segments.reduce((acc, s) => acc + s.count, 0)
  );
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;

  // Trend chart coordinates
  const width = 660;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxHeadcount = Math.max(
    10,
    ...dailyTrend.map((d) => Math.max(d.present, d.absent, d.late))
  );
  const yMax = Math.ceil(maxHeadcount / 5) * 5;

  const coords = (idx: number, val: number) => ({
    x:
      dailyTrend.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (dailyTrend.length - 1)) * plotW,
    y: padT + plotH - (val / yMax) * plotH,
  });

  const buildPath = (fn: (pt: DailyAttendanceTrendPoint) => number) =>
    dailyTrend
      .map((pt, idx) => {
        const { x, y } = coords(idx, fn(pt));
        return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");

  const activePoint =
    hoveredIdx !== null && dailyTrend[hoveredIdx]
      ? dailyTrend[hoveredIdx]
      : dailyTrend[dailyTrend.length - 1];

  const labelStep =
    dailyTrend.length > 35 ? 10 : dailyTrend.length > 14 ? 5 : 1;

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      {/* Attendance Distribution */}
      <Card className="flex flex-col">
        <CardHeader
          title="Attendance Distribution"
          subtitle="Breakdown across Present, Absent, Late, On Leave & Half Day."
          action={
            <Badge variant={isDemoMode ? "amber" : "emerald"}>
              {isDemoMode ? "DEMO" : "LIVE"}
            </Badge>
          }
        />

        <div className="flex flex-1 flex-col justify-between gap-4 p-5">
          <div className="flex items-center justify-center gap-6">
            <div className="relative h-28 w-28 shrink-0">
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
                  const frac = seg.count / totalDist;
                  const dash = frac * circumference;
                  const offset = -offsetAcc * circumference;
                  offsetAcc += frac;
                  const dim = hoveredSeg !== null && hoveredSeg !== seg.key;
                  return (
                    <circle
                      key={seg.key}
                      cx="60"
                      cy="60"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredSeg === seg.key ? "14" : "12"}
                      strokeDasharray={`${dash} ${circumference}`}
                      strokeDashoffset={offset}
                      style={{ opacity: dim ? 0.3 : 1 }}
                      className="cursor-pointer transition-all"
                      onMouseEnter={() => setHoveredSeg(seg.key)}
                      onMouseLeave={() => setHoveredSeg(null)}
                    />
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-semibold text-[#352C28]">
                  {segments.reduce((a, b) => a + b.count, 0)}
                </span>
                <span className="text-[10px] uppercase text-[#352C28]0">
                  Records
                </span>
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <div className="text-[#776B63]">Attendance Rate</div>
              <div className="text-2xl font-semibold text-[#54856D]">
                {Math.round(
                  ((distribution.present +
                    distribution.late +
                    distribution.half_day) /
                    totalDist) *
                    1000
                ) / 10}
                %
              </div>
              <div className="text-[11px] text-[#352C28]0">
                {distribution.holiday} holiday record(s)
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {segments.map((seg) => {
              const pct = Math.round((seg.count / totalDist) * 1000) / 10;
              return (
                <div
                  key={seg.key}
                  onMouseEnter={() => setHoveredSeg(seg.key)}
                  onMouseLeave={() => setHoveredSeg(null)}
                  className="flex items-center justify-between rounded border border-[#E9DED2] bg-[#F5EFE6]/75 px-3 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-[#352C28]">{seg.label}</span>
                  </div>
                  <div className="font-mono text-[#352C28]">
                    {seg.count}{" "}
                    <span className="text-[11px] text-[#352C28]0">({pct}%)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Daily Attendance Trend */}
      <Card className="xl:col-span-2">
        <CardHeader
          title="Daily Attendance Trend"
          subtitle="Daily present, absent, late arrivals, and attendance percentage."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isDemoMode ? "amber" : "emerald"}>
                {isDemoMode ? "DEMO" : "LIVE"}
              </Badge>
              <div className="inline-flex rounded-md border border-[#E9DED2] bg-white p-0.5 text-xs">
                {(
                  [
                    ["7d", "Last 7 Days"],
                    ["30d", "Last 30 Days"],
                    ["90d", "Last 90 Days"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onTrendRangeChange(key);
                      setHoveredIdx(null);
                    }}
                    className={`rounded px-2.5 py-1 font-medium transition-colors ${
                      trendRange === key
                        ? "bg-[#C99591]/18 text-[#493A34]"
                        : "text-[#776B63] hover:text-[#352C28]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          }
        />

        <div className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#3E6B55]">
                <span className="h-2 w-2 rounded-full bg-[#54856D]" />
                Present
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#8C6429]">
                <span className="h-2 w-2 rounded-full bg-[#C59653]" />
                Late
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#9E4949]">
                <span className="h-2 w-2 rounded-full bg-[#BB6666]" />
                Absent
              </span>
            </div>

            {activePoint ? (
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span className="text-[#776B63]">{activePoint.label}:</span>
                <span className="text-[#54856D]">
                  {activePoint.present} present
                </span>
                <span className="text-[#A87A35]">{activePoint.late} late</span>
                <span className="text-[#BB6666]">
                  {activePoint.absent} absent
                </span>
                <span className="text-[#8A614A]">
                  ({activePoint.attendance_percentage}%)
                </span>
              </div>
            ) : null}
          </div>

          <div className="rounded-md border border-[#E9DED2] bg-[#F5EFE6] p-2">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-52 w-full select-none"
              role="img"
              aria-label="Daily attendance trend chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                const y = padT + plotH * (1 - r);
                return (
                  <g key={r}>
                    <line
                      x1={padL}
                      x2={width - padR}
                      y1={y}
                      y2={y}
                      stroke="#E9DED2"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#776B63"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {Math.round(yMax * r)}
                    </text>
                  </g>
                );
              })}

              {dailyTrend.length > 1 ? (
                <>
                  <path
                    d={buildPath((d) => d.present)}
                    fill="none"
                    stroke="#54856D"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d={buildPath((d) => d.late)}
                    fill="none"
                    stroke="#C59653"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <path
                    d={buildPath((d) => d.absent)}
                    fill="none"
                    stroke="#BB6666"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                  />
                </>
              ) : null}

              {dailyTrend.map((pt, idx) => {
                const x = coords(idx, 0).x;
                const colW =
                  dailyTrend.length > 1 ? plotW / (dailyTrend.length - 1) : plotW;
                const isHover = hoveredIdx === idx;
                return (
                  <g key={pt.date}>
                    {isHover ? (
                      <line
                        x1={x}
                        x2={x}
                        y1={padT}
                        y2={padT + plotH}
                        stroke="#D5B9A9"
                      />
                    ) : null}

                    {dailyTrend.length <= 31 || isHover ? (
                      <circle
                        cx={x}
                        cy={coords(idx, pt.present).y}
                        r={isHover ? 4.5 : 2.6}
                        fill="#54856D"
                        stroke="#FAF7F2"
                        strokeWidth="1.2"
                      />
                    ) : null}

                    {idx % labelStep === 0 ? (
                      <text
                        x={x}
                        y={height - 6}
                        textAnchor="middle"
                        fill={isHover ? "#352C28" : "#776B63"}
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {pt.label}
                      </text>
                    ) : null}

                    <rect
                      x={x - colW / 2}
                      y={padT}
                      width={colW}
                      height={plotH + 16}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </Card>
      {/* Department-Wise Attendance Comparison */}
      {departmentComparison.length > 0 ? (
        <Card className="xl:col-span-3">
          <CardHeader
            title="Department-Wise Attendance Comparison"
            subtitle="Attendance rate across departments in the selected period."
            action={
              <Badge variant={isDemoMode ? "amber" : "emerald"}>
                {isDemoMode ? "DEMO" : "LIVE"}
              </Badge>
            }
          />
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {departmentComparison.map((dept) => (
              <div
                key={dept.department_id}
                className="rounded-md border border-[#E9DED2] bg-[#F5EFE6]/75 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-[#352C28]">
                    {dept.department_name}
                  </span>
                  <span className="font-mono font-semibold text-[#54856D]">
                    {dept.attendance_percentage}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                  <div
                    className="h-full rounded-full bg-[#C99591] transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, dept.attendance_percentage))}%`,
                    }}
                  />
                </div>
                <div className="mt-1.5 text-[11px] text-[#352C28]0">
                  {dept.employee_count} active employee
                  {dept.employee_count === 1 ? "" : "s"}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
