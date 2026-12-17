"use client";

import React from "react";
import Link from "next/link";
import { Lock, ShieldAlert } from "lucide-react";

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "Unavailable";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminAuthNotice({
  authToken,
  onSignIn,
  title = "Administrator Authentication Required",
}: {
  authToken: string | null;
  onSignIn: () => void;
  title?: string;
}) {
  if (authToken) return null;
  return (
    <div className="rounded-xl border border-[#C59653]/30 bg-[#C59653]/10 p-6 text-[#352C28]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#A87A35]" />
          <div>
            <h2 className="text-sm font-semibold text-[#7A5722]">{title}</h2>
            <p className="mt-1 text-xs text-[#352C28]">
              Sign in with an authorized administrator or manager account to load live PostgreSQL records and enforce backend RBAC permissions.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#C99591] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#B98283]"
        >
          Sign In
        </button>
      </div>
    </div>
  );
}

export function AdminSubNav() {
  const links = [
    { href: "/admin", label: "Overview" },
    { href: "/admin/devices", label: "Devices" },
    { href: "/admin/agent-releases", label: "Windows Agents" },
    { href: "/admin/organization", label: "Organization" },
    { href: "/admin/monitoring-policies", label: "Policies" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/roles", label: "Roles & RBAC" },
    { href: "/admin/security", label: "Security" },
    { href: "/admin/audit-logs", label: "Audit Logs" },
    { href: "/admin/data-retention", label: "Retention" },
    { href: "/admin/storage", label: "Storage" },
    { href: "/admin/system-health", label: "Health" },
    { href: "/admin/backups", label: "Backups" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-2">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/80 px-2.5 py-1 text-[11px] font-medium text-[#352C28] transition hover:border-[#D5B9A9] hover:bg-[#B98283]/10 hover:text-[#493A34]"
        >
          {l.label}
        </Link>
      ))}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-[#BB6666]/35 bg-[#BB6666]/10 p-4 text-xs text-[#8C3B3B]">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#BB6666]" />
      <span>{message}</span>
    </div>
  );
}
