"use client";

import { useMemo, useState } from "react";
import {
  Camera,
  Coffee,
  LogIn,
  PlayCircle,
  Power,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { ActivityEventType, RecentActivityEvent } from "@/types/dashboard";

const EVENT_CONFIG: Record<
  ActivityEventType,
  {
    label: string;
    icon: typeof LogIn;
    colorClass: string;
  }
> = {
  employee_login: {
    label: "Login",
    icon: LogIn,
    colorClass: "text-zinc-300 border-zinc-700 bg-zinc-900",
  },
  session_started: {
    label: "Session Started",
    icon: PlayCircle,
    colorClass: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
  },
  break_started: {
    label: "Break Started",
    icon: Coffee,
    colorClass: "text-violet-400 border-violet-500/30 bg-violet-500/10",
  },
  break_ended: {
    label: "Break Ended",
    icon: RotateCcw,
    colorClass: "text-emerald-300 border-emerald-500/30 bg-emerald-500/10",
  },
  session_ended: {
    label: "Session Ended",
    icon: Power,
    colorClass: "text-zinc-400 border-zinc-700 bg-zinc-900",
  },
  screenshot_captured: {
    label: "Screenshot",
    icon: Camera,
    colorClass: "text-violet-300 border-violet-500/30 bg-violet-500/10",
  },
};

export function RecentActivityTimeline({
  events,
}: {
  events: RecentActivityEvent[];
}) {
  const [eventFilter, setEventFilter] = useState<"all" | ActivityEventType>(
    "all"
  );

  const visibleEvents = useMemo(() => {
    if (eventFilter === "all") return events;
    return events.filter((e) => e.type === eventFilter);
  }, [events, eventFilter]);

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Recent Activity"
        subtitle="Chronological workforce session & transparency events."
        action={
          <div className="flex items-center gap-2">
            <Badge variant="amber">DEMO DATA</Badge>
            <select
              aria-label="Filter recent activity type"
              value={eventFilter}
              onChange={(e) =>
                setEventFilter(e.target.value as "all" | ActivityEventType)
              }
              className="h-7 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200 focus:border-violet-500/60 focus:outline-none"
            >
              <option value="all">All Events</option>
              <option value="employee_login">Employee Login</option>
              <option value="session_started">Work Session Started</option>
              <option value="break_started">Break Started</option>
              <option value="break_ended">Break Ended</option>
              <option value="session_ended">Work Session Ended</option>
              <option value="screenshot_captured">Screenshot Captured</option>
            </select>
          </div>
        }
      />

      <div className="flex-1 divide-y divide-zinc-800/60 px-5 py-2">
        {visibleEvents.map((evt) => {
          const cfg = EVENT_CONFIG[evt.type];
          const Icon = cfg.icon;
          return (
            <div key={evt.id} className="flex items-start gap-3 py-3">
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${cfg.colorClass}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-100">
                      {evt.employeeName}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {evt.employeeCode}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {evt.timestampLabel}
                  </span>
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-violet-300">
                    {cfg.label}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    · {evt.detail}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
