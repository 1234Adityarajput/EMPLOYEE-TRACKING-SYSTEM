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
    <div className="fixed inset-0 z-50 flex justify-end bg-[#352C28]/40 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="flex h-full w-full max-w-xl flex-col border-l border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E9DED2] px-6 py-4">
          {emp && st ? (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[#352C28]">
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
              <p className="mt-1 text-xs text-[#776B63]">
                {emp.designation} · {emp.department_name}
              </p>
            </div>
          ) : (
            <div className="text-xs text-[#776B63]">Loading employee detail...</div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
            aria-label="Close detail panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
          {loading || !detail || !emp ? (
            <div className="py-12 text-center text-[#352C28]0">
              Loading live telemetry...
            </div>
          ) : (
            <>
              {/* Current Session */}
              <section className="rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[#352C28]">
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
                  <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-2.5">
                    <div className="text-[10px] text-[#352C28]0">Started At</div>
                    <div className="mt-1 font-mono text-[#352C28]">
                      {fmtTime(emp.session_started_at)}
                    </div>
                  </div>
                  <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-2.5">
                    <div className="text-[10px] text-[#352C28]0">
                      Total Duration
                    </div>
                    <div className="mt-1 font-mono text-[#352C28]">
                      {fmtDur(emp.total_session_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-2.5">
                    <div className="text-[10px] text-[#352C28]0">Active Time</div>
                    <div className="mt-1 font-mono text-[#54856D]">
                      {fmtDur(emp.active_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-2.5">
                    <div className="text-[10px] text-[#352C28]0">Idle Time</div>
                    <div className="mt-1 font-mono text-[#A87A35]">
                      {fmtDur(emp.idle_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-2.5">
                    <div className="text-[10px] text-[#352C28]0">Break Time</div>
                    <div className="mt-1 font-mono text-[#8A614A]">
                      {fmtDur(emp.break_seconds)}
                    </div>
                  </div>
                  <div className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-2.5">
                    <div className="text-[10px] text-[#352C28]0">
                      Idle Threshold
                    </div>
                    <div className="mt-1 font-mono text-[#352C28]">
                      {emp.idle_threshold_seconds > 0
                        ? `${Math.round(emp.idle_threshold_seconds / 60)}m`
                        : "Disabled"}
                    </div>
                  </div>
                </div>
              </section>

              {/* Device Information */}
              <section className="rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[#352C28]">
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
                        className="flex items-center justify-between border-b border-[#E9DED2] pb-1.5 last:border-0"
                      >
                        <span className="text-[#776B63]">{k}</span>
                        <span className="font-mono text-[#352C28]">{v}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-[#352C28]0">
                    No registered desktop agent device linked to this employee.
                  </p>
                )}
              </section>

              {/* Recent Application Activity */}
              <section className="rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 font-semibold text-[#352C28]">
                    <AppWindow className="h-3.5 w-3.5 text-[#B88B72]" />
                    <span>Recent Application Activity</span>
                  </h3>
                  <Badge variant={isDemoMode ? "amber" : "emerald"}>
                    {isDemoMode ? "DEMO PREVIEW" : "AGENT REPORTED"}
                  </Badge>
                </div>

                {detail.recent_applications.length === 0 ? (
                  <p className="mt-3 text-[#352C28]0">
                    No foreground application telemetry received from the
                    desktop agent yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {detail.recent_applications.map((app) => (
                      <div
                        key={app.application_name}
                        className="flex items-center justify-between rounded border border-[#E9DED2] bg-[#FAF7F2] px-3 py-2"
                      >
                        <div>
                          <div className="font-medium text-[#352C28]">
                            {app.application_name}
                          </div>
                          <div className="text-[10px] text-[#352C28]0">
                            Last activity: {fmtTime(app.last_activity_at)}
                          </div>
                        </div>
                        <span className="font-mono text-[#54856D]">
                          {fmtDur(app.usage_duration_seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Activity Timeline */}
              <section className="rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 font-semibold text-[#352C28]">
                    <Clock className="h-3.5 w-3.5 text-[#54856D]" />
                    <span>Activity Timeline</span>
                  </h3>
                  <span className="text-[11px] text-[#352C28]0">
                    {detail.timeline.length} event(s)
                  </span>
                </div>

                {detail.timeline.length === 0 ? (
                  <p className="mt-3 text-[#352C28]0">
                    No session or activity events recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#E9DED2]">
                    {detail.timeline.map((ev) => {
                      const Icon = EVENT_ICON[ev.event_type] ?? Activity;
                      return (
                        <div
                          key={ev.id}
                          className="flex items-start justify-between gap-3 py-2.5"
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="mt-0.5 rounded border border-[#E9DED2] bg-white p-1.5">
                              <Icon className="h-3 w-3 text-[#B88B72]" />
                            </div>
                            <div>
                              <div className="font-medium text-[#352C28]">
                                {ev.event_type.replaceAll("_", " ")}
                              </div>
                              <div className="text-[11px] text-[#776B63]">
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
                          <span className="font-mono text-[11px] text-[#352C28]0">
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
          <div className="flex items-center justify-between border-t border-[#E9DED2] px-6 py-3 text-xs">
            <Link
              href={`/employees/${emp.employee_id}`}
              className="text-[#B88B72] hover:text-[#493A34]"
            >
              Open Full Employee Profile →
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
            >
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
