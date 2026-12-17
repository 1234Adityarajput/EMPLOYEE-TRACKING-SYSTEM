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
    <div className="fixed inset-0 z-50 flex justify-end bg-[#352C28]/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#352C28]">
              {detail ? detail.application_name : "Loading Application Details..."}
            </h2>
            {detail ? (
              <p className="mt-0.5 font-mono text-xs text-[#776B63]">
                {detail.executable_name} · {detail.category_label}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {loading || !detail ? (
            <div className="py-12 text-center text-xs text-[#776B63]">
              Loading application telemetry...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-md border border-[#E9DED2] bg-white p-3">
                  <div className="text-[11px] text-[#776B63]">Total Duration</div>
                  <div className="mt-1 text-lg font-semibold text-[#352C28]">
                    {fmtUsageDuration(detail.total_duration_seconds)}
                  </div>
                </div>
                <div className="rounded-md border border-[#E9DED2] bg-white p-3">
                  <div className="text-[11px] text-[#776B63]">Employees</div>
                  <div className="mt-1 flex items-center gap-1.5 text-lg font-semibold text-[#352C28]">
                    <Users className="h-4 w-4 text-[#B88B72]" />
                    {detail.employee_count}
                  </div>
                </div>
                <div className="rounded-md border border-[#E9DED2] bg-white p-3">
                  <div className="text-[11px] text-[#776B63]">Classification</div>
                  <div className="mt-1.5">
                    <ClassificationBadge classification={detail.classification} />
                  </div>
                </div>
              </div>

              {detail.description ? (
                <div className="rounded-md border border-[#E9DED2] bg-[#FAF7F2] p-3 text-xs text-[#352C28]">
                  {detail.description}
                </div>
              ) : null}

              <div>
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#776B63]">
                  Employee Breakdown
                </h3>
                {detail.employees.length === 0 ? (
                  <div className="rounded-md border border-[#E9DED2] p-4 text-xs text-[#352C28]0">
                    No employee records for this period.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detail.employees.map((emp) => (
                      <div
                        key={emp.employee_id}
                        className="flex items-center justify-between rounded-md border border-[#E9DED2] bg-white px-3.5 py-2.5"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-medium text-[#352C28]">
                            <span>{emp.employee_name}</span>
                            <span className="font-mono text-[10px] text-[#352C28]0">
                              {emp.employee_code}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#776B63]">
                            {emp.department_name}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="font-mono text-xs text-[#352C28]">
                              {fmtUsageDuration(emp.duration_seconds)}
                            </div>
                            <div className="text-[10px] text-[#352C28]0">
                              {emp.percentage.toFixed(1)}%
                            </div>
                          </div>
                          {!emp.employee_id.startsWith("demo-") ? (
                            <Link
                              href={`/app-usage/employees/${emp.employee_id}`}
                              onClick={onClose}
                              className="rounded border border-[#E9DED2] p-1.5 text-[#776B63] hover:border-[#D5B9A9] hover:text-[#493A34]"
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
