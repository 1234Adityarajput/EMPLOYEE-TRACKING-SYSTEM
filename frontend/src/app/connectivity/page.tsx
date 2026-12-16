"use client";

import { useState } from "react";
import { CheckCircle2, KeyRound, Play, ShieldAlert, XCircle } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { apiClient } from "@/lib/api-client";
import type { ProbeResult } from "@/types/api";

interface DiagnosticRow {
  endpoint: string;
  label: string;
  result: ProbeResult<unknown> | null;
}

export default function ConnectivityPage() {
  const { refresh } = useSystemTelemetry();
  const [runningSuite, setRunningSuite] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticRow[]>([
    { endpoint: "/api/v1/health", label: "System & DB Health", result: null },
    { endpoint: "/api/v1/health/live", label: "Process Liveness", result: null },
    { endpoint: "/api/v1/health/ready", label: "PostgreSQL Readiness", result: null },
    { endpoint: "/api/v1/system/foundation", label: "Foundation Metadata", result: null },
  ]);

  // Auth & RBAC live tester state
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authOutput, setAuthOutput] = useState<ProbeResult<unknown> | null>(null);

  async function runDiagnostics() {
    setRunningSuite(true);
    const [h, l, r, f] = await Promise.all([
      apiClient.getHealth(),
      apiClient.getLiveness(),
      apiClient.getReadiness(),
      apiClient.getSystemFoundation(),
    ]);
    setDiagnostics([
      { endpoint: "/api/v1/health", label: "System & DB Health", result: h },
      { endpoint: "/api/v1/health/live", label: "Process Liveness", result: l },
      { endpoint: "/api/v1/health/ready", label: "PostgreSQL Readiness", result: r },
      { endpoint: "/api/v1/system/foundation", label: "Foundation Metadata", result: f },
    ]);
    await refresh();
    setRunningSuite(false);
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    const res =
      authMode === "register"
        ? await apiClient.register({
            email,
            full_name: fullName,
            password,
            department: department || undefined,
          })
        : await apiClient.login({ email, password });

    if (res.ok && res.data) {
      setToken(res.data.access_token);
    }
    setAuthOutput(res);
    setAuthBusy(false);
  }

  async function handleCheckMe() {
    if (!token) return;
    setAuthBusy(true);
    const res = await apiClient.getMe(token);
    setAuthOutput(res);
    setAuthBusy(false);
  }

  async function handleCheckAdminRbac() {
    if (!token) return;
    setAuthBusy(true);
    const res = await apiClient.verifyAdminRbac(token);
    setAuthOutput(res);
    setAuthBusy(false);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="emerald" dot>
            Live Integration Suite
          </Badge>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-50">
            API & Authentication Diagnostics
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Execute live HTTP probes from the Next.js frontend against FastAPI
            endpoints, PostgreSQL readiness, and JWT/RBAC verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runDiagnostics()}
          disabled={runningSuite}
          className="inline-flex items-center gap-2 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{runningSuite ? "Running Probes..." : "Run All Endpoint Probes"}</span>
        </button>
      </div>

      {/* Endpoint Probes */}
      <Card>
        <CardHeader
          title="Frontend-to-Backend Endpoint Matrix"
          subtitle="Measures CORS, HTTP status, X-Request-ID propagation, and response latency."
        />
        <div className="divide-y divide-zinc-800/70">
          {diagnostics.map((row) => {
            const res = row.result;
            return (
              <div key={row.endpoint} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {!res ? (
                      <span className="h-2 w-2 rounded-full bg-zinc-600" />
                    ) : res.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-400" />
                    )}
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">
                        {row.label}
                      </div>
                      <code className="font-mono text-[11px] text-zinc-400">
                        GET {row.endpoint}
                      </code>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {res ? (
                      <>
                        <Badge variant={res.ok ? "emerald" : "rose"}>
                          {res.status === 0 ? "NETWORK_ERROR" : `HTTP ${res.status}`}
                        </Badge>
                        <Badge variant="neutral">{res.latencyMs} ms</Badge>
                        {res.requestId ? (
                          <span className="hidden font-mono text-[11px] text-zinc-500 md:inline">
                            req: {res.requestId.slice(0, 8)}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <Badge variant="neutral">Not run yet</Badge>
                    )}
                  </div>
                </div>

                {res ? (
                  <pre className="max-h-44 overflow-auto rounded-md border border-zinc-800/80 bg-[#09090b] p-3 font-mono text-[11px] text-zinc-300">
                    {JSON.stringify(
                      res.ok
                        ? res.data
                        : {
                            errorCode: res.errorCode,
                            errorMessage: res.errorMessage,
                            requestId: res.requestId,
                          },
                      null,
                      2
                    )}
                  </pre>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Auth & RBAC Foundation Tester */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Authentication & RBAC Live Tester"
            subtitle="Test Argon2id registration, JWT login, /auth/me, and role guards."
            action={
              <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthMode("register")}
                  className={`rounded px-2.5 py-1 font-medium ${
                    authMode === "register"
                      ? "bg-zinc-800 text-zinc-100"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  className={`rounded px-2.5 py-1 font-medium ${
                    authMode === "login"
                      ? "bg-zinc-800 text-zinc-100"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Login
                </button>
              </div>
            }
          />
          <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex.morgan@company.com"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500/60 focus:outline-none"
              />
            </div>

            {authMode === "register" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Department (Optional)
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Engineering"
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500/60 focus:outline-none"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Password
              </label>
              <input
                type="password"
                required
                minLength={authMode === "register" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500/60 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>
                  {authBusy
                    ? "Submitting..."
                    : authMode === "register"
                      ? "Create Employee & Issue JWT"
                      : "Sign In & Issue JWT"}
                </span>
              </button>

              <button
                type="button"
                disabled={!token || authBusy}
                onClick={() => void handleCheckMe()}
                className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40"
              >
                Verify /auth/me
              </button>

              <button
                type="button"
                disabled={!token || authBusy}
                onClick={() => void handleCheckAdminRbac()}
                className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40"
              >
                Test Admin RBAC Guard
              </button>
            </div>
          </form>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            title="Live Auth & Error Inspector"
            subtitle="Shows JWT issuance or centralized PostgreSQL/validation error responses."
            action={
              token ? (
                <Badge variant="emerald" dot>
                  JWT Active in Session
                </Badge>
              ) : (
                <Badge variant="neutral">No Token</Badge>
              )
            }
          />
          <div className="flex-1 p-5">
            {authOutput ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Badge variant={authOutput.ok ? "emerald" : "rose"}>
                    {authOutput.status === 0
                      ? "NETWORK_ERROR"
                      : `HTTP ${authOutput.status}`}
                  </Badge>
                  <Badge variant="neutral">{authOutput.latencyMs} ms</Badge>
                </div>
                <pre className="max-h-72 overflow-auto rounded-md border border-zinc-800 bg-[#09090b] p-3.5 font-mono text-[11px] text-zinc-300">
                  {JSON.stringify(
                    authOutput.ok
                      ? authOutput.data
                      : {
                          errorCode: authOutput.errorCode,
                          errorMessage: authOutput.errorMessage,
                          requestId: authOutput.requestId,
                        },
                    null,
                    2
                  )}
                </pre>
              </div>
            ) : (
              <div className="flex h-full min-h-48 flex-col items-center justify-center rounded-md border border-dashed border-zinc-800 bg-zinc-950/50 p-6 text-center">
                <ShieldAlert className="h-6 w-6 text-zinc-600" />
                <p className="mt-2 text-xs font-medium text-zinc-300">
                  No authentication probe executed yet
                </p>
                <p className="mt-1 max-w-xs text-[11px] text-zinc-500">
                  Ensure PostgreSQL is configured and Alembic migrations have
                  been applied, then submit the form to test JWT & RBAC.
                </p>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
