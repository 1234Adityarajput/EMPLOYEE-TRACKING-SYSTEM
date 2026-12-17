"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Download, Eye, KeyRound, Search, WifiOff, X } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { phase12Service } from "@/lib/phase12-service";
import type { NotificationRead12 } from "@/types/phase12";

export default function NotificationHistoryPage() {
  const { healthProbe, authToken, currentUser, openAuthModal, refreshNotifications } =
    useSystemTelemetry();
  const { pushToast } = useToast();

  const [items, setItems] = useState<NotificationRead12[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [readFilter, setReadFilter] = useState<"" | "true" | "false">("");
  const [dateRange, setDateRange] = useState("30d");
  const [loading, setLoading] = useState(false);
  const [inspectItem, setInspectItem] = useState<NotificationRead12 | null>(null);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchLive = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const res = await phase12Service.listHistory(authToken, {
        scope_mode: currentUser?.role === "employee" ? "personal" : "scoped",
        date_range: dateRange,
        priority: priorityFilter || undefined,
        is_read: readFilter === "" ? "" : readFilter === "true",
        search: search || undefined,
        page,
        page_size: 20,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load notification history",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    backendOnline,
    dbReady,
    currentUser?.role,
    dateRange,
    priorityFilter,
    readFilter,
    search,
    page,
    pushToast,
  ]);

  useEffect(() => {
    if (canUseLiveApi) void fetchLive();
  }, [canUseLiveApi, fetchLive]);

  async function handleExportCsv() {
    if (!authToken) return;
    try {
      const csvText = await phase12Service.exportHistoryCsv(authToken, search);
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "workforce360-notification-history.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      pushToast({ type: "success", title: "Notification history CSV exported" });
    } catch (err) {
      pushToast({
        type: "error",
        title: "CSV export failed",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function handleMarkRead(id: string) {
    if (!authToken) return;
    await phase12Service.markRead(authToken, id);
    await Promise.all([fetchLive(), refreshNotifications()]);
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
            Notification History & Audit Trail
          </h1>
          <p className="mt-1 text-sm text-[#776B63]">
            Searchable record of delivered notifications, recipients, read timestamps,
            and delivery channel statuses.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/notifications"
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Dashboard
          </Link>
          {canUseLiveApi ? (
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          ) : null}
        </div>
      </div>

      {!canUseLiveApi ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#352C28]">
              <WifiOff className="h-4 w-4 text-[#A87A35]" />
              <span>Sign in to access authorized notification history.</span>
            </div>
            {backendOnline && dbReady ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-1.5 rounded bg-[#C99591] px-3 py-1.5 font-medium text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Notification Archive"
          subtitle="Includes delivery channel and status for every notification."
        />
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E9DED2] bg-[#F5EFE6]/65 px-5 py-3 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#352C28]0" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search title or message..."
              className="h-8.5 w-56 rounded-md border border-[#E9DED2] bg-white pl-8 pr-2.5 text-[#352C28]"
            />
          </div>
          <select
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value);
              setPage(1);
            }}
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
          >
            <option value="">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
          <select
            value={readFilter}
            onChange={(e) => {
              setReadFilter(e.target.value as "" | "true" | "false");
              setPage(1);
            }}
            className="h-8.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-[#352C28]"
          >
            <option value="">Read & Unread</option>
            <option value="false">Unread Only</option>
            <option value="true">Read Only</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-5 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Title & Description</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Recipient</th>
                <th className="px-4 py-3 font-medium">Created At</th>
                <th className="px-4 py-3 font-medium">Read At</th>
                <th className="px-4 py-3 font-medium">Channel / Status</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-[#352C28]0">
                    Loading notification history...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-[#352C28]0">
                    No notifications match your filters.
                  </td>
                </tr>
              ) : (
                items.map((n) => (
                  <tr key={n.id} className="hover:bg-[#E8D9C7]/45">
                    <td className="px-5 py-3 font-mono text-[11px] text-[#776B63]">
                      {n.id.slice(0, 8)}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <div className="font-medium text-[#352C28]">{n.title}</div>
                      <div className="truncate text-[11px] text-[#776B63]">{n.message}</div>
                    </td>
                    <td className="px-4 py-3 capitalize text-[#352C28]">
                      {n.category.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-3 text-[#352C28]">
                      {n.recipient_email || n.recipient_name || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#776B63]">
                      {new Date(n.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#776B63]">
                      {n.read_at ? new Date(n.read_at).toLocaleString() : "Unread"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="purple">{n.delivery_channel}</Badge>{" "}
                      <Badge
                        variant={
                          n.delivery_status === "delivered" ? "emerald" : "amber"
                        }
                      >
                        {n.delivery_status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setInspectItem(n)}
                          className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/55"
                          title="View Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {!n.is_read && n.recipient_user_id === currentUser?.id ? (
                          <button
                            type="button"
                            onClick={() => void handleMarkRead(n.id)}
                            className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#54856D] hover:bg-[#E8D9C7]/55"
                            title="Mark Read"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {total > 0 ? (
          <div className="flex items-center justify-between border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
            <span>
              {total} notification(s) · Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded border border-[#E9DED2] bg-white px-2.5 py-1 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-[#E9DED2] bg-white px-2.5 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      {inspectItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            <div className="flex items-center justify-between border-b border-[#E9DED2] pb-3">
              <h3 className="text-sm font-semibold text-[#352C28]">{inspectItem.title}</h3>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              <p className="rounded border border-[#E9DED2] bg-[#FAF7F2] p-3 text-[#352C28]">
                {inspectItem.message}
              </p>
              <div className="flex justify-between text-[#776B63]">
                <span>Notification ID</span>
                <span className="font-mono text-[#352C28]">{inspectItem.id}</span>
              </div>
              <div className="flex justify-between text-[#776B63]">
                <span>Recipient</span>
                <span className="text-[#352C28]">{inspectItem.recipient_email || "—"}</span>
              </div>
              <div className="flex justify-between text-[#776B63]">
                <span>Channel / Status</span>
                <span className="text-[#352C28]">
                  {inspectItem.delivery_channel} · {inspectItem.delivery_status}
                </span>
              </div>
              {inspectItem.action_url ? (
                <Link
                  href={inspectItem.action_url}
                  onClick={() => setInspectItem(null)}
                  className="mt-2 block text-center rounded bg-[#C99591] px-3 py-2 font-medium text-white"
                >
                  Open Related Record →
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
