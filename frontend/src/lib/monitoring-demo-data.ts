import { DEMO_MANAGED_EMPLOYEES } from "@/lib/employee-demo-data";
import type {
  ActivityEventRead,
  LiveEmployeeBoardItem,
  LiveEmployeeDetailResponse,
  LiveWorkStatus,
  MonitoringKpiOverview,
  RecentApplicationActivityRead,
} from "@/types/live-monitoring";

function minsAgoIso(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

export function buildDemoMonitoringBoard(): LiveEmployeeBoardItem[] {
  const statusMap: Record<
    string,
    {
      status: LiveWorkStatus;
      active: number;
      idle: number;
      brk: number;
      startMinsAgo: number;
      actAgo: number;
      hbAgo: number;
      app: string | null;
    }
  > = {
    "demo-emp-1004": {
      status: "active",
      active: 12840,
      idle: 420,
      brk: 900,
      startMinsAgo: 236,
      actAgo: 0,
      hbAgo: 0,
      app: "Visual Studio Code",
    },
    "demo-emp-1011": {
      status: "active",
      active: 11900,
      idle: 310,
      brk: 600,
      startMinsAgo: 213,
      actAgo: 1,
      hbAgo: 0,
      app: "Figma Desktop",
    },
    "demo-emp-1018": {
      status: "on_break",
      active: 10400,
      idle: 240,
      brk: 1320,
      startMinsAgo: 199,
      actAgo: 12,
      hbAgo: 0,
      app: null,
    },
    "demo-emp-1023": {
      status: "active",
      active: 12120,
      idle: 480,
      brk: 900,
      startMinsAgo: 225,
      actAgo: 0,
      hbAgo: 0,
      app: "Linear & Slack",
    },
    "demo-emp-1029": {
      status: "idle",
      active: 9360,
      idle: 1140,
      brk: 600,
      startMinsAgo: 185,
      actAgo: 9,
      hbAgo: 1,
      app: "Microsoft Excel",
    },
    "demo-emp-1042": {
      status: "active",
      active: 12420,
      idle: 180,
      brk: 900,
      startMinsAgo: 225,
      actAgo: 0,
      hbAgo: 0,
      app: "Windows Terminal",
    },
    "demo-emp-1055": {
      status: "idle",
      active: 8820,
      idle: 960,
      brk: 450,
      startMinsAgo: 170,
      actAgo: 7,
      hbAgo: 1,
      app: "DataGrip",
    },
    "demo-emp-1061": {
      status: "not_started",
      active: 0,
      idle: 0,
      brk: 0,
      startMinsAgo: 0,
      actAgo: 0,
      hbAgo: 0,
      app: null,
    },
    "demo-emp-1067": {
      status: "offline",
      active: 7200,
      idle: 360,
      brk: 900,
      startMinsAgo: 290,
      actAgo: 145,
      hbAgo: 144,
      app: null,
    },
  };

  return DEMO_MANAGED_EMPLOYEES.map((emp) => {
    const cfg = statusMap[emp.id] ?? {
      status: "not_started" as LiveWorkStatus,
      active: 0,
      idle: 0,
      brk: 0,
      startMinsAgo: 0,
      actAgo: 0,
      hbAgo: 0,
      app: null,
    };
    const dev = emp.devices[0] ?? null;
    const hasSession = cfg.status !== "not_started";
    return {
      employee_id: emp.id,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      email: emp.email,
      profile_photo_url: emp.profile_photo_url,
      department_id: emp.department_id,
      department_name: emp.department_name,
      designation: emp.designation,
      status: cfg.status,
      current_session_id:
        hasSession && cfg.status !== "offline" ? `demo-sess-${emp.id}` : null,
      session_status:
        cfg.status === "on_break"
          ? "on_break"
          : cfg.status === "active" || cfg.status === "idle"
            ? "active"
            : hasSession
              ? "ended"
              : null,
      session_started_at: hasSession ? minsAgoIso(cfg.startMinsAgo) : null,
      total_session_seconds: cfg.active + cfg.idle + cfg.brk,
      active_seconds: cfg.active,
      idle_seconds: cfg.idle,
      break_seconds: cfg.brk,
      device: dev
        ? {
            id: dev.id,
            device_name: dev.device_name,
            device_identifier: dev.device_identifier,
            os_name: dev.os_name,
            os_version: dev.os_version,
            agent_version: dev.agent_version,
            connection_status:
              cfg.status === "offline" || cfg.status === "not_started"
                ? "offline"
                : cfg.status === "idle"
                  ? "idle"
                  : "connected",
            registration_status: dev.registration_status,
            last_seen_at: hasSession ? minsAgoIso(cfg.hbAgo) : null,
            is_demo: true,
          }
        : null,
      last_activity_at: hasSession ? minsAgoIso(cfg.actAgo) : null,
      last_heartbeat_at: hasSession ? minsAgoIso(cfg.hbAgo) : null,
      current_application: cfg.app,
      idle_threshold_seconds: 300,
      is_demo: true,
    };
  });
}

export function buildDemoOverview(
  items: LiveEmployeeBoardItem[]
): MonitoringKpiOverview {
  const total = items.length;
  const active = items.filter((i) => i.status === "active").length;
  const idle = items.filter((i) => i.status === "idle").length;
  const brk = items.filter((i) => i.status === "on_break").length;
  const offline = items.filter((i) => i.status === "offline").length;
  const notStarted = items.filter((i) => i.status === "not_started").length;
  const activeSessions = items.filter(
    (i) => i.session_status === "active" || i.session_status === "on_break"
  ).length;
  const denom = Math.max(1, total);

  return {
    total_employees: total,
    currently_active: active,
    currently_idle: idle,
    on_break: brk,
    offline_employees: offline,
    not_started_employees: notStarted,
    active_work_sessions: activeSessions,
    active_pct: Math.round((active / denom) * 1000) / 10,
    idle_pct: Math.round((idle / denom) * 1000) / 10,
    break_pct: Math.round((brk / denom) * 1000) / 10,
    offline_pct: Math.round((offline / denom) * 1000) / 10,
    heartbeat_timeout_seconds: 90,
    default_idle_threshold_seconds: 300,
    last_synced_at: new Date().toISOString(),
  };
}

/**
 * Deterministic ordered demo stream (never random) used strictly in explicit Demo Mode.
 */
export const DETERMINISTIC_DEMO_STEPS: {
  employeeId: string;
  nextStatus: LiveWorkStatus;
  app: string | null;
  note: string;
}[] = [
  {
    employeeId: "demo-emp-1018",
    nextStatus: "active",
    app: "CrowdStrike Falcon Console",
    note: "Break ended -> resumed active security session",
  },
  {
    employeeId: "demo-emp-1029",
    nextStatus: "active",
    app: "Microsoft Excel",
    note: "OS input resumed -> transitioned from Idle to Active",
  },
  {
    employeeId: "demo-emp-1004",
    nextStatus: "on_break",
    app: null,
    note: "Started authorized 15m break",
  },
  {
    employeeId: "demo-emp-1004",
    nextStatus: "active",
    app: "Visual Studio Code",
    note: "Break ended -> resumed active engineering session",
  },
  {
    employeeId: "demo-emp-1018",
    nextStatus: "on_break",
    app: null,
    note: "Started scheduled break",
  },
  {
    employeeId: "demo-emp-1029",
    nextStatus: "idle",
    app: "Microsoft Excel",
    note: "No OS input for 5m threshold -> Idle",
  },
];

export function buildDemoEmployeeDetail(
  item: LiveEmployeeBoardItem
): LiveEmployeeDetailResponse {
  const timeline: ActivityEventRead[] = [
    {
      id: `demo-ev-1-${item.employee_id}`,
      employee_id: item.employee_id,
      work_session_id: item.current_session_id,
      employee_device_id: item.device?.id ?? null,
      event_type:
        item.status === "on_break"
          ? "BREAK_STARTED"
          : item.status === "idle"
            ? "USER_IDLE"
            : item.status === "offline"
              ? "DEVICE_DISCONNECTED"
              : "USER_ACTIVE",
      occurred_at: item.last_activity_at ?? new Date().toISOString(),
      duration_seconds: 600,
      idle_seconds: item.status === "idle" ? 320 : 0,
      application_name: item.current_application,
      metadata_json: { source: "DEMO_MODE" },
    },
    {
      id: `demo-ev-2-${item.employee_id}`,
      employee_id: item.employee_id,
      work_session_id: item.current_session_id,
      employee_device_id: item.device?.id ?? null,
      event_type: "BREAK_ENDED",
      occurred_at: minsAgoIso(65),
      duration_seconds: 900,
      idle_seconds: 0,
      application_name: null,
      metadata_json: { source: "DEMO_MODE" },
    },
    {
      id: `demo-ev-3-${item.employee_id}`,
      employee_id: item.employee_id,
      work_session_id: item.current_session_id,
      employee_device_id: item.device?.id ?? null,
      event_type: "BREAK_STARTED",
      occurred_at: minsAgoIso(80),
      duration_seconds: 0,
      idle_seconds: 0,
      application_name: null,
      metadata_json: { source: "DEMO_MODE" },
    },
    {
      id: `demo-ev-4-${item.employee_id}`,
      employee_id: item.employee_id,
      work_session_id: item.current_session_id,
      employee_device_id: item.device?.id ?? null,
      event_type: "SESSION_STARTED",
      occurred_at: item.session_started_at ?? minsAgoIso(200),
      duration_seconds: 0,
      idle_seconds: 0,
      application_name: item.current_application,
      metadata_json: { source: "DEMO_MODE" },
    },
  ];

  const recentApps: RecentApplicationActivityRead[] = item.current_application
    ? [
        {
          application_name: item.current_application,
          usage_duration_seconds: Math.max(1200, Math.round(item.active_seconds * 0.65)),
          last_activity_at: item.last_activity_at ?? new Date().toISOString(),
          events_count: 8,
        },
        {
          application_name: "Slack Desktop",
          usage_duration_seconds: Math.max(300, Math.round(item.active_seconds * 0.2)),
          last_activity_at: minsAgoIso(18),
          events_count: 3,
        },
      ]
    : [];

  return {
    employee: item,
    current_session: item.current_session_id
      ? {
          id: item.current_session_id,
          employee_id: item.employee_id,
          employee_name: item.full_name,
          employee_code: item.employee_code,
          employee_device_id: item.device?.id ?? null,
          device_name: item.device?.device_name ?? null,
          status: item.session_status ?? "active",
          started_at: item.session_started_at ?? new Date().toISOString(),
          ended_at: null,
          last_activity_at: item.last_activity_at,
          break_started_at: null,
          active_seconds: item.active_seconds,
          idle_seconds: item.idle_seconds,
          break_seconds: item.break_seconds,
          total_duration_seconds: item.total_session_seconds,
        }
      : null,
    timeline: item.status === "not_started" ? [] : timeline,
    recent_applications: recentApps,
  };
}
