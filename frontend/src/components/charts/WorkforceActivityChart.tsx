"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { ActivityTimeframe, WorkforceActivityPoint } from "@/types/dashboard";

interface WorkforceActivityChartProps {
  timeframe: ActivityTimeframe;
  onTimeframeChange: (tf: ActivityTimeframe) => void;
  seriesByTimeframe: Record<ActivityTimeframe, WorkforceActivityPoint[]>;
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
            <Badge variant="amber">DEMO DATA</Badge>
            <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
              {TIMEFRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    onTimeframeChange(opt.key);
                    setHoveredIdx(null);
                  }}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    timeframe === opt.key
                      ? "bg-violet-500/20 text-violet-200"
                      : "text-zinc-400 hover:text-zinc-200"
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
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 transition-opacity ${
                visibleSeries.active
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-800 bg-zinc-950 text-zinc-500 opacity-60"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>Active</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setVisibleSeries((s) => ({ ...s, onBreak: !s.onBreak }))
              }
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 transition-opacity ${
                visibleSeries.onBreak
                  ? "border-violet-500/30 bg-violet-500/10 text-violet-300"
                  : "border-zinc-800 bg-zinc-950 text-zinc-500 opacity-60"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-violet-400" />
              <span>On Break</span>
            </button>

            <button
              type="button"
              onClick={() => setVisibleSeries((s) => ({ ...s, idle: !s.idle }))}
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 transition-opacity ${
                visibleSeries.idle
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  : "border-zinc-800 bg-zinc-950 text-zinc-500 opacity-60"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span>Idle</span>
            </button>
          </div>

          {activePoint ? (
            <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-300">
              <span className="text-zinc-500">{activePoint.label}:</span>
              <span className="text-emerald-400">{activePoint.active} active</span>
              <span className="text-violet-400">{activePoint.onBreak} break</span>
              <span className="text-amber-400">{activePoint.idle} idle</span>
            </div>
          ) : null}
        </div>

        {/* SVG Chart */}
        <div className="rounded-md border border-zinc-800/80 bg-[#09090b] p-2">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-56 w-full select-none"
            role="img"
            aria-label="Workforce activity chart"
          >
            <defs>
              <linearGradient id="activeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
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
                    stroke="#27272a"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    fill="#71717a"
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
                  stroke="#10b981"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            ) : null}

            {visibleSeries.onBreak && data.length > 1 ? (
              <path
                d={buildPath((d) => d.onBreak)}
                fill="none"
                stroke="#8b5cf6"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {visibleSeries.idle && data.length > 1 ? (
              <path
                d={buildPath((d) => d.idle)}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.8"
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
                      stroke="#52525b"
                      strokeWidth="1"
                    />
                  ) : null}

                  {visibleSeries.active ? (
                    <circle
                      cx={activePt.x}
                      cy={activePt.y}
                      r={isHover ? 4.5 : 3}
                      fill="#10b981"
                      stroke="#09090b"
                      strokeWidth="1.5"
                    />
                  ) : null}
                  {visibleSeries.onBreak ? (
                    <circle
                      cx={breakPt.x}
                      cy={breakPt.y}
                      r={isHover ? 4.5 : 3}
                      fill="#8b5cf6"
                      stroke="#09090b"
                      strokeWidth="1.5"
                    />
                  ) : null}
                  {visibleSeries.idle ? (
                    <circle
                      cx={idlePt.x}
                      cy={idlePt.y}
                      r={isHover ? 4 : 2.8}
                      fill="#f59e0b"
                      stroke="#09090b"
                      strokeWidth="1.5"
                    />
                  ) : null}

                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    fill={isHover ? "#e4e4e7" : "#71717a"}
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
