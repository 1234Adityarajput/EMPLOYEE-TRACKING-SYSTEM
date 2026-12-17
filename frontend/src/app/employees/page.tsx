"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  Download,
  KeyRound,
  Laptop,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  WifiOff,
} from "lucide-react";
import { DepartmentManagementPanel } from "@/components/employees/DepartmentManagementPanel";
import { EmployeeFormModal } from "@/components/employees/EmployeeFormModal";
import { EmployeeManagementTable } from "@/components/employees/EmployeeManagementTable";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi, EmployeeApiError } from "@/lib/employee-service";
import type {
  DepartmentPayload,
  DepartmentRead,
  EmployeeCreatePayload,
  EmployeeDetailRead,
  EmployeeKpiSummary,
  EmployeeListItem,
  EmployeeSortField,
  EmploymentType,
} from "@/types/employee-management";

function EmployeeManagementContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";

  const {
    healthProbe,
    authToken,
    currentUser,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoEmployees,
    setDemoEmployees,
    demoDepartments,
    setDemoDepartments,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<"employees" | "departments">(
    "employees"
  );

  // Query state
  const [search, setSearch] = useState(initialQuery);
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [employmentTypeFilter, setEmploymentTypeFilter] = useState<
    EmploymentType | ""
  >("");
  const [accountStatusFilter, setAccountStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [sortBy, setSortBy] = useState<EmployeeSortField>("created_at");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Live API data state
  const [liveEmployees, setLiveEmployees] = useState<EmployeeListItem[]>([]);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentRead[]>([]);
  const [liveSummary, setLiveSummary] = useState<EmployeeKpiSummary>({
    total_employees: 0,
    active_employees: 0,
    inactive_employees: 0,
    departments_count: 0,
    remote_employees: 0,
  });
  const [liveTotal, setLiveTotal] = useState(0);
  const [liveTotalPages, setLiveTotalPages] = useState(1);

  const [loading, setLoading] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  // Modals & confirmation state
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingEmployee, setEditingEmployee] =
    useState<EmployeeDetailRead | null>(null);
  const [toggleTarget, setToggleTarget] = useState<EmployeeListItem | null>(
    null
  );
  const [toggleBusy, setToggleBusy] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  useEffect(() => {
    if (initialQuery) setSearch(initialQuery);
  }, [initialQuery]);

  const fetchLiveData = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    setBackendError(null);
    try {
      const [empRes, deptRes] = await Promise.all([
        employeeApi.listEmployees(authToken, {
          search,
          department_id: departmentFilter || undefined,
          employment_type: employmentTypeFilter || undefined,
          is_account_active:
            accountStatusFilter === "all"
              ? undefined
              : accountStatusFilter === "active",
          sort_by: sortBy,
          sort_order: sortOrder,
          page,
          page_size: pageSize,
        }),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
      ]);
      setLiveEmployees(empRes.items);
      setLiveSummary(empRes.summary);
      setLiveTotal(empRes.total);
      setLiveTotalPages(empRes.total_pages);
      setLiveDepartments(deptRes.items);
    } catch (err) {
      if (err instanceof EmployeeApiError) {
        setBackendError(err.message);
      } else {
        setBackendError("Failed to fetch employee data from FastAPI.");
      }
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    backendOnline,
    dbReady,
    search,
    departmentFilter,
    employmentTypeFilter,
    accountStatusFilter,
    sortBy,
    sortOrder,
    page,
    pageSize,
  ]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLiveData();
    }
  }, [canUseLiveApi, isDemoMode, fetchLiveData]);

  // Demo mode filtering, sorting, and pagination
  const demoComputed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = demoEmployees.filter((emp) => {
      const matchQ =
        !q ||
        emp.full_name.toLowerCase().includes(q) ||
        emp.employee_code.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q);
      const matchDept =
        !departmentFilter || emp.department_id === departmentFilter;
      const matchType =
        !employmentTypeFilter || emp.employment_type === employmentTypeFilter;
      const matchStatus =
        accountStatusFilter === "all" ||
        (accountStatusFilter === "active"
          ? emp.is_account_active
          : !emp.is_account_active);
      return matchQ && matchDept && matchType && matchStatus;
    });

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortOrder === "asc" ? 1 : -1;
      const valA =
        sortBy === "full_name"
          ? a.full_name
          : sortBy === "employee_code"
            ? a.employee_code
            : sortBy === "department"
              ? a.department_name
              : sortBy === "joining_date"
                ? a.joining_date
                : sortBy === "employment_status"
                  ? a.employment_status
                  : a.created_at;
      const valB =
        sortBy === "full_name"
          ? b.full_name
          : sortBy === "employee_code"
            ? b.employee_code
            : sortBy === "department"
              ? b.department_name
              : sortBy === "joining_date"
                ? b.joining_date
                : sortBy === "employment_status"
                  ? b.employment_status
                  : b.created_at;
      return valA.localeCompare(valB) * dir;
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

    const summary: EmployeeKpiSummary = {
      total_employees: demoEmployees.length,
      active_employees: demoEmployees.filter((e) => e.is_account_active).length,
      inactive_employees: demoEmployees.filter((e) => !e.is_account_active)
        .length,
      departments_count: demoDepartments.length,
      remote_employees: demoEmployees.filter(
        (e) => e.work_location === "remote"
      ).length,
    };

    const departmentsWithCounts = demoDepartments.map((d) => ({
      ...d,
      employee_count: demoEmployees.filter((e) => e.department_id === d.id)
        .length,
    }));

    return {
      items,
      total,
      totalPages,
      safePage,
      summary,
      departmentsWithCounts,
    };
  }, [
    demoEmployees,
    demoDepartments,
    search,
    departmentFilter,
    employmentTypeFilter,
    accountStatusFilter,
    sortBy,
    sortOrder,
    page,
    pageSize,
  ]);

  const usingDemo = isDemoMode || !canUseLiveApi;
  const activeEmployeesList = isDemoMode
    ? demoComputed.items
    : canUseLiveApi
      ? liveEmployees
      : [];
  const activeDepartments = isDemoMode
    ? demoComputed.departmentsWithCounts
    : canUseLiveApi
      ? liveDepartments
      : [];
  const activeSummary = isDemoMode
    ? demoComputed.summary
    : canUseLiveApi
      ? liveSummary
      : {
          total_employees: 0,
          active_employees: 0,
          inactive_employees: 0,
          departments_count: 0,
          remote_employees: 0,
        };
  const activeTotal = isDemoMode
    ? demoComputed.total
    : canUseLiveApi
      ? liveTotal
      : 0;
  const activeTotalPages = isDemoMode
    ? demoComputed.totalPages
    : canUseLiveApi
      ? liveTotalPages
      : 1;

  function handleSortChange(field: EmployeeSortField) {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortOrder("asc");
    }
    setPage(1);
  }

  async function handleOpenEdit(item: EmployeeListItem) {
    if (isDemoMode) {
      const found = demoEmployees.find((e) => e.id === item.id) ?? null;
      setEditingEmployee(found);
      setFormMode("edit");
      setFormOpen(true);
      return;
    }
    if (!authToken) return;
    try {
      const detail = await employeeApi.getEmployee(authToken, item.id);
      setEditingEmployee(detail);
      setFormMode("edit");
      setFormOpen(true);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Unable to load employee profile",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function handleSaveEmployee(payload: EmployeeCreatePayload) {
    if (isDemoMode) {
      const dept = demoDepartments.find((d) => d.id === payload.department_id);
      const now = new Date().toISOString();
      const loginEmail = (payload.login_email || payload.email).toLowerCase();

      if (formMode === "create") {
        if (
          demoEmployees.some(
            (e) => e.employee_code.toLowerCase() === payload.employee_code.toLowerCase()
          )
        ) {
          throw new Error(
            `Employee ID '${payload.employee_code}' already exists in Demo Mode.`
          );
        }
        if (demoEmployees.some((e) => e.email === payload.email)) {
          throw new Error(
            `Email '${payload.email}' already exists in Demo Mode.`
          );
        }

        const newId = `demo-emp-${Date.now()}`;
        const created: EmployeeDetailRead = {
          id: newId,
          employee_code: payload.employee_code,
          first_name: payload.first_name,
          last_name: payload.last_name,
          full_name: `${payload.first_name} ${payload.last_name}`.trim(),
          profile_photo_url: payload.profile_photo_url ?? null,
          email: payload.email,
          phone_number: payload.phone_number ?? null,
          department_id: payload.department_id,
          department_name: dept?.name ?? "Unassigned",
          designation: payload.designation,
          employment_type: payload.employment_type,
          reporting_manager_id: payload.reporting_manager_id ?? null,
          reporting_manager_name: payload.reporting_manager_name ?? null,
          joining_date: payload.joining_date,
          work_location: payload.work_location,
          employment_status: payload.is_account_active
            ? payload.employment_status
            : "inactive",
          login_email: loginEmail,
          is_account_active: payload.is_account_active,
          devices_count: 0,
          created_at: now,
          updated_at: now,
          is_demo: true,
          work_configuration: {
            id: `demo-cfg-${Date.now()}`,
            employee_id: newId,
            ...payload.work_configuration,
            created_at: now,
            updated_at: now,
          },
          devices: [],
        };
        setDemoEmployees((prev) => [created, ...prev]);
        pushToast({
          type: "success",
          title: "Employee added (Demo Mode)",
          message: `${created.full_name} (${created.employee_code}) created.`,
        });
        return;
      }

      if (editingEmployee) {
        setDemoEmployees((prev) =>
          prev.map((e) =>
            e.id === editingEmployee.id
              ? {
                  ...e,
                  ...payload,
                  full_name: `${payload.first_name} ${payload.last_name}`.trim(),
                  department_name: dept?.name ?? e.department_name,
                  login_email: loginEmail,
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
        pushToast({
          type: "success",
          title: "Employee updated (Demo Mode)",
          message: `${payload.first_name} ${payload.last_name} saved.`,
        });
      }
      return;
    }

    if (!authToken) {
      throw new Error("Sign in as Admin/Manager to save to PostgreSQL.");
    }

    if (formMode === "create") {
      const created = await employeeApi.createEmployee(authToken, payload);
      pushToast({
        type: "success",
        title: "Employee created",
        message: `${created.full_name} (${created.employee_code}) saved to PostgreSQL.`,
      });
    } else if (editingEmployee) {
      const updated = await employeeApi.updateEmployee(
        authToken,
        editingEmployee.id,
        payload
      );
      pushToast({
        type: "success",
        title: "Employee updated",
        message: `${updated.full_name} changes saved.`,
      });
    }
    await fetchLiveData();
  }

  async function confirmToggleActive() {
    if (!toggleTarget) return;
    setToggleBusy(true);
    try {
      const activating = !toggleTarget.is_account_active;
      if (isDemoMode) {
        setDemoEmployees((prev) =>
          prev.map((e) =>
            e.id === toggleTarget.id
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
          title: activating
            ? "Employee reactivated (Demo)"
            : "Employee deactivated (Demo)",
          message: toggleTarget.full_name,
        });
        setToggleTarget(null);
        return;
      }

      if (!authToken) return;
      if (activating) {
        await employeeApi.reactivateEmployee(authToken, toggleTarget.id);
      } else {
        await employeeApi.deactivateEmployee(authToken, toggleTarget.id);
      }
      pushToast({
        type: "success",
        title: activating ? "Employee reactivated" : "Employee deactivated",
        message: toggleTarget.full_name,
      });
      setToggleTarget(null);
      await fetchLiveData();
    } catch (err) {
      pushToast({
        type: "error",
        title: "Status update failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setToggleBusy(false);
    }
  }

  async function handleExportEmployees() {
    try {
      let csvContent = "";
      if (isDemoMode) {
        const header =
          "Employee ID,Full Name,Email,Department,Designation,Type,Location,Joining Date,Account Status,Source";
        const rows = activeEmployeesList.map((e) =>
          [
            e.employee_code,
            e.full_name,
            e.email,
            e.department_name,
            e.designation,
            e.employment_type,
            e.work_location,
            e.joining_date,
            e.is_account_active ? "active" : "inactive",
            "DEMO_MODE",
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(",")
        );
        csvContent = [header, ...rows].join("\n");
      } else if (authToken) {
        csvContent = await employeeApi.exportEmployeesCsv(authToken, {
          search,
          department_id: departmentFilter || undefined,
          employment_type: employmentTypeFilter || undefined,
          is_account_active:
            accountStatusFilter === "all"
              ? undefined
              : accountStatusFilter === "active",
        });
      } else {
        pushToast({
          type: "error",
          title: "Cannot export",
          message: "Sign in to export live database records or switch to Demo Mode.",
        });
        return;
      }

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = isDemoMode
        ? "workforce360-employees-demo.csv"
        : "workforce360-employees.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      pushToast({
        type: "success",
        title: "CSV export complete",
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Export failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  // Department CRUD Handlers
  async function handleCreateDepartment(payload: DepartmentPayload) {
    if (isDemoMode) {
      if (
        demoDepartments.some(
          (d) => d.name.toLowerCase() === payload.name.toLowerCase()
        )
      ) {
        throw new Error(`Department '${payload.name}' already exists.`);
      }
      const now = new Date().toISOString();
      setDemoDepartments((prev) => [
        ...prev,
        {
          id: `demo-dept-${Date.now()}`,
          name: payload.name,
          description: payload.description ?? null,
          head_name: payload.head_name ?? null,
          status: payload.status,
          employee_count: 0,
          created_at: now,
          updated_at: now,
          is_demo: true,
        },
      ]);
      pushToast({ type: "success", title: "Department created (Demo Mode)" });
      return;
    }
    if (!authToken) throw new Error("Authentication required.");
    await employeeApi.createDepartment(authToken, payload);
    pushToast({ type: "success", title: "Department created" });
    await fetchLiveData();
  }

  async function handleUpdateDepartment(
    id: string,
    payload: Partial<DepartmentPayload>
  ) {
    if (isDemoMode) {
      setDemoDepartments((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                ...payload,
                updated_at: new Date().toISOString(),
              }
            : d
        )
      );
      if (payload.name) {
        setDemoEmployees((prev) =>
          prev.map((e) =>
            e.department_id === id
              ? { ...e, department_name: payload.name as string }
              : e
          )
        );
      }
      pushToast({ type: "success", title: "Department updated (Demo Mode)" });
      return;
    }
    if (!authToken) throw new Error("Authentication required.");
    await employeeApi.updateDepartment(authToken, id, payload);
    pushToast({ type: "success", title: "Department updated" });
    await fetchLiveData();
  }

  async function handleDeleteDepartment(
    id: string,
    reassignToDepartmentId?: string
  ) {
    if (isDemoMode) {
      if (reassignToDepartmentId) {
        const target = demoDepartments.find(
          (d) => d.id === reassignToDepartmentId
        );
        setDemoEmployees((prev) =>
          prev.map((e) =>
            e.department_id === id
              ? {
                  ...e,
                  department_id: reassignToDepartmentId,
                  department_name: target?.name ?? e.department_name,
                }
              : e
          )
        );
      }
      setDemoDepartments((prev) => prev.filter((d) => d.id !== id));
      if (departmentFilter === id) setDepartmentFilter("");
      pushToast({ type: "success", title: "Department deleted (Demo Mode)" });
      return;
    }
    if (!authToken) throw new Error("Authentication required.");
    await employeeApi.deleteDepartment(authToken, id, reassignToDepartmentId);
    if (departmentFilter === id) setDepartmentFilter("");
    pushToast({ type: "success", title: "Department deleted" });
    await fetchLiveData();
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Employee Management
            </h1>
            <Badge variant={isDemoMode ? "amber" : canUseLiveApi ? "emerald" : "neutral"} dot>
              {isDemoMode
                ? "Explicit Demo Mode"
                : canUseLiveApi
                  ? "PostgreSQL Connected"
                  : "Backend Standby"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[#776B63]">
            Manage employees, departments, work assignments and device
            registrations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isDemoMode && canUseLiveApi ? (
            <button
              type="button"
              onClick={() => setDemoMode(false)}
              className="rounded-md border border-[#54856D]/30 bg-[#54856D]/10 px-3 py-2 text-xs font-medium text-[#3E6B55] hover:bg-[#54856D]/20"
            >
              Switch to Live PostgreSQL
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void handleExportEmployees()}
            disabled={!isDemoMode && !canUseLiveApi}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Employees</span>
          </button>

          <button
            type="button"
            disabled={!isDemoMode && !canUseLiveApi}
            onClick={() => {
              setFormMode("create");
              setEditingEmployee(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283] disabled:opacity-40"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* Explicit Connection / Auth / Demo Mode Banner */}
      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[#A87A35]" />
              <div className="text-xs">
                <div className="font-semibold text-[#352C28]">
                  {!backendOnline
                    ? "FastAPI Backend Is Unavailable"
                    : !dbReady
                      ? "PostgreSQL Database Is Not Connected / Migrated"
                      : "Administrator Sign-In Required"}
                </div>
                <p className="mt-1 max-w-2xl text-[#776B63]">
                  {!backendOnline
                    ? "Start the FastAPI backend on port 8000 to manage real PostgreSQL records, or explicitly activate Demo Mode to test the full UI workflow."
                    : !dbReady
                      ? "Ensure PostgreSQL is running and Alembic migrations (alembic upgrade head) are applied, or enable Demo Mode."
                      : "Sign in with an Admin or Manager account to read and modify live PostgreSQL employee records."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {backendOnline && dbReady ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Sign In / Admin Setup</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded-md border border-[#C59653]/35 bg-[#C59653]/14 px-3.5 py-2 text-xs font-medium text-[#7A5722] hover:bg-[#C59653]/25"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {backendError && !isDemoMode ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#8C3B3B]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <strong>Backend Error:</strong> {backendError}
              {currentUser?.role === "employee"
                ? " (Admin or Manager role required.)"
                : ""}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchLiveData()}
                className="inline-flex items-center gap-1 rounded border border-rose-400/40 px-2.5 py-1 hover:bg-[#BB6666]/20"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rounded border border-amber-400/40 bg-[#C59653]/14 px-2.5 py-1 text-[#7A5722] hover:bg-[#C59653]/25"
              >
                Switch to Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* 5 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Total Employees</span>
            <Users className="h-4 w-4 text-[#776B63]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#352C28]">
            {activeSummary.total_employees}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Active Employees</span>
            <UserCheck className="h-4 w-4 text-[#54856D]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#54856D]">
            {activeSummary.active_employees}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Inactive Employees</span>
            <UserX className="h-4 w-4 text-[#BB6666]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#BB6666]">
            {activeSummary.inactive_employees}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Departments</span>
            <Building2 className="h-4 w-4 text-[#B88B72]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#352C28]">
            {activeSummary.departments_count}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Remote Employees</span>
            <Laptop className="h-4 w-4 text-[#B88B72]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#8A614A]">
            {activeSummary.remote_employees}
          </div>
        </Card>
      </div>

      {/* Section Tabs: Directory vs Department Management */}
      <div className="flex items-center gap-2 border-b border-[#E9DED2]">
        <button
          type="button"
          onClick={() => setActiveTab("employees")}
          className={`border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
            activeTab === "employees"
              ? "border-[#C99591] text-[#352C28]"
              : "border-transparent text-[#776B63] hover:text-[#352C28]"
          }`}
        >
          Employees ({activeSummary.total_employees})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("departments")}
          className={`border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
            activeTab === "departments"
              ? "border-[#C99591] text-[#352C28]"
              : "border-transparent text-[#776B63] hover:text-[#352C28]"
          }`}
        >
          Department Management ({activeDepartments.length})
        </button>
      </div>

      {activeTab === "employees" ? (
        <EmployeeManagementTable
          employees={activeEmployeesList}
          departments={activeDepartments}
          total={activeTotal}
          page={isDemoMode ? demoComputed.safePage : page}
          pageSize={pageSize}
          totalPages={activeTotalPages}
          loading={loading}
          isDemoMode={usingDemo}
          search={search}
          departmentFilter={departmentFilter}
          employmentTypeFilter={employmentTypeFilter}
          accountStatusFilter={accountStatusFilter}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          onDepartmentFilterChange={(val) => {
            setDepartmentFilter(val);
            setPage(1);
          }}
          onEmploymentTypeFilterChange={(val) => {
            setEmploymentTypeFilter(val);
            setPage(1);
          }}
          onAccountStatusFilterChange={(val) => {
            setAccountStatusFilter(val);
            setPage(1);
          }}
          onSortChange={handleSortChange}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          onEdit={(emp) => void handleOpenEdit(emp)}
          onToggleActive={(emp) => setToggleTarget(emp)}
        />
      ) : (
        <DepartmentManagementPanel
          departments={activeDepartments}
          isDemoMode={usingDemo}
          onCreate={handleCreateDepartment}
          onUpdate={handleUpdateDepartment}
          onDelete={handleDeleteDepartment}
        />
      )}

      {/* Add / Edit Employee Modal */}
      <EmployeeFormModal
        open={formOpen}
        mode={formMode}
        initialEmployee={editingEmployee}
        departments={activeDepartments}
        managers={activeEmployeesList}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSaveEmployee}
      />

      {/* Deactivate / Reactivate Confirmation */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.is_account_active
            ? `Deactivate ${toggleTarget.full_name}?`
            : `Reactivate ${toggleTarget?.full_name ?? "Employee"}?`
        }
        description={
          toggleTarget?.is_account_active
            ? "Deactivating disables account access and sets employment status to Inactive."
            : "Reactivating restores account access and sets employment status to Active."
        }
        confirmLabel={
          toggleTarget?.is_account_active ? "Deactivate" : "Reactivate"
        }
        variant={toggleTarget?.is_account_active ? "danger" : "primary"}
        busy={toggleBusy}
        onCancel={() => setToggleTarget(null)}
        onConfirm={() => void confirmToggleActive()}
      />
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] text-xs text-[#352C28]0">
          Loading Employee Management...
        </div>
      }
    >
      <EmployeeManagementContent />
    </Suspense>
  );
}
