"use client";

import { Key, Lock, ShieldCheck } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";

const SECURITY_CONTROLS = [
  {
    name: "Zero Hardcoded Secrets",
    status: "Enforced",
    detail:
      "DATABASE_URL and SECRET_KEY must be supplied via environment variables (.env) and validated at startup.",
  },
  {
    name: "Argon2id Credential Hashing",
    status: "Enforced",
    detail:
      "Passwords are hashed using pwdlib[argon2] with salted Argon2id digests before storage.",
  },
  {
    name: "Role-Based Access Control (RBAC)",
    status: "Enforced",
    detail:
      "Dependency guard require_roles(UserRole.ADMIN, ...) enforces authorization across protected routes.",
  },
  {
    name: "Centralized Error Envelope",
    status: "Enforced",
    detail:
      "All domain, validation, and unhandled exceptions serialize consistently with request_id tracing.",
  },
];

export default function SecurityPosturePage() {
  const { foundationProbe } = useSystemTelemetry();
  const foundation = foundationProbe?.data;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <Badge variant="emerald" dot>
          Security Foundation
        </Badge>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#352C28]">
          Environment & Security Posture
        </h1>
        <p className="mt-1 text-sm text-[#776B63]">
          Non-sensitive runtime configuration reported by the FastAPI backend
          and enforced architecture guardrails.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#776B63]">
            <ShieldCheck className="h-4 w-4 text-[#54856D]" />
            <span>Runtime Environment</span>
          </div>
          <div className="mt-2.5 text-lg font-semibold text-[#352C28]">
            {foundation?.environment ?? "Backend Offline"}
          </div>
          <p className="mt-1 text-xs text-[#352C28]0">
            API Prefix: {foundation?.api_prefix ?? "/api/v1"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#776B63]">
            <Key className="h-4 w-4 text-[#B88B72]" />
            <span>Token & Hash Policy</span>
          </div>
          <div className="mt-2.5 text-lg font-semibold text-[#352C28]">
            {foundation?.auth_scheme ?? "Bearer JWT (HS256)"}
          </div>
          <p className="mt-1 text-xs text-[#352C28]0">
            Password Hash: {foundation?.password_hashing ?? "Argon2id"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#776B63]">
            <Lock className="h-4 w-4 text-[#54856D]" />
            <span>CORS Allowlist</span>
          </div>
          <div className="mt-2.5 font-mono text-xs text-[#352C28]">
            {foundation?.cors_origins?.length
              ? foundation.cors_origins.join(", ")
              : "Configured via backend/.env"}
          </div>
          <p className="mt-1 text-xs text-[#352C28]0">
            Driver: {foundation?.database_dialect ?? "postgresql+psycopg"}
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Implemented Security Guardrails"
          subtitle="Verified foundation controls across backend, frontend, and desktop agent."
        />
        <div className="divide-y divide-[#E9DED2]">
          {SECURITY_CONTROLS.map((item) => (
            <div
              key={item.name}
              className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
            >
              <div>
                <div className="text-xs font-semibold text-[#352C28]">
                  {item.name}
                </div>
                <p className="mt-1 text-xs text-[#776B63]">{item.detail}</p>
              </div>
              <Badge variant="emerald" dot>
                {item.status}
              </Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
