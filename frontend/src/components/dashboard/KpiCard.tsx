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
  emerald: "text-[#54856D] border-[#54856D]/25 bg-[#54856D]/10",
  purple: "text-[#B88B72] border-[#B88B72]/30 bg-[#E8D9C7]/70",
  amber: "text-[#C59653] border-[#C59653]/30 bg-[#C59653]/10",
  neutral: "text-[#78665A] border-[#D5B9A9] bg-[#F5EFE6]",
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
    ? "text-[#3E6B55] bg-[#54856D]/12 border-[#54856D]/30"
    : "text-[#9A4747] bg-[#BB6666]/12 border-[#BB6666]/30";

  return (
    <Card className="p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D5B9A9] hover:shadow-[0_10px_24px_-10px_rgba(73,58,52,0.12)]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#776B63]">
          {metric.label}
        </span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-[10px] border ${ICON_COLOR_MAP[metric.accent]}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="font-heading mt-3 text-2xl font-bold tracking-tight text-[#352C28]">
        {metric.value}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] text-[#776B63]">
          {metric.comparison}
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${trendClass}`}
        >
          <TrendIcon className="h-2.5 w-2.5" />
          <span>
            {metric.trendDirection === "up"
              ? "Up"
              : metric.trendDirection === "down"
                ? "Down"
                : "Flat"}
          </span>
        </span>
      </div>
    </Card>
  );
}
