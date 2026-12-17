"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { AppUsageEntry, ProductivityClass } from "@/types/dashboard";

function formatTotalHours(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

const CLASS_BADGE: Record<ProductivityClass, "emerald" | "neutral" | "rose"> = {
  Productive: "emerald",
  Neutral: "neutral",
  Unproductive: "rose",
};

const BAR_COLOR: Record<ProductivityClass, string> = {
  Productive: "bg-[#54856D]",
  Neutral: "bg-[#B88B72]",
  Unproductive: "bg-[#BB6666]",
};

export function AppUsageSummary({
  apps,
  badgeLabel = "DEMO DATA",
}: {
  apps: AppUsageEntry[];
  badgeLabel?: string;
}) {
  const [filter, setFilter] = useState<"All" | ProductivityClass>("All");

  const visibleApps = useMemo(() => {
    if (filter === "All") return apps;
    return apps.filter((a) => a.classification === filter);
  }, [apps, filter]);

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Application Usage Summary"
        subtitle="Foreground software indicators ranked by cumulative duration."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={badgeLabel === "LIVE DB" ? "emerald" : "amber"}>
              {badgeLabel}
            </Badge>
            <select
              aria-label="Filter application classification"
              value={filter}
              onChange={(e) =>
                setFilter(e.target.value as "All" | ProductivityClass)
              }
              className="h-8 rounded-[9px] border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            >
              <option value="All">All Categories</option>
              <option value="Productive">Productive</option>
              <option value="Neutral">Neutral</option>
              <option value="Unproductive">Unproductive</option>
            </select>
          </div>
        }
      />

      <div className="divide-y divide-[#E9DED2] px-5 py-2">
        {visibleApps.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#776B63]">
            No application usage records match this category.
          </div>
        ) : (
          visibleApps.map((app) => (
            <div key={app.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-medium text-[#352C28]">
                    {app.appName}
                  </span>
                  <Badge variant={CLASS_BADGE[app.classification]}>
                    {app.classification}
                  </Badge>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-[#776B63]">
                    {formatTotalHours(app.durationMinutes)}
                  </span>
                  <span className="w-11 text-right font-semibold text-[#352C28]">
                    {app.usagePercent.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E8D9C7]">
                  <div
                    className={`h-full rounded-full ${BAR_COLOR[app.classification]}`}
                    style={{
                      width: `${Math.min(100, app.usagePercent * 2.8)}%`,
                    }}
                  />
                </div>
                <span className="w-24 text-right text-[11px] text-[#A59A91]">
                  {app.activeUsersCount} staff
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
