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
  const { authToken } = useSystemTelemetry();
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

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);

  const canUseLiveApi = Boolean(authToken);

  const fetchLiveBoard = useCallback(async () => {
    if (!authToken) return;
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
    if (canUseLiveApi) {
      void fetchLiveBoard();
    }
  }, [canUseLiveApi, fetchLiveBoard]);

  // WebSocket Subscription with Auto-Reconnect
  useEffect(() => {
    if (!canUseLiveApi || !authToken) {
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
  }, [canUseLiveApi, authToken, fetchLiveBoard, selectedEmployeeId]);

  const activeOverview = canUseLiveApi ? liveOverview : null;

  async function handleSelectEmployee(item: LiveEmployeeBoardItem) {
    setSelectedEmployeeId(item.employee_id);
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
        title: "Failed to load employee details",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDetailLoading(false);
    }
  }

  const activeDetail = selectedEmployeeId ? liveDetail : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              Employee Monitoring
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#776B63]">
            Monitor workforce activity, work sessions and device status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {canUseLiveApi ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchLiveBoard()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 font-medium text-[#352C28] hover:bg-[#E8D9C7]/75 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
          ) : null}
        </div>
      </div>

      {boardError ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#8C3B3B]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <strong>Error:</strong> {boardError}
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

      {/* Status Board */}
      <LiveMonitoringBoard
        items={canUseLiveApi ? liveItems : []}
        departments={canUseLiveApi ? liveDepartments : []}
        total={liveTotal}
        page={page}
        pageSize={pageSize}
        totalPages={liveTotalPages}
        loading={loading}
        isDemoMode={false}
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
        isDemoMode={false}
        onClose={() => {
          setSelectedEmployeeId(null);
          setLiveDetail(null);
        }}
      />
    </div>
  );
}
