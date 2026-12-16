"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { DataSourceBanner } from "@/components/ui/DataSourceBanner";
import { workforceService } from "@/lib/workforce-service";
import type { AlertItem } from "@/types/dashboard";

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [filter, setFilter] = useState<"all" | "open" | "resolved">("all");

  useEffect(() => {
    void workforceService.getAlerts().then((res) => setAlerts(res.data));
  }, []);

  const filtered = useMemo(() => {
    if (filter === "open") return alerts.filter((a) => !a.resolved);
    if (filter === "resolved") return alerts.filter((a) => a.resolved);
    return alerts;
  }, [alerts, filter]);

  function toggleResolve(id: string) {
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, resolved: !a.resolved } : a))
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <DataSourceBanner />

      <Card>
        <CardHeader
          title="Operational Threshold Alerts"
          subtitle="Review idle spikes, late check-ins, and device sync events."
          action={
            <div className="flex items-center gap-2">
              <Badge variant="amber">DEMO DATA</Badge>
              <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
                {(["all", "open", "resolved"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`rounded px-2.5 py-1 capitalize font-medium ${
                      filter === tab
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          }
        />

        <div className="divide-y divide-zinc-800/60">
          {filtered.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-zinc-500">
              No alerts in this view.
            </div>
          ) : (
            filtered.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-zinc-100">
                      {alert.title}
                    </span>
                    <Badge
                      variant={
                        alert.severity === "critical"
                          ? "rose"
                          : alert.severity === "warning"
                            ? "amber"
                            : "purple"
                      }
                    >
                      {alert.category}
                    </Badge>
                    {alert.resolved ? (
                      <Badge variant="emerald">Resolved</Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {alert.employeeName} · {alert.detail}
                  </p>
                  <div className="text-[11px] text-zinc-500">
                    {alert.createdAt}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleResolve(alert.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  {alert.resolved ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Reopen</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Mark Resolved</span>
                    </>
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
