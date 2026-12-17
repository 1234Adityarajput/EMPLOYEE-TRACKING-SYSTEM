"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { ActivityTimeframe, WorkforceActivityPoint } from "@/types/dashboard";

interface WorkforceActivityChartProps {
  timeframe: ActivityTimeframe;
  onTimeframeChange: (tf: ActivityTimeframe) => void;
  seriesByTimeframe: Record<ActivityTimeframe, WorkforceActivityPoint[]>;
  badgeLabel?: string;
}

const TIMEFRAME_OPTIONS: { key: ActivityTimeframe; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
];

export function WorkforceActivityChart({
  timeframe,
  onTimeframeChange,
  seriesByTimeframe,
  badgeLabel = "DEMO DATA",
}: WorkforceActivityChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [visibleSeries, setVisibleSeries] = useState({
    active: true,
    idle: true,
    onBreak: true,
  });

  const data = seriesByTimeframe[timeframe] ?? [];
  const width = 680;
  const height = 240;
  const padL = 38;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    40,
    ...data.map((d) =>
      Math.max(
        visibleSeries.active ? d.active : 0,
        visibleSeries.idle ? d.idle : 0,
        visibleSeries.onBreak ? d.onBreak : 0
      )
    )
  );
  const yMax = Math.ceil(maxVal / 25) * 25;

  const getCoords = (index: number, value: number) => {
    const x =
      data.length <= 1
        ? padL + plotW / 2
        : padL + (index / (data.length - 1)) * plotW;
    const y = padT + plotH - (value / yMax) * plotH;
    return { x, y };
  };

  const buildPath = (extractor: (pt: WorkforceActivityPoint) => number) =>
    data
      .map((pt, idx) => {
        const { x, y } = getCoords(idx, extractor(pt));
        return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");

  const activePoint =
    hoveredIdx !== null && data[hoveredIdx]
      ? data[hoveredIdx]
      : data[data.length - 1];

  return (
    <Card>
      <CardHeader
        title="Workforce Activity"
        subtitle="Active, idle, and break headcount distribution across selected period."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={badgeLabel === "LIVE DB" ? "emerald" : "amber"}>
              {badgeLabel}
            </Badge>
            <div className="inline-flex rounded-[9px] border border-[#E9DED2] bg-[#F5EFE6] p-0.5 text-xs">
              {TIMEFRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    onTimeframeChange(opt.key);
                    setHoveredIdx(null);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    timeframe === opt.key
                      ? "bg-[#C99591]/22 text-[#493A34]"
                      : "text-[#776B63] hover:text-[#352C28]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        }
      />

      <div className="p-5">
        {/* Series Toggles & Live Hover Readout */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setVisibleSeries((s) => ({ ...s, active: !s.active }))
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-opacity ${
                visibleSeries.active
                  ? "border-[#54856D]/35 bg-[#54856D]/12 text-[#3E6B55]"
                  : "border-[#E9DED2] bg-white text-[#A59A91] opacity-65"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-[#54856D]" />
              <span>Active</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setVisibleSeries((s) => ({ ...s, onBreak: !s.onBreak }))
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-opacity ${
                visibleSeries.onBreak
                  ? "border-[#C99591]/40 bg-[#C99591]/15 text-[#7A4B49]"
                  : "border-[#E9DED2] bg-white text-[#A59A91] opacity-65"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-[#C99591]" />
              <span>On Break</span>
            </button>

            <button
              type="button"
              onClick={() => setVisibleSeries((s) => ({ ...s, idle: !s.idle }))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-opacity ${
                visibleSeries.idle
                  ? "border-[#C59653]/35 bg-[#C59653]/12 text-[#8C6429]"
                  : "border-[#E9DED2] bg-white text-[#A59A91] opacity-65"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-[#C59653]" />
              <span>Idle</span>
            </button>
          </div>

          {activePoint ? (
            <div className="flex items-center gap-3 font-mono text-[11px] text-[#352C28]">
              <span className="text-[#776B63]">{activePoint.label}:</span>
              <span className="text-[#54856D]">{activePoint.active} active</span>
              <span className="text-[#B98283]">{activePoint.onBreak} break</span>
              <span className="text-[#C59653]">{activePoint.idle} idle</span>
            </div>
          ) : null}
        </div>

        {/* SVG Chart */}
        <div className="rounded-xl border border-[#E9DED2] bg-white p-2.5">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-56 w-full select-none"
            role="img"
            aria-label="Workforce activity chart"
          >
            <defs>
              <linearGradient id="activeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#54856D" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#54856D" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padT + plotH * (1 - ratio);
              const tickVal = Math.round(yMax * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    stroke="#E9DED2"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    fill="#776B63"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {tickVal}
                  </text>
                </g>
              );
            })}

            {visibleSeries.active && data.length > 1 ? (
              <>
                <path
                  d={`${buildPath((d) => d.active)} L ${getCoords(
                    data.length - 1,
                    0
                  ).x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${getCoords(
                    0,
                    0
                  ).x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`}
                  fill="url(#activeGrad)"
                />
                <path
                  d={buildPath((d) => d.active)}
                  fill="none"
                  stroke="#54856D"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            ) : null}

            {visibleSeries.onBreak && data.length > 1 ? (
              <path
                d={buildPath((d) => d.onBreak)}
                fill="none"
                stroke="#C99591"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {visibleSeries.idle && data.length > 1 ? (
              <path
                d={buildPath((d) => d.idle)}
                fill="none"
                stroke="#C59653"
                strokeWidth="1.9"
                strokeDasharray="4 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {data.map((pt, idx) => {
              const x = getCoords(idx, 0).x;
              const activePt = getCoords(idx, pt.active);
              const breakPt = getCoords(idx, pt.onBreak);
              const idlePt = getCoords(idx, pt.idle);
              const isHover = hoveredIdx === idx;
              const colW = data.length > 1 ? plotW / (data.length - 1) : plotW;

              return (
                <g key={pt.label}>
                  {isHover ? (
                    <line
                      x1={x}
                      x2={x}
                      y1={padT}
                      y2={padT + plotH}
                      stroke="#D5B9A9"
                      strokeWidth="1"
                    />
                  ) : null}

                  {visibleSeries.active ? (
                    <circle
                      cx={activePt.x}
                      cy={activePt.y}
                      r={isHover ? 4.5 : 3}
                      fill="#54856D"
                      stroke="#FAF7F2"
                      strokeWidth="1.5"
                    />
                  ) : null}
                  {visibleSeries.onBreak ? (
                    <circle
                      cx={breakPt.x}
                      cy={breakPt.y}
                      r={isHover ? 4.5 : 3}
                      fill="#C99591"
                      stroke="#FAF7F2"
                      strokeWidth="1.5"
                    />
                  ) : null}
                  {visibleSeries.idle ? (
                    <circle
                      cx={idlePt.x}
                      cy={idlePt.y}
                      r={isHover ? 4 : 2.8}
                      fill="#C59653"
                      stroke="#FAF7F2"
                      strokeWidth="1.5"
                    />
                  ) : null}

                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    fill={isHover ? "#352C28" : "#776B63"}
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {pt.label}
                  </text>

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
  );
}
