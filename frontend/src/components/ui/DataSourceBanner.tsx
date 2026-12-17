"use client";

import Link from "next/link";
import { Database, Info } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";

export function DataSourceBanner() {
  const { healthProbe, currentUser, isDemoMode } = useSystemTelemetry();
  const apiOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E9DED2] bg-[#FAF7F2] px-4 py-2.5 text-xs shadow-[0_2px_8px_-2px_rgba(73,58,52,0.05)]">
      <div className="flex flex-wrap items-center gap-2.5">
        <Badge variant={isDemoMode ? "amber" : currentUser ? "emerald" : "purple"} dot>
          {isDemoMode
            ? "PREVIEW MODE"
            : currentUser
              ? "LIVE DATA"
              : "OPERATIONAL OVERVIEW"}
        </Badge>
        <span className="text-[#776B63]">
          {isDemoMode
            ? "Sample dataset displayed for preview."
            : currentUser
              ? "Synchronized with live workspace and desktop agent activity."
              : "Sign in to load your organization's live metrics and activity."}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Link
          href="/connectivity"
          className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#E9DED2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#493A34] transition-colors hover:border-[#D5B9A9] hover:bg-[#FAF7F2]"
        >
          <Database className="h-3 w-3 text-[#B88B72]" />
          <span>
            {!healthProbe
              ? "Checking Connection..."
              : apiOnline
                ? dbReady
                  ? "System Online"
                  : "Sync Pending"
                : "System Offline"}
          </span>
          <Info className="h-3 w-3 text-[#A59A91]" />
        </Link>
      </div>
    </div>
  );
}
