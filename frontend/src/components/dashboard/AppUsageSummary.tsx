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
  Productive: "bg-emerald-500",
  Neutral: "bg-violet-400",
  Unproductive: "bg-rose-500",
};

export function AppUsageSummary({ apps }: { apps: AppUsageEntry[] }) {
  const [filter, setFilter] = useState<"All" | ProductivityClass>("All");

  const visibleApps = useMemo(() => {
    if (filter === "All") return apps;
    return apps.filter((a) => a.classification === filter);
  }, [apps, filter]);

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Application Usage Summary"
        subtitle="Top foreground software ranked by cumulative duration."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="amber">DEMO DATA</Badge>
            <select
              aria-label="Filter application classification"
              value={filter}
              onChange={(e) =>
                setFilter(e.target.value as "All" | ProductivityClass)
              }
              className="h-7 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200 focus:border-violet-500/60 focus:outline-none"
            >
              <option value="All">All Categories</option>
              <option value="Productive">Productive</option>
              <option value="Neutral">Neutral</option>
              <option value="Unproductive">Unproductive</option>
            </select>
          </div>
        }
      />

      <div className="divide-y divide-zinc-800/60 px-5 py-2">
        {visibleApps.map((app) => (
          <div key={app.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <span className="font-medium text-zinc-100">{app.appName}</span>
                <Badge variant={CLASS_BADGE[app.classification]}>
                  {app.classification}
                </Badge>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="text-zinc-400">
                  {formatTotalHours(app.durationMinutes)}
                </span>
                <span className="w-11 text-right font-semibold text-zinc-200">
                  {app.usagePercent.toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900">
                <div
                  className={`h-full rounded-full ${BAR_COLOR[app.classification]}`}
                  style={{ width: `${Math.min(100, app.usagePercent * 2.8)}%` }}
                />
              </div>
              <span className="w-24 text-right text-[11px] text-zinc-500">
                {app.activeUsersCount} staff
              </span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
