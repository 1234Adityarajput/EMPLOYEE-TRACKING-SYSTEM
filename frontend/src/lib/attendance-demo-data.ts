import { DEMO_MANAGED_EMPLOYEES } from "@/lib/employee-demo-data";
import type {
  AttendanceRecordItem,
  HolidayRead,
  LeaveRequestRead,
  ScheduleAssignmentRead,
  ShiftAssignmentRead,
  ShiftRead,
  WorkScheduleRead,
} from "@/types/attendance-management";

function isoDayOffset(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export const DEMO_WORK_SCHEDULES: WorkScheduleRead[] = [
  {
    id: "demo-sched-1",
    name: "Core Remote Engineering",
    working_days: ["mon", "tue", "wed", "thu", "fri"],
    start_time: "09:00:00",
    end_time: "18:00:00",
    daily_working_hours: 8,
    break_duration_minutes: 45,
    grace_period_minutes: 10,
    timezone: "UTC",
    effective_from: "2026-01-01",
    is_active: true,
    department_id: "demo-dept-eng",
    department_name: "Engineering",
    assigned_employees_count: 4,
    created_at: "2026-01-01T09:00:00Z",
    updated_at: "2026-01-01T09:00:00Z",
    is_demo: true,
  },
  {
    id: "demo-sched-2",
    name: "EMEA Flexible Product",
    working_days: ["mon", "tue", "wed", "thu", "fri"],
    start_time: "09:30:00",
    end_time: "17:30:00",
    daily_working_hours: 7.5,
    break_duration_minutes: 30,
    grace_period_minutes: 15,
    timezone: "Europe/Berlin",
    effective_from: "2026-02-01",
    is_active: true,
    department_id: "demo-dept-dsn",
    department_name: "Design",
    assigned_employees_count: 1,
    created_at: "2026-02-01T09:00:00Z",
    updated_at: "2026-02-01T09:00:00Z",
    is_demo: true,
  },
];

export const DEMO_SCHEDULE_ASSIGNMENTS: ScheduleAssignmentRead[] = [
  {
    id: "demo-sa-1",
    employee_id: "demo-emp-1004",
    employee_name: "Aarav Mehta",
    employee_code: "EMP-1004",
    department_name: "Engineering",
    work_schedule_id: "demo-sched-1",
    schedule_name: "Core Remote Engineering",
    effective_from: "2026-01-01",
    effective_to: null,
    is_active: true,
  },
  {
    id: "demo-sa-2",
    employee_id: "demo-emp-1011",
    employee_name: "Elena Rostova",
    employee_code: "EMP-1011",
    department_name: "Design",
    work_schedule_id: "demo-sched-2",
    schedule_name: "EMEA Flexible Product",
    effective_from: "2026-02-01",
    effective_to: null,
    is_active: true,
  },
];

export const DEMO_SHIFTS: ShiftRead[] = [
  {
    id: "demo-shift-general",
    name: "General Day Shift",
    shift_type: "general",
    start_time: "09:00:00",
    end_time: "18:00:00",
    is_overnight: false,
    break_duration_minutes: 45,
    grace_period_minutes: 10,
    timezone: "UTC",
    is_active: true,
    assigned_employees_count: 5,
    created_at: "2026-01-01T09:00:00Z",
    updated_at: "2026-01-01T09:00:00Z",
    is_demo: true,
  },
  {
    id: "demo-shift-morning",
    name: "APAC Morning Shift",
    shift_type: "morning",
    start_time: "06:00:00",
    end_time: "14:30:00",
    is_overnight: false,
    break_duration_minutes: 30,
    grace_period_minutes: 10,
    timezone: "Asia/Kolkata",
    is_active: true,
    assigned_employees_count: 1,
    created_at: "2026-01-01T09:00:00Z",
    updated_at: "2026-01-01T09:00:00Z",
    is_demo: true,
  },
  {
    id: "demo-shift-evening",
    name: "Americas Overlap Evening",
    shift_type: "evening",
    start_time: "14:00:00",
    end_time: "22:30:00",
    is_overnight: false,
    break_duration_minutes: 45,
    grace_period_minutes: 10,
    timezone: "America/New_York",
    is_active: true,
    assigned_employees_count: 1,
    created_at: "2026-01-01T09:00:00Z",
    updated_at: "2026-01-01T09:00:00Z",
    is_demo: true,
  },
  {
    id: "demo-shift-night",
    name: "SOC Night Operations",
    shift_type: "night",
    start_time: "22:00:00",
    end_time: "06:00:00",
    is_overnight: true,
    break_duration_minutes: 45,
    grace_period_minutes: 10,
    timezone: "UTC",
    is_active: true,
    assigned_employees_count: 1,
    created_at: "2026-01-01T09:00:00Z",
    updated_at: "2026-01-01T09:00:00Z",
    is_demo: true,
  },
];

export const DEMO_SHIFT_ASSIGNMENTS: ShiftAssignmentRead[] = [
  {
    id: "demo-shf-1",
    employee_id: "demo-emp-1004",
    employee_name: "Aarav Mehta",
    employee_code: "EMP-1004",
    department_name: "Engineering",
    shift_id: "demo-shift-general",
    shift_name: "General Day Shift",
    shift_type: "general",
    is_overnight: false,
    effective_from: "2026-01-01",
    effective_to: null,
    is_active: true,
  },
  {
    id: "demo-shf-2",
    employee_id: "demo-emp-1018",
    employee_name: "Marcus Vance",
    employee_code: "EMP-1018",
    department_name: "Security",
    shift_id: "demo-shift-night",
    shift_name: "SOC Night Operations",
    shift_type: "night",
    is_overnight: true,
    effective_from: "2026-06-01",
    effective_to: null,
    is_active: true,
  },
];

export const DEMO_HOLIDAYS: HolidayRead[] = [
  {
    id: "demo-hol-1",
    name: "Winter Company Recharge",
    holiday_date: `${new Date().getUTCFullYear()}-12-25`,
    description: "Global company-wide winter holiday.",
    holiday_type: "public",
    department_id: null,
    department_name: "All Departments",
    applicable_employee_ids: null,
    created_at: "2026-01-05T09:00:00Z",
    updated_at: "2026-01-05T09:00:00Z",
    is_demo: true,
  },
  {
    id: "demo-hol-2",
    name: "Engineering Architecture Day",
    holiday_date: `${new Date().getUTCFullYear()}-12-19`,
    description: "Optional department wellness & recharge day.",
    holiday_type: "company",
    department_id: "demo-dept-eng",
    department_name: "Engineering",
    applicable_employee_ids: null,
    created_at: "2026-01-05T09:00:00Z",
    updated_at: "2026-01-05T09:00:00Z",
    is_demo: true,
  },
];

export const DEMO_LEAVES: LeaveRequestRead[] = [
  {
    id: "demo-lv-1",
    employee_id: "demo-emp-1061",
    employee_name: "Ananya Kapoor",
    employee_code: "EMP-1061",
    department_name: "Operations",
    leave_type: "paid",
    start_date: isoDayOffset(0),
    end_date: isoDayOffset(0),
    number_of_days: 1,
    reason: "Scheduled family function.",
    request_date: isoDayOffset(4),
    approval_status: "approved",
    admin_comments: "Approved by Operations Lead.",
    reviewed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_demo: true,
  },
  {
    id: "demo-lv-2",
    employee_id: "demo-emp-1055",
    employee_name: "Noah Brooks",
    employee_code: "EMP-1055",
    department_name: "Engineering",
    leave_type: "casual",
    start_date: isoDayOffset(-2),
    end_date: isoDayOffset(-3),
    number_of_days: 2,
    reason: "Personal travel out of state.",
    request_date: isoDayOffset(1),
    approval_status: "pending",
    admin_comments: null,
    reviewed_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_demo: true,
  },
  {
    id: "demo-lv-3",
    employee_id: "demo-emp-1029",
    employee_name: "Daniel Okafor",
    employee_code: "EMP-1029",
    department_name: "Finance",
    leave_type: "sick",
    start_date: isoDayOffset(3),
    end_date: isoDayOffset(3),
    number_of_days: 1,
    reason: "Medical recovery rest.",
    request_date: isoDayOffset(3),
    approval_status: "rejected",
    admin_comments: "Converted to half-day WFH by request.",
    reviewed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_demo: true,
  },
];

export function buildDemoAttendanceRecords(): AttendanceRecordItem[] {
  const today = isoDayOffset(0);
  const yesterday = isoDayOffset(1);
  const twoDaysAgo = isoDayOffset(2);

  const items: AttendanceRecordItem[] = [];
  const statusesToday: Record<
    string,
    {
      status: AttendanceRecordItem["status"];
      workMins: number;
      breakMins: number;
      lateMins: number;
      overnight?: boolean;
    }
  > = {
    "demo-emp-1004": { status: "present", workMins: 485, breakMins: 45, lateMins: 0 },
    "demo-emp-1011": { status: "present", workMins: 465, breakMins: 35, lateMins: 0 },
    "demo-emp-1018": {
      status: "present",
      workMins: 470,
      breakMins: 45,
      lateMins: 0,
      overnight: true,
    },
    "demo-emp-1023": { status: "present", workMins: 492, breakMins: 40, lateMins: 0 },
    "demo-emp-1029": { status: "late", workMins: 430, breakMins: 30, lateMins: 18 },
    "demo-emp-1042": { status: "present", workMins: 500, breakMins: 45, lateMins: 0 },
    "demo-emp-1055": { status: "half_day", workMins: 245, breakMins: 20, lateMins: 15 },
    "demo-emp-1061": { status: "on_leave", workMins: 0, breakMins: 0, lateMins: 0 },
    "demo-emp-1067": { status: "absent", workMins: 0, breakMins: 0, lateMins: 0 },
  };

  for (const emp of DEMO_MANAGED_EMPLOYEES) {
    const cfg = statusesToday[emp.id] ?? {
      status: "present" as const,
      workMins: 480,
      breakMins: 45,
      lateMins: 0,
    };

    items.push({
      id: `demo-att-${emp.id}-0`,
      employee_id: emp.id,
      employee_name: emp.full_name,
      employee_code: emp.employee_code,
      department_id: emp.department_id,
      department_name: emp.department_name,
      attendance_date: today,
      check_in_at:
        cfg.workMins > 0
          ? `${today}T${cfg.overnight ? "22:02:00Z" : cfg.lateMins > 0 ? "09:18:00Z" : "08:57:00Z"}`
          : null,
      check_out_at:
        cfg.workMins > 0
          ? `${today}T${cfg.overnight ? "06:04:00Z" : "18:01:00Z"}`
          : null,
      total_working_minutes: cfg.workMins,
      break_duration_minutes: cfg.breakMins,
      late_duration_minutes: cfg.lateMins,
      status: cfg.status,
      schedule_name: "Core Remote Engineering",
      shift_name: cfg.overnight ? "SOC Night Operations" : "General Day Shift",
      is_overnight: Boolean(cfg.overnight),
      notes: cfg.overnight ? "Overnight shift across midnight" : null,
      is_demo: true,
    });

    items.push({
      id: `demo-att-${emp.id}-1`,
      employee_id: emp.id,
      employee_name: emp.full_name,
      employee_code: emp.employee_code,
      department_id: emp.department_id,
      department_name: emp.department_name,
      attendance_date: yesterday,
      check_in_at: `${yesterday}T09:01:00Z`,
      check_out_at: `${yesterday}T18:02:00Z`,
      total_working_minutes: 480,
      break_duration_minutes: 45,
      late_duration_minutes: 0,
      status: emp.id === "demo-emp-1055" ? "late" : "present",
      schedule_name: "Core Remote Engineering",
      shift_name: "General Day Shift",
      is_overnight: false,
      notes: null,
      is_demo: true,
    });

    items.push({
      id: `demo-att-${emp.id}-2`,
      employee_id: emp.id,
      employee_name: emp.full_name,
      employee_code: emp.employee_code,
      department_id: emp.department_id,
      department_name: emp.department_name,
      attendance_date: twoDaysAgo,
      check_in_at: `${twoDaysAgo}T08:59:00Z`,
      check_out_at: `${twoDaysAgo}T17:55:00Z`,
      total_working_minutes: 472,
      break_duration_minutes: 45,
      late_duration_minutes: 0,
      status: "present",
      schedule_name: "Core Remote Engineering",
      shift_name: "General Day Shift",
      is_overnight: false,
      notes: null,
      is_demo: true,
    });
  }

  return items;
}
