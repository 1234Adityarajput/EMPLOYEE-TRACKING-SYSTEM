"use client";

import Link from "next/link";
import {
  Activity,
  AppWindow,
  Clock,
  Coffee,
  Laptop,
  PauseCircle,
  PlayCircle,
  Power,
  RotateCcw,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type {
  ActivityEventType,
  LiveEmployeeDetailResponse,
  LiveWorkStatus,
} from "@/types/live-monitoring";

interface EmployeeLiveDetailPanelProps {
  detail: LiveEmployeeDetailResponse | null;
  loading: boolean;
  isDemoMode: boolean;
  onClose: () => void;
}

const STATUS_META: Record<
  LiveWorkStatus,
  { label: string; variant: "emerald" | "amber" | "purple" | "rose" | "neutral" }
> = {
  active: { label: "Active", variant: "emerald" },
  idle: { label: "Idle", variant: "amber" },
  on_break: { label: "On Break", variant: "purple" },
  offline: { label: "Offline", variant: "rose" },
  not_started: { label: "Not Started", variant: "neutral" },
};

const EVENT_ICON: Record<ActivityEventType, typeof Activity> = {
  USER_ACTIVE: Activity,
  USER_IDLE: PauseCircle,
  BREAK_STARTED: Coffee,
  BREAK_ENDED: RotateCcw,
  HEARTBEAT: Wifi,
  SESSION_STARTED: PlayCircle,
  SESSION_ENDED: Power,
  DEVICE_CONNECTED: Laptop,
  DEVICE_DISCONNECTED: WifiOff,
};

function fmtDur(secs: number): string {
  if (secs <= 0) return "0m";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${secs}s`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function EmployeeLiveDetailPanel({
  detail,
  loading,
  isDemoMode,
  onClose,
}: EmployeeLiveDetailPanelProps) {
  if (!detail && !loading) return null;

  const emp = detail?.employee;
  const session = detail?.current_session;
  const st = emp ? STATUS_META[emp.status] : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-[#0d0d11] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 px-6 py-4">
          {emp && st ? (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-zinc-50">
                  {emp.full_name}
                </h2>
                <Badge variant="neutral">{emp.employee_code}</Badge>
                <Badge variant={st.variant} dot>
                  {st.label}
                </Badge>
                {isDemoMode || emp.is_demo ? (
                  <Badge variant="amber">DEMO DATA</Badge>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {emp.designation} · {emp.department_name}
              </p>
            </div>
          ) : (
            <div className="text-xs text-zinc-400">Loading employee detail...</div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            aria-label="Close detail panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
          {loading || !detail || !emp ? (
            <div className="py-12 text-center text-zinc-500">
              Loading live telemetry...
            </div>
          ) : (
            <>
              {/* Current Session */}
              <section className="rounded-lg border border-zinc-800/90 bg-[#111114] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-100">
                    Current Work Session
                  </h3>
                  <Badge
                    variant={
                      session?.status === "active"
                        ? "emerald"
                        : session?.status === "on_break"
                          ? "purple"
                          : "neutral"
                    }
                  >
                    {session?.status ?? "No active session"}
                  </Badge>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded border border-zinc-800/70 bg-zinc-950/70 p-2.5">
                    <div className="text-[10px] text-zinc-500">Started At</div>
                    <div className="mt-1 font-mono text-zinc-100">
                      {fmtTime(emp.session_started_at)}
                    </div>
                  </div>
                  <div className="rounded border border-zinc-800/70 bg-zinc-950/70 p-2.5">
                    <div className="text-[10px] text-zinc-500">
                      Total Duration
                    </div>
                    <div className="mt-1 font-mono text-zinc-100">
                      {fmtDur(emp.total_session_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-zinc-800/70 bg-zinc-950/70 p-2.5">
                    <div className="text-[10px] text-zinc-500">Active Time</div>
                    <div className="mt-1 font-mono text-emerald-400">
                      {fmtDur(emp.active_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-zinc-800/70 bg-zinc-950/70 p-2.5">
                    <div className="text-[10px] text-zinc-500">Idle Time</div>
                    <div className="mt-1 font-mono text-amber-400">
                      {fmtDur(emp.idle_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-zinc-800/70 bg-zinc-950/70 p-2.5">
                    <div className="text-[10px] text-zinc-500">Break Time</div>
                    <div className="mt-1 font-mono text-violet-300">
                      {fmtDur(emp.break_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-zinc-800/70 bg-zinc-950/70 p-2.5">
                    <div className="text-[10px] text-zinc-500">
                      Idle Threshold
                    </div>
                    <div className="mt-1 font-mono text-zinc-300">
                      {emp.idle_threshold_seconds > 0
                        ? `${Math.round(emp.idle_threshold_seconds / 60)}m`
                        : "Disabled"}
                    </div>
                  </div>
                </div>
              </section>

              {/* Device Information */}
              <section className="rounded-lg border border-zinc-800/90 bg-[#111114] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-100">
                    Device Information
                  </h3>
                  {emp.device ? (
                    <Badge
                      variant={
                        emp.device.connection_status === "connected"
                          ? "emerald"
                          : emp.device.connection_status === "idle"
                            ? "amber"
                            : "rose"
                      }
                      dot
                    >
                      {emp.device.connection_status}
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Unregistered</Badge>
                  )}
                </div>

                {emp.device ? (
                  <div className="mt-3 space-y-2">
                    {[
                      ["Device Name", emp.device.device_name],
                      [
                        "Operating System",
                        `${emp.device.os_name} ${emp.device.os_version ?? ""}`.trim(),
                      ],
                      ["Agent Version", emp.device.agent_version],
                      ["Last Heartbeat", fmtTime(emp.last_heartbeat_at)],
                      ["Registration", emp.device.registration_status],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between border-b border-zinc-800/60 pb-1.5 last:border-0"
                      >
                        <span className="text-zinc-400">{k}</span>
                        <span className="font-mono text-zinc-100">{v}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-zinc-500">
                    No registered desktop agent device linked to this employee.
                  </p>
                )}
              </section>

              {/* Recent Application Activity */}
              <section className="rounded-lg border border-zinc-800/90 bg-[#111114] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 font-semibold text-zinc-100">
                    <AppWindow className="h-3.5 w-3.5 text-violet-400" />
                    <span>Recent Application Activity</span>
                  </h3>
                  <Badge variant={isDemoMode ? "amber" : "emerald"}>
                    {isDemoMode ? "DEMO PREVIEW" : "AGENT REPORTED"}
                  </Badge>
                </div>

                {detail.recent_applications.length === 0 ? (
                  <p className="mt-3 text-zinc-500">
                    No foreground application telemetry received from the
                    desktop agent yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {detail.recent_applications.map((app) => (
                      <div
                        key={app.application_name}
                        className="flex items-center justify-between rounded border border-zinc-800/70 bg-zinc-950/70 px-3 py-2"
                      >
                        <div>
                          <div className="font-medium text-zinc-100">
                            {app.application_name}
                          </div>
                          <div className="text-[10px] text-zinc-500">
                            Last activity: {fmtTime(app.last_activity_at)}
                          </div>
                        </div>
                        <span className="font-mono text-emerald-400">
                          {fmtDur(app.usage_duration_seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Activity Timeline */}
              <section className="rounded-lg border border-zinc-800/90 bg-[#111114] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 font-semibold text-zinc-100">
                    <Clock className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Activity Timeline</span>
                  </h3>
                  <span className="text-[11px] text-zinc-500">
                    {detail.timeline.length} event(s)
                  </span>
                </div>

                {detail.timeline.length === 0 ? (
                  <p className="mt-3 text-zinc-500">
                    No session or activity events recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-zinc-800/60">
                    {detail.timeline.map((ev) => {
                      const Icon = EVENT_ICON[ev.event_type] ?? Activity;
                      return (
                        <div
                          key={ev.id}
                          className="flex items-start justify-between gap-3 py-2.5"
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="mt-0.5 rounded border border-zinc-800 bg-zinc-950 p-1.5">
                              <Icon className="h-3 w-3 text-violet-400" />
                            </div>
                            <div>
                              <div className="font-medium text-zinc-100">
                                {ev.event_type.replaceAll("_", " ")}
                              </div>
                              <div className="text-[11px] text-zinc-400">
                                {ev.application_name
                                  ? `App: ${ev.application_name}`
                                  : ev.idle_seconds > 0
                                    ? `Idle duration: ${fmtDur(ev.idle_seconds)}`
                                    : ev.duration_seconds > 0
                                      ? `Duration: ${fmtDur(ev.duration_seconds)}`
                                      : "Event logged"}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {fmtTime(ev.occurred_at)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        {emp ? (
          <div className="flex items-center justify-between border-t border-zinc-800 px-6 py-3 text-xs">
            <Link
              href={`/employees/${emp.employee_id}`}
              className="text-violet-400 hover:text-violet-300"
            >
              Open Full Employee Profile →
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
            >
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
