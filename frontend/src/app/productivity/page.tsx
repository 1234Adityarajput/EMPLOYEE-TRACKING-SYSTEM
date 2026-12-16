"use client";

import { useEffect, useState } from "react";
import { WorkforceActivityChart } from "@/components/charts/WorkforceActivityChart";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { DataSourceBanner } from "@/components/ui/DataSourceBanner";
import { DEMO_WORKFORCE_ACTIVITY } from "@/lib/demo-data";
import { workforceService } from "@/lib/workforce-service";
import type {
  ActivityTimeframe,
  DepartmentProductivity,
  WorkforceActivityPoint,
} from "@/types/dashboard";

export default function ProductivityPage() {
  const [departments, setDepartments] = useState<DepartmentProductivity[]>([]);
  const [timeframe, setTimeframe] = useState<ActivityTimeframe>("7d");
  const [seriesMap, setSeriesMap] = useState<
    Record<ActivityTimeframe, WorkforceActivityPoint[]>
  >(DEMO_WORKFORCE_ACTIVITY);

  useEffect(() => {
    void Promise.all([
      workforceService.getDepartmentProductivity(),
      workforceService.getWorkforceActivity("today"),
      workforceService.getWorkforceActivity("7d"),
      workforceService.getWorkforceActivity("30d"),
    ]).then(([deptRes, t, d7, d30]) => {
      setDepartments(deptRes.data);
      setSeriesMap({ today: t.data, "7d": d7.data, "30d": d30.data });
    });
  }, []);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <DataSourceBanner />

      <WorkforceActivityChart
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        seriesByTimeframe={seriesMap}
      />

      <Card>
        <CardHeader
          title="Department Focus & Productivity Benchmarks"
          subtitle="Average productive software ratio and daily deep-focus hours."
          action={<Badge variant="amber">DEMO DATA</Badge>}
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                <th className="px-5 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Headcount</th>
                <th className="px-4 py-3 font-medium">Avg Focus / Day</th>
                <th className="px-4 py-3 font-medium">Idle Rate</th>
                <th className="px-5 py-3 font-medium">Productivity Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {departments.map((dept) => (
                <tr key={dept.department} className="hover:bg-zinc-900/50">
                  <td className="px-5 py-3.5 font-medium text-zinc-100">
                    {dept.department}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-zinc-300">
                    {dept.headcount}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-zinc-300">
                    {dept.avgFocusHours}h
                  </td>
                  <td className="px-4 py-3.5 font-mono text-amber-300">
                    {dept.idleRatePct}%
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-zinc-900">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${dept.avgProductivityPct}%` }}
                        />
                      </div>
                      <span className="font-mono font-semibold text-emerald-400">
                        {dept.avgProductivityPct}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
