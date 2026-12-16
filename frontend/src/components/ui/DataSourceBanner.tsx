"use client";

import Link from "next/link";
import { Database, Info } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";

export function DataSourceBanner() {
  const { healthProbe } = useSystemTelemetry();
  const apiOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-[#111114] px-4 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <Badge variant="amber" dot>
          DEMO WORKFORCE DATA
        </Badge>
        <span className="text-zinc-400">
          Employee statuses, attendance, app usage, and timeline metrics use
          isolated sample data until Phase 3 desktop telemetry sync is enabled.
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Link
          href="/connectivity"
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
        >
          <Database className="h-3 w-3 text-violet-400" />
          <span>
            {!healthProbe
              ? "Probing Live API..."
              : apiOnline
                ? dbReady
                  ? "Live API + PostgreSQL Connected"
                  : "Live API Up · PostgreSQL Not Migrated"
                : "Live FastAPI Offline"}
          </span>
          <Info className="h-3 w-3 text-zinc-500" />
        </Link>
      </div>
    </div>
  );
}
