import { apiClient } from "@/lib/api-client";
import {
  DEMO_ALERTS,
  DEMO_APP_USAGE,
  DEMO_ATTENDANCE_RECORDS,
  DEMO_ATTENDANCE_SUMMARY,
  DEMO_DEPT_PRODUCTIVITY,
  DEMO_EMPLOYEES,
  DEMO_KPI_METRICS,
  DEMO_NOTIFICATIONS,
  DEMO_PROJECTS,
  DEMO_RECENT_ACTIVITY,
  DEMO_SCREENSHOTS,
  DEMO_WORKFORCE_ACTIVITY,
} from "@/lib/demo-data";
import type { HealthResponse, ProbeResult, SystemFoundationResponse } from "@/types/api";
import type {
  ActivityTimeframe,
  AlertItem,
  AppUsageEntry,
  AttendanceRecord,
  AttendanceSummary,
  DataEnvelope,
  DepartmentProductivity,
  EmployeeStatusRow,
  KpiMetric,
  NotificationItem,
  ProjectAllocationItem,
  RecentActivityEvent,
  ScreenshotAuditItem,
  WorkforceActivityPoint,
} from "@/types/dashboard";

function wrapDemo<T>(data: T): DataEnvelope<T> {
  return {
    source: "demo_dataset",
    fetchedAt: new Date().toISOString(),
    data,
  };
}

/**
 * Centralized Workforce360 data service.
 * Live FastAPI foundation endpoints execute real HTTP calls via apiClient;
 * Phase 2 workforce telemetry endpoints cleanly return clearly tagged demo data
 * until their corresponding backend endpoints are activated in Phase 3.
 */
export const workforceService = {
  // Live FastAPI Endpoints
  getBackendHealth: (): Promise<ProbeResult<HealthResponse>> =>
    apiClient.getHealth(),
  getSystemFoundation: (): Promise<ProbeResult<SystemFoundationResponse>> =>
    apiClient.getSystemFoundation(),

  // Centralized Demo Data Service (isolated and source-tagged)
  getKpiMetrics: async (): Promise<DataEnvelope<KpiMetric[]>> =>
    wrapDemo(DEMO_KPI_METRICS),

  getWorkforceActivity: async (
    timeframe: ActivityTimeframe
  ): Promise<DataEnvelope<WorkforceActivityPoint[]>> =>
    wrapDemo(DEMO_WORKFORCE_ACTIVITY[timeframe]),

  getAttendanceSummary: async (): Promise<DataEnvelope<AttendanceSummary>> =>
    wrapDemo(DEMO_ATTENDANCE_SUMMARY),

  getAttendanceRecords: async (): Promise<DataEnvelope<AttendanceRecord[]>> =>
    wrapDemo(DEMO_ATTENDANCE_RECORDS),

  getLiveEmployees: async (): Promise<DataEnvelope<EmployeeStatusRow[]>> =>
    wrapDemo(DEMO_EMPLOYEES),

  getAppUsageSummary: async (): Promise<DataEnvelope<AppUsageEntry[]>> =>
    wrapDemo(DEMO_APP_USAGE),

  getRecentActivity: async (): Promise<DataEnvelope<RecentActivityEvent[]>> =>
    wrapDemo(DEMO_RECENT_ACTIVITY),

  getNotifications: async (): Promise<DataEnvelope<NotificationItem[]>> =>
    wrapDemo(DEMO_NOTIFICATIONS),

  getScreenshotAuditLog: async (): Promise<DataEnvelope<ScreenshotAuditItem[]>> =>
    wrapDemo(DEMO_SCREENSHOTS),

  getProjects: async (): Promise<DataEnvelope<ProjectAllocationItem[]>> =>
    wrapDemo(DEMO_PROJECTS),

  getAlerts: async (): Promise<DataEnvelope<AlertItem[]>> => wrapDemo(DEMO_ALERTS),

  getDepartmentProductivity: async (): Promise<
    DataEnvelope<DepartmentProductivity[]>
  > => wrapDemo(DEMO_DEPT_PRODUCTIVITY),
};
