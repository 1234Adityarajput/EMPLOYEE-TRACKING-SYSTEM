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
      "Connection credentials and signing keys are supplied via secure environment configuration and validated at startup.",
  },
  {
    name: "Salted Credential Hashing",
    status: "Enforced",
    detail:
      "User passwords are salted and hashed with cryptographic digests prior to storage.",
  },
  {
    name: "Role-Based Access Control (RBAC)",
    status: "Enforced",
    detail:
      "Role permission checks enforce authorization across all protected administrative and employee actions.",
  },
  {
    name: "Centralized Error Tracing",
    status: "Enforced",
    detail:
      "All validation and system exceptions return structured responses with trace identifiers.",
  },
];

export default function SecurityPosturePage() {
  const { foundationProbe } = useSystemTelemetry();
  const foundation = foundationProbe?.data;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <Badge variant="emerald" dot>
          Security Controls
        </Badge>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#352C28]">
          Environment & Security Posture
        </h1>
        <p className="mt-1 text-sm text-[#776B63]">
          Non-sensitive runtime configuration and active security guardrails
          across the platform.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#776B63]">
            <ShieldCheck className="h-4 w-4 text-[#54856D]" />
            <span>Runtime Environment</span>
          </div>
          <div className="mt-2.5 text-lg font-semibold text-[#352C28]">
            {foundation?.environment ?? "Offline"}
          </div>
          <p className="mt-1 text-xs text-[#352C28]0">
            Status: {foundation ? "Active" : "Unavailable"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#776B63]">
            <Key className="h-4 w-4 text-[#B88B72]" />
            <span>Session & Credential Policy</span>
          </div>
          <div className="mt-2.5 text-lg font-semibold text-[#352C28]">
            Encrypted Bearer Session
          </div>
          <p className="mt-1 text-xs text-[#352C28]0">
            Credential Protection: Salted Hash
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#776B63]">
            <Lock className="h-4 w-4 text-[#54856D]" />
            <span>Allowed Origins</span>
          </div>
          <div className="mt-2.5 font-mono text-xs text-[#352C28]">
            {foundation?.cors_origins?.length
              ? foundation.cors_origins.join(", ")
              : "Configured via environment"}
          </div>
          <p className="mt-1 text-xs text-[#352C28]0">
            Storage Status: Verified
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Implemented Security Guardrails"
          subtitle="Active security controls across the web console and desktop client."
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
