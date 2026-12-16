/**
 * Explicitly marked SIMULATED DEMO DATA used only to preview the planned
 * Phase 2 WFH telemetry layout. Never mixed with live backend/device metrics.
 */

export interface SimulatedTelemetryPoint {
  label: string;
  activeRatioPct: number;
  idleRatioPct: number;
  plannedSyncPerMin: number;
}

export const SIMULATED_WFH_BASELINE: SimulatedTelemetryPoint[] = [
  { label: "09:00", activeRatioPct: 86, idleRatioPct: 14, plannedSyncPerMin: 2 },
  { label: "10:00", activeRatioPct: 92, idleRatioPct: 8, plannedSyncPerMin: 2 },
  { label: "11:00", activeRatioPct: 89, idleRatioPct: 11, plannedSyncPerMin: 2 },
  { label: "12:00", activeRatioPct: 64, idleRatioPct: 36, plannedSyncPerMin: 1 },
  { label: "13:00", activeRatioPct: 88, idleRatioPct: 12, plannedSyncPerMin: 2 },
  { label: "14:00", activeRatioPct: 94, idleRatioPct: 6, plannedSyncPerMin: 2 },
  { label: "15:00", activeRatioPct: 90, idleRatioPct: 10, plannedSyncPerMin: 2 },
  { label: "16:00", activeRatioPct: 84, idleRatioPct: 16, plannedSyncPerMin: 2 },
];

export interface SimulatedAgentContractRow {
  deviceAlias: string;
  osProfile: string;
  agentVersion: string;
  sessionState: "active" | "on_break" | "offline_buffered";
  visibleNotice: string;
  dataSource: "SIMULATED_DEMO";
}

export const SIMULATED_AGENT_PREVIEW_ROWS: SimulatedAgentContractRow[] = [
  {
    deviceAlias: "DEMO-WIN11-ENG-01",
    osProfile: "Windows 11 Pro (x64)",
    agentVersion: "0.1.0-foundation",
    sessionState: "active",
    visibleNotice: "Tray badge + disclosure banner active",
    dataSource: "SIMULATED_DEMO",
  },
  {
    deviceAlias: "DEMO-WIN11-OPS-04",
    osProfile: "Windows 11 Enterprise (x64)",
    agentVersion: "0.1.0-foundation",
    sessionState: "on_break",
    visibleNotice: "Break pause active (capture suspended)",
    dataSource: "SIMULATED_DEMO",
  },
  {
    deviceAlias: "DEMO-WIN10-FIN-02",
    osProfile: "Windows 10 Pro (x64)",
    agentVersion: "0.1.0-foundation",
    sessionState: "offline_buffered",
    visibleNotice: "SQLite queue buffering pending sync",
    dataSource: "SIMULATED_DEMO",
  },
];
