import {
  Activity,
  AppWindow,
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  Camera,
  Clock,
  FolderKanban,
  Gauge,
  Globe,
  Laptop,
  LayoutDashboard,
  Radio,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  section: "operations" | "analytics" | "system" | "foundation";
  breadcrumb: string;
  description: string;
}

export const SIDEBAR_NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Overview",
    icon: LayoutDashboard,
    section: "operations",
    breadcrumb: "Dashboard / Overview",
    description: "Real-time platform health and executive WFH workforce summary.",
  },
  {
    href: "/live-monitoring",
    label: "Live Monitoring",
    icon: Radio,
    section: "operations",
    breadcrumb: "Operations / Live Monitoring",
    description: "Active shift sessions, workstation presence, and real-time status filters.",
  },
  {
    href: "/employees",
    label: "Employees",
    icon: Users,
    section: "operations",
    breadcrumb: "Directory / Employees",
    description: "Workforce directory, departments, and registered Windows endpoints.",
  },
  {
    href: "/attendance",
    label: "Attendance",
    icon: CalendarCheck,
    section: "operations",
    breadcrumb: "Operations / Attendance",
    description: "Daily attendance KPIs, trends, records, and employee calendars.",
  },
  {
    href: "/schedules",
    label: "Schedules & Shifts",
    icon: Clock,
    section: "operations",
    breadcrumb: "Operations / Schedules & Shifts",
    description: "Work schedules, overnight shifts, and team/employee assignments.",
  },
  {
    href: "/holidays",
    label: "Holidays",
    icon: CalendarDays,
    section: "operations",
    breadcrumb: "Operations / Holidays",
    description: "Organization, department, and regional holiday calendar.",
  },
  {
    href: "/leaves",
    label: "Leave Management",
    icon: CalendarOff,
    section: "operations",
    breadcrumb: "Operations / Leave Management",
    description: "Employee leave requests, approval workflow, and attendance sync.",
  },
  {
    href: "/app-usage",
    label: "Application Usage",
    icon: AppWindow,
    section: "analytics",
    breadcrumb: "Telemetry / Application Usage",
    description: "Foreground software usage, classifications, and department productivity analytics.",
  },
  {
    href: "/websites",
    label: "Website Usage",
    icon: Globe,
    section: "analytics",
    breadcrumb: "Telemetry / Website Usage",
    description: "Domain-only approved browser analytics and configurable domain policies.",
  },
  {
    href: "/screenshots",
    label: "Screenshots",
    icon: Camera,
    section: "analytics",
    breadcrumb: "Transparency / Screenshots",
    description: "Policy-governed screenshot audit log with mandatory employee notice.",
  },
  {
    href: "/tasks",
    label: "Tasks & Projects",
    icon: FolderKanban,
    section: "analytics",
    breadcrumb: "Delivery / Tasks & Projects",
    description: "Remote project allocations, active contributors, and weekly logged hours.",
  },
  {
    href: "/productivity",
    label: "Productivity",
    icon: Gauge,
    section: "analytics",
    breadcrumb: "Analytics / Productivity",
    description: "Department focus scores, productive ratio trends, and idle benchmarks.",
  },
  {
    href: "/reports",
    label: "Reports & Analytics",
    icon: BarChart3,
    section: "analytics",
    breadcrumb: "Analytics / Reports",
    description: "Exportable workforce CSV summaries and scheduled compliance digests.",
  },
  {
    href: "/alerts",
    label: "Alerts",
    icon: Bell,
    section: "system",
    breadcrumb: "System / Alerts",
    description: "Idle thresholds, late arrivals, and workstation sync notifications.",
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    section: "system",
    breadcrumb: "System / Settings",
    description: "WFH monitoring policies, idle thresholds, and transparency controls.",
  },
  {
    href: "/connectivity",
    label: "API Diagnostics",
    icon: Activity,
    section: "foundation",
    breadcrumb: "Foundation / API Diagnostics",
    description: "Live FastAPI health probes and JWT/RBAC verification suite.",
  },
  {
    href: "/agent",
    label: "Agent Bridge",
    icon: Laptop,
    section: "foundation",
    breadcrumb: "Foundation / Desktop Agent Bridge",
    description: "PySide6 Windows desktop agent protocol and offline SQLite contract.",
  },
  {
    href: "/security",
    label: "Security Posture",
    icon: ShieldCheck,
    section: "foundation",
    breadcrumb: "Foundation / Security Posture",
    description: "Environment posture, Argon2id hashing, and CORS policy verification.",
  },
];

export function getRouteMeta(pathname: string): NavItem {
  const exact = SIDEBAR_NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  const prefix = SIDEBAR_NAV_ITEMS.find(
    (item) => item.href !== "/" && pathname.startsWith(item.href)
  );
  return prefix ?? SIDEBAR_NAV_ITEMS[0];
}
