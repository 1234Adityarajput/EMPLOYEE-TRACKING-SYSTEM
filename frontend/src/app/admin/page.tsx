"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Laptop,
  RefreshCw,
  Shield,
  ShieldOff,
  Users,
  WifiOff,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { AdminAuthNotice, AdminSubNav, ErrorBanner } from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { SystemAdminOverviewResponse } from "@/types/phase13";

function BarListChart({
  title,
  items,
  labelKey,
  valueKey,
  colorClass = "bg-violet-500",
}: {
  title: string;
  items: Array<Record<string, string | number>>;
  labelKey: string;
  valueKey: string;
  colorClass?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => Number(i[valueKey] || 0)));
  return (
    <div className="rounded-xl border border-zinc-800/90 bg-[#111114] p-4">
      <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
      {items.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
          No database records yet.
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item, idx) => {
            const label = String(item[labelKey] ?? "unknown");
            const val = Number(item[valueKey] ?? 0);
            const pct = Math.round((val / maxVal) * 100);
            return (
              <div key={`${label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-zinc-300">{label}</span>
                  <span className="font-mono text-zinc-400">{val}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className={`h-full rounded-full ${colorClass} transition-all duration-300`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SystemAdminOverviewPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const [data, setData] = useState<SystemAdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getAdminOverview(authToken);
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load admin overview.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = [
    {
      label: "Total Registered Devices",
      value: data?.total_registered_devices ?? 0,
      icon: Laptop,
      accent: "text-violet-400",
    },
    {
      label: "Active Devices",
      value: data?.active_devices ?? 0,
      icon: CheckCircle2,
      accent: "text-emerald-400",
    },
    {
      label: "Offline Devices",
      value: data?.offline_devices ?? 0,
      icon: WifiOff,
      accent: "text-amber-400",
    },
    {
      label: "Revoked Devices",
      value: data?.revoked_devices ?? 0,
      icon: ShieldOff,
      accent: "text-rose-400",
    },
    {
      label: "Windows Agent Versions",
      value: data?.windows_agent_versions_count ?? 0,
      icon: Shield,
      accent: "text-sky-400",
    },
    {
      label: "Security Alerts (30d)",
      value: data?.security_alerts_count ?? 0,
      icon: AlertTriangle,
      accent: "text-rose-400",
    },
    {
      label: "Pending Device Approvals",
      value: data?.pending_device_approvals ?? 0,
      icon: Clock,
      accent: "text-amber-400",
    },
    {
      label: "Total System Users",
      value: data?.total_system_users ?? 0,
      icon: Users,
      accent: "text-violet-300",
    },
  ];

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-zinc-100">
              System Administration Dashboard
            </h1>
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
              Windows-Only Agent Scope
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Centralized device credentials, Windows agent rollouts, RBAC policies, audit telemetry, and infrastructure health.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={!authToken || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            href="/admin/devices"
            className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500"
          >
            Manage Devices
          </Link>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-zinc-800/90 bg-[#111114] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400">{kpi.label}</span>
                <Icon className={`h-4 w-4 ${kpi.accent}`} />
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight text-zinc-100">
                {loading && !data ? "—" : kpi.value}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BarListChart
          title="Device Status Distribution"
          items={(data?.device_status_distribution ?? []) as Array<Record<string, string | number>>}
          labelKey="status"
          valueKey="count"
          colorClass="bg-emerald-500"
        />
        <BarListChart
          title="Windows Agent Version Distribution"
          items={(data?.agent_version_distribution ?? []) as Array<Record<string, string | number>>}
          labelKey="version"
          valueKey="count"
          colorClass="bg-sky-500"
        />
        <BarListChart
          title="Device Registrations Over Time"
          items={(data?.registrations_over_time ?? []) as Array<Record<string, string | number>>}
          labelKey="date"
          valueKey="count"
          colorClass="bg-violet-500"
        />
        <BarListChart
          title="Security Event Trends (Last 14 Days)"
          items={(data?.security_event_trends ?? []) as Array<Record<string, string | number>>}
          labelKey="date"
          valueKey="count"
          colorClass="bg-rose-500"
        />
      </div>

      <BarListChart
        title="Department-Wise Device Distribution"
        items={(data?.department_device_distribution ?? []) as Array<Record<string, string | number>>}
        labelKey="department"
        valueKey="count"
        colorClass="bg-amber-500"
      />
    </div>
  );
}
