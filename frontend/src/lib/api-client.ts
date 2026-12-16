import { buildApiUrl } from "@/lib/env";
import type {
  BackendErrorPayload,
  HealthResponse,
  LivenessResponse,
  MessageResponse,
  ProbeResult,
  SystemFoundationResponse,
  TokenResponse,
  UserRead,
} from "@/types/api";

async function requestWithProbe<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 25000
): Promise<ProbeResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  const url = buildApiUrl(path);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      cache: "no-store",
    });

    const latencyMs = Math.round(performance.now() - started);
    const requestId = response.headers.get("X-Request-ID");
    let parsed: unknown = null;

    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errBody = parsed as BackendErrorPayload | null;
      return {
        ok: false,
        status: response.status,
        latencyMs,
        requestId: errBody?.error?.request_id ?? requestId,
        errorCode: errBody?.error?.code ?? `HTTP_${response.status}`,
        errorMessage:
          errBody?.error?.message ?? `Request failed with HTTP ${response.status}.`,
        checkedAt: new Date().toISOString(),
      };
    }

    return {
      ok: true,
      status: response.status,
      latencyMs,
      requestId,
      data: parsed as T,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: 0,
      latencyMs,
      requestId: null,
      errorCode: isAbort ? "REQUEST_TIMEOUT" : "NETWORK_UNREACHABLE",
      errorMessage: isAbort
        ? `Backend did not respond within ${timeoutMs}ms (${url}).`
        : `Unable to reach backend at ${url}. Ensure FastAPI is running and CORS permits this origin.`,
      checkedAt: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timer);
  }
}

export const apiClient = {
  getHealth: () => requestWithProbe<HealthResponse>("/health"),
  getLiveness: () => requestWithProbe<LivenessResponse>("/health/live"),
  getReadiness: () => requestWithProbe<HealthResponse>("/health/ready"),
  getSystemFoundation: () =>
    requestWithProbe<SystemFoundationResponse>("/system/foundation"),
  register: (payload: {
    email: string;
    full_name: string;
    password: string;
    department?: string;
  }) =>
    requestWithProbe<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  bootstrapAdmin: (payload: {
    email: string;
    full_name: string;
    password: string;
    department?: string;
  }) =>
    requestWithProbe<TokenResponse>("/auth/bootstrap-admin", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    requestWithProbe<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMe: (token: string) =>
    requestWithProbe<UserRead>("/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  verifyAdminRbac: (token: string) =>
    requestWithProbe<MessageResponse>("/system/admin-check", {
      headers: { Authorization: `Bearer ${token}` },
    }),
};
