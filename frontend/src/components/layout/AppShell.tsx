"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AdminAuthModal } from "@/components/auth/AdminAuthModal";
import type { LatencySample } from "@/components/charts/TelemetryChart";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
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
  DEMO_MILESTONES,
  DEMO_PROJECTS,
  DEMO_TASKS,
} from "@/lib/task-demo-data";
import { taskService } from "@/lib/task-service";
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
import type {
  AppNotificationRead,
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
  refreshNotifications: () => Promise<void>;
}

function mapAppNotification(n: AppNotificationRead): NotificationItem {
  const severity: NotificationItem["severity"] =
    n.category === "task_overdue" || n.category === "task_rejected"
      ? "critical"
      : n.category === "deadline_upcoming" || n.category === "task_submitted"
        ? "warning"
        : "info";
  return {
    id: n.id,
    title: n.title,
    description: n.message,
    severity,
    timestampLabel: new Date(n.created_at).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
    read: n.is_read,
    targetHref: n.task_id ? `/tasks?taskId=${n.task_id}` : "/tasks",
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [healthProbe, setHealthProbe] =
    useState<ProbeResult<HealthResponse> | null>(null);
  const [foundationProbe, setFoundationProbe] =
    useState<ProbeResult<SystemFoundationResponse> | null>(null);
  const [latencyHistory, setLatencyHistory] = useState<LatencySample[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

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
    if (!authToken) return;
    try {
      const liveNotifs = await taskService.listNotifications(authToken, 30);
      setNotifications(liveNotifs.items.map(mapAppNotification));
    } catch {
      // keep existing notifications if endpoint unreachable
    }
  }, [authToken]);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [health, foundation, notifs] = await Promise.all([
      workforceService.getBackendHealth(),
      workforceService.getSystemFoundation(),
      workforceService.getNotifications(),
    ]);
    setHealthProbe(health);
    setFoundationProbe(foundation);
    if (authToken) {
      try {
        const liveNotifs = await taskService.listNotifications(authToken, 30);
        setNotifications(liveNotifs.items.map(mapAppNotification));
      } catch {
        setNotifications((prev) => (prev.length > 0 ? prev : notifs.data));
      }
    } else {
      setNotifications((prev) => (prev.length > 0 ? prev : notifs.data));
    }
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
  }, [authToken]);

  useEffect(() => {
    if (authToken) {
      void refreshNotifications();
    }
  }, [authToken, refreshNotifications]);

  useEffect(() => {
    void refresh();
    const storedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (storedToken) {
      void apiClient.getMe(storedToken).then((res) => {
        if (res.ok && res.data) {
          setAuthToken(storedToken);
          setCurrentUser(res.data);
        } else {
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
      });
    }
  }, [refresh]);

  const handleAuthenticated = useCallback((token: string, user: UserRead) => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setAuthToken(token);
    setCurrentUser(user);
    setIsDemoMode(false);
  }, []);

  const signOut = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken(null);
    setCurrentUser(null);
  }, []);

  const handleMarkNotificationRead = useCallback(
    (id: string) => {
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item))
      );
      if (authToken && !isDemoMode) {
        void taskService.markNotificationRead(authToken, id).catch(() => {});
      }
    },
    [authToken, isDemoMode]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    if (authToken && !isDemoMode) {
      void taskService.markAllNotificationsRead(authToken).catch(() => {});
    }
  }, [authToken, isDemoMode]);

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
        refreshNotifications,
      }}
    >
      <div className="flex min-h-screen bg-[#09090b] text-zinc-100">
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
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            currentUser={currentUser}
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onSignOut={signOut}
          />
          <main className="flex-1 px-4 py-6 lg:px-7">{children}</main>
        </div>
      </div>

      <AdminAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </SystemTelemetryContext.Provider>
  );
}
