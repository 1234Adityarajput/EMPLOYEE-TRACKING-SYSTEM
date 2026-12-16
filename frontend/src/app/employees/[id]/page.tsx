"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Edit3,
  Eye,
  Laptop,
  Mail,
  MapPin,
  Phone,
  Plus,
  Power,
  RotateCcw,
  ShieldOff,
  UserCheck,
} from "lucide-react";
import {
  AssignDeviceModal,
  DeviceDetailModal,
} from "@/components/employees/EmployeeDeviceModal";
import { EmployeeFormModal } from "@/components/employees/EmployeeFormModal";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import type {
  DepartmentRead,
  EmployeeCreatePayload,
  EmployeeDetailRead,
  EmployeeDeviceAssignPayload,
  EmployeeDeviceRead,
} from "@/types/employee-management";

type ProfileTab =
  | "overview"
  | "attendance"
  | "work_activity"
  | "app_usage"
  | "devices"
  | "recent_activity";

export default function EmployeeDetailProfilePage() {
  const params = useParams<{ id: string }>();
  const employeeId = params.id;

  const {
    authToken,
    isDemoMode,
    setDemoMode,
    demoEmployees,
    setDemoEmployees,
    demoDepartments,
    openAuthModal,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<ProfileTab>("overview");
  const [employee, setEmployee] = useState<EmployeeDetailRead | null>(null);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [assignDeviceOpen, setAssignDeviceOpen] = useState(false);
  const [inspectDevice, setInspectDevice] =
    useState<EmployeeDeviceRead | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<EmployeeDeviceRead | null>(
    null
  );
  const [revokeBusy, setRevokeBusy] = useState(false);

  const isDemoRecord = employeeId.startsWith("demo-") || isDemoMode;

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (isDemoRecord) {
      const found = demoEmployees.find((e) => e.id === employeeId) ?? null;
      if (!found) {
        setError("Demo employee profile not found.");
      }
      setEmployee(found);
      setDepartments(demoDepartments);
      setLoading(false);
      return;
    }

    if (!authToken) {
      setError("Sign in as an Administrator or Manager to load this employee profile.");
      setLoading(false);
      return;
    }

    try {
      const [empDetail, deptRes] = await Promise.all([
        employeeApi.getEmployee(authToken, employeeId),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
      ]);
      setEmployee(empDetail);
      setDepartments(deptRes.items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load employee profile from FastAPI."
      );
    } finally {
      setLoading(false);
    }
  }, [employeeId, isDemoRecord, demoEmployees, demoDepartments, authToken]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function handleUpdateProfile(payload: EmployeeCreatePayload) {
    if (!employee) return;
    if (isDemoRecord) {
      const dept = demoDepartments.find((d) => d.id === payload.department_id);
      const now = new Date().toISOString();
      setDemoEmployees((prev) =>
        prev.map((e) =>
          e.id === employee.id
            ? {
                ...e,
                ...payload,
                full_name: `${payload.first_name} ${payload.last_name}`.trim(),
                department_name: dept?.name ?? e.department_name,
                login_email: (payload.login_email || payload.email).toLowerCase(),
                updated_at: now,
                work_configuration: {
                  id: e.work_configuration?.id ?? `demo-cfg-${Date.now()}`,
                  employee_id: e.id,
                  ...payload.work_configuration,
                  created_at: e.work_configuration?.created_at ?? now,
                  updated_at: now,
                },
              }
            : e
        )
      );
      pushToast({ type: "success", title: "Profile updated (Demo Mode)" });
      return;
    }

    if (!authToken) return;
    const updated = await employeeApi.updateEmployee(
      authToken,
      employee.id,
      payload
    );
    setEmployee(updated);
    pushToast({ type: "success", title: "Employee profile updated" });
  }

  async function handleToggleActive() {
    if (!employee) return;
    const activating = !employee.is_account_active;

    if (isDemoRecord) {
      setDemoEmployees((prev) =>
        prev.map((e) =>
          e.id === employee.id
            ? {
                ...e,
                is_account_active: activating,
                employment_status: activating ? "active" : "inactive",
              }
            : e
        )
      );
      pushToast({
        type: "success",
        title: activating ? "Account reactivated (Demo)" : "Account deactivated (Demo)",
      });
      return;
    }

    if (!authToken) return;
    const updated = activating
      ? await employeeApi.reactivateEmployee(authToken, employee.id)
      : await employeeApi.deactivateEmployee(authToken, employee.id);
    setEmployee(updated);
    pushToast({
      type: "success",
      title: activating ? "Account reactivated" : "Account deactivated",
    });
  }

  async function handleAssignDevice(payload: EmployeeDeviceAssignPayload) {
    if (!employee) return;
    if (isDemoRecord) {
      const now = new Date().toISOString();
      const newDev: EmployeeDeviceRead = {
        id: `demo-dev-${Date.now()}`,
        employee_id: employee.id,
        device_name: payload.device_name,
        device_identifier: payload.device_identifier,
        os_name: payload.os_name,
        os_version: payload.os_version ?? null,
        agent_version: payload.agent_version,
        last_seen_at: now,
        connection_status: "offline",
        registration_status: "active",
        is_demo: true,
        created_at: now,
        updated_at: now,
      };
      setDemoEmployees((prev) =>
        prev.map((e) =>
          e.id === employee.id
            ? {
                ...e,
                devices: [newDev, ...e.devices],
                devices_count: e.devices.length + 1,
              }
            : e
        )
      );
      pushToast({ type: "success", title: "Device assigned (Demo Mode)" });
      return;
    }

    if (!authToken) return;
    await employeeApi.assignDevice(authToken, employee.id, payload);
    pushToast({ type: "success", title: "Device assigned to employee" });
    await loadProfile();
  }

  async function confirmRevokeDevice() {
    if (!employee || !revokeTarget) return;
    setRevokeBusy(true);
    try {
      if (isDemoRecord) {
        setDemoEmployees((prev) =>
          prev.map((e) =>
            e.id === employee.id
              ? {
                  ...e,
                  devices: e.devices.map((d) =>
                    d.id === revokeTarget.id
                      ? {
                          ...d,
                          registration_status: "revoked",
                          connection_status: "offline",
                        }
                      : d
                  ),
                }
              : e
          )
        );
        pushToast({ type: "success", title: "Device revoked (Demo Mode)" });
        setRevokeTarget(null);
        return;
      }

      if (!authToken) return;
      await employeeApi.revokeDevice(authToken, employee.id, revokeTarget.id);
      pushToast({ type: "success", title: "Device registration revoked" });
      setRevokeTarget(null);
      await loadProfile();
    } finally {
      setRevokeBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] text-xs text-zinc-500">
        Loading employee profile...
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-4">
        <Link
          href="/employees"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Employee Management</span>
        </Link>
        <Card className="p-8 text-center text-xs">
          <div className="text-sm font-semibold text-rose-300">
            {error ?? "Employee profile not found."}
          </div>
          <div className="mt-4 flex justify-center gap-2">
            {!authToken && !isDemoMode ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-md bg-violet-600 px-3 py-2 font-medium text-white hover:bg-violet-500"
              >
                Sign In as Admin
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setDemoMode(true)}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-200 hover:bg-zinc-800"
            >
              Enable Demo Mode
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const initials =
    `${employee.first_name[0] ?? ""}${employee.last_name[0] ?? ""}`.toUpperCase();

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <Link
        href="/employees"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Employee Management</span>
      </Link>

      {/* Profile Header */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-violet-500/40 bg-violet-500/15 text-lg font-bold text-violet-200">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-semibold text-zinc-50">
                  {employee.full_name}
                </h1>
                <Badge variant="neutral">{employee.employee_code}</Badge>
                <Badge
                  variant={employee.is_account_active ? "emerald" : "rose"}
                  dot
                >
                  {employee.is_account_active
                    ? employee.employment_status
                    : "Deactivated"}
                </Badge>
                {employee.is_demo || isDemoRecord ? (
                  <Badge variant="amber">DEMO RECORD</Badge>
                ) : null}
              </div>
              <div className="mt-1 text-sm text-zinc-400">
                {employee.designation} · {employee.department_name}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleActive()}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium ${
                employee.is_account_active
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              }`}
            >
              {employee.is_account_active ? (
                <>
                  <Power className="h-3.5 w-3.5" />
                  <span>Deactivate</span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reactivate</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit Profile</span>
            </button>
          </div>
        </div>
      </Card>

      {/* Profile Section Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-zinc-800/90">
        {(
          [
            ["overview", "Overview"],
            ["attendance", "Attendance"],
            ["work_activity", "Work Activity"],
            ["app_usage", "Application Usage"],
            ["devices", `Assigned Devices (${employee.devices.length})`],
            ["recent_activity", "Recent Activity"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
              activeTab === key
                ? "border-violet-500 text-zinc-100"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Section: Overview */}
      {activeTab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Contact & Employment Details" />
            <div className="space-y-3 p-5 text-xs">
              {[
                { icon: Mail, label: "Work Email", value: employee.email },
                {
                  icon: UserCheck,
                  label: "Login Email",
                  value: employee.login_email,
                },
                {
                  icon: Phone,
                  label: "Phone Number",
                  value: employee.phone_number || "Not provided",
                },
                {
                  icon: Calendar,
                  label: "Joining Date",
                  value: employee.joining_date,
                },
                {
                  icon: UserCheck,
                  label: "Reporting Manager",
                  value: employee.reporting_manager_name || "Unassigned",
                },
                {
                  icon: Clock,
                  label: "Employment Type",
                  value: employee.employment_type.replace("_", " "),
                },
                {
                  icon: MapPin,
                  label: "Work Location",
                  value: employee.work_location,
                },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="flex items-center justify-between border-b border-zinc-800/60 pb-2.5 last:border-0 last:pb-0"
                  >
                    <span className="inline-flex items-center gap-2 text-zinc-400">
                      <Icon className="h-3.5 w-3.5 text-zinc-500" />
                      {row.label}
                    </span>
                    <span className="font-medium capitalize text-zinc-100">
                      {row.value}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader title="Work Configuration & Policy" />
            <div className="space-y-3 p-5 text-xs">
              {[
                [
                  "Work Schedule",
                  employee.work_configuration?.work_schedule ??
                    "Mon-Fri · 09:00 - 18:00",
                ],
                [
                  "Daily Working Hours",
                  `${employee.work_configuration?.daily_working_hours ?? 8} hrs/day`,
                ],
                ["Time Zone", employee.work_configuration?.timezone ?? "UTC"],
                [
                  "Tracking Policy",
                  (
                    employee.work_configuration?.tracking_policy ?? "standard"
                  ).replace("_", " "),
                ],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between border-b border-zinc-800/60 pb-2.5 last:border-0 last:pb-0"
                >
                  <span className="text-zinc-400">{k}</span>
                  <span className="font-mono capitalize text-zinc-100">
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {/* Section: Attendance */}
      {activeTab === "attendance" ? (
        <Card>
          <CardHeader
            title="Attendance Summary"
            subtitle="Employee shift attendance metrics (sample preview until Phase 4 telemetry APIs)."
            action={<Badge variant="amber">DEMO TELEMETRY PREVIEW</Badge>}
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Total Working Days", "22"],
              ["Present Days", "20"],
              ["Absent Days", "1"],
              ["Late Arrivals", "1"],
              ["Average Working Hours", "8h 12m"],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-md border border-zinc-800 bg-zinc-950/70 p-4"
              >
                <div className="text-xs text-zinc-400">{label}</div>
                <div className="mt-2 text-xl font-semibold text-zinc-100">
                  {val}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Section: Work Activity */}
      {activeTab === "work_activity" ? (
        <Card>
          <CardHeader
            title="Work Activity & Sessions"
            subtitle="Recent remote session breakdown (sample preview until desktop tracking sync)."
            action={<Badge variant="amber">DEMO TELEMETRY PREVIEW</Badge>}
          />
          <div className="space-y-5 p-5">
            <div className="grid gap-4 sm:grid-cols-4">
              {[
                ["Active Hours (Week)", "34h 40m"],
                ["Idle Hours (Week)", "2h 15m"],
                ["Break Duration", "3h 30m"],
                ["Total Work Duration", "36h 55m"],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-md border border-zinc-800 bg-zinc-950/70 p-4"
                >
                  <div className="text-xs text-zinc-400">{label}</div>
                  <div className="mt-2 text-lg font-semibold text-emerald-400">
                    {val}
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="py-2.5 font-medium">Session Date</th>
                    <th className="py-2.5 font-medium">Active</th>
                    <th className="py-2.5 font-medium">Idle</th>
                    <th className="py-2.5 font-medium">Break</th>
                    <th className="py-2.5 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {[
                    ["Dec 16, 2026", "7h 15m", "22m", "45m", "7h 37m"],
                    ["Dec 15, 2026", "7h 40m", "18m", "40m", "7h 58m"],
                    ["Dec 14, 2026", "6h 55m", "30m", "45m", "7h 25m"],
                  ].map((r) => (
                    <tr key={r[0]}>
                      <td className="py-2.5 text-zinc-200">{r[0]}</td>
                      <td className="py-2.5 font-mono text-emerald-400">{r[1]}</td>
                      <td className="py-2.5 font-mono text-amber-400">{r[2]}</td>
                      <td className="py-2.5 font-mono text-violet-300">{r[3]}</td>
                      <td className="py-2.5 font-mono text-zinc-100">{r[4]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Section: Application Usage */}
      {activeTab === "app_usage" ? (
        <Card>
          <CardHeader
            title="Application Usage"
            subtitle="Foreground software usage (sample preview until desktop tracking sync)."
            action={<Badge variant="amber">DEMO TELEMETRY PREVIEW</Badge>}
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-5 py-3 font-medium">Application Name</th>
                  <th className="px-4 py-3 font-medium">Usage Duration</th>
                  <th className="px-5 py-3 font-medium">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {[
                  ["Visual Studio Code", "18h 20m", "Productive"],
                  ["Chrome · GitHub & Docs", "9h 45m", "Productive"],
                  ["Slack Desktop", "4h 10m", "Neutral"],
                  ["Zoom Workplace", "3h 05m", "Neutral"],
                ].map(([app, dur, cls]) => (
                  <tr key={app}>
                    <td className="px-5 py-3 font-medium text-zinc-100">{app}</td>
                    <td className="px-4 py-3 font-mono text-zinc-300">{dur}</td>
                    <td className="px-5 py-3">
                      <Badge
                        variant={cls === "Productive" ? "emerald" : "neutral"}
                      >
                        {cls}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {/* Section: Assigned Devices */}
      {activeTab === "devices" ? (
        <Card>
          <CardHeader
            title="Assigned Workstation Devices"
            subtitle="Registered endpoints linked to this employee profile."
            action={
              <div className="flex items-center gap-2">
                <Badge variant={isDemoRecord ? "amber" : "emerald"} dot>
                  {isDemoRecord ? "DEMO DEVICES" : "LIVE REGISTERED DEVICES"}
                </Badge>
                <button
                  type="button"
                  onClick={() => setAssignDeviceOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Assign Device</span>
                </button>
              </div>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  <th className="px-5 py-3 font-medium">Device Name</th>
                  <th className="px-4 py-3 font-medium">Device ID</th>
                  <th className="px-4 py-3 font-medium">Operating System</th>
                  <th className="px-4 py-3 font-medium">Agent Version</th>
                  <th className="px-4 py-3 font-medium">Last Connection</th>
                  <th className="px-4 py-3 font-medium">Registration</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {employee.devices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-10 text-center text-xs text-zinc-500"
                    >
                      No devices assigned yet. Click &ldquo;Assign Device&rdquo;
                      to register a workstation.
                    </td>
                  </tr>
                ) : (
                  employee.devices.map((dev) => (
                    <tr key={dev.id} className="hover:bg-zinc-900/50">
                      <td className="px-5 py-3 font-medium text-zinc-100">
                        <div className="flex items-center gap-2">
                          <Laptop className="h-3.5 w-3.5 text-violet-400" />
                          <span>{dev.device_name}</span>
                          {dev.is_demo ? (
                            <Badge variant="amber">DEMO</Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-300">
                        {dev.device_identifier}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {dev.os_name} {dev.os_version ?? ""}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {dev.agent_version}
                      </td>
                      <td className="px-4 py-3 text-zinc-400">
                        {dev.last_seen_at
                          ? new Date(dev.last_seen_at).toLocaleString()
                          : "Never"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            dev.registration_status === "active"
                              ? "emerald"
                              : dev.registration_status === "pending"
                                ? "amber"
                                : "rose"
                          }
                          dot
                        >
                          {dev.registration_status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectDevice(dev)}
                            className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-900"
                            title="View Device Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {dev.registration_status !== "revoked" ? (
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(dev)}
                              className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-rose-400 hover:border-rose-500/40 hover:bg-zinc-900"
                              title="Revoke Device"
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {/* Section: Recent Activity */}
      {activeTab === "recent_activity" ? (
        <Card>
          <CardHeader
            title="Recent Account & Device Activity"
            subtitle="Login history, work sessions, breaks, and device events (demo preview)."
            action={<Badge variant="amber">DEMO TELEMETRY PREVIEW</Badge>}
          />
          <div className="divide-y divide-zinc-800/60 px-5 py-2 text-xs">
            {[
              [
                "Work Session Activity",
                "Started remote work session on registered workstation",
                "Today, 09:00 AM",
              ],
              [
                "Break Activity",
                "Completed scheduled 15-minute break",
                "Today, 11:30 AM",
              ],
              [
                "Login History",
                `Authenticated via ${employee.login_email}`,
                "Today, 08:58 AM",
              ],
              [
                "Device Activity",
                "Endpoint heartbeat verified by FastAPI health handshake",
                "Yesterday, 06:04 PM",
              ],
            ].map(([kind, detail, when]) => (
              <div
                key={kind}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div>
                  <div className="font-semibold text-violet-300">{kind}</div>
                  <div className="mt-0.5 text-zinc-400">{detail}</div>
                </div>
                <span className="text-zinc-500">{when}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Edit Modal */}
      <EmployeeFormModal
        open={editModalOpen}
        mode="edit"
        initialEmployee={employee}
        departments={departments}
        managers={[]}
        onClose={() => setEditModalOpen(false)}
        onSubmit={handleUpdateProfile}
      />

      {/* Assign Device Modal */}
      <AssignDeviceModal
        open={assignDeviceOpen}
        onClose={() => setAssignDeviceOpen(false)}
        onAssign={handleAssignDevice}
      />

      {/* View Device Details */}
      <DeviceDetailModal
        device={inspectDevice}
        onClose={() => setInspectDevice(null)}
      />

      {/* Revoke Device Confirmation */}
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title={`Revoke ${revokeTarget?.device_name ?? "Device"}?`}
        description="Revoking this device disconnects its workstation registration and blocks future desktop agent sync until re-assigned."
        confirmLabel="Revoke Device"
        variant="danger"
        busy={revokeBusy}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void confirmRevokeDevice()}
      />
    </div>
  );
}
