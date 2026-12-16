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
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-zinc-200">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h2 className="text-sm font-semibold text-amber-200">{title}</h2>
            <p className="mt-1 text-xs text-zinc-300">
              Sign in with an authorized administrator or manager account to load live PostgreSQL records and enforce backend RBAC permissions.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-500"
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
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/90 bg-[#111114] p-2">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-violet-500/40 hover:bg-violet-500/10 hover:text-violet-200"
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
    <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
      <span>{message}</span>
    </div>
  );
}
