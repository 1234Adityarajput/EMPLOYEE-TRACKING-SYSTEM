export type HealthStatus = "healthy" | "degraded";
export type DatabaseStatus = "connected" | "disconnected";
export type UserRole = "admin" | "manager" | "employee";
export type ModuleStage = "foundation_ready" | "planned_phase_2";
export type ModuleLayer = "backend" | "frontend" | "desktop-agent" | "database";

export interface DatabaseHealth {
  status: DatabaseStatus;
  dialect: string;
  latency_ms: number;
  detail: string;
}

export interface HealthResponse {
  service: string;
  version: string;
  environment: string;
  status: HealthStatus;
  timestamp: string;
  database: DatabaseHealth;
}

export interface LivenessResponse {
  status: "alive";
  service: string;
  timestamp: string;
}

export interface ModuleCapability {
  key: string;
  name: string;
  layer: ModuleLayer;
  stage: ModuleStage;
  description: string;
}

export interface SystemFoundationResponse {
  service: string;
  version: string;
  environment: string;
  api_prefix: string;
  database_dialect: string;
  auth_scheme: string;
  password_hashing: string;
  cors_origins: string[];
  modules: ModuleCapability[];
}

export interface UserRead {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department: string | null;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: UserRead;
}

export interface MessageResponse {
  message: string;
}

export interface BackendErrorPayload {
  error?: {
    code: string;
    message: string;
    details?: unknown;
    request_id?: string | null;
  };
}

export interface ProbeResult<T> {
  ok: boolean;
  status: number;
  latencyMs: number;
  requestId: string | null;
  data?: T;
  errorCode?: string;
  errorMessage?: string;
  checkedAt: string;
}
