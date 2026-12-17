"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, Check, CheckCheck, KeyRound, Settings, Trash2, WifiOff } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { phase12Service } from "@/lib/phase12-service";
import type { AlertInstanceRead, NotificationRead12 } from "@/types/phase12";

export default function MyNotificationsPage() {
  const { healthProbe, authToken, openAuthModal, wsNotifStatus, refreshNotifications } =
    useSystemTelemetry();
  const { pushToast } = useToast();

  const [notifs, setNotifs] = useState<NotificationRead12[]>([]);
  const [myAlerts, setMyAlerts] = useState<AlertInstanceRead[]>([]);
  const [loading, setLoading] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);

  const fetchMy = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    setLoading(true);
    try {
      const [nRes, aRes] = await Promise.all([
        phase12Service.listNotifications(authToken, {
          scope_mode: "personal",
          page: 1,
          page_size: 40,
        }),
        phase12Service.listMyAlerts(authToken, 1, 20),
      ]);
      setNotifs(nRes.items);
      setMyAlerts(aRes.items);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load your notifications",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, backendOnline, dbReady, pushToast]);

  useEffect(() => {
    if (canUseLiveApi) void fetchMy();
  }, [canUseLiveApi, fetchMy]);

  async function handleRead(id: string) {
    if (!authToken) return;
    await phase12Service.markRead(authToken, id);
    await Promise.all([fetchMy(), refreshNotifications()]);
  }

  async function handleReadAll() {
    if (!authToken) return;
    await phase12Service.markAllRead(authToken);
    pushToast({ type: "success", title: "All personal notifications marked read" });
    await Promise.all([fetchMy(), refreshNotifications()]);
  }

  async function handleDelete(id: string) {
    if (!authToken) return;
    try {
      await phase12Service.deleteNotification(authToken, id);
      pushToast({ type: "success", title: "Notification removed" });
      await Promise.all([fetchMy(), refreshNotifications()]);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Cannot delete",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#352C28]">
              My Notifications & Personal Alerts
            </h1>
            <Badge
              variant={wsNotifStatus === "connected" ? "emerald" : "purple"}
              dot
            >
              {wsNotifStatus === "connected" ? "Live WebSocket" : "Synced"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[#776B63]">
            Personal attendance, leave, shift, task, and workstation status notifications.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/notifications/preferences"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Notification Preferences</span>
          </Link>
          {canUseLiveApi ? (
            <button
              type="button"
              onClick={() => void handleReadAll()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark All Read</span>
            </button>
          ) : null}
        </div>
      </div>

      {!canUseLiveApi ? (
        <Card className="border-[#C59653]/30 bg-[#C59653]/8 p-5 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#352C28]">
              <WifiOff className="h-4 w-4 text-[#A87A35]" />
              <span>Sign in to view your personal notifications and alert history.</span>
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
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Personal Notification Feed"
              subtitle="Unread and recent notifications routed to your account."
              action={<Bell className="h-4 w-4 text-[#B88B72]" />}
            />
            <div className="divide-y divide-[#E9DED2]">
              {loading ? (
                <div className="p-8 text-center text-xs text-[#352C28]0">Loading...</div>
              ) : notifs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#352C28]0">
                  Your notification inbox is empty.
                </div>
              ) : (
                notifs.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-center justify-between gap-4 px-5 py-3.5 text-xs ${
                      !n.is_read ? "bg-[#C99591]/8" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#352C28]">{n.title}</span>
                        <Badge
                          variant={
                            n.priority === "critical"
                              ? "rose"
                              : n.priority === "warning"
                                ? "amber"
                                : "purple"
                          }
                        >
                          {n.priority}
                        </Badge>
                        {!n.is_read ? <Badge variant="emerald">New</Badge> : null}
                      </div>
                      <p className="text-[#776B63]">{n.message}</p>
                      <span className="block font-mono text-[10px] text-[#352C28]0">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {n.action_url ? (
                        <Link
                          href={n.action_url}
                          onClick={() => !n.is_read && void handleRead(n.id)}
                          className="rounded border border-[#E9DED2] bg-white px-2.5 py-1.5 text-[#8A614A]"
                        >
                          Open
                        </Link>
                      ) : null}
                      {!n.is_read ? (
                        <button
                          type="button"
                          onClick={() => void handleRead(n.id)}
                          className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#54856D]"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {!n.is_mandatory ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(n.id)}
                          className="rounded border border-[#E9DED2] bg-white p-1.5 text-[#BB6666]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Personal Alert History"
              subtitle="Operational alerts associated with your employee profile."
              action={<AlertTriangle className="h-4 w-4 text-[#A87A35]" />}
            />
            <div className="divide-y divide-[#E9DED2]">
              {myAlerts.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#352C28]0">
                  No personal alerts recorded.
                </div>
              ) : (
                myAlerts.map((a) => (
                  <div key={a.id} className="space-y-1 px-4 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#352C28]">{a.title}</span>
                      <Badge
                        variant={
                          a.severity === "critical"
                            ? "rose"
                            : a.severity === "warning"
                              ? "amber"
                              : "purple"
                        }
                      >
                        {a.severity}
                      </Badge>
                    </div>
                    <p className="text-[#776B63]">{a.description}</p>
                    <div className="flex justify-between font-mono text-[10px] text-[#352C28]0">
                      <span>{new Date(a.triggered_at).toLocaleString()}</span>
                      <span className="uppercase">{a.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
