import {
  Activity,
  Coffee,
  Gauge,
  Laptop,
  Minus,
  PauseCircle,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { KpiMetric } from "@/types/dashboard";

const ICON_MAP: Record<string, typeof Users> = {
  "total-employees": Users,
  "currently-working": Activity,
  "working-remotely": Laptop,
  "employees-on-break": Coffee,
  "employees-idle": PauseCircle,
  "avg-productivity": Gauge,
};

const ICON_COLOR_MAP: Record<KpiMetric["accent"], string> = {
  emerald: "text-emerald-400 border-emerald-500/25 bg-emerald-500/10",
  purple: "text-violet-400 border-violet-500/25 bg-violet-500/10",
  amber: "text-amber-400 border-amber-500/25 bg-amber-500/10",
  neutral: "text-zinc-300 border-zinc-700/70 bg-zinc-900",
};

export function KpiCard({ metric }: { metric: KpiMetric }) {
  const Icon = ICON_MAP[metric.id] ?? Activity;
  const TrendIcon =
    metric.trendDirection === "up"
      ? TrendingUp
      : metric.trendDirection === "down"
        ? TrendingDown
        : Minus;

  const trendClass = metric.trendIsPositive
    ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/25"
    : "text-rose-400 bg-rose-500/10 border-rose-500/25";

  return (
    <Card className="p-4 transition-colors hover:border-zinc-700/90">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-zinc-400">{metric.label}</span>
        <div
          className={`flex h-7 w-7 items-center justify-center rounded-md border ${ICON_COLOR_MAP[metric.accent]}`}
        >
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>

      <div className="mt-3 text-2xl font-semibold tracking-tight text-zinc-50">
        {metric.value}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] text-zinc-500">
          {metric.comparison}
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${trendClass}`}
        >
          <TrendIcon className="h-2.5 w-2.5" />
          <span>{metric.trendDirection === "up" ? "Up" : metric.trendDirection === "down" ? "Down" : "Flat"}</span>
        </span>
      </div>
    </Card>
  );
}
