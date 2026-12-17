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
    colorClass: "text-[#78665A] border-[#D5B9A9] bg-[#F5EFE6]",
  },
  session_started: {
    label: "Session Started",
    icon: PlayCircle,
    colorClass: "text-[#54856D] border-[#54856D]/30 bg-[#54856D]/10",
  },
  break_started: {
    label: "Break Started",
    icon: Coffee,
    colorClass: "text-[#B98283] border-[#C99591]/40 bg-[#C99591]/15",
  },
  break_ended: {
    label: "Break Ended",
    icon: RotateCcw,
    colorClass: "text-[#54856D] border-[#54856D]/30 bg-[#54856D]/10",
  },
  session_ended: {
    label: "Session Ended",
    icon: Power,
    colorClass: "text-[#776B63] border-[#E9DED2] bg-[#FAF7F2]",
  },
  screenshot_captured: {
    label: "Screenshot",
    icon: Camera,
    colorClass: "text-[#B88B72] border-[#D5B9A9] bg-[#E8D9C7]/60",
  },
};

export function RecentActivityTimeline({
  events,
  badgeLabel = "DEMO DATA",
}: {
  events: RecentActivityEvent[];
  badgeLabel?: string;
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
            <Badge variant={badgeLabel === "LIVE DB" ? "emerald" : "amber"}>
              {badgeLabel}
            </Badge>
            <select
              aria-label="Filter recent activity type"
              value={eventFilter}
              onChange={(e) =>
                setEventFilter(e.target.value as "all" | ActivityEventType)
              }
              className="h-8 rounded-[9px] border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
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

      <div className="flex-1 divide-y divide-[#E9DED2] px-5 py-2">
        {visibleEvents.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#776B63]">
            No activity events match this filter.
          </div>
        ) : (
          visibleEvents.map((evt) => {
            const cfg = EVENT_CONFIG[evt.type];
            const Icon = cfg.icon;
            return (
              <div key={evt.id} className="flex items-start gap-3 py-3">
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${cfg.colorClass}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#352C28]">
                        {evt.employeeName}
                      </span>
                      <span className="font-mono text-[10px] text-[#A59A91]">
                        {evt.employeeCode}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#776B63]">
                      {evt.timestampLabel}
                    </span>
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium text-[#B88B72]">
                      {cfg.label}
                    </span>
                    <span className="text-[11px] text-[#776B63]">
                      · {evt.detail}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
