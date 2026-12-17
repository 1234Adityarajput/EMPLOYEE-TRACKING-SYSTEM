"use client";

import { useState } from "react";
import { Card, CardHeader } from "@/components/ui/Card";
import { fmtUsageDuration } from "@/components/usage/UsageFormatters";
import type {
  CategoryBreakdownItem,
  UsageTrendPoint,
} from "@/types/usage-monitoring";

interface UsageAnalyticsChartsProps {
  title?: string;
  subtitle?: string;
  distribution: CategoryBreakdownItem[];
  dailyTrend: UsageTrendPoint[];
  productivityPercentage: number;
}

const CAT_COLORS: Record<string, { label: string; hex: string; barClass: string }> = {
  productive: {
    label: "Productive",
    hex: "#54856D",
    barClass: "bg-[#54856D]",
  },
  neutral: {
    label: "Neutral",
    hex: "#B88B72",
    barClass: "bg-[#B88B72]",
  },
  unproductive: {
    label: "Unproductive",
    hex: "#BB6666",
    barClass: "bg-[#BB6666]",
  },
  unclassified: {
    label: "Unclassified",
    hex: "#A89789",
    barClass: "bg-[#A89789]",
  },
};

export function UsageAnalyticsCharts({
  title = "Usage Distribution & Daily Trend",
  subtitle = "Interactive productive vs neutral vs unproductive time breakdown",
  distribution,
  dailyTrend,
  productivityPercentage,
}: UsageAnalyticsChartsProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [visible, setVisible] = useState({
    productive: true,
    neutral: true,
    unproductive: true,
  });

  const width = 620;
  const height = 210;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxSec = Math.max(
    3600,
    ...dailyTrend.map(
      (d) =>
        (visible.productive ? d.productive_seconds : 0) +
        (visible.neutral ? d.neutral_seconds : 0) +
        (visible.unproductive ? d.unproductive_seconds : 0)
    )
  );
  const barSlot = dailyTrend.length > 0 ? plotW / dailyTrend.length : plotW;
  const barW = Math.min(34, Math.max(10, barSlot * 0.56));

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Daily Stacked Usage Trend */}
      <Card className="p-4 lg:col-span-8">
        <CardHeader
          title={title}
          subtitle={subtitle}
          action={
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(["productive", "neutral", "unproductive"] as const).map((k) => {
                const active = visible[k];
                const meta = CAT_COLORS[k];
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      setVisible((prev) => ({ ...prev, [k]: !prev[k] }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 transition-colors ${
                      active
                        ? "border-[#D5B9A9] bg-[#E8D9C7]/55 text-[#352C28]"
                        : "border-[#E9DED2] bg-white text-[#352C28]0"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? meta.hex : "#E9DED2" }}
                    />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          }
        />

        {dailyTrend.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-md border border-[#E9DED2] bg-[#F5EFE6]/75 text-xs text-[#352C28]0">
            No usage intervals recorded in this date range.
          </div>
        ) : (
          <div className="relative mt-2">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padT + plotH * (1 - ratio);
                const hrs = Math.round((maxSec * ratio) / 3600);
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={width - padR}
                      y2={y}
                      stroke="#E9DED2"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-[#776B63] text-[10px]"
                    >
                      {hrs}h
                    </text>
                  </g>
                );
              })}

              {dailyTrend.map((pt, idx) => {
                const cx = padL + idx * barSlot + barSlot / 2;
                const x = cx - barW / 2;
                const pH = visible.productive ? (pt.productive_seconds / maxSec) * plotH : 0;
                const nH = visible.neutral ? (pt.neutral_seconds / maxSec) * plotH : 0;
                const uH = visible.unproductive ? (pt.unproductive_seconds / maxSec) * plotH : 0;

                const yProd = padT + plotH - pH;
                const yNeu = yProd - nH;
                const yUnp = yNeu - uH;

                return (
                  <g
                    key={pt.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    {hoveredIdx === idx ? (
                      <rect
                        x={cx - barSlot / 2}
                        y={padT}
                        width={barSlot}
                        height={plotH}
                        fill="rgba(139, 92, 246, 0.08)"
                        rx={4}
                      />
                    ) : null}
                    <rect x={x} y={yProd} width={barW} height={pH} fill="#54856D" rx={2} />
                    <rect x={x} y={yNeu} width={barW} height={nH} fill="#C99591" />
                    <rect x={x} y={yUnp} width={barW} height={uH} fill="#BB6666" rx={2} />
                    <text
                      x={cx}
                      y={height - 8}
                      textAnchor="middle"
                      className="fill-[#776B63] text-[9px]"
                    >
                      {pt.date.slice(-5)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {hoveredIdx !== null && dailyTrend[hoveredIdx] ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E9DED2] bg-white px-3 py-1.5 text-[11px] text-[#352C28]">
                <span className="font-medium text-[#352C28]">
                  {dailyTrend[hoveredIdx].date}
                </span>
                <div className="flex flex-wrap gap-3">
                  <span className="text-[#54856D]">
                    Productive: {fmtUsageDuration(dailyTrend[hoveredIdx].productive_seconds)}
                  </span>
                  <span className="text-[#8A614A]">
                    Neutral: {fmtUsageDuration(dailyTrend[hoveredIdx].neutral_seconds)}
                  </span>
                  <span className="text-[#BB6666]">
                    Unproductive: {fmtUsageDuration(dailyTrend[hoveredIdx].unproductive_seconds)}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Card>

      {/* Category Distribution Breakdown */}
      <Card className="p-4 lg:col-span-4">
        <CardHeader
          title="Productivity Distribution"
          subtitle="Share of active tracked duration"
        />
        <div className="mt-2 rounded-md border border-[#E9DED2] bg-[#FAF7F2] p-3">
          <div className="text-[11px] text-[#776B63]">Calculated Productivity Score</div>
          <div className="mt-1 text-2xl font-semibold text-[#54856D]">
            {productivityPercentage.toFixed(1)}%
          </div>
          <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
            {distribution.map((d) =>
              d.percentage > 0 ? (
                <div
                  key={d.category}
                  className={CAT_COLORS[d.category]?.barClass ?? "bg-[#A89789]"}
                  style={{ width: `${d.percentage}%` }}
                  title={`${d.category}: ${d.percentage}%`}
                />
              ) : null
            )}
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {distribution.map((item) => {
            const meta = CAT_COLORS[item.category] ?? CAT_COLORS.unclassified;
            return (
              <div key={item.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[#352C28]">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: meta.hex }}
                    />
                    {meta.label}
                  </span>
                  <span className="font-mono text-[#352C28]">
                    {fmtUsageDuration(item.duration_seconds)} ({item.percentage.toFixed(1)}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                  <div
                    className={meta.barClass}
                    style={{ width: `${Math.min(100, item.percentage)}%`, height: "100%" }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
