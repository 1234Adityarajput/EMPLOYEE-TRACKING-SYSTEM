"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Coffee,
  KeyRound,
  PauseCircle,
  Play,
  Radio,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { EmployeeLiveDetailPanel } from "@/components/monitoring/EmployeeLiveDetailPanel";
import { LiveMonitoringBoard } from "@/components/monitoring/LiveMonitoringBoard";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import {
  buildDemoEmployeeDetail,
  buildDemoMonitoringBoard,
  buildDemoOverview,
  DETERMINISTIC_DEMO_STEPS,
} from "@/lib/monitoring-demo-data";
import { buildMonitoringWsUrl, monitoringApi } from "@/lib/monitoring-service";
import type {
  DepartmentRead,
  DeviceConnectionStatus,
} from "@/types/employee-management";
import type {
  LiveEmployeeBoardItem,
  LiveEmployeeDetailResponse,
  LiveWorkStatus,
  MonitoringKpiOverview,
  MonitoringSortField,
  MonitoringWsMessage,
} from "@/types/live-monitoring";

type WsConnectionState = "connected" | "connecting" | "disconnected";

export default function LiveMonitoringPage() {
  const {
    healthProbe,
    authToken,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoDepartments,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  // Filters & view state
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<LiveWorkStatus | "">("");
  const [deviceStatusFilter, setDeviceStatusFilter] = useState<
    DeviceConnectionStatus | ""
  >("");
  const [sortBy, setSortBy] = useState<MonitoringSortField>("active_seconds");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 9;

  // Live API & WebSocket state
  const [liveItems, setLiveItems] = useState<LiveEmployeeBoardItem[]>([]);
  const [liveOverview, setLiveOverview] =
    useState<MonitoringKpiOverview | null>(null);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentRead[]>([]);
  const [liveTotal, setLiveTotal] = useState(0);
  const [liveTotalPages, setLiveTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [wsState, setWsState] = useState<WsConnectionState>("disconnected");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Detail panel
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(
    null
  );
  const [liveDetail, setLiveDetail] =
    useState<LiveEmployeeDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Explicit Deterministic Demo Mode state
  const [demoBoard, setDemoBoard] = useState<LiveEmployeeBoardItem[]>(() =>
    buildDemoMonitoringBoard()
  );
  const [demoStepIdx, setDemoStepIdx] = useState(0);
  const [demoAutoStream, setDemoAutoStream] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchLiveBoard = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    setBoardError(null);
    try {
      const [boardRes, deptRes] = await Promise.all([
        monitoringApi.listEmployees(authToken, {
          search,
          department_id: departmentFilter || undefined,
          status: statusFilter || undefined,
          device_status: deviceStatusFilter || undefined,
          sort_by: sortBy,
          sort_order: sortOrder,
          page,
          page_size: pageSize,
        }),
        employeeApi.listDepartments(authToken, { page_size: 100 }).catch(() => null),
      ]);
      setLiveItems(boardRes.items);
      setLiveOverview(boardRes.overview);
      setLiveTotal(boardRes.total);
      setLiveTotalPages(boardRes.total_pages);
      if (deptRes) {
        setLiveDepartments(deptRes.items);
      }
      setLastSyncedAt(boardRes.overview.last_synced_at);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to load live monitoring data.";
      setBoardError(msg);
      pushToast({
        type: "error",
        title: "Failed to load live monitoring",
        message: msg,
      });
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    backendOnline,
    dbReady,
    search,
    departmentFilter,
    statusFilter,
    deviceStatusFilter,
    sortBy,
    sortOrder,
    page,
    pushToast,
  ]);

  useEffect(() => {
    if (canUseLiveApi && !isDemoMode) {
      void fetchLiveBoard();
    }
  }, [canUseLiveApi, isDemoMode, fetchLiveBoard]);

  // WebSocket Subscription with Auto-Reconnect
  useEffect(() => {
    if (!canUseLiveApi || isDemoMode || !authToken) {
      setWsState("disconnected");
      return;
    }

    let cancelled = false;
    let pingInterval: ReturnType<typeof setInterval> | null = null;

    function connectWs() {
      if (cancelled || !authToken) return;
      setWsState("connecting");
      const ws = new WebSocket(buildMonitoringWsUrl(authToken));
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        reconnectAttemptsRef.current = 0;
        setWsState("connected");
        pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25_000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as MonitoringWsMessage;
          if (
            msg.event === "employee_status_updated" ||
            msg.event === "work_session_updated" ||
            msg.event === "heartbeat_received" ||
            msg.event === "device_status_changed"
          ) {
            setLastSyncedAt(msg.timestamp || new Date().toISOString());
            if (wsRefreshTimerRef.current) clearTimeout(wsRefreshTimerRef.current);
            wsRefreshTimerRef.current = setTimeout(() => {
              void fetchLiveBoard();
            }, 500);
            if (
              selectedEmployeeId &&
              msg.data?.employee_id === selectedEmployeeId
            ) {
              void monitoringApi
                .getEmployeeDetail(authToken, selectedEmployeeId)
                .then(setLiveDetail)
                .catch(() => {});
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (pingInterval) clearInterval(pingInterval);
        wsRef.current = null;
        if (cancelled) return;
        setWsState("disconnected");
        const delayMs = Math.min(
          15_000,
          1500 * Math.pow(2, reconnectAttemptsRef.current)
        );
        reconnectAttemptsRef.current += 1;
        reconnectTimerRef.current = setTimeout(connectWs, delayMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connectWs();

    return () => {
      cancelled = true;
      if (pingInterval) clearInterval(pingInterval);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRefreshTimerRef.current) clearTimeout(wsRefreshTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [canUseLiveApi, isDemoMode, authToken, fetchLiveBoard, selectedEmployeeId]);

  // Deterministic Demo Mode Stepper (never random)
  const applyNextDeterministicDemoStep = useCallback(() => {
    const step =
      DETERMINISTIC_DEMO_STEPS[demoStepIdx % DETERMINISTIC_DEMO_STEPS.length];
    const nowIso = new Date().toISOString();

    setDemoBoard((prev) =>
      prev.map((item) => {
        if (item.employee_id !== step.employeeId) return item;
        return {
          ...item,
          status: step.nextStatus,
          session_status:
            step.nextStatus === "on_break" ? "on_break" : "active",
          current_application: step.app,
          last_activity_at: nowIso,
          last_heartbeat_at: nowIso,
          device: item.device
            ? {
                ...item.device,
                connection_status:
                  step.nextStatus === "idle" ? "idle" : "connected",
                last_seen_at: nowIso,
              }
            : null,
        };
      })
    );
    setDemoStepIdx((i) => i + 1);
    setLastSyncedAt(nowIso);
  }, [demoStepIdx]);

  useEffect(() => {
    if (!isDemoMode || !demoAutoStream) return;
    const timer = setInterval(() => {
      applyNextDeterministicDemoStep();
    }, 5000);
    return () => clearInterval(timer);
  }, [isDemoMode, demoAutoStream, applyNextDeterministicDemoStep]);

  // Demo filtering, sorting, pagination
  const demoComputed = useMemo(() => {
    const overview = buildDemoOverview(demoBoard);
    const q = search.trim().toLowerCase();
    const filtered = demoBoard.filter((item) => {
      const matchQ =
        !q ||
        item.full_name.toLowerCase().includes(q) ||
        item.employee_code.toLowerCase().includes(q);
      const matchDept =
        !departmentFilter || item.department_id === departmentFilter;
      const matchStatus = !statusFilter || item.status === statusFilter;
      const matchDev =
        !deviceStatusFilter ||
        item.device?.connection_status === deviceStatusFilter;
      return matchQ && matchDept && matchStatus && matchDev;
    });

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortOrder === "asc" ? 1 : -1;
      if (sortBy === "full_name") {
        return a.full_name.localeCompare(b.full_name) * dir;
      }
      if (sortBy === "session_started_at") {
        const ta = a.session_started_at
          ? new Date(a.session_started_at).getTime()
          : 0;
        const tb = b.session_started_at
          ? new Date(b.session_started_at).getTime()
          : 0;
        return (ta - tb) * dir;
      }
      if (sortBy === "last_activity_at") {
        const ta = a.last_activity_at
          ? new Date(a.last_activity_at).getTime()
          : 0;
        const tb = b.last_activity_at
          ? new Date(b.last_activity_at).getTime()
          : 0;
        return (ta - tb) * dir;
      }
      return (a.active_seconds - b.active_seconds) * dir;
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);
    return { overview, items, total, totalPages, safePage };
  }, [
    demoBoard,
    search,
    departmentFilter,
    statusFilter,
    deviceStatusFilter,
    sortBy,
    sortOrder,
    page,
  ]);

  const activeOverview = isDemoMode
    ? demoComputed.overview
    : canUseLiveApi
      ? liveOverview
      : null;

  async function handleSelectEmployee(item: LiveEmployeeBoardItem) {
    setSelectedEmployeeId(item.employee_id);
    if (isDemoMode) {
      setLiveDetail(buildDemoEmployeeDetail(item));
      return;
    }
    if (!authToken) return;
    setDetailLoading(true);
    try {
      const detail = await monitoringApi.getEmployeeDetail(
        authToken,
        item.employee_id
      );
      setLiveDetail(detail);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load employee live details",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDetailLoading(false);
    }
  }

  // Keep demo detail panel updated if deterministic step changed the inspected employee
  const activeDetail = useMemo(() => {
    if (!selectedEmployeeId) return null;
    if (isDemoMode) {
      const current = demoBoard.find(
        (b) => b.employee_id === selectedEmployeeId
      );
      return current ? buildDemoEmployeeDetail(current) : liveDetail;
    }
    return liveDetail;
  }, [selectedEmployeeId, isDemoMode, demoBoard, liveDetail]);

  const syncLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString()
    : "Not synced";

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Live Employee Monitoring
            </h1>

            {isDemoMode ? (
              <Badge variant="amber" dot>
                DEMO MODE · DETERMINISTIC STREAM
              </Badge>
            ) : (
              <Badge
                variant={
                  wsState === "connected"
                    ? "emerald"
                    : wsState === "connecting"
                      ? "amber"
                      : "rose"
                }
                dot
              >
                {wsState === "connected"
                  ? "WebSocket Live"
                  : wsState === "connecting"
                    ? "WS Reconnecting..."
                    : "WS Disconnected"}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-[#776B63]">
            Monitor workforce activity, work sessions and device connectivity in
            real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#776B63]">
            Last sync: {syncLabel}
          </span>

          {isDemoMode ? (
            <>
              <button
                type="button"
                onClick={applyNextDeterministicDemoStep}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C59653]/35 bg-[#C59653]/14 px-3 py-1.5 font-medium text-[#7A5722] hover:bg-[#C59653]/25"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Step Demo Event</span>
              </button>
              <button
                type="button"
                onClick={() => setDemoAutoStream((s) => !s)}
                className={`rounded-md border px-3 py-1.5 font-medium ${
                  demoAutoStream
                    ? "border-[#54856D]/35 bg-[#54856D]/14 text-[#365D49]"
                    : "border-[#E9DED2] bg-[#E8D9C7]/55 text-[#352C28]"
                }`}
              >
                {demoAutoStream ? "Pause Demo Stream" : "Auto Demo Stream"}
              </button>
              {canUseLiveApi ? (
                <button
                  type="button"
                  onClick={() => {
                    setDemoAutoStream(false);
                    setDemoMode(false);
                  }}
                  className="rounded-md border border-[#54856D]/30 bg-[#54856D]/10 px-3 py-1.5 font-medium text-[#3E6B55]"
                >
                  Switch to Live WS
                </button>
              ) : null}
            </>
          ) : canUseLiveApi ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchLiveBoard()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 font-medium text-[#352C28] hover:bg-[#E8D9C7]/75 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Sync Now</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Connection / Auth / Explicit Demo Mode Banner */}
      {!canUseLiveApi && !isDemoMode ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[#A87A35]" />
              <div>
                <div className="font-semibold text-[#352C28]">
                  {!backendOnline || !dbReady
                    ? "Live Monitoring Unavailable"
                    : "Administrator Sign-In Required"}
                </div>
                <p className="mt-1 max-w-2xl text-[#776B63]">
                  Sign in as an Administrator to view live desktop activity updates,
                  or enable Preview Mode to view sample activity.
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
                onClick={() => {
                  setLastSyncedAt(new Date().toISOString());
                  setDemoMode(true);
                }}
                className="rounded-md border border-[#C59653]/35 bg-[#C59653]/14 px-3.5 py-2 text-xs font-medium text-[#7A5722] hover:bg-[#C59653]/25"
              >
                Use Explicit Demo Mode
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {boardError && !isDemoMode ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#8C3B3B]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <strong>Live Monitoring Error:</strong> {boardError}
            </span>
            <button
              type="button"
              onClick={() => void fetchLiveBoard()}
              className="rounded-md border border-[#BB6666]/40 bg-white px-3 py-1 font-medium text-[#8C3B3B] hover:bg-[#FAF7F2]"
            >
              Retry
            </button>
          </div>
        </Card>
      ) : null}

      {/* 6 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Total Employees</span>
            <Users className="h-4 w-4 text-[#776B63]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#352C28]">
            {activeOverview?.total_employees ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            100% monitored roster
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Currently Active</span>
            <Activity className="h-4 w-4 text-[#54856D]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#54856D]">
            {activeOverview?.currently_active ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-emerald-500/80">
            {activeOverview?.active_pct ?? 0}% of workforce
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Currently Idle</span>
            <PauseCircle className="h-4 w-4 text-[#A87A35]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#A87A35]">
            {activeOverview?.currently_idle ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            {activeOverview?.idle_pct ?? 0}% of workforce
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>On Break</span>
            <Coffee className="h-4 w-4 text-[#B88B72]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#8A614A]">
            {activeOverview?.on_break ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            {activeOverview?.break_pct ?? 0}% authorized break
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Offline Employees</span>
            <Wifi className="h-4 w-4 text-[#BB6666]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#BB6666]">
            {activeOverview?.offline_employees ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            {activeOverview?.offline_pct ?? 0}% disconnected
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[#776B63]">
            <span>Active Work Sessions</span>
            <Radio className="h-4 w-4 text-[#54856D]" />
          </div>
          <div className="mt-2.5 text-2xl font-semibold text-[#352C28]">
            {activeOverview?.active_work_sessions ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#352C28]0">
            HB timeout: {activeOverview?.heartbeat_timeout_seconds ?? 90}s
          </div>
        </Card>
      </div>

      {/* Live Status Board */}
      <LiveMonitoringBoard
        items={
          isDemoMode ? demoComputed.items : canUseLiveApi ? liveItems : []
        }
        departments={
          isDemoMode
            ? demoDepartments
            : canUseLiveApi
              ? liveDepartments
              : []
        }
        total={isDemoMode ? demoComputed.total : liveTotal}
        page={isDemoMode ? demoComputed.safePage : page}
        pageSize={pageSize}
        totalPages={isDemoMode ? demoComputed.totalPages : liveTotalPages}
        loading={loading}
        isDemoMode={isDemoMode || !canUseLiveApi}
        viewMode={viewMode}
        search={search}
        departmentFilter={departmentFilter}
        statusFilter={statusFilter}
        deviceStatusFilter={deviceStatusFilter}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onViewModeChange={setViewMode}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        onDepartmentChange={(v) => {
          setDepartmentFilter(v);
          setPage(1);
        }}
        onStatusChange={(v) => {
          setStatusFilter(v);
          setPage(1);
        }}
        onDeviceStatusChange={(v) => {
          setDeviceStatusFilter(v);
          setPage(1);
        }}
        onSortByChange={setSortBy}
        onSortOrderToggle={() =>
          setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
        }
        onPageChange={setPage}
        onSelectEmployee={(item) => void handleSelectEmployee(item)}
      />

      {/* Slide-over Live Detail Panel */}
      <EmployeeLiveDetailPanel
        detail={activeDetail}
        loading={detailLoading}
        isDemoMode={isDemoMode || !canUseLiveApi}
        onClose={() => {
          setSelectedEmployeeId(null);
          setLiveDetail(null);
        }}
      />
    </div>
  );
}
