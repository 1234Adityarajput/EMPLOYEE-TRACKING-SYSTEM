export type DataSourceTag = "live_api" | "demo_dataset";

export interface DataEnvelope<T> {
  source: DataSourceTag;
  fetchedAt: string;
  data: T;
}

export type EmployeeLiveStatus = "Active" | "Idle" | "On Break" | "Offline";
export type DeviceConnectionStatus = "Connected" | "Idle Sleep" | "Offline";
export type ProductivityClass = "Productive" | "Neutral" | "Unproductive";
export type ActivityTimeframe = "today" | "7d" | "30d";

export type ActivityEventType =
  | "employee_login"
  | "session_started"
  | "break_started"
  | "break_ended"
  | "session_ended"
  | "screenshot_captured";

export interface KpiMetric {
  id: string;
  label: string;
  value: string;
  numericValue: number;
  comparison: string;
  trendDirection: "up" | "down" | "neutral";
  trendIsPositive: boolean;
  accent: "purple" | "emerald" | "amber" | "neutral";
}

export interface WorkforceActivityPoint {
  label: string;
  active: number;
  idle: number;
  onBreak: number;
}

export interface AttendanceSummary {
  totalScheduled: number;
  present: number;
  absent: number;
  lateArrivals: number;
  onLeave: number;
  attendanceRatePct: number;
}

export interface AttendanceRecord {
  employeeId: string;
  employeeName: string;
  department: string;
  shiftStart: string;
  checkInTime: string;
  status: "Present" | "Late" | "On Leave" | "Absent";
  workMode: "Remote" | "Hybrid" | "Off";
}

export interface EmployeeStatusRow {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  roleTitle: string;
  department: string;
  status: EmployeeLiveStatus;
  workStartTime: string;
  activeDurationMinutes: number;
  currentApp: string;
  deviceStatus: DeviceConnectionStatus;
  deviceHost: string;
  productivityScore: number;
  locationLabel: string;
}

export interface AppUsageEntry {
  id: string;
  appName: string;
  category: string;
  durationMinutes: number;
  classification: ProductivityClass;
  usagePercent: number;
  activeUsersCount: number;
}

export interface RecentActivityEvent {
  id: string;
  type: ActivityEventType;
  employeeName: string;
  employeeCode: string;
  department: string;
  timestampLabel: string;
  detail: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  severity: "info" | "warning" | "critical";
  category?: string;
  timestampLabel: string;
  read: boolean;
  targetHref: string;
  isMandatory?: boolean;
  isDemo?: boolean;
}

export interface ScreenshotAuditItem {
  id: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  capturedAt: string;
  activeWindow: string;
  noticeShown: boolean;
  resolution: string;
  status: "Verified" | "Blurred Policy";
}

export interface ProjectAllocationItem {
  id: string;
  projectName: string;
  department: string;
  leadName: string;
  assignedCount: number;
  loggedHoursWeek: number;
  progressPct: number;
  status: "On Track" | "At Risk" | "Completed";
}

export interface AlertItem {
  id: string;
  title: string;
  category: "Idle Threshold" | "Attendance" | "Device Sync" | "Policy";
  employeeName: string;
  severity: "warning" | "critical" | "info";
  createdAt: string;
  resolved: boolean;
  detail: string;
}

export interface DepartmentProductivity {
  department: string;
  headcount: number;
  avgProductivityPct: number;
  avgFocusHours: number;
  idleRatePct: number;
}
