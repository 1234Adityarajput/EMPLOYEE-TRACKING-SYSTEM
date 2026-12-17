"use client";

import { useState } from "react";
import { CalendarClock, HardDrive, Trash2 } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { fmtBytes } from "@/components/screenshots/AuthorizedThumbnail";
import type { ScreenshotStorageAnalyticsResponse } from "@/types/screenshot-management";

interface StorageAnalyticsPanelProps {
  storage: ScreenshotStorageAnalyticsResponse;
  isDemoMode: boolean;
  onPurgeExpired: () => Promise<void>;
}

export function StorageAnalyticsPanel({
  storage,
  isDemoMode,
  onPurgeExpired,
}: StorageAnalyticsPanelProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  async function handleConfirmPurge() {
    setPurging(true);
    try {
      await onPurgeExpired();
      setConfirmOpen(false);
    } finally {
      setPurging(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-[11px] text-[#776B63]">
            <span>Total Storage Used</span>
            <HardDrive className="h-3.5 w-3.5 text-[#B88B72]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#352C28]">
            {fmtBytes(storage.total_storage_bytes)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-[#776B63]">Total Stored Captures</div>
          <div className="mt-2 text-2xl font-semibold text-[#352C28]">
            {storage.screenshot_count}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-[#776B63]">Average Capture Size</div>
          <div className="mt-2 text-2xl font-semibold text-[#54856D]">
            {fmtBytes(storage.average_size_bytes)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-[11px] text-[#776B63]">
            <span>Expiring Within 7 Days</span>
            <CalendarClock className="h-3.5 w-3.5 text-[#A87A35]" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#8C6429]">
            {storage.expiring_within_7d_count}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-4 lg:col-span-5">
          <CardHeader
            title="Storage Used by Department"
            subtitle="Distribution of retained screenshot files"
            action={
              !isDemoMode ? (
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-2.5 py-1 text-[11px] text-[#9E4949] hover:bg-[#BB6666]/20"
                >
                  <Trash2 className="h-3 w-3" />
                  Purge Expired
                </button>
              ) : null
            }
          />
          <div className="mt-3 space-y-3">
            {storage.by_department.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#352C28]0">
                No department storage usage yet.
              </div>
            ) : (
              storage.by_department.map((d) => (
                <div key={d.department_name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#352C28]">{d.department_name}</span>
                    <span className="font-mono text-[#776B63]">
                      {fmtBytes(d.storage_bytes)} ({d.screenshot_count} files ·{" "}
                      {d.share_percentage.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                    <div
                      className="h-full bg-[#C99591]"
                      style={{ width: `${Math.min(100, d.share_percentage)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-4 lg:col-span-7">
          <CardHeader
            title="Storage Used by Employee"
            subtitle="Per-employee capture volume and average file size"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] text-[11px] uppercase tracking-wider text-[#352C28]0">
                  <th className="py-2 pr-3">Employee</th>
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 pr-3">Count</th>
                  <th className="py-2 pr-3">Avg Size</th>
                  <th className="py-2 text-right">Storage Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {storage.by_employee.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#352C28]0">
                      No employee storage entries in this period.
                    </td>
                  </tr>
                ) : (
                  storage.by_employee.map((emp) => (
                    <tr key={emp.employee_id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-[#352C28]">
                          {emp.employee_name}
                        </div>
                        <div className="font-mono text-[10px] text-[#352C28]0">
                          {emp.employee_code}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-[#352C28]">
                        {emp.department_name}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#352C28]">
                        {emp.screenshot_count}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#776B63]">
                        {fmtBytes(emp.average_size_bytes)}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[#352C28]">
                        {fmtBytes(emp.storage_bytes)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Purge Expired Screenshots"
        description="Permanently delete screenshot files and metadata whose retention period has expired according to company policy? Unexpired captures will not be touched."
        confirmLabel="Purge Expired"
        variant="danger"
        busy={purging}
        onConfirm={() => void handleConfirmPurge()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
