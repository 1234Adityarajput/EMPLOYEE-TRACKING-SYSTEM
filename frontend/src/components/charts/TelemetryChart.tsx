"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { SIMULATED_WFH_BASELINE } from "@/lib/sample-data";

export interface LatencySample {
  timestamp: string;
  latencyMs: number;
  ok: boolean;
}

interface TelemetryChartProps {
  latencySamples: LatencySample[];
}

export function TelemetryChart({ latencySamples }: TelemetryChartProps) {
  const [mode, setMode] = useState<"live" | "simulated">("live");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 640;
  const height = 210;
  const padX = 34;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const isLive = mode === "live";

  const livePoints =
    latencySamples.length > 0
      ? latencySamples
      : [{ timestamp: "Waiting", latencyMs: 0, ok: false }];

  const maxLive = Math.max(50, ...livePoints.map((p) => p.latencyMs));

  const points = isLive
    ? livePoints.map((sample, index) => {
        const x =
          livePoints.length === 1
            ? padX + plotW / 2
            : padX + (index / (livePoints.length - 1)) * plotW;
        const y = padY + plotH - (sample.latencyMs / maxLive) * plotH;
        return {
          x,
          y,
          label: sample.timestamp,
          primaryValue: `${sample.latencyMs} ms`,
          secondaryLabel: sample.ok ? "HTTP 200 OK" : "Unreachable / Error",
          ok: sample.ok,
        };
      })
    : SIMULATED_WFH_BASELINE.map((item, index) => {
        const x =
          padX + (index / (SIMULATED_WFH_BASELINE.length - 1)) * plotW;
        const y = padY + plotH - (item.activeRatioPct / 100) * plotH;
        return {
          x,
          y,
          label: item.label,
          primaryValue: `${item.activeRatioPct}% active`,
          secondaryLabel: `${item.idleRatioPct}% idle · Simulated baseline`,
          ok: true,
        };
      });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
          padY + plotH
        ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : "";

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <Card>
      <CardHeader
        title="Connectivity & Telemetry Monitor"
        subtitle={
          isLive
            ? "Real-time round-trip probe latency measured between Next.js and FastAPI."
            : "Simulated hourly active/idle baseline preview for Phase 2 WFH rollout."
        }
        action={
          <div className="flex items-center gap-2">
            <Badge variant={isLive ? "emerald" : "amber"} dot>
              {isLive ? "LIVE BACKEND DATA" : "SIMULATED SAMPLE"}
            </Badge>
            <div className="inline-flex rounded-[9px] border border-[#E9DED2] bg-[#F5EFE6] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode("live");
                  setHoveredIdx(null);
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  isLive
                    ? "bg-white text-[#352C28] shadow-xs"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                Live Latency
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("simulated");
                  setHoveredIdx(null);
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  !isLive
                    ? "bg-[#C99591]/20 text-[#493A34]"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                Simulated WFH Preview
              </button>
            </div>
          </div>
        }
      />

      <div className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 text-[#776B63]">
            <span className="font-mono font-semibold text-[#352C28]">
              {activePoint ? activePoint.primaryValue : "—"}
            </span>
            <span>{activePoint ? activePoint.secondaryLabel : ""}</span>
          </div>
          <span className="font-mono text-[#A59A91]">
            {isLive
              ? `${latencySamples.length} live probe(s) recorded`
              : "8 simulated hourly buckets (Phase 2 preview)"}
          </span>
        </div>

        <div className="relative w-full overflow-hidden rounded-xl border border-[#E9DED2] bg-white p-2">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-52 w-full select-none"
            role="img"
            aria-label="Telemetry chart"
          >
            <defs>
              <linearGradient id="wfAreaFill" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={isLive ? "#54856D" : "#B88B72"}
                  stopOpacity="0.22"
                />
                <stop
                  offset="100%"
                  stopColor={isLive ? "#54856D" : "#B88B72"}
                  stopOpacity="0.0"
                />
              </linearGradient>
            </defs>

            {[0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padY + plotH * (1 - ratio);
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="#E9DED2"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              );
            })}

            {areaPath ? <path d={areaPath} fill="url(#wfAreaFill)" /> : null}

            {points.length > 1 ? (
              <path
                d={linePath}
                fill="none"
                stroke={isLive ? "#54856D" : "#B88B72"}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {points.map((pt, idx) => {
              const isSelected = hoveredIdx === idx;
              return (
                <g key={`${pt.label}-${idx}`}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 5.5 : 3.5}
                    fill={
                      isLive
                        ? pt.ok
                          ? "#54856D"
                          : "#BB6666"
                        : "#B88B72"
                    }
                    stroke="#FAF7F2"
                    strokeWidth="1.5"
                    className="cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                  <text
                    x={pt.x}
                    y={height - 6}
                    textAnchor="middle"
                    fill="#776B63"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </Card>
  );
}
