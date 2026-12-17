"use client";

import React, { type ReactNode } from "react";
import { Calendar, ChevronDown, Search, X, type LucideIcon } from "lucide-react";

export function PremiumMetricCard({
  label,
  value,
  subtitle,
  trend,
  trendPositive = true,
  icon: Icon,
  accent = "rose",
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  trend?: string;
  trendPositive?: boolean;
  icon?: LucideIcon;
  accent?: "rose" | "gold" | "sage" | "info";
}) {
  const iconBox =
    accent === "sage"
      ? "border-[#54856D]/25 bg-[#54856D]/10 text-[#54856D]"
      : accent === "gold"
        ? "border-[#B88B72]/30 bg-[#E8D9C7]/65 text-[#78665A]"
        : accent === "info"
          ? "border-[#7189A8]/30 bg-[#7189A8]/10 text-[#7189A8]"
          : "border-[#C99591]/35 bg-[#C99591]/15 text-[#B98283]";

  return (
    <div className="group rounded-[14px] border border-[#E9DED2] bg-[#FAF7F2] p-4 shadow-[0_2px_10px_-2px_rgba(73,58,52,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D5B9A9] hover:shadow-[0_10px_24px_-8px_rgba(73,58,52,0.12)]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#776B63]">
          {label}
        </span>
        {Icon ? (
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border ${iconBox}`}>
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
      </div>
      <div className="mt-2.5 flex items-baseline gap-2">
        <span className="font-heading text-2xl font-bold tracking-tight text-[#352C28]">
          {value}
        </span>
        {trend ? (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              trendPositive
                ? "bg-[#54856D]/12 text-[#3F6B56]"
                : "bg-[#BB6666]/14 text-[#934646]"
            }`}
          >
            {trend}
          </span>
        ) : null}
      </div>
      {subtitle ? (
        <p className="mt-1.5 text-[11px] text-[#776B63]">{subtitle}</p>
      ) : null}
    </div>
  );
}

export function PremiumChartCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[14px] border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_2px_10px_-2px_rgba(73,58,52,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] px-5 py-4">
        <div>
          <h3 className="font-heading text-sm font-semibold text-[#352C28]">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-xs text-[#776B63]">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function PremiumStatusBadge({
  status,
  label,
}: {
  status: "working" | "active" | "success" | "idle" | "warning" | "break" | "danger" | "offline" | "info";
  label?: string;
}) {
  const styles: Record<string, string> = {
    working: "border-[#54856D]/30 bg-[#54856D]/12 text-[#3F6B56]",
    active: "border-[#54856D]/30 bg-[#54856D]/12 text-[#3F6B56]",
    success: "border-[#54856D]/30 bg-[#54856D]/12 text-[#3F6B56]",
    idle: "border-[#C59653]/35 bg-[#C59653]/14 text-[#8D652B]",
    warning: "border-[#C59653]/35 bg-[#C59653]/14 text-[#8D652B]",
    break: "border-[#C99591]/45 bg-[#C99591]/20 text-[#784A48]",
    danger: "border-[#BB6666]/35 bg-[#BB6666]/14 text-[#934646]",
    offline: "border-[#E9DED2] bg-[#E6D8CA]/65 text-[#776B63]",
    info: "border-[#7189A8]/35 bg-[#7189A8]/14 text-[#4B6380]",
  };
  const dotColors: Record<string, string> = {
    working: "bg-[#54856D]",
    active: "bg-[#54856D]",
    success: "bg-[#54856D]",
    idle: "bg-[#C59653]",
    warning: "bg-[#C59653]",
    break: "bg-[#C99591]",
    danger: "bg-[#BB6666]",
    offline: "bg-[#A59A91]",
    info: "bg-[#7189A8]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${styles[status] || styles.offline}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColors[status] || dotColors.offline}`} />
      <span>{label ?? status.replace("_", " ")}</span>
    </span>
  );
}

export function PremiumButton({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const v =
    variant === "primary"
      ? "bg-[#C99591] text-white hover:bg-[#B98283] shadow-sm"
      : variant === "secondary"
        ? "border border-[#E9DED2] bg-[#E6D8CA]/70 text-[#493A34] hover:bg-[#E8D9C7]"
        : variant === "danger"
          ? "bg-[#BB6666] text-white hover:bg-[#A65353]"
          : "text-[#776B63] hover:bg-[#E8D9C7]/50 hover:text-[#352C28]";
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-[9px] px-3.5 py-2 text-xs font-semibold transition-all disabled:opacity-50 ${v} ${className}`}
    >
      {children}
    </button>
  );
}

export function PremiumInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:border-[#B88B72] focus:outline-none focus:ring-2 focus:ring-[#C99591]/25 ${props.className ?? ""}`}
    />
  );
}

export function PremiumSearchBar({
  value,
  onChange,
  placeholder = "Search...",
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A59A91]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-[9px] border border-[#E9DED2] bg-white py-2 pl-8 pr-3 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:border-[#B88B72] focus:outline-none focus:ring-2 focus:ring-[#C99591]/20"
      />
    </div>
  );
}

export function PremiumFilterDropdown({
  value,
  onChange,
  options,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ label: string; value: string }>;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none rounded-[9px] border border-[#E9DED2] bg-white py-2 pl-3 pr-8 text-xs font-medium text-[#352C28] focus:border-[#B88B72] focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-[#776B63]" />
    </div>
  );
}

export function PremiumDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative inline-flex items-center">
      <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#B88B72]" />
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-[9px] border border-[#E9DED2] bg-white py-1.5 pl-8 pr-3 text-xs font-medium text-[#352C28] focus:border-[#B88B72] focus:outline-none"
      />
    </div>
  );
}

export function PremiumTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="inline-flex rounded-[10px] border border-[#E9DED2] bg-[#E8D9C7]/55 p-1 text-xs">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`rounded-[8px] px-3 py-1.5 font-medium transition-all ${
            active === t.id
              ? "bg-[#FAF7F2] text-[#352C28] shadow-sm"
              : "text-[#776B63] hover:text-[#352C28]"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function PremiumDataTable({
  headers,
  children,
  empty,
  emptyText = "No records found.",
}: {
  headers: string[];
  children: ReactNode;
  empty?: boolean;
  emptyText?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-[14px] border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_2px_10px_-2px_rgba(73,58,52,0.05)]">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-[#E9DED2] bg-[#E8D9C7]/45 text-[11px] font-semibold uppercase tracking-wider text-[#776B63]">
          <tr>
            {headers.map((h) => (
              <th key={h} className="px-4 py-3">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E9DED2]/70 text-[#352C28]">
          {empty ? (
            <tr>
              <td colSpan={headers.length} className="px-4 py-8 text-center text-[#A59A91]">
                {emptyText}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function PremiumModal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#493A34]/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-[16px] border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_20px_50px_-12px_rgba(73,58,52,0.22)]">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <h3 className="font-heading text-sm font-semibold text-[#352C28]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#776B63] hover:bg-[#E8D9C7]/60 hover:text-[#352C28]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function PremiumDrawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#493A34]/30 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E9DED2] bg-[#FAF7F2] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <h3 className="font-heading text-sm font-semibold text-[#352C28]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#776B63] hover:bg-[#E8D9C7]/60 hover:text-[#352C28]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function PremiumEmployeeCard({
  name,
  role,
  department,
  status,
  hours,
  action,
}: {
  name: string;
  role: string;
  department: string;
  status: "working" | "idle" | "break" | "offline";
  hours: string;
  action?: ReactNode;
}) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="rounded-[14px] border border-[#E9DED2] bg-[#FAF7F2] p-4 shadow-[0_2px_10px_-2px_rgba(73,58,52,0.05)] transition-all hover:border-[#D5B9A9]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#D5B9A9] bg-[#E8D9C7] text-xs font-bold text-[#493A34]">
            {initials || "WF"}
          </div>
          <div>
            <div className="font-heading text-sm font-semibold text-[#352C28]">{name}</div>
            <div className="text-[11px] text-[#776B63]">
              {role} · {department}
            </div>
          </div>
        </div>
        <PremiumStatusBadge status={status} />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-[#E9DED2] pt-3 text-xs">
        <span className="text-[#776B63]">
          Tracked: <strong className="text-[#352C28]">{hours}</strong>
        </span>
        {action}
      </div>
    </div>
  );
}


export { Sidebar as PremiumSidebar } from "@/components/layout/Sidebar";
export { Topbar as PremiumTopbar } from "@/components/layout/Topbar";

export function PremiumNotificationPanel({
  title = "Notifications",
  unreadCount = 0,
  onMarkAllRead,
  children,
}: {
  title?: string;
  unreadCount?: number;
  onMarkAllRead?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_40px_-14px_rgba(73,58,52,0.18)]">
      <div className="flex items-center justify-between border-b border-[#E9DED2] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="font-heading text-xs font-semibold text-[#352C28]">
            {title}
          </span>
          {unreadCount > 0 ? (
            <span className="rounded-full bg-[#C99591]/20 px-2 py-0.5 text-[10px] font-semibold text-[#493A34]">
              {unreadCount} unread
            </span>
          ) : null}
        </div>
        {onMarkAllRead ? (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="text-[11px] font-medium text-[#B88B72] hover:text-[#493A34]"
          >
            Mark all read
          </button>
        ) : null}
      </div>
      <div className="divide-y divide-[#E9DED2]">{children}</div>
    </div>
  );
}
