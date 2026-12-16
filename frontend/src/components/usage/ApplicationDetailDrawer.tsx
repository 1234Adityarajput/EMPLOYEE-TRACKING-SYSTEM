"use client";

import Link from "next/link";
import { ArrowUpRight, Users, X } from "lucide-react";
import {
  ClassificationBadge,
  fmtUsageDuration,
} from "@/components/usage/UsageFormatters";
import type { ApplicationDetailResponse } from "@/types/usage-monitoring";

interface ApplicationDetailDrawerProps {
  detail: ApplicationDetailResponse | null;
  loading: boolean;
  onClose: () => void;
}

export function ApplicationDetailDrawer({
  detail,
  loading,
  onClose,
}: ApplicationDetailDrawerProps) {
  if (!detail && !loading) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-[#0d0d11] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              {detail ? detail.application_name : "Loading Application Details..."}
            </h2>
            {detail ? (
              <p className="mt-0.5 font-mono text-xs text-zinc-400">
                {detail.executable_name} · {detail.category_label}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {loading || !detail ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              Loading application telemetry...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
                  <div className="text-[11px] text-zinc-400">Total Duration</div>
                  <div className="mt-1 text-lg font-semibold text-zinc-100">
                    {fmtUsageDuration(detail.total_duration_seconds)}
                  </div>
                </div>
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
                  <div className="text-[11px] text-zinc-400">Employees</div>
                  <div className="mt-1 flex items-center gap-1.5 text-lg font-semibold text-zinc-100">
                    <Users className="h-4 w-4 text-violet-400" />
                    {detail.employee_count}
                  </div>
                </div>
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
                  <div className="text-[11px] text-zinc-400">Classification</div>
                  <div className="mt-1.5">
                    <ClassificationBadge classification={detail.classification} />
                  </div>
                </div>
              </div>

              {detail.description ? (
                <div className="rounded-md border border-zinc-800/90 bg-zinc-950/70 p-3 text-xs text-zinc-300">
                  {detail.description}
                </div>
              ) : null}

              <div>
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Employee Breakdown
                </h3>
                {detail.employees.length === 0 ? (
                  <div className="rounded-md border border-zinc-800 p-4 text-xs text-zinc-500">
                    No employee records for this period.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detail.employees.map((emp) => (
                      <div
                        key={emp.employee_id}
                        className="flex items-center justify-between rounded-md border border-zinc-800/90 bg-zinc-950/80 px-3.5 py-2.5"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                            <span>{emp.employee_name}</span>
                            <span className="font-mono text-[10px] text-zinc-500">
                              {emp.employee_code}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {emp.department_name}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="font-mono text-xs text-zinc-200">
                              {fmtUsageDuration(emp.duration_seconds)}
                            </div>
                            <div className="text-[10px] text-zinc-500">
                              {emp.percentage.toFixed(1)}%
                            </div>
                          </div>
                          {!emp.employee_id.startsWith("demo-") ? (
                            <Link
                              href={`/app-usage/employees/${emp.employee_id}`}
                              onClick={onClose}
                              className="rounded border border-zinc-800 p-1.5 text-zinc-400 hover:border-violet-500/40 hover:text-violet-300"
                              title="View employee usage timeline"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
