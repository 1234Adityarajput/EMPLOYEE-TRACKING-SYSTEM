import type {
  EmployeeScreenshotTimelineResponse,
  ScreenshotAuditLogRead,
  ScreenshotItemRead,
  ScreenshotPolicyRead,
  ScreenshotStorageAnalyticsResponse,
  ScreenshotSummaryResponse,
} from "@/types/screenshot-management";

function makeDemoSvgFrame(title: string, app: string, timeLabel: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <rect width="960" height="540" fill="#09090b"/>
    <rect x="24" y="24" width="912" height="44" rx="8" fill="#18181b" stroke="#27272a"/>
    <circle cx="48" cy="46" r="6" fill="#10b981"/>
    <text x="68" y="51" fill="#e4e4e7" font-family="Segoe UI, sans-serif" font-size="14" font-weight="600">${app} — DEMO FRAME</text>
    <text x="916" y="51" text-anchor="end" fill="#a1a1aa" font-family="monospace" font-size="12">${timeLabel}</text>
    <rect x="24" y="84" width="210" height="432" rx="8" fill="#111114" stroke="#23232a"/>
    <rect x="250" y="84" width="686" height="432" rx="8" fill="#111114" stroke="#23232a"/>
    <rect x="280" y="120" width="420" height="16" rx="4" fill="#7c3aed" opacity="0.35"/>
    <rect x="280" y="154" width="540" height="12" rx="4" fill="#27272a"/>
    <rect x="280" y="178" width="490" height="12" rx="4" fill="#27272a"/>
    <rect x="280" y="202" width="380" height="12" rx="4" fill="#10b981" opacity="0.4"/>
    <text x="593" y="340" text-anchor="middle" fill="#a1a1aa" font-family="Segoe UI, sans-serif" font-size="20" font-weight="600">${title}</text>
    <text x="593" y="370" text-anchor="middle" fill="#71717a" font-family="monospace" font-size="13">SIMULATED DEMO SCREENSHOT — NOT A LIVE WORKSTATION CAPTURE</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const now = Date.now();
const exp = new Date(now + 24 * 86400 * 1000).toISOString();

export const DEMO_SCREENSHOT_ITEMS: ScreenshotItemRead[] = [
  {
    id: "demo-shot-1",
    employee_id: "demo-emp-1",
    employee_name: "Aarav Mehta (Demo)",
    employee_code: "DEMO-101",
    department_id: "demo-dept-eng",
    department_name: "Engineering",
    device_id: "demo-dev-1",
    device_name: "AARAV-WIN11",
    work_session_id: "demo-sess-1",
    captured_at: new Date(now - 900_000).toISOString(),
    active_application: "Visual Studio Code",
    image_format: "jpeg",
    image_width: 1920,
    image_height: 1080,
    file_size_bytes: 214520,
    content_type: "image/jpeg",
    upload_status: "uploaded",
    retention_expires_at: exp,
    is_privacy_paused: false,
    created_at: new Date(now - 900_000).toISOString(),
    demo_image_url: makeDemoSvgFrame("Aarav Mehta · Backend API Refactor", "Visual Studio Code", "14:10 UTC"),
  },
  {
    id: "demo-shot-2",
    employee_id: "demo-emp-2",
    employee_name: "Elena Rostova (Demo)",
    employee_code: "DEMO-102",
    department_id: "demo-dept-design",
    department_name: "Product Design",
    device_id: "demo-dev-2",
    device_name: "ELENA-LAPTOP",
    work_session_id: "demo-sess-2",
    captured_at: new Date(now - 1800_000).toISOString(),
    active_application: "Figma Desktop",
    image_format: "jpeg",
    image_width: 2560,
    image_height: 1440,
    file_size_bytes: 289400,
    content_type: "image/jpeg",
    upload_status: "uploaded",
    retention_expires_at: exp,
    is_privacy_paused: false,
    created_at: new Date(now - 1800_000).toISOString(),
    demo_image_url: makeDemoSvgFrame("Elena Rostova · Design System Wireframes", "Figma Desktop", "13:55 UTC"),
  },
  {
    id: "demo-shot-3",
    employee_id: "demo-emp-3",
    employee_name: "Marcus Vance (Demo)",
    employee_code: "DEMO-103",
    department_id: "demo-dept-ops",
    department_name: "Operations",
    device_id: "demo-dev-3",
    device_name: "MARCUS-WIN11",
    work_session_id: "demo-sess-3",
    captured_at: new Date(now - 2700_000).toISOString(),
    active_application: "Microsoft Excel",
    image_format: "png",
    image_width: 1920,
    image_height: 1080,
    file_size_bytes: 412000,
    content_type: "image/png",
    upload_status: "pending",
    retention_expires_at: exp,
    is_privacy_paused: false,
    created_at: new Date(now - 2700_000).toISOString(),
    demo_image_url: makeDemoSvgFrame("Marcus Vance · Shift Schedule Sheet", "Microsoft Excel", "13:40 UTC"),
  },
];

export const DEMO_SCREENSHOT_SUMMARY: ScreenshotSummaryResponse = {
  total_screenshots: 3,
  captured_today: 3,
  employees_monitored: 3,
  pending_uploads: 1,
  failed_uploads: 0,
  total_storage_bytes: 915920,
  average_size_bytes: 305306,
  expiring_soon_count: 0,
};

export const DEMO_SCREENSHOT_POLICIES: ScreenshotPolicyRead[] = [
  {
    id: "demo-pol-1",
    name: "Standard WFH Capture (10 min)",
    is_enabled: true,
    is_default: true,
    capture_interval_seconds: 600,
    image_format: "jpeg",
    image_quality: 75,
    retention_days: 30,
    allow_privacy_pause: true,
    department_id: null,
    department_name: null,
    employee_id: null,
    employee_name: null,
    work_schedule_id: null,
    work_schedule_name: null,
    viewer_roles: ["admin"],
    effective_start_date: null,
    effective_end_date: null,
    updated_at: new Date(now).toISOString(),
  },
];

export const DEMO_STORAGE_ANALYTICS: ScreenshotStorageAnalyticsResponse = {
  total_storage_bytes: 915920,
  screenshot_count: 3,
  average_size_bytes: 305306,
  expiring_within_7d_count: 0,
  by_department: [
    { department_id: "demo-dept-ops", department_name: "Operations", screenshot_count: 1, storage_bytes: 412000, share_percentage: 45.0 },
    { department_id: "demo-dept-design", department_name: "Product Design", screenshot_count: 1, storage_bytes: 289400, share_percentage: 31.6 },
    { department_id: "demo-dept-eng", department_name: "Engineering", screenshot_count: 1, storage_bytes: 214520, share_percentage: 23.4 },
  ],
  by_employee: [
    { employee_id: "demo-emp-3", employee_name: "Marcus Vance (Demo)", employee_code: "DEMO-103", department_name: "Operations", screenshot_count: 1, storage_bytes: 412000, average_size_bytes: 412000, latest_capture_at: DEMO_SCREENSHOT_ITEMS[2].captured_at },
    { employee_id: "demo-emp-2", employee_name: "Elena Rostova (Demo)", employee_code: "DEMO-102", department_name: "Product Design", screenshot_count: 1, storage_bytes: 289400, average_size_bytes: 289400, latest_capture_at: DEMO_SCREENSHOT_ITEMS[1].captured_at },
    { employee_id: "demo-emp-1", employee_name: "Aarav Mehta (Demo)", employee_code: "DEMO-101", department_name: "Engineering", screenshot_count: 1, storage_bytes: 214520, average_size_bytes: 214520, latest_capture_at: DEMO_SCREENSHOT_ITEMS[0].captured_at },
  ],
};

export const DEMO_AUDIT_LOGS: ScreenshotAuditLogRead[] = [
  {
    id: "demo-audit-1",
    screenshot_id: "demo-shot-1",
    policy_id: "demo-pol-1",
    employee_id: "demo-emp-1",
    actor_email: "admin@demo.workforce360",
    action: "viewed",
    details: "Sample audit event (Demo Mode)",
    occurred_at: new Date(now - 300_000).toISOString(),
  },
];

export function buildDemoEmployeeTimeline(
  employeeId: string
): EmployeeScreenshotTimelineResponse {
  const shots = DEMO_SCREENSHOT_ITEMS.filter((s) => s.employee_id === employeeId);
  const effective = shots.length > 0 ? shots : [DEMO_SCREENSHOT_ITEMS[0]];
  const first = effective[0];
  return {
    employee_id: employeeId,
    employee_name: first.employee_name,
    employee_code: first.employee_code,
    department_name: first.department_name,
    start_date: new Date(now).toISOString().slice(0, 10),
    end_date: new Date(now).toISOString().slice(0, 10),
    total_screenshots: effective.length,
    total_storage_bytes: effective.reduce((acc, s) => acc + s.file_size_bytes, 0),
    session_groups: [
      {
        work_session_id: first.work_session_id,
        session_date: new Date(now).toISOString().slice(0, 10),
        started_at: new Date(now - 7200_000).toISOString(),
        ended_at: null,
        session_status: "active",
        device_name: first.device_name,
        screenshots: effective,
      },
    ],
  };
}
