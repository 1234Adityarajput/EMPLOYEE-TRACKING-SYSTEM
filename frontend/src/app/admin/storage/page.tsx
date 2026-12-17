"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Camera, Database, FileSpreadsheet, HardDrive, RefreshCw, ShieldCheck } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatBytes,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { StorageSummaryResponse } from "@/types/phase13";

export default function StorageManagementPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const [data, setData] = useState<StorageSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getStorageSummary(authToken);
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load storage telemetry.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxCat = Math.max(
    1,
    ...(data?.category_breakdown.map((c) => c.bytes) ?? [1])
  );

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Storage Management & Quota Telemetry
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Live disk & database footprint across screenshots (private storage only), reports, Windows installers, and verified backups.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={!authToken || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Managed Storage",
            value: formatBytes(data?.total_storage_bytes),
            sub: `Available Disk: ${formatBytes(data?.available_disk_bytes)}`,
            icon: HardDrive,
          },
          {
            label: "Screenshot Storage",
            value: formatBytes(data?.screenshot_storage_bytes),
            sub: `${data?.screenshot_count ?? 0} encrypted/private captures`,
            icon: Camera,
          },
          {
            label: "Generated Reports",
            value: formatBytes(data?.report_storage_bytes),
            sub: `${data?.report_count ?? 0} exported files`,
            icon: FileSpreadsheet,
          },
          {
            label: "Database & Backups",
            value: formatBytes(data?.database_storage_bytes),
            sub: `Backups: ${formatBytes(data?.backup_storage_bytes)}`,
            icon: Database,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4">
              <div className="flex items-center justify-between text-xs text-[#776B63]">
                <span>{card.label}</span>
                <Icon className="h-4 w-4 text-[#B88B72]" />
              </div>
              <div className="mt-2 text-xl font-bold text-[#352C28]">{card.value}</div>
              <div className="mt-1 text-[11px] text-[#352C28]0">{card.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5">
          <h2 className="text-sm font-semibold text-[#352C28]">Storage Breakdown by Category</h2>
          <div className="mt-4 space-y-3 text-xs">
            {(data?.category_breakdown ?? []).map((cat) => (
              <div key={cat.category} className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#352C28]">{cat.category}</span>
                  <span className="font-mono text-[#776B63]">{formatBytes(cat.bytes)}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                  <div
                    className="h-full rounded-full bg-[#C99591]"
                    style={{ width: `${Math.max(2, Math.round((cat.bytes / maxCat) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs">
          <div className="flex items-center justify-between border-b border-[#E9DED2] pb-2">
            <h2 className="text-sm font-semibold text-[#352C28]">Screenshot & Upload Security</h2>
            <span className="inline-flex items-center gap-1 text-[#3E6B55]">
              <ShieldCheck className="h-3.5 w-3.5" /> Private Access Only
            </span>
          </div>
          <p className="text-[#776B63]">
            Screenshots and installers are stored outside public web roots and streamed strictly through authenticated endpoints after RBAC authorization checks.
          </p>
          <div className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-white p-3">
            <span className="flex items-center gap-2 text-[#352C28]">
              <AlertTriangle className="h-4 w-4 text-[#A87A35]" />
              Failed Screenshot Uploads Recorded
            </span>
            <span className="font-mono text-sm font-bold text-[#352C28]">
              {data?.failed_screenshot_uploads ?? 0}
            </span>
          </div>
          <div>
            <h3 className="mb-2 font-medium text-[#352C28]">Monthly Upload Growth</h3>
            {(data?.monthly_usage ?? []).length === 0 ? (
              <p className="text-[#352C28]0">No monthly screenshot storage history yet.</p>
            ) : (
              <div className="space-y-1.5">
                {data!.monthly_usage.map((m) => (
                  <div key={m.month} className="flex justify-between text-[#776B63]">
                    <span>{m.month}</span>
                    <span className="font-mono">
                      {m.files} files · {formatBytes(m.bytes)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
