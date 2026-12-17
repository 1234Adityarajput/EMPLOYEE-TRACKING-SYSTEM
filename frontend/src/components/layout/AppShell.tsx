"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { AdminAuthModal } from "@/components/auth/AdminAuthModal";
import type { LatencySample } from "@/components/charts/TelemetryChart";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { useToast } from "@/components/ui/ToastProvider";
import { apiClient } from "@/lib/api-client";
import {
  buildDemoAttendanceRecords,
  DEMO_HOLIDAYS,
  DEMO_LEAVES,
  DEMO_SCHEDULE_ASSIGNMENTS,
  DEMO_SHIFT_ASSIGNMENTS,
  DEMO_SHIFTS,
  DEMO_WORK_SCHEDULES,
} from "@/lib/attendance-demo-data";
import {
  DEMO_DEPARTMENTS,
  DEMO_MANAGED_EMPLOYEES,
} from "@/lib/employee-demo-data";
import {
  buildNotificationsWsUrl,
  phase12Service,
} from "@/lib/phase12-service";
import {
  DEMO_MILESTONES,
  DEMO_PROJECTS,
  DEMO_TASKS,
} from "@/lib/task-demo-data";
import { workforceService } from "@/lib/workforce-service";
import type {
  HealthResponse,
  ProbeResult,
  SystemFoundationResponse,
  UserRead,
} from "@/types/api";
import type {
  AttendanceRecordItem,
  HolidayRead,
  LeaveRequestRead,
  ScheduleAssignmentRead,
  ShiftAssignmentRead,
  ShiftRead,
  WorkScheduleRead,
} from "@/types/attendance-management";
import type { NotificationItem } from "@/types/dashboard";
import type { NotificationRead12 } from "@/types/phase12";
import type {
  ProjectMilestoneRead,
  ProjectRead,
  TaskSummaryRead,
} from "@/types/task-management";
import type {
  DepartmentRead,
  EmployeeDetailRead,
} from "@/types/employee-management";

const TOKEN_STORAGE_KEY = "workforce360_access_token";

interface SystemTelemetryContextValue {
  healthProbe: ProbeResult<HealthResponse> | null;
  foundationProbe: ProbeResult<SystemFoundationResponse> | null;
  latencyHistory: LatencySample[];
  loading: boolean;
  refresh: () => Promise<void>;
  // Auth & explicit Demo Mode state
  authToken: string | null;
  currentUser: UserRead | null;
  isDemoMode: boolean;
  setDemoMode: (enabled: boolean) => void;
  openAuthModal: () => void;
  authenticate: (token: string, user: UserRead) => void;
  signOut: () => void;
  // Session-persisted Demo Mode stores (explicitly separated from live DB)
  demoEmployees: EmployeeDetailRead[];
  setDemoEmployees: React.Dispatch<React.SetStateAction<EmployeeDetailRead[]>>;
  demoDepartments: DepartmentRead[];
  setDemoDepartments: React.Dispatch<React.SetStateAction<DepartmentRead[]>>;
  demoAttendance: AttendanceRecordItem[];
  setDemoAttendance: React.Dispatch<React.SetStateAction<AttendanceRecordItem[]>>;
  demoSchedules: WorkScheduleRead[];
  setDemoSchedules: React.Dispatch<React.SetStateAction<WorkScheduleRead[]>>;
  demoScheduleAssignments: ScheduleAssignmentRead[];
  setDemoScheduleAssignments: React.Dispatch<
    React.SetStateAction<ScheduleAssignmentRead[]>
  >;
  demoShifts: ShiftRead[];
  setDemoShifts: React.Dispatch<React.SetStateAction<ShiftRead[]>>;
  demoShiftAssignments: ShiftAssignmentRead[];
  setDemoShiftAssignments: React.Dispatch<
    React.SetStateAction<ShiftAssignmentRead[]>
  >;
  demoHolidays: HolidayRead[];
  setDemoHolidays: React.Dispatch<React.SetStateAction<HolidayRead[]>>;
  demoLeaves: LeaveRequestRead[];
  setDemoLeaves: React.Dispatch<React.SetStateAction<LeaveRequestRead[]>>;
  demoProjects: ProjectRead[];
  setDemoProjects: React.Dispatch<React.SetStateAction<ProjectRead[]>>;
  demoTasks: TaskSummaryRead[];
  setDemoTasks: React.Dispatch<React.SetStateAction<TaskSummaryRead[]>>;
  demoMilestones: ProjectMilestoneRead[];
  setDemoMilestones: React.Dispatch<React.SetStateAction<ProjectMilestoneRead[]>>;
  notifications: NotificationItem[];
  wsNotifStatus: "connected" | "reconnecting" | "offline";
  refreshNotifications: () => Promise<void>;
}

function mapNotification12(n: NotificationRead12): NotificationItem {
  return {
    id: n.id,
    title: n.title,
    description: n.message,
    severity: n.priority ?? "info",
    category: n.category,
    timestampLabel: new Date(n.created_at).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
    read: n.is_read,
    targetHref: n.action_url || (n.task_id ? `/tasks?taskId=${n.task_id}` : "/notifications"),
    isMandatory: n.is_mandatory,
    isDemo: false,
  };
}

const SystemTelemetryContext =
  createContext<SystemTelemetryContextValue | null>(null);

export function useSystemTelemetry(): SystemTelemetryContextValue {
  const ctx = useContext(SystemTelemetryContext);
  if (!ctx) {
    throw new Error("useSystemTelemetry must be used inside AppShell");
  }
  return ctx;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/login";
  const [authChecked, setAuthChecked] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [healthProbe, setHealthProbe] =
    useState<ProbeResult<HealthResponse> | null>(null);
  const [foundationProbe, setFoundationProbe] =
    useState<ProbeResult<SystemFoundationResponse> | null>(null);
  const [latencyHistory, setLatencyHistory] = useState<LatencySample[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [wsNotifStatus, setWsNotifStatus] = useState<
    "connected" | "reconnecting" | "offline"
  >("offline");
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const { pushToast } = useToast();

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserRead | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [demoEmployees, setDemoEmployees] = useState<EmployeeDetailRead[]>(
    DEMO_MANAGED_EMPLOYEES
  );
  const [demoDepartments, setDemoDepartments] =
    useState<DepartmentRead[]>(DEMO_DEPARTMENTS);
  const [demoAttendance, setDemoAttendance] = useState<AttendanceRecordItem[]>(
    () => buildDemoAttendanceRecords()
  );
  const [demoSchedules, setDemoSchedules] =
    useState<WorkScheduleRead[]>(DEMO_WORK_SCHEDULES);
  const [demoScheduleAssignments, setDemoScheduleAssignments] = useState<
    ScheduleAssignmentRead[]
  >(DEMO_SCHEDULE_ASSIGNMENTS);
  const [demoShifts, setDemoShifts] = useState<ShiftRead[]>(DEMO_SHIFTS);
  const [demoShiftAssignments, setDemoShiftAssignments] = useState<
    ShiftAssignmentRead[]
  >(DEMO_SHIFT_ASSIGNMENTS);
  const [demoHolidays, setDemoHolidays] =
    useState<HolidayRead[]>(DEMO_HOLIDAYS);
  const [demoLeaves, setDemoLeaves] =
    useState<LeaveRequestRead[]>(DEMO_LEAVES);
  const [demoProjects, setDemoProjects] =
    useState<ProjectRead[]>(DEMO_PROJECTS);
  const [demoTasks, setDemoTasks] = useState<TaskSummaryRead[]>(DEMO_TASKS);
  const [demoMilestones, setDemoMilestones] =
    useState<ProjectMilestoneRead[]>(DEMO_MILESTONES);

  const refreshNotifications = useCallback(async () => {
    if (isDemoMode) {
      const demo = await workforceService.getNotifications();
      setNotifications(demo.data.map((d) => ({ ...d, isDemo: true })));
      return;
    }
    if (!authToken) {
      setNotifications([]);
      return;
    }
    try {
      const liveNotifs = await phase12Service.listNotifications(authToken, {
        scope_mode: "personal",
        page: 1,
        page_size: 30,
      });
      const mapped = liveNotifs.items.map(mapNotification12);
      mapped.forEach((m) => seenNotifIdsRef.current.add(m.id));
      setNotifications(mapped);
    } catch {
      // preserve current list on transient network glitch
    }
  }, [authToken, isDemoMode]);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [health, foundation] = await Promise.all([
      workforceService.getBackendHealth(),
      workforceService.getSystemFoundation(),
    ]);
    setHealthProbe(health);
    setFoundationProbe(foundation);
    await refreshNotifications();
    setLatencyHistory((prev) => {
      const nextPoint: LatencySample = {
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        latencyMs: health.latencyMs,
        ok: health.ok,
      };
      return [...prev.slice(-11), nextPoint];
    });
    setLoading(false);
  }, [refreshNotifications]);

  useEffect(() => {
    void refreshNotifications();
  }, [authToken, isDemoMode, refreshNotifications]);

  // Authenticated WebSocket Real-Time Notification Delivery + Controlled Fallback Polling
  useEffect(() => {
    if (!authToken || isDemoMode) {
      setWsNotifStatus("offline");
      return;
    }

    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    let backoffMs = 2000;

    const connectWs = () => {
      if (closed) return;
      try {
        ws = new WebSocket(buildNotificationsWsUrl(authToken));
      } catch {
        setWsNotifStatus("reconnecting");
        return;
      }

      ws.onopen = () => {
        if (closed) return;
        backoffMs = 2000;
        setWsNotifStatus("connected");
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as {
            event?: string;
            data?: Record<string, unknown>;
          };
          if (msg.event === "notification_created" && msg.data) {
            const id = String(msg.data.id ?? "");
            if (id && !seenNotifIdsRef.current.has(id)) {
              seenNotifIdsRef.current.add(id);
              const prio = (msg.data.priority as NotificationItem["severity"]) || "info";
              const incoming: NotificationItem = {
                id,
                title: String(msg.data.title ?? "New Notification"),
                description: String(msg.data.message ?? ""),
                severity: prio,
                category: String(msg.data.category ?? "system"),
                timestampLabel: "Just now",
                read: false,
                targetHref: String(msg.data.action_url ?? "/notifications"),
                isDemo: false,
              };
              setNotifications((prev) => [incoming, ...prev.slice(0, 29)]);
              pushToast({
                type: prio === "critical" ? "error" : "info",
                title: incoming.title,
                message: incoming.description,
              });
            }
          } else if (
            msg.event === "notification_read" ||
            msg.event === "notifications_read_all" ||
            msg.event === "alert_triggered" ||
            msg.event === "alert_updated"
          ) {
            void refreshNotifications();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (closed) return;
        setWsNotifStatus("reconnecting");
        reconnectTimer = setTimeout(connectWs, backoffMs);
        backoffMs = Math.min(30000, backoffMs * 2);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();

    // Controlled polling fallback strictly when WS is not connected
    fallbackPollTimer = setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        void refreshNotifications();
      }
    }, 30000);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (fallbackPollTimer) clearInterval(fallbackPollTimer);
      ws?.close();
    };
  }, [authToken, isDemoMode, pushToast, refreshNotifications]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let active = true;
    const storedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!storedToken) {
      setAuthChecked(true);
      return;
    }
    void apiClient.getMe(storedToken).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        setAuthToken(storedToken);
        setCurrentUser(res.data);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
      setAuthChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authChecked && !authToken && !isLoginRoute) {
      router.replace("/login");
    }
  }, [authChecked, authToken, isLoginRoute, router]);

  const handleAuthenticated = useCallback((token: string, user: UserRead) => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setAuthToken(token);
    setCurrentUser(user);
    setIsDemoMode(false);
    setAuthChecked(true);
  }, []);

  const signOut = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken(null);
    setCurrentUser(null);
    setIsDemoMode(false);
    router.replace("/login");
  }, [router]);

  const handleMarkNotificationRead = useCallback(
    (id: string) => {
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item))
      );
      if (authToken && !isDemoMode) {
        void phase12Service.markRead(authToken, id).catch(() => {});
      }
    },
    [authToken, isDemoMode]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    if (authToken && !isDemoMode) {
      void phase12Service.markAllRead(authToken).catch(() => {});
    }
  }, [authToken, isDemoMode]);

  const handleDeleteNotification = useCallback(
    (id: string) => {
      setNotifications((prev) => prev.filter((item) => item.id !== id));
      if (authToken && !isDemoMode) {
        void phase12Service.deleteNotification(authToken, id).catch(() => {
          void refreshNotifications();
        });
      }
    },
    [authToken, isDemoMode, refreshNotifications]
  );

  return (
    <SystemTelemetryContext.Provider
      value={{
        healthProbe,
        foundationProbe,
        latencyHistory,
        loading,
        refresh,
        authToken,
        currentUser,
        isDemoMode,
        setDemoMode: setIsDemoMode,
        openAuthModal: () => setAuthModalOpen(true),
        authenticate: handleAuthenticated,
        signOut,
        demoEmployees,
        setDemoEmployees,
        demoDepartments,
        setDemoDepartments,
        demoAttendance,
        setDemoAttendance,
        demoSchedules,
        setDemoSchedules,
        demoScheduleAssignments,
        setDemoScheduleAssignments,
        demoShifts,
        setDemoShifts,
        demoShiftAssignments,
        setDemoShiftAssignments,
        demoHolidays,
        setDemoHolidays,
        demoLeaves,
        setDemoLeaves,
        demoProjects,
        setDemoProjects,
        demoTasks,
        setDemoTasks,
        demoMilestones,
        setDemoMilestones,
        notifications,
        wsNotifStatus,
        refreshNotifications,
      }}
    >
      {isLoginRoute ? (
        <div className="min-h-screen bg-[#F5EFE6] text-[#352C28]">{children}</div>
      ) : !authChecked || !authToken ? (
        <div className="flex min-h-screen items-center justify-center bg-[#F5EFE6] text-xs text-[#776B63]">
          {!authChecked ? "Verifying session..." : "Redirecting to login..."}
        </div>
      ) : (
        <div className="flex min-h-screen bg-[#F5EFE6] text-[#352C28]">
          <Sidebar
            open={sidebarOpen}
            collapsed={sidebarCollapsed}
            onClose={() => setSidebarOpen(false)}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar
              onMenuClick={() => setSidebarOpen(true)}
              healthProbe={healthProbe}
              loading={loading}
              onRefresh={() => void refresh()}
              notifications={notifications}
              isDemoMode={isDemoMode}
              wsNotifStatus={wsNotifStatus}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onDeleteNotification={handleDeleteNotification}
              currentUser={currentUser}
              onOpenAuthModal={() => setAuthModalOpen(true)}
              onSignOut={signOut}
            />
            <main className="flex-1 px-4 py-6 lg:px-7">{children}</main>
          </div>
        </div>
      )}

      <AdminAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </SystemTelemetryContext.Provider>
  );
}
