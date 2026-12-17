"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Calendar, Camera, HardDrive, Monitor } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import {
  AuthorizedThumbnail,
  fmtBytes,
} from "@/components/screenshots/AuthorizedThumbnail";
import { ScreenshotViewerModal } from "@/components/screenshots/ScreenshotViewerModal";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { buildDemoEmployeeTimeline } from "@/lib/screenshot-demo-data";
import { screenshotApi } from "@/lib/screenshot-service";
import type {
  EmployeeScreenshotTimelineResponse,
  ScreenshotItemRead,
} from "@/types/screenshot-management";
import type { DateRangeFilter } from "@/types/usage-monitoring";

const DATE_OPTIONS: { key: DateRangeFilter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
];

export default function EmployeeScreenshotTimelinePage() {
  const params = useParams<{ id: string }>();
  const employeeId = params?.id ?? "";
  const { authToken, isDemoMode, setDemoMode, openAuthModal } =
    useSystemTelemetry();
  const { pushToast } = useToast();

  const [dateRange, setDateRange] = useState<DateRangeFilter>("7d");
  const [data, setData] = useState<EmployeeScreenshotTimelineResponse | null>(
    null
  );
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTimeline = useCallback(async () => {
    if (!employeeId) return;
    if (isDemoMode) {
      setData(buildDemoEmployeeTimeline(employeeId));
      return;
    }
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await screenshotApi.getEmployeeTimeline(authToken, employeeId, {
        date_range: dateRange,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load employee screenshot history."
      );
    } finally {
      setLoading(false);
    }
  }, [employeeId, isDemoMode, authToken, dateRange]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  const flatScreenshots = useMemo<ScreenshotItemRead[]>(() => {
    if (!data) return [];
    return data.session_groups.flatMap((g) => g.screenshots);
  }, [data]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/screenshots"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Screenshots
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-[#352C28]">
                {data ? data.employee_name : "Employee Screenshot Timeline"}
              </h1>
              <Badge variant={isDemoMode ? "amber" : "emerald"}>
                {isDemoMode ? "DEMO MODE" : "LIVE DATABASE"}
              </Badge>
            </div>
            {data ? (
              <p className="text-xs text-[#776B63]">
                {data.employee_code} · {data.department_name} · {data.start_date} to{" "}
                {data.end_date}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-[#E9DED2] bg-white p-0.5">
            {DATE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDateRange(opt.key)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  dateRange === opt.key
                    ? "bg-[#C99591] text-white"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {!isDemoMode && !authToken ? (
            <button
              type="button"
              onClick={openAuthModal}
              className="rounded-md bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white"
            >
              Sign In
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setDemoMode(!isDemoMode)}
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs text-[#352C28]"
          >
            {isDemoMode ? "Live API" : "Demo"}
          </button>
        </div>
      </div>

      {error ? (
        <Card className="border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#9E4949]">
          {error}
        </Card>
      ) : null}

      {loading && !data ? (
        <Card className="p-8 text-center text-xs text-[#776B63]">
          Loading employee screenshot sessions...
        </Card>
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Total Captures</span>
                <Camera className="h-3.5 w-3.5 text-[#B88B72]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#352C28]">
                {data.total_screenshots}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Work Sessions</span>
                <Calendar className="h-3.5 w-3.5 text-[#54856D]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#54856D]">
                {data.session_groups.length}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[#776B63]">
                <span>Storage Used</span>
                <HardDrive className="h-3.5 w-3.5 text-[#776B63]" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-[#352C28]">
                {fmtBytes(data.total_storage_bytes)}
              </div>
            </Card>
          </div>

          {data.session_groups.length === 0 ? (
            <Card className="p-8 text-center text-xs text-[#352C28]0">
              No screenshots captured for this employee in the selected date range.
            </Card>
          ) : (
            <div className="space-y-4">
              {data.session_groups.map((grp) => (
                <Card key={grp.work_session_id} className="p-4">
                  <CardHeader
                    title={`Session ${grp.session_date} · ${new Date(
                      grp.started_at
                    ).toLocaleTimeString()}${
                      grp.ended_at
                        ? ` – ${new Date(grp.ended_at).toLocaleTimeString()}`
                        : " – Ongoing"
                    }`}
                    subtitle={`Device: ${grp.device_name} · ${grp.screenshots.length} screenshot(s)`}
                    action={
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#776B63]">
                        <Monitor className="h-3.5 w-3.5 text-[#B88B72]" />
                        {grp.session_status}
                      </span>
                    }
                  />

                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {grp.screenshots.map((shot) => {
                      const flatIdx = flatScreenshots.findIndex(
                        (s) => s.id === shot.id
                      );
                      return (
                        <button
                          key={shot.id}
                          type="button"
                          onClick={() =>
                            setViewerIndex(flatIdx >= 0 ? flatIdx : 0)
                          }
                          className="rounded-lg border border-[#E9DED2] bg-white p-3 text-left transition-colors hover:border-[#D5B9A9]"
                        >
                          <AuthorizedThumbnail
                            item={shot}
                            authToken={authToken}
                            isDemoMode={isDemoMode}
                            className="h-36 w-full"
                          />
                          <div className="mt-2 flex items-center justify-between text-[11px] text-[#352C28]">
                            <span>
                              {new Date(shot.captured_at).toLocaleTimeString()}
                            </span>
                            <span className="font-mono text-[#776B63]">
                              {fmtBytes(shot.file_size_bytes)}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[#352C28]0">
                            {shot.active_application ?? "No foreground app metadata"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : null}

      {viewerIndex !== null ? (
        <ScreenshotViewerModal
          items={flatScreenshots}
          currentIndex={viewerIndex}
          authToken={authToken}
          isDemoMode={isDemoMode}
          onClose={() => setViewerIndex(null)}
          onSelectIndex={(idx) => setViewerIndex(idx)}
          onDownload={async (shot) => {
            if (isDemoMode || !authToken) return;
            await screenshotApi.downloadScreenshot(
              authToken,
              shot.id,
              shot.image_format
            );
            pushToast({
              type: "success",
              title: "Screenshot Downloaded",
              message: "Download logged in security audit trail.",
            });
          }}
        />
      ) : null}
    </div>
  );
}
